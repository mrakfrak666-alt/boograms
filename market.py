"""Boogment rules: collectible usernames, prices, fees and auctions. No Flask and no database here.

A username becomes a collectible ("NFT") when its owner pays for the upgrade or when it is won at an
auction. It then has a number, a finish, a backdrop and a symbol of its own and can be sold. All of this
is recorded in Boogram's own database, not on a public blockchain. See MARKET.md.
"""
import hashlib
import json
import math
import os
import re
import secrets

import gifts

with open(os.path.join(os.path.dirname(__file__), "names_catalog.json"), encoding="utf-8") as catalog_file:
    CATALOG = json.load(catalog_file)

FINISHES = CATALOG["finishes"]
HOUSE_NAMES = tuple(CATALOG["house_names"])

NAME_PATTERN = re.compile(r"[a-z][a-z0-9_]{2,24}")
FREE_LENGTH = 5                                      # shorter names are only sold at auctions
NAME_PRICES = {3: 3000, 4: 1000, 5: 400, 6: 250, 7: 150, 8: 150, 9: 150}
LONG_NAME_PRICE = 100
HOUSE_DISCOUNT = 0.4                                 # Boogram's own auctions start at this share of the price
MYTHIC_WEIGHT = 4                                    # out of 1000, and only at auctions

FEE = 0.05
BID_STEP = 0.05
MIN_PRICE, MAX_PRICE = 10, 1_000_000
HOURS = (1, 6, 24, 72, 168)
NEW_NAME_HOURS = 24
HOUSE_HOURS = (6, 10, 16, 22, 28, 36)
LAST_CALL = 5 * 60                                   # a bid this close to the end (seconds) moves the end
OFFER_HOURS = 72
OFFER_SHARE = 0.3                                    # the lowest offer, as a share of the estimate
OFFER_LIMIT = 20
SEND_LIMIT = 100_000


def _finish_factors():
    """Rarer finishes are worth more, by the same rule as gift models."""
    weights = {name: info["weight"] / 1000 for name, info in FINISHES.items() if info["weight"]}
    raw = {name: weight ** -0.75 for name, weight in weights.items()}
    scale = gifts.MINT_RETURN / sum(weights[name] * value for name, value in raw.items())
    return {name: int(raw[name] * scale * 1000) / 1000 if name in raw else gifts.MYTHIC_FACTOR for name in FINISHES}


FINISH_FACTOR = _finish_factors()


def clean_name(value):
    return str(value or "").strip().lstrip("@").lower()


def name_price(name):
    """What the upgrade of a username costs, and the lowest first bid for a free one."""
    return NAME_PRICES.get(len(name), LONG_NAME_PRICE)


def house_price(name):
    return max(MIN_PRICE, int(round(name_price(name) * HOUSE_DISCOUNT / 10) * 10))


def name_value(item):
    """An estimate for the wallet. The real price is whatever someone pays."""
    return max(1, int(name_price(item["name"]) * FINISH_FACTOR[item["finish"]] * gifts.look_factor(item["backdrop"], item["symbol"])))


def look(roller, auction=False):
    """A random finish, backdrop and symbol. The mythic finish only appears at auctions."""
    options = [(name, info["weight"] or (MYTHIC_WEIGHT if auction else 0)) for name, info in FINISHES.items()]
    return {"finish": roller.pick([option for option in options if option[1]]), "backdrop": roller.backdrop(), "symbol": roller.symbol()}


def random_look():
    return look(gifts.Roller(gifts.new_seed(), secrets.token_hex(8)), auction=True)


def house_look():
    """The better of two draws, so the window of Boogment is not full of common finishes."""
    return min(random_look(), random_look(), key=lambda drawn: FINISHES[drawn["finish"]]["weight"])


def next_bid(lot):
    """The lowest amount the next person may offer."""
    if not lot["bid"]:
        return lot["price"]
    step = lot["bid"] + max(1, math.ceil(lot["bid"] * BID_STEP - 1e-9))
    return min(step, lot["buy_now"]) if lot["buy_now"] else step


def seller_gets(price):
    return price - math.ceil(price * FEE - 1e-9)


def lowest_offer(value):
    return max(MIN_PRICE, math.ceil(value * OFFER_SHARE - 1e-9))


def deed_hash(before, kind, asset, event, from_id, to_id, price, time):
    """Fingerprint of one line of an item's history. It covers the previous line, so no line can be changed quietly."""
    line = json.dumps([before or "", kind, asset, event, from_id, to_id, price, time], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(line.encode()).hexdigest()


def public_rules():
    """Everything the interface needs to show prices and finishes."""
    names = {
        "price": 0, "supply": None, "mint_cost": 0, "name": {"ru": "Юзернейм", "uk": "Юзернейм", "en": "Username"},
        "models": FINISHES, "prices": {**NAME_PRICES, "long": LONG_NAME_PRICE}, "free_length": FREE_LENGTH, "factor": FINISH_FACTOR,
    }
    market = {
        "fee": FEE, "step": BID_STEP, "min": MIN_PRICE, "max": MAX_PRICE, "hours": HOURS, "new_name_hours": NEW_NAME_HOURS,
        "last_call": LAST_CALL, "offer_hours": OFFER_HOURS, "offer_share": OFFER_SHARE, "send_limit": SEND_LIMIT,
    }
    return names, market
