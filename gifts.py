"""Boogram gifts: catalog, prices, odds and verifiable rolls. No Flask and no database here.

Every number a player sees (chance, cost, value) comes from this file, and every random
result can be checked afterwards: the server shows sha256(server_seed) before a roll and
the seed itself right after it. See GIFTS.md.
"""
import hashlib
import hmac
import json
import os
import secrets
from fractions import Fraction

with open(os.path.join(os.path.dirname(__file__), "gifts_catalog.json"), encoding="utf-8") as catalog_file:
    CATALOG = json.load(catalog_file)

GIFTS = CATALOG["gifts"]
BACKDROPS = CATALOG["backdrops"]
SYMBOLS = CATALOG["symbols"]
STICKERS = ("hi", "love", "lol", "cry", "sleep", "cool", "angry", "wow", "party", "gift", "think", "heart", "sold", "rich")

SELL_REGULAR = 0.85      # share of the price returned for a regular gift
SELL_COLLECTIBLE = 0.80  # share of the value returned for a collectible
MINT_RETURN = 0.95       # average value of a freshly upgraded gift, as a share of what was paid for it
LEVEL_RETURN = 0.92
CRAFT_RETURN = 0.93
UPGRADER_RETURN = 0.92
UPGRADER_MIN_CHANCE = 0.01
UPGRADER_MAX_CHANCE = 0.80
UPGRADER_MAX_GIFTS = 6
UPGRADER_MAX_BOO = 10000
UPGRADER_MAX_ZONES = 5    # the green part of the wheel may be cut into this many equal zones
TURN_STEPS = 10000        # the zones are turned in ten-thousandths of a full turn
CRAFT_MIN, CRAFT_MAX = 2, 4
MYTHIC_FACTOR = 11.0     # mythic models only come out of the cauldron
MYTHIC_WEIGHT = 4

BACKDROP_FACTOR = {"common": 0.98, "rare": 1.05, "epic": 1.25, "legendary": 1.60}
SYMBOL_FACTOR = {"common": 0.99, "rare": 1.03, "epic": 1.12, "legendary": 1.30}

MAX_LEVEL = 10
LEVEL_CHANCE = (1.0, 0.95, 0.90, 0.80, 0.70, 0.60, 0.50, 0.45, 0.40, 0.35)
LEVEL_FEE = (0.06, 0.08, 0.11, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.60)
LEVEL_SAFE = (0, 1, 2, 3, 7)  # a failed attempt at these levels costs only the fee


def _level_factors():
    """Value multiplier per level, chosen so that an attempt returns LEVEL_RETURN of its fee on average."""
    factors = [1.0]
    for level, (chance, fee) in enumerate(zip(LEVEL_CHANCE, LEVEL_FEE)):
        drop = 0.0 if level in LEVEL_SAFE else factors[level] - factors[level - 1]
        factors.append(factors[level] + (LEVEL_RETURN * fee + (1 - chance) * drop) / chance)
    return tuple(int(factor * 1000) / 1000 for factor in factors)


def _model_factors():
    """Rarer models are worth more. Scaled so that the average upgrade is worth MINT_RETURN of its cost."""
    weights = [model["weight"] for model in next(iter(GIFTS.values()))["models"].values() if model["weight"]]
    raw = [(weight / 1000) ** -0.75 for weight in weights]
    scale = MINT_RETURN / sum(weight / 1000 * value for weight, value in zip(weights, raw))
    return tuple(int(value * scale * 1000) / 1000 for value in raw) + (MYTHIC_FACTOR,)


LEVEL_FACTOR = _level_factors()
MODEL_FACTOR = _model_factors()


def mint_cost(gift_type):
    price = GIFTS[gift_type]["price"]
    return max(10, int(round(price * 0.4 / 5) * 5))


def model_value(gift_type, model):
    index = list(GIFTS[gift_type]["models"]).index(model)
    return (GIFTS[gift_type]["price"] + mint_cost(gift_type)) * MODEL_FACTOR[index]


def look_factor(backdrop, symbol):
    return BACKDROP_FACTOR[BACKDROPS[backdrop]["tier"]] * SYMBOL_FACTOR[SYMBOLS[symbol]["tier"]]


def base_value(item):
    """Value of a collectible before its level is counted."""
    return model_value(item["gift_type"], item["model"]) * look_factor(item["backdrop"], item["symbol"])


def gift_value(item):
    if not item["model"]:
        return GIFTS[item["gift_type"]]["price"]
    return max(1, int(base_value(item) * LEVEL_FACTOR[item["level"]]))


def sell_price(item):
    share = SELL_COLLECTIBLE if item["model"] else SELL_REGULAR
    return max(1, int(gift_value(item) * share))


def level_cost(item):
    return max(5, int(-(-base_value(item) * LEVEL_FEE[item["level"]] // 1)))


def reroll_cost(item, part):
    """Price of a new random backdrop or symbol."""
    invested = GIFTS[item["gift_type"]]["price"] + mint_cost(item["gift_type"])
    return max(5, int(round(invested * (0.20 if part == "backdrop" else 0.12))))


def level_after_failure(level):
    return level if level in LEVEL_SAFE else level - 1


def craft_outcomes(items):
    """Every possible result of the cauldron with its probability.

    Models keep their usual rarity order, tilted towards the rare ones until the average result is
    worth CRAFT_RETURN of what was thrown in. The more valuable the ingredients, the better the odds.
    """
    total = sum(gift_value(item) for item in items)
    looks = (sum(BACKDROP_FACTOR[BACKDROPS[item["backdrop"]]["tier"]] for item in items) / len(items)
             * sum(SYMBOL_FACTOR[SYMBOLS[item["symbol"]]["tier"]] for item in items) / len(items))
    pool = []
    for gift_type in sorted({item["gift_type"] for item in items}):
        share = sum(item["gift_type"] == gift_type for item in items) / len(items)
        for model, info in GIFTS[gift_type]["models"].items():
            weight = info["weight"] or MYTHIC_WEIGHT
            pool.append((gift_type, model, info["tier"], share * weight, model_value(gift_type, model) * looks))
    target = CRAFT_RETURN * total
    unit = sum(entry[4] for entry in pool) / len(pool)

    def spread(tilt):
        weights = [weight * (value / unit) ** tilt for _, _, _, weight, value in pool]
        scale = sum(weights)
        return [weight / scale for weight in weights]

    def average(tilt):
        return sum(chance * entry[4] for chance, entry in zip(spread(tilt), pool))

    low, high = -12.0, 12.0
    for _ in range(60):
        middle = (low + high) / 2
        if average(middle) < target:
            low = middle
        else:
            high = middle
    chances = spread(low)
    return [
        {"gift_type": gift_type, "model": model, "tier": tier, "chance": chance, "value": int(value)}
        for (gift_type, model, tier, _, value), chance in zip(pool, chances)
    ]


def upgrader_chance(stake, target):
    """Honest odds: the share of the target already paid for, minus the fixed edge."""
    if target <= 0:
        return 0.0
    return int(min(1.0, UPGRADER_RETURN * stake / target) * 10000) / 10000


def lands_in_zone(roll, chance, zones=1, turn=0):
    """Whether the upgrader pointer stops on green. It stops at roll - chance / 2 of a turn, clockwise
    from the top, and zone k is centred at turn + k / zones. Together the zones cover exactly `chance`
    of the wheel, so the layout changes where the player can win, never how often.

    Fractions keep the edges exact: the page repeats the same sum in whole numbers."""
    share = Fraction(round(chance * 10000), 10000)
    point = Fraction(roll) - share / 2 - Fraction(turn, TURN_STEPS)
    return (point * zones + share / 2) % 1 < share


def can_be_target(gift_type, model):
    """Any model that exists, except the mythic ones: those only come out of the cauldron."""
    return isinstance(model, str) and bool(GIFTS[gift_type]["models"].get(model, {}).get("weight"))


def upgrader_target_value(gift_type, model=None):
    return int(model_value(gift_type, model)) if model else GIFTS[gift_type]["price"]


def new_seed():
    return secrets.token_hex(32)


def seed_hash(seed):
    return hashlib.sha256(seed.encode()).hexdigest()


class Roller:
    """Deterministic numbers in [0, 1) from a server seed and a client seed."""

    def __init__(self, server_seed, client_seed):
        self.server_seed, self.client_seed, self.index = server_seed, client_seed, 0

    def next(self):
        message = f"{self.client_seed}:{self.index}".encode()
        self.index += 1
        digest = hmac.new(self.server_seed.encode(), message, hashlib.sha256).hexdigest()
        return int(digest[:13], 16) / 2 ** 52

    def pick(self, options):
        """options: [(value, weight), ...]"""
        point = self.next() * sum(weight for _, weight in options)
        for value, weight in options:
            point -= weight
            if point < 0:
                return value
        return options[-1][0]

    def model(self, gift_type):
        return self.pick([(name, info["weight"]) for name, info in GIFTS[gift_type]["models"].items() if info["weight"]])

    def backdrop(self):
        return self.pick([(name, info["weight"]) for name, info in BACKDROPS.items()])

    def symbol(self):
        return self.pick([(name, info["weight"]) for name, info in SYMBOLS.items()])


def public_catalog():
    """Catalog for the client, with every number the interface needs to show honest odds."""
    gifts = {}
    for gift_type, gift in GIFTS.items():
        gifts[gift_type] = {
            **gift,
            "mint_cost": mint_cost(gift_type),
            "models": {name: {**info, "value": upgrader_target_value(gift_type, name)} for name, info in gift["models"].items()},
        }
    return {
        "gifts": gifts,
        "backdrops": BACKDROPS,
        "symbols": SYMBOLS,
        "stickers": STICKERS,
        "levels": {"chance": LEVEL_CHANCE, "factor": LEVEL_FACTOR, "safe": LEVEL_SAFE, "max": MAX_LEVEL},
        "upgrader": {
            "return": UPGRADER_RETURN, "min": UPGRADER_MIN_CHANCE, "max": UPGRADER_MAX_CHANCE,
            "max_gifts": UPGRADER_MAX_GIFTS, "max_boo": UPGRADER_MAX_BOO, "max_zones": UPGRADER_MAX_ZONES,
        },
        "craft": {"min": CRAFT_MIN, "max": CRAFT_MAX, "return": CRAFT_RETURN},
    }
