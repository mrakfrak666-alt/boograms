"""What the app needs to work without a network: prints of its files for the service worker, and the rules
of gifts, usernames, the market and the games for playing on the phone alone (static/js/local.js).
"""
import hashlib
import os

import games
import gifts
import market
from errors import ERRORS

SPARE = ("icon-512.png", "icon-maskable.png")  # only the installer of the phone asks for these


def print_of(data):
    return hashlib.sha256(data).hexdigest()[:10]


def prints(static_files):
    """Every file of the app with a short print of its content."""
    found = {}
    for folder, _, names in os.walk(static_files):
        for name in names:
            if name in SPARE or name.startswith("."):
                continue
            path = os.path.join(folder, name)
            with open(path, "rb") as file:
                found["static/" + os.path.relpath(path, static_files).replace(os.sep, "/")] = print_of(file.read())
    return dict(sorted(found.items()))


def rules(catalog, config):
    """The numbers behind the catalogue that the server otherwise keeps to itself. Nothing here is secret:
    without a network the phone plays for its own Boo, which never reach an account."""
    return {
        "catalog": catalog,
        "extra": {
            "model_factor": gifts.MODEL_FACTOR, "backdrop_factor": gifts.BACKDROP_FACTOR, "symbol_factor": gifts.SYMBOL_FACTOR,
            "level_fee": gifts.LEVEL_FEE, "mythic_weight": gifts.MYTHIC_WEIGHT, "sell_regular": gifts.SELL_REGULAR,
            "sell_collectible": gifts.SELL_COLLECTIBLE, "daily": list(config["BOO_DAILY"]), "welcome": config["BOO_WELCOME"],
            "house_names": market.HOUSE_NAMES, "games": games.public_rules(), "games_daily": config["BOO_GAMES_DAILY"],
        },
        "errors": ERRORS,
    }
