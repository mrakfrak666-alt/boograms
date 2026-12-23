"""Usernames, sending Boo, and Boogment: the place where people sell collectible gifts and usernames.

Rules and prices are in market.py. Actions use the same machinery as gifts (gift_api.Operation): one
transaction, and a request key that makes a repeated request harmless. Deals between two people also
queue behind one shared row, so a thing cannot be sold twice and two deals cannot block each other.

Boo offered in a bid leaves the wallet at once and comes back when someone offers more.
"""
import random
import threading
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import current_app, g, jsonify, request

import gifts as gift_rules
import market as rules
from errors import Problem, failure
from gift_api import GIFT_QUERY, gift_payload

NAME_QUERY = """SELECT n.name, n.owner_id, n.shown, n.number, n.finish, n.backdrop, n.symbol, n.lot, n.minted_at, n.created_at,
    u.username AS owner_username, u.display_name AS owner_name FROM usernames n LEFT JOIN users u ON u.id = n.owner_id"""
LOT_QUERY = """SELECT l.*, s.username AS seller_username, s.display_name AS seller_name, b.username AS bidder_username, b.display_name AS bidder_name
    FROM market_lots l LEFT JOIN users s ON s.id = l.seller_id LEFT JOIN users b ON b.id = l.bidder_id"""
KINDS = ("name", "gift")
PAGE = 30
NOTE_LIMIT = 120
SORTS = {
    "ending": "CASE WHEN l.ends_at IS NULL THEN 1 ELSE 0 END, l.ends_at, l.id",
    "cheap": "COALESCE(l.bid, l.price), l.id",
    "expensive": "COALESCE(l.bid, l.price) DESC, l.id",
    "new": "l.opened_at DESC, l.id",
}


def person(username, name):
    return {"username": username, "name": name} if username else None


def name_payload(row, viewer_id):
    """A username in the same shape as a gift, so both are drawn, priced and sold the same way."""
    mine = viewer_id is not None and row["owner_id"] == viewer_id
    unique = row["number"] is not None or row["finish"] is not None
    return {
        "type": "name", "name": row["name"], "number": row["number"], "model": row["finish"], "backdrop": row["backdrop"], "symbol": row["symbol"],
        "level": 0, "shown": bool(row["shown"]), "lot": row["lot"], "time": row["minted_at"] or row["created_at"], "mine": mine,
        "main": (row["owner_username"] or "").lower() == row["name"], "price": rules.name_price(row["name"]),
        "value": rules.name_value(row) if unique else 0,
        "owner": person(row["owner_username"], row["owner_name"]) if row["shown"] or mine else None,
    }


def snapshot(kind, row):
    """What a card in a chat needs to draw the thing, even if it changes later."""
    if kind == "name":
        return {"type": "name", "name": row["name"], "model": row["finish"], "backdrop": row["backdrop"], "symbol": row["symbol"], "number": row["number"]}
    return {"type": row["gift_type"], "id": row["id"], "model": row["model"], "backdrop": row["backdrop"], "symbol": row["symbol"],
            "number": row["number"], "level": row["level"]}


def label(kind, row):
    """How the thing is called in the history of the wallet."""
    return f"@{row['name']}" if kind == "name" else row["gift_type"]


def later(hours=0, seconds=0):
    return (datetime.now(timezone.utc) + timedelta(hours=hours, seconds=seconds)).isoformat(timespec="seconds")


class Alarm:
    """Closes auctions on time even when nobody is looking. It sleeps until the next one ends, so an idle database stays idle."""

    def __init__(self, ring):
        self.ring, self.timer, self.at, self.lock = ring, None, None, threading.Lock()

    def set(self, moment):
        with self.lock:
            if not moment or (self.at and self.at <= moment and self.timer and self.timer.is_alive()):
                return
            if self.timer:
                self.timer.cancel()
            wait = (datetime.fromisoformat(moment) - datetime.now(timezone.utc)).total_seconds() + 1
            self.at, self.timer = moment, threading.Timer(max(1, wait), self.wake)
            self.timer.daemon = True
            self.timer.start()

    def wake(self):
        with self.lock:
            self.at = self.timer = None
        self.ring()


def register_market_routes(app, tools, deals):
    socketio, get_db, require_login = tools.socketio, tools.get_db, tools.require_login
    json_payload, now_iso, marks = tools.json_payload, tools.now_iso, tools.marks
    Operation, operation, publish = deals.Operation, deals.operation, deals.publish

    # ------------------------------------------------------------ looking things up

    def find_asset(db, kind, asset):
        if kind == "name":
            return db.execute(f"{NAME_QUERY} WHERE n.name = ?", (asset,)).fetchone()
        return db.execute(f"{GIFT_QUERY} WHERE i.id = ? AND i.status = 'active'", (asset,)).fetchone()

    def payload(kind, row, viewer_id):
        return name_payload(row, viewer_id) if kind == "name" else gift_payload(row, viewer_id)

    def names_of(db, user_id, viewer_id):
        hidden = "" if user_id == viewer_id else " AND n.shown = 1"
        rows = db.execute(
            f"{NAME_QUERY} WHERE n.owner_id = ?{hidden} ORDER BY CASE WHEN n.name = lower(u.username) THEN 0 ELSE 1 END, n.shown DESC, n.number, n.name", (user_id,)
        ).fetchall()
        return [name_payload(row, viewer_id) for row in rows]

    def held_boo(db, user_id):
        """Boo waiting in bids and offers."""
        bids = db.execute("SELECT COALESCE(SUM(bid), 0) AS total FROM market_lots WHERE status = 'open' AND bidder_id = ?", (user_id,)).fetchone()
        offers = db.execute("SELECT COALESCE(SUM(amount), 0) AS total FROM market_offers WHERE status = 'open' AND user_id = ?", (user_id,)).fetchone()
        return int(bids["total"]) + int(offers["total"])

    def belongings(db, user_id):
        return {"names": names_of(db, user_id, user_id), "held": held_boo(db, user_id)}

    def lot_card(lot):
        """The part of a lot that is the same for everyone who looks at it."""
        return {
            "id": lot["id"], "kind": lot["kind"], "asset": lot["asset"], "mode": lot["mode"], "price": lot["price"], "buy_now": lot["buy_now"],
            "bid": lot["bid"], "bids": lot["bids"], "status": lot["status"], "opened_at": lot["opened_at"], "ends_at": lot["ends_at"], "closed_at": lot["closed_at"],
            "next": rules.next_bid(lot) if lot["mode"] == "auction" and lot["status"] == "open" else None,
            "seller_id": lot["seller_id"], "bidder_id": lot["bidder_id"],
            "seller": person(lot["seller_username"], lot["seller_name"]), "bidder": person(lot["bidder_username"], lot["bidder_name"]),
        }

    def load_lots(db, where, parameters, viewer_id, order="l.opened_at DESC", limit=PAGE, offset=0):
        lots = db.execute(f"{LOT_QUERY} WHERE {where} ORDER BY {order} LIMIT {int(limit)} OFFSET {int(offset)}", parameters).fetchall()
        things = {}
        for kind, query, column in (("name", NAME_QUERY, "n.name"), ("gift", GIFT_QUERY, "i.id")):
            ids = [lot["asset"] for lot in lots if lot["kind"] == kind]
            if ids:
                for row in db.execute(f"{query} WHERE {column} IN ({marks(ids)})", ids).fetchall():
                    things[kind, row["name"] if kind == "name" else row["id"]] = payload(kind, row, viewer_id)
        return [{**lot_card(lot), "item": things[lot["kind"], lot["asset"]]} for lot in lots if (lot["kind"], lot["asset"]) in things]

    def open_lot(db, lot_id):
        lot = db.execute("SELECT * FROM market_lots WHERE id = ?", (lot_id if isinstance(lot_id, str) else "",)).fetchone()
        if lot is None or lot["status"] != "open" or (lot["ends_at"] and lot["ends_at"] <= now_iso()):
            raise Problem("lot_closed", 409)
        return lot

    # ------------------------------------------------------------ steps every deal is made of

    def shout(op, lot_id):
        """Show the new state of a lot to everyone who has Boogment open."""
        def step():
            lots = load_lots(op.db, "l.id = ?", (lot_id,), None)
            if lots:
                socketio.emit("market_lot", lots[0])
        op.after.append(step)

    def notice(op, user_id, event, item, **more):
        """A card from Boogram in the person's service chat. The app writes the words, in the person's language."""
        op.post(tools.system_ids()["_boogram"], user_id, "market", {"event": event, "item": item, **more})

    def return_offers(op, kind, asset, event="offer_back"):
        """Give the Boo of every open offer for this thing back."""
        for offer in op.db.execute("SELECT * FROM market_offers WHERE kind = ? AND asset = ? AND status = 'open'", (kind, asset)).fetchall():
            return_offer(op, offer, "returned", event)

    def return_offer(op, offer, status, event=None):
        op.db.execute("UPDATE market_offers SET status = ? WHERE id = ?", (status, offer["id"]))
        row = op.db.execute(f"{NAME_QUERY} WHERE n.name = ?" if offer["kind"] == "name" else f"{GIFT_QUERY} WHERE i.id = ?", (offer["asset"],)).fetchone()
        op.credit(offer["user_id"], offer["amount"], "offer_back", label(offer["kind"], row) if row else "")
        if event and row:
            notice(op, offer["user_id"], event, snapshot(offer["kind"], row), price=offer["amount"])

    def deliver(op, kind, row, winner_id, price, event):
        """Hand a sold thing over, pay the seller and write the deal into its history."""
        seller_id, asset = row["owner_id"], row["name"] if kind == "name" else row["id"]
        number = row["number"]
        if kind == "name":
            if number is None:
                number = next_number(op)
            op.db.execute(
                "UPDATE usernames SET owner_id = ?, number = ?, minted_at = COALESCE(minted_at, ?), shown = 1, lot = NULL WHERE name = ?",
                (winner_id, number, now_iso(), asset),
            )
        else:
            op.change(asset, owner_id=winner_id, sender_id=None, note="", anonymous=0, hidden=0, pinned=0, lot=None)
        item = {**snapshot(kind, row), "number": number}
        if seller_id:
            if kind == "gift" and op.db.execute(
                "UPDATE users SET worn_gift = NULL WHERE id = ? AND worn_gift = ? RETURNING id", (seller_id, asset)
            ).fetchone():
                op.after.append(lambda: tools.announce_person(seller_id))
            income = rules.seller_gets(price)
            op.credit(seller_id, income, "lot_sold", label(kind, row))
            buyer = tools.get_user(winner_id)
            notice(op, seller_id, "sold", item, price=price, income=income, person=person(buyer["username"], buyer["display_name"]))
        op.record(kind, asset, event, seller_id, winner_id, price)
        op.people.add(winner_id)
        return_offers(op, kind, asset)
        return item

    def next_number(op):
        return op.db.execute("UPDATE market_state SET names_minted = names_minted + 1 WHERE id = 1 RETURNING names_minted").fetchone()["names_minted"]

    def close_lot(op, lot, status):
        op.db.execute("UPDATE market_lots SET status = ?, closed_at = ? WHERE id = ?", (status, now_iso(), lot["id"]))
        shout(op, lot["id"])

    def unlock(op, kind, asset):
        if kind == "name":
            op.db.execute("UPDATE usernames SET lot = NULL WHERE name = ?", (asset,))
        else:
            op.change(asset, lot=None)

    def finish_auction(op, lot):
        """The hammer falls: the thing goes to the highest bidder, or back to its owner."""
        kind, asset = lot["kind"], lot["asset"]
        row = find_asset(op.db, kind, asset)
        if lot["bidder_id"]:
            item = deliver(op, kind, row, lot["bidder_id"], lot["bid"], "auction")
            close_lot(op, lot, "sold")
            notice(op, lot["bidder_id"], "won", item, price=lot["bid"])
        elif lot["seller_id"]:
            unlock(op, kind, asset)
            close_lot(op, lot, "ended")
            op.people.add(lot["seller_id"])
            notice(op, lot["seller_id"], "unsold", snapshot(kind, row))
        else:  # nobody wanted this name of the house: it is free again
            op.db.execute("DELETE FROM usernames WHERE name = ? AND owner_id IS NULL", (asset,))
            op.db.execute("DELETE FROM market_lots WHERE id = ?", (lot["id"],))

    def auction_name(op, name, look, price, ends_at):
        """Put a name nobody owns under the hammer. Its look is drawn now, so everyone sees what they bid for."""
        lot_id = str(uuid.uuid4())
        if not op.db.execute(
            "INSERT INTO usernames (name, finish, backdrop, symbol, lot, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING name",
            (name, look["finish"], look["backdrop"], look["symbol"], lot_id, now_iso()),
        ).fetchone():
            raise Problem("username_taken", 409)
        op.db.execute(
            "INSERT INTO market_lots (id, kind, asset, mode, price, opened_at, ends_at) VALUES (?, 'name', ?, 'auction', ?, ?, ?)",
            (lot_id, name, price, now_iso(), ends_at),
        )
        shout(op, lot_id)
        return lot_id

    def place_bid(op, lot, amount):
        if lot["mode"] != "auction":
            raise Problem("lot_closed", 409)
        if lot["seller_id"] == op.user_id:
            raise Problem("own_lot")
        if lot["bidder_id"] == op.user_id:
            raise Problem("bid_leading")
        if type(amount) is not int or not amount <= rules.MAX_PRICE:
            raise Problem("price_range")
        if amount < rules.next_bid(lot):
            raise Problem("bid_low", 409)
        if lot["buy_now"]:
            amount = min(amount, lot["buy_now"])
        row = find_asset(op.db, lot["kind"], lot["asset"])
        op.pay(amount, "bid", label(lot["kind"], row))
        if lot["bidder_id"]:
            op.credit(lot["bidder_id"], lot["bid"], "bid_back", label(lot["kind"], row))
            notice(op, lot["bidder_id"], "outbid", snapshot(lot["kind"], row), price=amount)
        op.db.execute("INSERT INTO market_bids (lot_id, user_id, amount, created_at) VALUES (?, ?, ?, ?)", (lot["id"], op.user_id, amount, now_iso()))
        op.db.execute(
            "UPDATE market_lots SET bid = ?, bidder_id = ?, bids = bids + 1, ends_at = ? WHERE id = ?",
            (amount, op.user_id, max(lot["ends_at"], later(seconds=rules.LAST_CALL)), lot["id"]),
        )
        shout(op, lot["id"])
        lot = op.db.execute("SELECT * FROM market_lots WHERE id = ?", (lot["id"],)).fetchone()
        if lot["buy_now"] and amount >= lot["buy_now"]:
            finish_auction(op, lot)

    # ------------------------------------------------------------ the clock

    def set_alarm(db):
        if not current_app.testing:
            alarm.set(db.execute("SELECT MIN(ends_at) AS next FROM market_lots WHERE status = 'open'").fetchone()["next"])

    def settle():
        """Close auctions whose time is up, return old offers and keep a few names of the house on sale."""
        db, now = get_db(), now_iso()
        orphans = """kind = 'gift' AND NOT EXISTS (SELECT 1 FROM gift_items i WHERE i.id = market_offers.asset AND i.status = 'active')"""
        waiting = db.execute(
            f"""SELECT (SELECT COUNT(*) FROM market_lots WHERE status = 'open' AND ends_at <= ?) AS ended,
                       (SELECT COUNT(*) FROM market_offers WHERE status = 'open' AND (ends_at <= ? OR ({orphans}))) AS stale,
                       (SELECT COUNT(*) FROM market_lots WHERE status = 'open' AND seller_id IS NULL) AS house""", (now, now),
        ).fetchone()
        wanted = current_app.config["MARKET_HOUSE_LOTS"]
        if not waiting["ended"] and not waiting["stale"] and waiting["house"] >= wanted:
            set_alarm(db)
            return
        db.execute("UPDATE market_state SET id = id WHERE id = 1")
        op, now = Operation(db, None, {}), now_iso()
        for lot in db.execute("SELECT * FROM market_lots WHERE status = 'open' AND ends_at <= ? ORDER BY ends_at, id", (now,)).fetchall():
            finish_auction(op, lot)
        for offer in db.execute(f"SELECT * FROM market_offers WHERE status = 'open' AND (ends_at <= ? OR ({orphans}))", (now,)).fetchall():
            return_offer(op, offer, "expired", "offer_back")
        missing = wanted - db.execute("SELECT COUNT(*) AS total FROM market_lots WHERE status = 'open' AND seller_id IS NULL").fetchone()["total"]
        if missing > 0:
            taken = {row["name"] for row in db.execute("SELECT name FROM usernames").fetchall()}
            free = [name for name in rules.HOUSE_NAMES if name not in taken]
            for name in random.sample(free, min(missing, len(free))):
                auction_name(op, name, rules.house_look(), rules.house_price(name), later(hours=random.choice(rules.HOUSE_HOURS), seconds=random.randrange(3600)))
        set_alarm(db)
        db.commit()
        publish(op)

    def ring():
        try:
            with app.app_context():
                settle()
        except Exception:
            app.logger.exception("Closing auctions failed; the next visit to Boogment tries again")

    alarm = Alarm(ring)

    def market_action(kind):
        """An action on the market: first everything that is overdue, then the action itself."""
        def decorate(action):
            run = operation(kind, shared=True)(action)

            @wraps(action)
            def wrapped(*args, **kwargs):
                settle()
                answer = run(*args, **kwargs)
                set_alarm(get_db())
                return answer

            return wrapped

        return decorate

    # ------------------------------------------------------------ usernames

    def own_name(op, name, collectible=None):
        row = op.db.execute(f"{NAME_QUERY} WHERE n.name = ? AND n.owner_id = ?", (rules.clean_name(name), op.user_id)).fetchone()
        if row is None:
            raise Problem("name_gone", 404)
        if row["lot"]:
            raise Problem("on_sale", 409)
        if collectible is True and row["number"] is None:
            raise Problem("name_plain")
        if collectible is False and row["number"] is not None:
            raise Problem("name_minted")
        return row

    def my_names(db):
        return {"names": names_of(db, g.user["id"], g.user["id"]), "user": tools.user_payload(tools.get_user(g.user["id"]))}

    @app.post("/api/names/plain")
    @require_login
    def change_plain_name():
        """Everyone may have one free username. Taking another one lets the old one go."""
        db, data = get_db(), json_payload()
        name = str(data.get("name", "")).strip().lstrip("@")
        issue = tools.username_issue(name)
        if issue:
            return failure(issue)
        name, user_id = name.lower(), g.user["id"]
        db.execute("UPDATE market_state SET id = id WHERE id = 1")
        old = db.execute("SELECT name FROM usernames WHERE owner_id = ? AND number IS NULL", (user_id,)).fetchone()
        if not old or old["name"] != name:
            if not db.execute(
                "INSERT INTO usernames (name, owner_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING name", (name, user_id, now_iso())
            ).fetchone():
                raise Problem("username_taken", 409)
            if old:
                db.execute("DELETE FROM usernames WHERE name = ?", (old["name"],))
        if data.get("main") is True or (old and old["name"] == g.user["username"].lower()):
            db.execute("UPDATE users SET username = ? WHERE id = ?", (name, user_id))
        db.commit()
        tools.announce_person(user_id)
        return jsonify(my_names(db))

    @app.post("/api/names/<name>/settings")
    @require_login
    def name_settings(name):
        """Make a username the main one, or decide whether people can find me by it."""
        db, data = get_db(), json_payload()
        db.execute("UPDATE market_state SET id = id WHERE id = 1")
        op = Operation(db, g.user["id"], data)
        row = db.execute(f"{NAME_QUERY} WHERE n.name = ? AND n.owner_id = ?", (rules.clean_name(name), op.user_id)).fetchone()
        if row is None:
            raise Problem("name_gone", 404)
        main = row["owner_username"].lower() == row["name"]
        if data.get("main") is True and not main:
            if row["lot"]:
                raise Problem("on_sale", 409)
            db.execute("UPDATE usernames SET shown = 1 WHERE name = ?", (row["name"],))
            db.execute("UPDATE users SET username = ? WHERE id = ?", (row["name"], op.user_id))
        elif isinstance(data.get("shown"), bool):
            if main:
                raise Problem("name_main")
            db.execute("UPDATE usernames SET shown = ? WHERE name = ?", (int(data["shown"]), row["name"]))
        db.commit()
        tools.announce_person(op.user_id)
        return jsonify(my_names(db))

    @app.post("/api/names/<name>/mint")
    @require_login
    @market_action("name_mint")
    def mint_name(op, name):
        """Turn a username into a collectible with its own number and look."""
        row = own_name(op, name, collectible=False)
        if tools.collectible_issue(row["name"]):
            raise Problem("name_closed")
        cost = rules.name_price(row["name"])
        op.pay(cost, "name_mint", f"@{row['name']}")
        look = rules.look(op.roller())
        op.db.execute(
            "UPDATE usernames SET number = ?, finish = ?, backdrop = ?, symbol = ?, minted_at = ? WHERE name = ?",
            (next_number(op), look["finish"], look["backdrop"], look["symbol"], now_iso(), row["name"]),
        )
        op.record("name", row["name"], "mint", None, op.user_id)
        return {"item": name_payload(find_asset(op.db, "name", row["name"]), op.user_id), "cost": cost}

    @app.post("/api/names/<name>/transfer")
    @require_login
    @market_action("name_transfer")
    def transfer_name(op, name):
        row = own_name(op, name, collectible=True)
        if row["owner_username"].lower() == row["name"]:
            raise Problem("name_main")
        recipient = tools.find_user(op.data.get("to"))
        if recipient is None or recipient["id"] == op.user_id:
            raise Problem("user_not_found", 404)
        op.db.execute("UPDATE usernames SET owner_id = ?, shown = 1 WHERE name = ?", (recipient["id"], row["name"]))
        op.record("name", row["name"], "transfer", op.user_id, recipient["id"])
        op.people.add(recipient["id"])
        return {"transferred": row["name"], "conversation_id": op.post(op.user_id, recipient["id"], "name", {"item": snapshot("name", row)})}

    # ------------------------------------------------------------ wallet

    @app.post("/api/wallet/send")
    @require_login
    @operation("send", shared=True)
    def send_boo(op):
        amount, recipient = op.data.get("amount"), tools.find_user(op.data.get("to"))
        if recipient is None or recipient["id"] == op.user_id:
            raise Problem("user_not_found", 404)
        if type(amount) is not int or not 1 <= amount <= rules.SEND_LIMIT:
            raise Problem("price_range")
        note = " ".join(str(op.data.get("note") or "").split())[:NOTE_LIMIT]
        op.pay(amount, "send", f"@{recipient['username']}")
        op.credit(recipient["id"], amount, "receive", f"@{g.user['username']}")
        return {"sent": amount, "conversation_id": op.post(op.user_id, recipient["id"], "boo", {"amount": amount}, note)}

    # ------------------------------------------------------------ Boogment: looking around

    @app.get("/api/market")
    @require_login
    def market_list():
        settle()
        db, viewer_id = get_db(), g.user["id"]
        kind = request.args.get("kind") if request.args.get("kind") in KINDS else "name"
        show = request.args.get("show", "all")
        offset = max(0, request.args.get("offset", 0, type=int))
        where, parameters, order = ["l.kind = ?"], [kind], SORTS.get(request.args.get("sort"), SORTS["ending"])
        if show == "sold":
            where.append("l.status = 'sold'")
            order = "l.closed_at DESC, l.id"
        else:
            where.append("l.status = 'open'")
            if show in ("auction", "sale"):
                where.append("l.mode = ?")
                parameters.append(show)
        query = rules.clean_name(request.args.get("q"))
        if query and kind == "name":
            where.append("l.asset LIKE ? ESCAPE '\\'")
            parameters.append(tools.search_pattern(query))
        if request.args.get("type") in gift_rules.GIFTS and kind == "gift":
            where.append("l.asset IN (SELECT id FROM gift_items WHERE gift_type = ?)")
            parameters.append(request.args["type"])
        lots = load_lots(db, " AND ".join(where), parameters, viewer_id, order, PAGE + 1, offset)
        answer = {"now": now_iso(), "lots": lots[:PAGE], "more": len(lots) > PAGE}
        if not offset:
            answer["featured"] = load_lots(
                db, "l.status = 'open' AND l.mode = 'auction' AND l.kind = 'name'", (), viewer_id, "l.bids DESC, COALESCE(l.bid, l.price) DESC, l.id", 5
            )
        return jsonify(answer)

    @app.get("/api/market/<kind>/<asset>")
    @require_login
    def market_item(kind, asset):
        """One page of Boogment: the thing, its lot, bids, offers and history."""
        if kind not in KINDS:
            return failure("not_found", 404)
        settle()
        db, viewer_id = get_db(), g.user["id"]
        asset = rules.clean_name(asset) if kind == "name" else asset
        row = find_asset(db, kind, asset)
        answer = {"now": now_iso(), "kind": kind, "asset": asset, "item": None, "lot": None, "bids": [], "offers": [], "deeds": []}
        if row is None and kind == "name":
            free, auction = tools.username_issue(asset), tools.collectible_issue(asset)
            return jsonify(
                **answer, state="closed" if free and auction else "free", reason=auction or free, price=rules.name_price(asset),
                free=free is None, auction=auction is None,
            )
        if row is None or (kind == "gift" and (not row["model"] or (row["hidden"] and row["owner_id"] != viewer_id and not row["lot"]))):
            return failure("gift_gone", 404)
        answer["item"] = payload(kind, row, viewer_id)
        answer["state"] = "lot" if row["lot"] else "taken" if kind == "name" and row["number"] is None else "owned"
        if row["lot"]:
            answer["lot"] = load_lots(db, "l.id = ?", (row["lot"],), viewer_id)[0]
            answer["bids"] = [
                {"amount": bid["amount"], "time": bid["created_at"], "username": bid["username"], "name": bid["display_name"]} for bid in db.execute(
                    """SELECT b.amount, b.created_at, u.username, u.display_name FROM market_bids b JOIN users u ON u.id = b.user_id
                       WHERE b.lot_id = ? ORDER BY b.id DESC LIMIT 20""", (row["lot"],)
                ).fetchall()
            ]
        if answer["state"] != "taken":
            answer["lowest_offer"] = rules.lowest_offer(answer["item"]["value"])
            answer["offers"] = offers_of(db, "o.kind = ? AND o.asset = ?", (kind, asset), viewer_id)
            answer["deeds"] = [
                {**{column: deed[column] for column in ("event", "from_id", "to_id", "price", "hash")}, "time": deed["created_at"],
                 "from": person(deed["from_username"], deed["from_name"]), "to": person(deed["to_username"], deed["to_name"])} for deed in db.execute(
                    """SELECT d.event, d.from_id, d.to_id, d.price, d.created_at, d.hash, f.username AS from_username, f.display_name AS from_name,
                              t.username AS to_username, t.display_name AS to_name
                       FROM deeds d LEFT JOIN users f ON f.id = d.from_id LEFT JOIN users t ON t.id = d.to_id
                       WHERE d.kind = ? AND d.asset = ? ORDER BY d.id""", (kind, asset)
                ).fetchall()
            ]
        return jsonify(answer)

    def offers_of(db, where, parameters, viewer_id, with_items=False):
        rows = db.execute(
            f"""SELECT o.id, o.kind, o.asset, o.user_id, o.amount, o.created_at, o.ends_at, u.username, u.display_name
                FROM market_offers o JOIN users u ON u.id = o.user_id WHERE o.status = 'open' AND {where} ORDER BY o.amount DESC, o.created_at LIMIT 40""",
            parameters,
        ).fetchall()
        offers = []
        for row in rows:
            offer = {"id": row["id"], "kind": row["kind"], "asset": row["asset"], "amount": row["amount"], "time": row["created_at"], "ends_at": row["ends_at"],
                     "mine": row["user_id"] == viewer_id, "username": row["username"], "name": row["display_name"]}
            if with_items:
                thing = find_asset(db, row["kind"], row["asset"])
                if thing is None:
                    continue
                offer["item"] = payload(row["kind"], thing, viewer_id)
            offers.append(offer)
        return offers

    @app.get("/api/market/mine")
    @require_login
    def my_market():
        """Everything of mine that is on the market: lots, bids and offers in both directions."""
        settle()
        db, user_id = get_db(), g.user["id"]
        open_first = "CASE WHEN l.status = 'open' THEN 0 ELSE 1 END, l.closed_at DESC, l.ends_at, l.id"
        return jsonify(
            now=now_iso(),
            lots=load_lots(db, "l.seller_id = ? AND l.status IN ('open', 'sold', 'ended')", (user_id,), user_id, open_first),
            bids=load_lots(db, "l.status IN ('open', 'sold') AND l.id IN (SELECT lot_id FROM market_bids WHERE user_id = ?)", (user_id,), user_id, open_first),
            offers=offers_of(db, "o.user_id = ?", (user_id,), user_id, True),
            offered=offers_of(
                db, """((o.kind = 'name' AND o.asset IN (SELECT name FROM usernames WHERE owner_id = ?))
                     OR (o.kind = 'gift' AND o.asset IN (SELECT id FROM gift_items WHERE owner_id = ? AND status = 'active')))""", (user_id, user_id), user_id, True
            ),
        )

    # ------------------------------------------------------------ Boogment: selling

    def own_thing(op, kind, asset):
        """Something of mine that may be sold: a collectible that is not on sale yet and not my main username."""
        if kind not in KINDS or not isinstance(asset, str):
            raise Problem("bad_request")
        if kind == "gift":
            return op.own(asset, unique=True)
        row = own_name(op, asset, collectible=True)
        if row["owner_username"].lower() == row["name"]:
            raise Problem("name_main")
        return row

    def price_from(value, low=rules.MIN_PRICE):
        if type(value) is not int or not low <= value <= rules.MAX_PRICE:
            raise Problem("price_range")
        return value

    @app.post("/api/market/sell")
    @require_login
    @market_action("lot_open")
    def sell_thing(op):
        """Put a thing on sale for a fixed price or at an auction. It is locked until it is sold or taken back."""
        kind, mode = op.data.get("kind"), op.data.get("mode")
        row = own_thing(op, kind, op.data.get("asset"))
        asset, price = row["name"] if kind == "name" else row["id"], price_from(op.data.get("price"))
        buy_now = ends_at = None
        if mode == "auction":
            if op.data.get("hours") not in rules.HOURS:
                raise Problem("bad_request")
            ends_at = later(hours=op.data["hours"])
            if op.data.get("buy_now") is not None:
                buy_now = price_from(op.data["buy_now"], price + 1)
        elif mode != "sale":
            raise Problem("bad_request")
        lot_id = str(uuid.uuid4())
        op.db.execute(
            "INSERT INTO market_lots (id, kind, asset, seller_id, mode, price, buy_now, opened_at, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (lot_id, kind, asset, op.user_id, mode, price, buy_now, now_iso(), ends_at),
        )
        if kind == "name":
            op.db.execute("UPDATE usernames SET lot = ? WHERE name = ?", (lot_id, asset))
        else:
            op.change(asset, lot=lot_id)
        shout(op, lot_id)
        return {"lot": lot_id}

    @app.post("/api/market/cancel")
    @require_login
    @market_action("lot_cancel")
    def cancel_lot(op):
        lot = open_lot(op.db, op.data.get("lot"))
        if lot["seller_id"] != op.user_id:
            raise Problem("lot_closed", 409)
        if lot["bids"]:
            raise Problem("lot_has_bids", 409)
        unlock(op, lot["kind"], lot["asset"])
        close_lot(op, lot, "cancelled")
        return {"lot": lot["id"]}

    # ------------------------------------------------------------ Boogment: buying

    def bought(op, lot_id):
        """What the buyer gets to see: the thing itself if it is already theirs."""
        lot = op.db.execute("SELECT * FROM market_lots WHERE id = ?", (lot_id,)).fetchone()
        won = lot["status"] == "sold" and lot["bidder_id"] == op.user_id
        return {"lot": lot_id, "won": won, "item": payload(lot["kind"], find_asset(op.db, lot["kind"], lot["asset"]), op.user_id), "price": lot["bid"]}

    @app.post("/api/market/buy")
    @require_login
    @market_action("lot_buy")
    def buy_thing(op):
        lot = open_lot(op.db, op.data.get("lot"))
        if lot["mode"] != "sale":
            raise Problem("lot_closed", 409)
        if lot["seller_id"] == op.user_id:
            raise Problem("own_lot")
        if op.data.get("price") != lot["price"]:
            raise Problem("price_changed", 409)
        row = find_asset(op.db, lot["kind"], lot["asset"])
        op.pay(lot["price"], "lot_buy", label(lot["kind"], row))
        op.db.execute("UPDATE market_lots SET bid = price, bidder_id = ? WHERE id = ?", (op.user_id, lot["id"]))
        deliver(op, lot["kind"], row, op.user_id, lot["price"], "sale")
        close_lot(op, lot, "sold")
        return bought(op, lot["id"])

    @app.post("/api/market/bid")
    @require_login
    @market_action("bid")
    def bid_on_thing(op):
        lot = open_lot(op.db, op.data.get("lot"))
        place_bid(op, lot, op.data.get("amount"))
        return bought(op, lot["id"])

    @app.post("/api/market/claim")
    @require_login
    @market_action("claim")
    def claim_name(op):
        """The first bid on a username nobody has starts its auction."""
        name = rules.clean_name(op.data.get("name"))
        if tools.collectible_issue(name):
            raise Problem("name_closed")
        lot_id = auction_name(op, name, rules.random_look(), rules.name_price(name), later(hours=rules.NEW_NAME_HOURS))
        place_bid(op, open_lot(op.db, lot_id), op.data.get("amount"))
        return bought(op, lot_id)

    # ------------------------------------------------------------ Boogment: offers for things that are not on sale

    @app.post("/api/market/offer")
    @require_login
    @market_action("offer")
    def make_offer(op):
        kind, asset, amount = op.data.get("kind"), op.data.get("asset"), op.data.get("amount")
        row = find_asset(op.db, kind, asset) if kind in KINDS and isinstance(asset, str) else None
        if row is None or row["owner_id"] is None or row["number"] is None or (kind == "gift" and row["hidden"]):
            raise Problem("gift_gone" if kind == "gift" else "name_gone", 404)
        if row["owner_id"] == op.user_id:
            raise Problem("own_lot")
        if row["lot"]:
            raise Problem("on_sale", 409)
        value = payload(kind, row, op.user_id)["value"]
        price_from(amount)
        if amount < rules.lowest_offer(value):
            raise Problem("offer_low")
        for old in op.db.execute(
            "SELECT * FROM market_offers WHERE kind = ? AND asset = ? AND user_id = ? AND status = 'open'", (kind, asset, op.user_id)
        ).fetchall():
            return_offer(op, old, "replaced")
        if op.db.execute("SELECT COUNT(*) AS total FROM market_offers WHERE user_id = ? AND status = 'open'", (op.user_id,)).fetchone()["total"] >= rules.OFFER_LIMIT:
            raise Problem("offer_limit")
        op.pay(amount, "offer", label(kind, row))
        offer_id = str(uuid.uuid4())
        op.db.execute(
            "INSERT INTO market_offers (id, kind, asset, user_id, amount, value, created_at, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (offer_id, kind, asset, op.user_id, amount, value, now_iso(), later(hours=rules.OFFER_HOURS)),
        )
        op.people.add(row["owner_id"])
        notice(op, row["owner_id"], "offer", snapshot(kind, row), price=amount, person=person(g.user["username"], g.user["display_name"]))
        return {"offer": offer_id}

    def open_offer(op, offer_id):
        offer = op.db.execute("SELECT * FROM market_offers WHERE id = ? AND status = 'open'", (offer_id,)).fetchone()
        if offer is None:
            raise Problem("offer_gone", 409)
        return offer

    @app.post("/api/market/offers/<offer_id>/accept")
    @require_login
    @market_action("offer_accept")
    def accept_offer(op, offer_id):
        offer = open_offer(op, offer_id)
        kind, row = offer["kind"], own_thing(op, offer["kind"], offer["asset"])
        if payload(kind, row, op.user_id)["value"] < offer["value"]:  # the gift lost levels since the offer was made
            raise Problem("offer_stale", 409)
        op.db.execute("UPDATE market_offers SET status = 'accepted' WHERE id = ?", (offer_id,))
        item = deliver(op, kind, row, offer["user_id"], offer["amount"], "offer")
        lot_id = str(uuid.uuid4())  # a closed lot, so the deal shows up among the sold ones
        op.db.execute(
            """INSERT INTO market_lots (id, kind, asset, seller_id, mode, price, bid, bidder_id, bids, status, opened_at, closed_at)
               VALUES (?, ?, ?, ?, 'offer', ?, ?, ?, 1, 'sold', ?, ?)""",
            (lot_id, kind, offer["asset"], op.user_id, offer["amount"], offer["amount"], offer["user_id"], offer["created_at"], now_iso()),
        )
        shout(op, lot_id)
        notice(op, offer["user_id"], "offer_accepted", item, price=offer["amount"])
        return {"sold": offer["asset"], "price": offer["amount"], "income": rules.seller_gets(offer["amount"])}

    @app.post("/api/market/offers/<offer_id>/decline")
    @require_login
    @market_action("offer_decline")
    def decline_offer(op, offer_id):
        offer = open_offer(op, offer_id)
        row = find_asset(op.db, offer["kind"], offer["asset"])
        if row is None or row["owner_id"] != op.user_id:
            raise Problem("offer_gone", 409)
        return_offer(op, offer, "declined", "offer_declined")
        return {"offer": offer_id}

    @app.post("/api/market/offers/<offer_id>/cancel")
    @require_login
    @market_action("offer_cancel")
    def cancel_offer(op, offer_id):
        offer = open_offer(op, offer_id)
        if offer["user_id"] != op.user_id:
            raise Problem("offer_gone", 409)
        return_offer(op, offer, "cancelled")
        return {"offer": offer_id}

    tools.belongings = belongings
    return settle, names_of
