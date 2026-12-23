"""Boo wallet and gift routes: shop, upgrades, levels, cauldron and upgrader.

Every action that spends something runs inside one database transaction that first locks the player's
wallet row, so two requests can never spend the same Boo or the same gift. Each request carries a key:
repeating it after a lost connection returns the saved result instead of rolling again.
"""
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps
from types import SimpleNamespace

from flask import current_app, g, jsonify

import gifts as rules
import market
from errors import Problem, failure

GIFT_QUERY = """SELECT i.id, i.owner_id, i.sender_id, i.gift_type, i.price, i.note, i.anonymous, i.prepaid, i.origin, i.number,
    i.model, i.backdrop, i.symbol, i.level, i.hidden, i.pinned, i.status, i.lot, i.created_at,
    s.username AS sender_username, s.display_name AS sender_name, o.username AS owner_username, o.display_name AS owner_name
    FROM gift_items i JOIN users o ON o.id = i.owner_id LEFT JOIN users s ON s.id = i.sender_id"""
KEY_PATTERN = re.compile(r"[A-Za-z0-9_-]{16,64}")
CLIENT_SEED_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,64}")
PINNED_LIMIT = 6
NOTE_LIMIT = 255
WELCOME = {
    "en": ("Hi, {name}! Welcome to Boogram 👻\n\nFind friends by username, chat, send photos, voice messages and stickers.",
           "And here is a gift to get you started. Tap it and upgrade it for free: every upgraded gift has its own model, backdrop, symbol and number."),
    "ru": ("Привет, {name}! Это Boogram 👻\n\nИщите друзей по юзернейму, переписывайтесь, отправляйте фото, голосовые и стикеры.",
           "А это подарок на старт. Нажмите на него и улучшите бесплатно: у каждого улучшенного подарка своя модель, фон, узор и номер."),
    "uk": ("Привіт, {name}! Це Boogram 👻\n\nШукайте друзів за юзернеймом, листуйтеся, надсилайте фото, голосові та стікери.",
           "А це подарунок на старт. Торкніться його й покращте безкоштовно: у кожного покращеного подарунка своя модель, фон, візерунок і номер."),
}


def gift_payload(row, viewer_id):
    """A gift as the viewer may see it. Prices for actions are only sent to the owner."""
    mine = row["owner_id"] == viewer_id
    active = row["status"] == "active"
    gift = {
        "id": row["id"], "type": row["gift_type"], "price": row["price"], "note": row["note"],
        "number": row["number"], "model": row["model"], "backdrop": row["backdrop"], "symbol": row["symbol"],
        "level": row["level"], "origin": row["origin"], "status": row["status"], "time": row["created_at"],
        "hidden": bool(row["hidden"]), "pinned": bool(row["pinned"]), "prepaid": bool(row["prepaid"]), "lot": row["lot"],
        "value": rules.gift_value(row), "mine": mine, "anonymous": bool(row["anonymous"]),
        "sender": {"username": row["sender_username"], "name": row["sender_name"]}
        if row["sender_id"] and not row["anonymous"] else None,
        "owner": {"username": row["owner_username"], "name": row["owner_name"]},
    }
    if mine and active:
        gift["sell"] = rules.sell_price(row)
        if row["model"]:
            gift["costs"] = {
                "backdrop": rules.reroll_cost(row, "backdrop"), "symbol": rules.reroll_cost(row, "symbol"),
                "level": rules.level_cost(row) if row["level"] < rules.MAX_LEVEL else None,
            }
    return gift


def register_gift_routes(app, tools):
    socketio, get_db, require_login = tools.socketio, tools.get_db, tools.require_login
    json_payload, now_iso, marks = tools.json_payload, tools.now_iso, tools.marks

    def load_gifts(db, where, parameters, viewer_id):
        return [gift_payload(row, viewer_id) for row in db.execute(f"{GIFT_QUERY} WHERE {where}", parameters).fetchall()]

    def current_seed(db, user_id):
        db.execute("INSERT INTO fair_seeds (user_id, seed) VALUES (?, ?) ON CONFLICT DO NOTHING", (user_id, rules.new_seed()))
        return db.execute("SELECT seed FROM fair_seeds WHERE user_id = ?", (user_id,)).fetchone()["seed"]

    class Operation:
        """One paid or random action of the signed-in player, inside one transaction.

        Without a player (user_id is None) it is the market itself closing an auction.
        """

        def __init__(self, db, user_id, data):
            self.db, self.user_id, self.data = db, user_id, data
            self.after, self.people, self.touched = [], {user_id} - {None}, []
            self.proof = None

        def pay(self, amount, reason, note=""):
            paid = self.db.execute(
                "UPDATE wallets SET balance = balance - ? WHERE user_id = ? AND balance >= ? RETURNING balance",
                (amount, self.user_id, amount),
            ).fetchone()
            if not paid:
                raise Problem("not_enough")
            tools.add_ledger(self.db, self.user_id, -amount, reason, note)

        def earn(self, amount, reason, note=""):
            self.db.execute("UPDATE wallets SET balance = balance + ? WHERE user_id = ?", (amount, self.user_id))
            tools.add_ledger(self.db, self.user_id, amount, reason, note)

        def credit(self, user_id, amount, reason, note=""):
            """Give Boo to someone else. Only for shared actions: they never wait for each other's wallets."""
            self.db.execute(
                """INSERT INTO wallets (user_id, balance) VALUES (?, ?)
                   ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + excluded.balance""", (user_id, amount),
            )
            tools.add_ledger(self.db, user_id, amount, reason, note)
            self.people.add(user_id)

        def record(self, kind, asset, event, from_id, to_id, price=None):
            """Add a line to the history of an item."""
            last = self.db.execute("SELECT hash FROM deeds WHERE kind = ? AND asset = ? ORDER BY id DESC LIMIT 1", (kind, asset)).fetchone()
            line = (kind, asset, event, from_id, to_id, price, now_iso())
            self.db.execute(
                "INSERT INTO deeds (kind, asset, event, from_id, to_id, price, created_at, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (*line, market.deed_hash(last["hash"] if last else "", *line)),
            )

        def own(self, gift_id, unique=None, listed=False):
            row = self.db.execute(f"{GIFT_QUERY} WHERE i.id = ? AND i.owner_id = ? AND i.status = 'active'", (gift_id, self.user_id)).fetchone()
            if row is None:
                raise Problem("gift_gone", 404)
            if row["lot"] and not listed:
                raise Problem("on_sale", 409)
            if unique is True and not row["model"]:
                raise Problem("gift_regular")
            if unique is False and row["model"]:
                raise Problem("gift_unique")
            return row

        def own_many(self, ids, low, high, unique=None):
            if not isinstance(ids, list) or not low <= len(ids) <= high or not all(isinstance(item, str) for item in ids) or len(set(ids)) != len(ids):
                raise Problem("gift_count")
            return [self.own(gift_id, unique) for gift_id in ids]

        def change(self, gift_id, **values):
            if gift_id not in self.touched:
                self.touched.append(gift_id)
            values["changed_at"] = now_iso()
            columns = ", ".join(f"{column} = ?" for column in values)
            self.db.execute(f"UPDATE gift_items SET {columns} WHERE id = ?", (*values.values(), gift_id))

        def spend_gifts(self, rows, status):
            for row in rows:
                self.change(row["id"], status=status, hidden=0, pinned=0)

        def create(self, gift_type, **values):
            gift_id = str(uuid.uuid4())
            row = {
                "id": gift_id, "owner_id": self.user_id, "gift_type": gift_type, "price": rules.GIFTS[gift_type]["price"],
                "created_at": now_iso(), "changed_at": now_iso(), **values,
            }
            self.db.execute(
                f"INSERT INTO gift_items ({', '.join(row)}) VALUES ({marks(row)})", tuple(row.values())
            )
            return gift_id

        def left(self, gift_type):
            """How many copies of a limited gift remain; None when there is no limit."""
            supply = rules.GIFTS[gift_type]["supply"]
            if not supply:
                return None
            row = self.db.execute("SELECT sold FROM gift_counters WHERE gift_type = ?", (gift_type,)).fetchone()
            return max(0, supply - (row["sold"] if row else 0))

        def count(self, gift_type, column):
            """Take the next number of a counter: 'sold' copies or 'minted' collectibles."""
            self.db.execute("INSERT INTO gift_counters (gift_type) VALUES (?) ON CONFLICT DO NOTHING", (gift_type,))
            value = self.db.execute(
                f"UPDATE gift_counters SET {column} = {column} + 1 WHERE gift_type = ? RETURNING {column} AS value", (gift_type,)
            ).fetchone()["value"]
            supply = rules.GIFTS[gift_type]["supply"]
            if column == "sold" and supply:
                if value > supply:
                    raise Problem("sold_out")
                self.after.append(lambda: socketio.emit("gift_sold", {"type": gift_type, "sold": value}))
            return value

        def roller(self):
            """Use up the seed whose hash the player has already seen and prepare the next one."""
            client_seed = self.data.get("client_seed")
            if not isinstance(client_seed, str) or not CLIENT_SEED_PATTERN.fullmatch(client_seed):
                raise Problem("bad_request")
            seed = current_seed(self.db, self.user_id)
            if self.data.get("seed_hash") != rules.seed_hash(seed):
                raise Problem("odds_changed", 409)
            self.db.execute("UPDATE fair_seeds SET seed = ? WHERE user_id = ?", (rules.new_seed(), self.user_id))
            self.proof = {"server_seed": seed, "seed_hash": rules.seed_hash(seed), "client_seed": client_seed}
            return rules.Roller(seed, client_seed)

        def feed(self, kind, gift, chance):
            values = (self.user_id, kind, gift["type"], gift["model"], gift["backdrop"], gift["symbol"], int(chance * 10000), gift["value"], now_iso())
            self.db.execute(
                """INSERT INTO gift_feed (user_id, kind, gift_type, model, backdrop, symbol, chance, value, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""", values,
            )
            self.after.append(lambda: socketio.emit("gift_feed", feed_payload(dict(zip(
                ("kind", "gift_type", "model", "backdrop", "symbol", "chance", "value", "created_at"), values[1:]
            ), username=g.user["username"], display_name=g.user["display_name"]))))

        def show(self, gift_id):
            return load_gifts(self.db, "i.id = ?", (gift_id,), self.user_id)[0]

        def post(self, sender_id, recipient_id, kind, meta, text=""):
            """Put a card (a gift, a username, Boo, a note from the market) into the chat of two people."""
            conversation = tools.open_conversation(self.db, sender_id, recipient_id)
            message_id = tools.insert_message(self.db, conversation["id"], sender_id, text, kind, None, meta)
            self.after.append(lambda: tools.push_message(self.db, conversation, message_id, "new_message"))
            return conversation["id"]

        def send_in_chat(self, recipient_id, gift_id, action):
            self.people.add(recipient_id)
            return self.post(self.user_id, recipient_id, "gift", {"gift": gift_id, "action": action})

    def feed_payload(row):
        return {
            "kind": row["kind"], "type": row["gift_type"], "model": row["model"], "backdrop": row["backdrop"], "symbol": row["symbol"],
            "chance": row["chance"] / 10000, "value": row["value"], "time": row["created_at"],
            "username": row["username"], "name": row["display_name"],
        }

    def redraw_cards(op):
        """The owner and the giver may have a chat open that shows this gift: send them its new look."""
        for gift_id in op.touched:
            row = op.db.execute(f"{GIFT_QUERY} WHERE i.id = ?", (gift_id,)).fetchone()
            for viewer in {op.user_id, row["owner_id"], row["sender_id"]} - {None}:
                socketio.emit("gift_updated", {"gift": gift_payload(row, viewer)}, to=f"user:{viewer}")

    def publish(op, key=""):
        """After the commit: tell the people involved what changed."""
        for step in op.after:
            step()
        for person in op.people:
            socketio.emit("gifts_changed", {"key": key}, to=f"user:{person}")
        redraw_cards(op)

    def operation(kind, shared=False):
        """A shared action touches the wallets or things of two people. All shared actions queue behind one row,
        so two of them can never lock each other out or sell the same thing twice."""
        def decorate(action):
            @wraps(action)
            def wrapped(*args, **kwargs):
                data = json_payload()
                key = data.get("key")
                if not isinstance(key, str) or not KEY_PATTERN.fullmatch(key):
                    return failure("bad_request")
                db, user_id = get_db(), g.user["id"]
                if shared:
                    db.execute("UPDATE market_state SET id = id WHERE id = 1")
                # Touching the wallet first makes every action of one player wait for the previous one.
                if not db.execute("UPDATE wallets SET balance = balance WHERE user_id = ? RETURNING balance", (user_id,)).fetchone():
                    raise Problem("bad_request")
                done = db.execute("SELECT user_id, kind, result FROM gift_ops WHERE id = ?", (key,)).fetchone()
                if done:
                    db.rollback()
                    if done["user_id"] != user_id or done["kind"] != kind:
                        return failure("key_used", 409)
                    return jsonify({**json.loads(done["result"]), "repeated": True, **wallet(db, user_id)})
                op = Operation(db, user_id, data)
                result = action(op, *args, **kwargs)
                if op.proof:
                    result["proof"] = op.proof
                db.execute(
                    "INSERT INTO gift_ops (id, user_id, kind, result, created_at) VALUES (?, ?, ?, ?, ?)",
                    (key, user_id, kind, json.dumps(result, ensure_ascii=False), now_iso()),
                )
                answer = {**result, **wallet(db, user_id)}
                db.commit()
                publish(op, key)
                return jsonify(answer)

            return wrapped

        return decorate

    def wallet(db, user_id):
        row = db.execute("SELECT balance FROM wallets WHERE user_id = ?", (user_id,)).fetchone()
        return {"balance": row["balance"] if row else 0, "seed_hash": rules.seed_hash(current_seed(db, user_id))}

    def daily_state(db, user_id):
        amounts = current_app.config["BOO_DAILY"]
        now = datetime.now(timezone.utc)
        row = db.execute("SELECT last_day, streak FROM daily_bonus WHERE user_id = ?", (user_id,)).fetchone()
        today, yesterday = now.date().isoformat(), (now.date() - timedelta(days=1)).isoformat()
        taken = bool(row and row["last_day"] == today)
        streak = row["streak"] if row and row["last_day"] in (today, yesterday) else 0
        upcoming = streak if taken else streak + 1
        midnight = datetime(now.year, now.month, now.day, tzinfo=timezone.utc) + timedelta(days=1)
        return {
            "available": not taken, "streak": streak, "amounts": amounts,
            "amount": amounts[min(max(upcoming, 1), len(amounts)) - 1], "next_at": midnight.isoformat(timespec="seconds"),
        }

    def gift_state(db, user_id):
        feed = db.execute(
            """SELECT f.kind, f.gift_type, f.model, f.backdrop, f.symbol, f.chance, f.value, f.created_at, u.username, u.display_name
               FROM gift_feed f JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 15"""
        ).fetchall()
        state = {
            **wallet(db, user_id),
            "daily": daily_state(db, user_id),
            "items": load_gifts(db, "i.owner_id = ? AND i.status = 'active' ORDER BY i.pinned DESC, i.created_at DESC, i.id LIMIT 500", (user_id,), user_id),
            "sold": {row["gift_type"]: row["sold"] for row in db.execute("SELECT gift_type, sold FROM gift_counters").fetchall()},
            "feed": [feed_payload(row) for row in feed],
            **tools.belongings(db, user_id),
        }
        db.commit()  # the first visit may have stored a seed
        return state

    def onboard(db, user, language):
        """First visit: starting Boo, a hello from Boogram and a gift whose upgrade is already paid."""
        welcome = current_app.config["BOO_WELCOME"]
        created = db.execute(
            "INSERT INTO wallets (user_id, balance) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING user_id", (user["id"], welcome)
        ).fetchone()
        if created:
            tools.add_ledger(db, user["id"], welcome, "welcome")
            host = tools.system_ids()["_boogram"]
            conversation = tools.open_conversation(db, user["id"], host)
            hello, about = WELCOME.get(language[:2], WELCOME["en"])
            gift_id = Operation(db, user["id"], {}).create("boo", sender_id=host, prepaid=1, origin="welcome")
            tools.insert_message(db, conversation["id"], host, hello.format(name=user["display_name"]))
            tools.insert_message(db, conversation["id"], host, "", "gift", None, {"gift": gift_id, "action": "sent"})
            tools.insert_message(db, conversation["id"], host, about)
            db.commit()
        return gift_state(db, user["id"])

    # ------------------------------------------------------------ reading

    @app.get("/api/gifts")
    @require_login
    def my_gifts():
        return jsonify(gift_state(get_db(), g.user["id"]))

    @app.get("/api/gifts/<gift_id>")
    @require_login
    def show_gift(gift_id):
        found = load_gifts(get_db(), "i.id = ?", (gift_id,), g.user["id"])
        if not found or (found[0]["hidden"] and not found[0]["mine"]):
            return failure("gift_gone", 404)
        return jsonify(gift=found[0])

    @app.get("/api/users/<username>/gifts")
    @require_login
    def person_gifts(username):
        person = tools.find_user(username)
        if person is None:
            return failure("not_found", 404)
        hidden = "" if person["id"] == g.user["id"] else " AND i.hidden = 0"
        return jsonify(gifts=load_gifts(
            get_db(), f"i.owner_id = ? AND i.status = 'active'{hidden} ORDER BY i.pinned DESC, i.created_at DESC, i.id LIMIT 300",
            (person["id"],), g.user["id"],
        ))

    @app.get("/api/gifts/history")
    @require_login
    def gift_history():
        rows = get_db().execute(
            """SELECT kind, result, created_at FROM gift_ops
               WHERE user_id = ? AND kind IN ('mint', 'level', 'reroll', 'craft', 'upgrader') ORDER BY created_at DESC, id LIMIT 30""",
            (g.user["id"],),
        ).fetchall()
        return jsonify(history=[{"kind": row["kind"], "time": row["created_at"], **json.loads(row["result"])} for row in rows])

    @app.post("/api/gifts/craft/odds")
    @require_login
    def craft_odds():
        items = Operation(get_db(), g.user["id"], {}).own_many(json_payload().get("ids"), rules.CRAFT_MIN, rules.CRAFT_MAX, True)
        return jsonify(craft_summary(items))

    def craft_summary(items):
        outcomes = rules.craft_outcomes(items)
        tiers = {}
        for outcome in outcomes:
            tiers[outcome["tier"]] = tiers.get(outcome["tier"], 0) + outcome["chance"]
        total = sum(rules.gift_value(item) for item in items)
        average = sum(outcome["chance"] * outcome["value"] for outcome in outcomes)
        return {"stake": total, "average": int(average), "tiers": tiers, "wasteful": average < 0.85 * total}

    # ------------------------------------------------------------ actions

    @app.post("/api/gifts/daily")
    @require_login
    @operation("daily")
    def daily_bonus(op):
        state = daily_state(op.db, op.user_id)
        if not state["available"]:
            raise Problem("bonus_taken", 409)
        op.db.execute(
            """INSERT INTO daily_bonus (user_id, last_day, streak) VALUES (?, ?, ?)
               ON CONFLICT (user_id) DO UPDATE SET last_day = excluded.last_day, streak = excluded.streak""",
            (op.user_id, datetime.now(timezone.utc).date().isoformat(), state["streak"] + 1),
        )
        op.earn(state["amount"], "daily")
        return {"amount": state["amount"], "daily": daily_state(op.db, op.user_id)}

    @app.post("/api/gifts/buy")
    @require_login
    @operation("buy")
    def buy_gift(op):
        gift_type, recipient = op.data.get("type"), None
        if gift_type not in rules.GIFTS:
            raise Problem("bad_request")
        note = str(op.data.get("note") or "").strip()[:NOTE_LIMIT]
        if op.data.get("to"):
            recipient = tools.find_user(op.data["to"])
            if recipient is None:
                raise Problem("user_not_found", 404)
            if recipient["id"] == op.user_id:
                recipient = None
        prepaid = bool(recipient and op.data.get("prepay") is True)
        op.pay(rules.GIFTS[gift_type]["price"] + (rules.mint_cost(gift_type) if prepaid else 0), "gift", gift_type)
        op.count(gift_type, "sold")
        gift_id = op.create(
            gift_type, owner_id=recipient["id"] if recipient else op.user_id, sender_id=op.user_id if recipient else None,
            note=note if recipient else "", anonymous=int(bool(recipient and op.data.get("anonymous") is True)), prepaid=int(prepaid),
        )
        chat = op.send_in_chat(recipient["id"], gift_id, "sent") if recipient else None
        return {"gift": op.show(gift_id), "conversation_id": chat}

    @app.post("/api/gifts/<gift_id>/mint")
    @require_login
    @operation("mint")
    def mint_gift(op, gift_id):
        """Turn a regular gift into a one of a kind collectible."""
        gift = op.own(gift_id, unique=False)
        gift_type = gift["gift_type"]
        cost = 0 if gift["prepaid"] else rules.mint_cost(gift_type)
        if cost:
            op.pay(cost, "mint", gift_type)
        roller = op.roller()
        model, backdrop, symbol = roller.model(gift_type), roller.backdrop(), roller.symbol()
        changes = {"model": model, "backdrop": backdrop, "symbol": symbol, "number": op.count(gift_type, "minted"), "prepaid": 0}
        if op.data.get("keep_sender") is False:
            changes.update(sender_id=None, note="", anonymous=0)
        op.change(gift_id, **changes)
        op.record("gift", gift_id, "mint", None, op.user_id)
        result = op.show(gift_id)
        if rules.GIFTS[gift_type]["models"][model]["tier"] in ("epic", "legendary"):
            op.feed("mint", result, rules.GIFTS[gift_type]["models"][model]["weight"] / 1000)
        return {"gift": result, "cost": cost}

    @app.post("/api/gifts/<gift_id>/level")
    @require_login
    @operation("level")
    def level_gift(op, gift_id):
        gift = op.own(gift_id, unique=True)
        level = gift["level"]
        if level >= rules.MAX_LEVEL:
            raise Problem("gift_max")
        cost, chance = rules.level_cost(gift), rules.LEVEL_CHANCE[level]
        if op.data.get("cost") != cost:
            raise Problem("odds_changed", 409)
        op.pay(cost, "level", gift["gift_type"])
        roll = op.roller().next()
        success = roll < chance
        reached = level + 1 if success else rules.level_after_failure(level)
        op.change(gift_id, level=reached)
        result = op.show(gift_id)
        if success and reached >= 8:
            op.feed("level", result, chance)
        return {"gift": result, "success": success, "roll": roll, "chance": chance, "from": level, "to": reached, "cost": cost}

    @app.post("/api/gifts/<gift_id>/reroll")
    @require_login
    @operation("reroll")
    def reroll_gift(op, gift_id):
        """Replace the backdrop or the symbol with another random one."""
        gift, part = op.own(gift_id, unique=True), op.data.get("part")
        if part not in ("backdrop", "symbol"):
            raise Problem("bad_request")
        op.pay(rules.reroll_cost(gift, part), "reroll", gift["gift_type"])
        pool = rules.BACKDROPS if part == "backdrop" else rules.SYMBOLS
        picked = op.roller().pick([(name, info["weight"]) for name, info in pool.items() if name != gift[part]])
        op.change(gift_id, **{part: picked})
        return {"gift": op.show(gift_id), "part": part, "before": gift[part]}

    @app.post("/api/gifts/<gift_id>/sell")
    @require_login
    @operation("sell")
    def sell_gift(op, gift_id):
        gift = op.own(gift_id)
        price = rules.sell_price(gift)
        if op.data.get("price") != price:
            raise Problem("odds_changed", 409)
        op.spend_gifts([gift], "sold")
        op.earn(price, "sell", gift["gift_type"])
        return {"sold": gift_id, "price": price}

    @app.post("/api/gifts/<gift_id>/transfer")
    @require_login
    @operation("transfer")
    def transfer_gift(op, gift_id):
        op.own(gift_id, unique=True)
        recipient = tools.find_user(op.data.get("to"))
        if recipient is None or recipient["id"] == op.user_id:
            raise Problem("user_not_found", 404)
        op.change(gift_id, owner_id=recipient["id"], sender_id=op.user_id, note="", anonymous=0, hidden=0, pinned=0)
        op.record("gift", gift_id, "transfer", op.user_id, recipient["id"])
        return {"transferred": gift_id, "conversation_id": op.send_in_chat(recipient["id"], gift_id, "transfer")}

    @app.post("/api/gifts/craft")
    @require_login
    @operation("craft")
    def craft_gift(op):
        """Melt 2 to 4 collectibles into one. Backdrop and symbol come from the ingredients."""
        items = op.own_many(op.data.get("ids"), rules.CRAFT_MIN, rules.CRAFT_MAX, True)
        if op.data.get("stake") != sum(rules.gift_value(item) for item in items):
            raise Problem("odds_changed", 409)
        roller, outcomes = op.roller(), rules.craft_outcomes(items)
        picked = roller.pick([(outcome, outcome["chance"]) for outcome in outcomes])
        backdrop = items[int(roller.next() * len(items))]["backdrop"]
        symbol = items[int(roller.next() * len(items))]["symbol"]
        number = next(item["number"] for item in items if item["gift_type"] == picked["gift_type"])
        op.spend_gifts(items, "melted")
        gift_id = op.create(picked["gift_type"], model=picked["model"], backdrop=backdrop, symbol=symbol, number=number, origin="craft")
        op.record("gift", gift_id, "craft", None, op.user_id)
        result = op.show(gift_id)
        if picked["tier"] in ("epic", "legendary", "mythic"):
            op.feed("craft", result, picked["chance"])
        return {"gift": result, "tier": picked["tier"], "chance": picked["chance"], "used": [item["id"] for item in items]}

    @app.post("/api/gifts/upgrader")
    @require_login
    @operation("upgrader")
    def play_upgrader(op):
        """Stake gifts (and Boo) for a chance at a more valuable one."""
        items = op.own_many(op.data.get("ids"), 1, rules.UPGRADER_MAX_GIFTS)
        boo, target = op.data.get("boo", 0), op.data.get("target")
        if type(boo) is not int or not 0 <= boo <= rules.UPGRADER_MAX_BOO or not isinstance(target, dict):
            raise Problem("bad_request")
        gift_type, model = target.get("type"), target.get("model")
        if gift_type not in rules.GIFTS or (model is not None and not rules.can_be_target(gift_type, model)):
            raise Problem("bad_request")
        zones, turn = op.data.get("zones", 1), op.data.get("turn", 0)
        if type(zones) is not int or not 1 <= zones <= rules.UPGRADER_MAX_ZONES or type(turn) is not int or not 0 <= turn < rules.TURN_STEPS:
            raise Problem("bad_request")
        stake = sum(rules.gift_value(item) for item in items) + boo
        value = rules.upgrader_target_value(gift_type, model)
        chance = rules.upgrader_chance(stake, value)
        if chance > rules.UPGRADER_MAX_CHANCE:
            raise Problem("target_cheap")
        if chance < rules.UPGRADER_MIN_CHANCE:
            raise Problem("target_far")
        if op.data.get("chance") != chance:
            raise Problem("odds_changed", 409)
        if op.left(gift_type) == 0:
            raise Problem("sold_out")
        if boo:
            op.pay(boo, "upgrader", gift_type)
        op.spend_gifts(items, "burned")
        roller = op.roller()
        roll = roller.next()
        result = {"win": rules.lands_in_zone(roll, chance, zones, turn), "roll": roll, "chance": chance, "zones": zones, "turn": turn, "stake": stake, "value": value,
                  "target": {"type": gift_type, "model": model}, "used": [item["id"] for item in items], "boo": boo, "gift": None}
        if result["win"]:
            op.count(gift_type, "sold")
            extra = {}
            if model:
                extra = {"model": model, "backdrop": roller.backdrop(), "symbol": roller.symbol(), "number": op.count(gift_type, "minted")}
            result["gift"] = op.show(op.create(gift_type, origin="upgrader", **extra))
            if model:
                op.record("gift", result["gift"]["id"], "upgrader", None, op.user_id)
                op.feed("upgrader", result["gift"], chance)
        return result

    @app.post("/api/gifts/<gift_id>/settings")
    @require_login
    def gift_settings(gift_id):
        """Hide from the profile, pin on top of it, or wear next to the name."""
        db, data = get_db(), json_payload()
        op = Operation(db, g.user["id"], data)
        gift = op.own(gift_id, listed=True)
        if isinstance(data.get("hidden"), bool):
            op.change(gift_id, hidden=int(data["hidden"]), **({"pinned": 0} if data["hidden"] else {}))
        if isinstance(data.get("pinned"), bool):
            if data["pinned"]:
                total = db.execute(
                    "SELECT COUNT(*) AS total FROM gift_items WHERE owner_id = ? AND status = 'active' AND pinned = 1 AND id <> ?",
                    (op.user_id, gift_id),
                ).fetchone()["total"]
                if total >= PINNED_LIMIT:
                    raise Problem("gift_count")
            op.change(gift_id, pinned=int(data["pinned"]), **({"hidden": 0} if data["pinned"] else {}))
        if isinstance(data.get("worn"), bool):
            if data["worn"] and not gift["model"]:
                raise Problem("gift_regular")
            db.execute("UPDATE users SET worn_gift = ? WHERE id = ?", (gift_id if data["worn"] else None, op.user_id))
        db.commit()
        if "worn" in data:
            tools.announce_person(op.user_id)
        return jsonify(gift=op.show(gift_id))

    return SimpleNamespace(onboard=onboard, Operation=Operation, operation=operation, publish=publish, current_seed=current_seed)
