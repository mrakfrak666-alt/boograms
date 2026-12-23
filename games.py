"""Rules of the mini-games: what a round brings in Boo and which results are possible at all.

A round is played on the phone, even without a network, so the server never trusts it. Four limits keep the
reward honest: Boo for one round, points a second of play can bring, play time that has really passed, and
an allowance that fills up slowly and is shared by all games and walks.
"""
from datetime import datetime, timedelta, timezone

# rate: points for one Boo. most: Boo for one round. pace: the most points a second can bring. head: points on top of that.
GAMES = {
    "run": {"rate": 40, "most": 40, "pace": 95, "head": 400},
    "jar": {"rate": 80, "most": 40, "pace": 80, "head": 1000},
    "tower": {"rate": 12, "most": 40, "pace": 55, "head": 60},
    "match": {"rate": 160, "most": 40, "pace": 420, "head": 4000},
    "walk": {"rate": 1, "most": 40, "pace": 1.5, "head": 45},  # coins found in the city
}
BOARDS = tuple(game for game in GAMES if game != "walk")
MOST_SECONDS = 3 * 60 * 60
# Rounds played without a network may wait this long, and cannot take more time than has passed.
PATIENCE = timedelta(days=7)
SLACK = timedelta(seconds=45)
MILLI = 1000


def parse(moment):
    return datetime.fromisoformat(moment)


def week_of(moment):
    """The ISO week, for example 2026-W52: weekly records start again on Monday (UTC)."""
    year, week, _ = moment.astimezone(timezone.utc).isocalendar()
    return f"{year}-W{week:02d}"


def reward(game, score):
    rule = GAMES[game]
    return min(rule["most"], int(score // rule["rate"]))


def possible(game, score, seconds):
    rule = GAMES[game]
    return 0 < score <= rule["head"] + rule["pace"] * seconds


def filled(amount, filled_at, now, daily):
    """The allowance in thousandths of a Boo: it grows by `daily` Boo a day and holds two days' worth."""
    grown = max(0.0, (now - filled_at).total_seconds()) * daily * MILLI / 86400
    return min(daily * 2 * MILLI, int(amount + grown))


def played(played_to, now, seconds):
    """Add a round to the play time already counted. None when that much time has not passed yet."""
    total = max(played_to, now - PATIENCE) + timedelta(seconds=seconds)
    return total if total <= now + SLACK else None


def public_rules():
    return {game: {"rate": rule["rate"], "most": rule["most"]} for game, rule in GAMES.items()}
