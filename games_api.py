"""Mini-games, high scores and the shared city.

Results arrive in batches with a key of their own each, so a round is never paid twice, however often the
phone repeats it after a lost connection. The city keeps no history: who walks where lives in memory only.
"""
import re
import threading
import time
from datetime import datetime, timezone

from flask import current_app, g, jsonify, request, session

import games as rules
from errors import Problem, failure

KEY_PATTERN = re.compile(r"[A-Za-z0-9_-]{16,64}")
BATCH = 40
TOP = 20
CROWD = 60  # people the city shows at once
PETS = 5
EDGE = 165  # metres from the middle of the town
STICKER_PATTERN = re.compile(r"[a-z]{2,12}")
PERSON_GIFTS = """SELECT id, gift_type, model, backdrop, symbol, level, number FROM gift_items
    WHERE owner_id = ? AND status = 'active' AND model IS NOT NULL AND id IN ({marks})"""


def whole(value, high):
    return value if type(value) is int and 0 <= value <= high else None


def register_game_routes(app, tools, deals):
    get_db, require_login, now_iso, marks = tools.get_db, tools.require_login, tools.now_iso, tools.marks

    def allowance(db, user_id, now):
        """The row of this player with the allowance filled up to now."""
        daily, moment = current_app.config["BOO_GAMES_DAILY"], now.isoformat(timespec="seconds")
        db.execute(
            "INSERT INTO arcade (user_id, amount, filled_at, played_to) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
            (user_id, daily * rules.MILLI, moment, moment),
        )
        row = db.execute("SELECT amount, filled_at, played_to FROM arcade WHERE user_id = ?", (user_id,)).fetchone()
        return rules.filled(row["amount"], rules.parse(row["filled_at"]), now, daily), rules.parse(row["played_to"])

    def arcade_state(db, user_id):
        now, daily = datetime.now(timezone.utc), current_app.config["BOO_GAMES_DAILY"]
        amount, _ = allowance(db, user_id, now)
        best = {}
        for row in db.execute("SELECT game, week, best FROM arcade_scores WHERE user_id = ? AND week IN ('all', ?)", (user_id, rules.week_of(now))).fetchall():
            best.setdefault(row["game"], {})["best" if row["week"] == "all" else "week"] = row["best"]
        return {"left": amount // rules.MILLI, "daily": daily, "store": daily * 2, "rules": rules.public_rules(), "best": best}

    def keep_score(db, user_id, game, score, now):
        for week in ("all", rules.week_of(now)):
            db.execute(
                """INSERT INTO arcade_scores (user_id, game, week, best, rounds, reached_at) VALUES (?, ?, ?, ?, 1, ?)
                   ON CONFLICT (user_id, game, week) DO UPDATE SET rounds = arcade_scores.rounds + 1,
                     reached_at = CASE WHEN excluded.best > arcade_scores.best THEN excluded.reached_at ELSE arcade_scores.reached_at END,
                     best = CASE WHEN excluded.best > arcade_scores.best THEN excluded.best ELSE arcade_scores.best END""",
                (user_id, game, week, score, now.isoformat(timespec="seconds")),
            )

    @app.post("/api/games/results")
    @require_login
    @deals.operation("games")
    def take_results(op):
        """Count finished rounds, oldest first. Each brings its reward as long as the allowance lasts."""
        results, now, db = op.data.get("results"), datetime.now(timezone.utc), op.db
        if not isinstance(results, list) or not 1 <= len(results) <= BATCH or not all(isinstance(item, dict) for item in results):
            raise Problem("bad_request")
        amount, played_to = allowance(db, op.user_id, now)
        answers, earned = [], {}
        for item in results:
            key, game, score, seconds = item.get("key"), item.get("game"), whole(item.get("score"), 10**9), whole(item.get("seconds"), rules.MOST_SECONDS)
            if not isinstance(key, str) or not KEY_PATTERN.fullmatch(key) or game not in rules.GAMES or score is None or seconds is None:
                raise Problem("bad_request")
            total = rules.played(played_to, now, seconds)
            good = total is not None and rules.possible(game, score, seconds)
            gain = min(rules.reward(game, score), amount // rules.MILLI) if good else 0
            fresh = db.execute(
                "INSERT INTO arcade_results (id, user_id, game, score, seconds, reward, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id",
                (key, op.user_id, game, score if good else 0, seconds, gain, now_iso()),
            ).fetchone()
            if not fresh:
                answers.append({"key": key, "reward": 0, "status": "repeated"})
                continue
            if good:
                played_to, amount = total, amount - gain * rules.MILLI
                earned[game] = earned.get(game, 0) + gain
                if game in rules.BOARDS:
                    keep_score(db, op.user_id, game, score, now)
            answers.append({"key": key, "reward": gain, "status": "counted" if good else "refused"})
        db.execute(
            "UPDATE arcade SET amount = ?, filled_at = ?, played_to = ? WHERE user_id = ?",
            (amount, now.isoformat(timespec="seconds"), played_to.isoformat(timespec="seconds"), op.user_id),
        )
        for game, gain in earned.items():
            if gain:
                op.earn(gain, f"game_{game}")
        return {"results": answers, "earned": sum(earned.values()), "arcade": arcade_state(db, op.user_id)}

    @app.get("/api/games/top")
    @require_login
    def top():
        """The best of this week, of all time, or among the people one has a chat with."""
        game, who, db, me = request.args.get("game"), request.args.get("who", "week"), get_db(), g.user["id"]
        if game not in rules.BOARDS or who not in ("week", "friends", "all"):
            return failure("bad_request")
        week = "all" if who == "all" else rules.week_of(datetime.now(timezone.utc))
        circle, extra = "", ()
        if who == "friends":
            circle = """ AND (s.user_id = ? OR s.user_id IN (
                SELECT CASE WHEN participant_low = ? THEN participant_high ELSE participant_low END
                FROM conversations WHERE participant_low = ? OR participant_high = ?))"""
            extra = (me, me, me, me)
        rows = db.execute(
            f"SELECT s.user_id, s.best, s.reached_at FROM arcade_scores s WHERE s.game = ? AND s.week = ?{circle} ORDER BY s.best DESC, s.reached_at, s.user_id LIMIT {TOP}",
            (game, week, *extra),
        ).fetchall()

        def line(row, place):
            return {"place": place, "score": row["best"], "me": row["user_id"] == me, "user": tools.user_payload(tools.get_user(row["user_id"]))}

        mine = db.execute("SELECT user_id, best, reached_at FROM arcade_scores WHERE user_id = ? AND game = ? AND week = ?", (me, game, week)).fetchone()
        if mine:
            better = db.execute(
                f"SELECT COUNT(*) AS total FROM arcade_scores s WHERE s.game = ? AND s.week = ?{circle} AND (s.best > ? OR (s.best = ? AND s.reached_at < ?))",
                (game, week, *extra, mine["best"], mine["best"], mine["reached_at"]),
            ).fetchone()["total"]
            mine = line(mine, better + 1)
        return jsonify(top=[line(row, index + 1) for index, row in enumerate(rows)], mine=mine)

    return arcade_state


# ---------------------------------------------------------------- the city

class City:
    """People who are out for a walk right now: who they are, where they stand, and which connection brought them."""

    def __init__(self):
        self.lock, self.people = threading.Lock(), {}

    def enter(self, person, sid, at):
        with self.lock:
            known = self.people.get(person["id"])
            if known is None and len(self.people) >= CROWD:
                return None
            others = [{**item["person"], "at": item["at"]} for user_id, item in self.people.items() if user_id != person["id"]]
            self.people[person["id"]] = {"person": person, "sid": sid, "at": at, "moved": 0.0, "acted": 0.0, "fired": 0.0}
            return others

    def leave(self, user_id, sid):
        """True when this connection was the one that walked: another tab may have taken over."""
        with self.lock:
            if self.people.get(user_id, {}).get("sid") != sid:
                return False
            del self.people[user_id]
            return True

    def pace(self, user_id, sid, kind, gap):
        """Whether enough time has passed since the last event of this kind."""
        now = time.monotonic()
        with self.lock:
            item = self.people.get(user_id)
            if item is None or item["sid"] != sid or now - item[kind] < gap:
                return None
            item[kind] = now
            return item


def register_city(socketio, tools, emit, join_room, leave_room):
    city = City()

    def spot(value):
        """Position and direction, kept inside the town."""
        if not isinstance(value, list) or len(value) != 4 or not all(isinstance(part, (int, float)) and not isinstance(part, bool) and abs(part) < 1e6 for part in value):
            return None
        x, y, z, yaw = (round(float(part), 2) for part in value)
        return [max(-EDGE, min(EDGE, x)), max(-5.0, min(70.0, y)), max(-EDGE, min(EDGE, z)), round(yaw % 6.2832, 2)]

    def me():
        user_id = session.get("user_id")
        return int(user_id) if user_id else 0

    def leave():
        user_id = me()
        if user_id and city.leave(user_id, request.sid):
            leave_room("city")
            socketio.emit("city_left", {"id": user_id}, to="city")

    @socketio.on("city_enter")
    def city_enter(data):
        user, data = tools.get_user(me()), data if isinstance(data, dict) else {}
        at, pets = spot(data.get("at")), data.get("pets")
        if user is None or at is None:
            return {"ok": False}
        db, gifts = tools.get_db(), []
        ids = [item for item in pets if isinstance(item, str)][:PETS] if isinstance(pets, list) else []
        if ids:  # only things this person really owns can walk along
            found = {row["id"]: row for row in db.execute(PERSON_GIFTS.format(marks=tools.marks(ids)), (user["id"], *ids)).fetchall()}
            gifts = [{"id": row["id"], "type": row["gift_type"], "model": row["model"], "backdrop": row["backdrop"], "symbol": row["symbol"],
                      "level": row["level"], "number": row["number"]} for row in (found[item] for item in ids if item in found)]
        title = db.execute("SELECT name, finish FROM usernames WHERE name = ? AND owner_id = ? AND finish IS NOT NULL", (user["username"].lower(), user["id"])).fetchone()
        person = {**tools.user_payload(user), "pets": gifts, "title": {"name": title["name"], "model": title["finish"]} if title else None}
        others = city.enter(person, request.sid, at)
        if others is None:
            return {"ok": True, "people": [], "full": True}
        emit("city_joined", {"person": {**person, "at": at}}, to="city", include_self=False)
        join_room("city")
        return {"ok": True, "people": others}

    @socketio.on("city_move")
    def city_move(data):
        at = spot(data.get("at") if isinstance(data, dict) else None)
        item = at and city.pace(me(), request.sid, "moved", 0.09)
        if item:
            item["at"] = at
            emit("city_moved", {"id": item["person"]["id"], "at": at}, to="city", include_self=False)

    @socketio.on("city_act")
    def city_act(data):
        data = data if isinstance(data, dict) else {}
        if data.get("act") == "fireworks":
            item, sticker = city.pace(me(), request.sid, "fired", 4), None
        else:
            sticker = data.get("sticker")
            item = city.pace(me(), request.sid, "acted", 0.7) if isinstance(sticker, str) and STICKER_PATTERN.fullmatch(sticker) else None
        if item:
            emit("city_acted", {"id": item["person"]["id"], "act": "emote" if sticker else "fireworks", "sticker": sticker}, to="city", include_self=False)

    @socketio.on("city_leave")
    def city_leave(_data=None):
        leave()

    return leave
