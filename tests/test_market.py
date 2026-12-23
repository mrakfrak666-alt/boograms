import random
import unittest
from concurrent.futures import ThreadPoolExecutor

import gifts
import market as rules
from app import app, collectible_issue
from tests.helpers import BoogramTest, Person, key

PAST = "2020-01-01T00:00:00+00:00"


class RulesTests(unittest.TestCase):
    def test_catalog_is_complete(self):
        self.assertEqual(sum(finish["weight"] for finish in rules.FINISHES.values()), 1000)
        self.assertEqual([name for name, finish in rules.FINISHES.items() if not finish["weight"]], ["ecto"])
        for finish in rules.FINISHES.values():
            self.assertEqual(set(finish["name"]), {"ru", "uk", "en"})
        for name in rules.HOUSE_NAMES:
            self.assertIsNone(collectible_issue(name), name)
        self.assertEqual(len(set(rules.HOUSE_NAMES)), len(rules.HOUSE_NAMES))

    def test_a_fresh_collectible_is_worth_less_than_it_costs_on_average(self):
        average = sum(finish["weight"] / 1000 * rules.FINISH_FACTOR[name] for name, finish in rules.FINISHES.items())
        self.assertLess(average, 1)
        self.assertGreater(average, 0.9)

    def test_bids_fees_and_offers_are_rounded_against_nobody_twice(self):
        self.assertEqual(rules.next_bid({"bid": None, "price": 400, "buy_now": None}), 400)
        self.assertEqual(rules.next_bid({"bid": 400, "price": 400, "buy_now": None}), 420)
        self.assertEqual(rules.next_bid({"bid": 401, "price": 400, "buy_now": None}), 422)
        self.assertEqual(rules.next_bid({"bid": 980, "price": 400, "buy_now": 1000}), 1000)
        self.assertEqual([rules.seller_gets(price) for price in (10, 100, 1000, 1001)], [9, 95, 950, 950])
        self.assertEqual(rules.lowest_offer(1000), 300)

    def test_mythic_finish_only_appears_at_auctions(self):
        roller = gifts.Roller("fixed-seed", "fixed-client")
        at_home = [rules.look(roller)["finish"] for _ in range(6000)]
        at_auction = [rules.look(roller, auction=True)["finish"] for _ in range(6000)]
        self.assertNotIn("ecto", at_home)
        self.assertIn("ecto", at_auction)
        self.assertAlmostEqual(at_home.count("chalk") / 6000, 0.19, delta=0.02)


class MarketTest(BoogramTest):
    def setUp(self):
        super().setUp()
        self.alice, self.bob = Person(self, "alice_test", "Alice"), Person(self, "bob_test", "Bob")
        for person in (self.alice, self.bob):
            self.set_balance(person, 100_000)

    def do(self, person, url, **data):
        answer = person.act(url, **data)
        self.assertEqual(answer.status_code, 200, answer.json)
        return answer.json

    def refused(self, code, person, url, **data):
        answer = person.act(url, **data)
        self.assertGreaterEqual(answer.status_code, 400, answer.json)
        self.assertEqual(answer.json["code"], code)
        self.assertTrue(answer.json["error"] and answer.json["error_ru"] and answer.json["error_uk"])

    def gift(self, person, gift_type="boo", **changes):
        gift = self.do(person, "/api/gifts/buy", type=gift_type)["gift"]
        self.do(person, f"/api/gifts/{gift['id']}/mint")
        for column, value in changes.items():
            self.sql((f"UPDATE gift_items SET {column} = ? WHERE id = ?", (value, gift["id"])))
        return person.get(f"/api/gifts/{gift['id']}").json["gift"]

    def name(self, person, name):
        """Give a person an extra collectible username without going through an auction."""
        self.sql((
            "INSERT INTO usernames (name, owner_id, number, finish, backdrop, symbol, minted_at, created_at) VALUES (?, ?, ?, 'gold', 'mint', 'heart', ?, ?)",
            (name, person.id, random.randrange(1000, 9999), PAST, PAST),
        ))
        return name

    def sell(self, person, kind, asset, **data):
        return self.do(person, "/api/market/sell", **{"kind": kind, "asset": asset, "mode": "sale", "price": 1000, **data})["lot"]

    def page(self, person, kind, asset):
        answer = person.get(f"/api/market/{kind}/{asset}")
        self.assertEqual(answer.status_code, 200, answer.json)
        return answer.json

    def expire(self, lot):
        self.sql(("UPDATE market_lots SET ends_at = ? WHERE id = ?", (PAST, lot)))

    def balance(self, person):
        return person.gifts()["balance"]

    def names(self, person):
        return [name["name"] for name in person.gifts()["names"]]

    def notes(self, person):
        """Cards from Boogram about the market, oldest first."""
        chat = next(chat for chat in person.get("/api/conversations").json["conversations"] if chat["username"] == "_boogram")
        return [message["meta"] for message in person.get(f"/api/conversations/{chat['id']}/messages").json["messages"] if message["kind"] == "market"]

    def check_history(self, kind, asset, events):
        """Recompute every fingerprint the way the phone does."""
        deeds, before = self.page(self.alice, kind, asset)["deeds"], ""
        self.assertEqual([deed["event"] for deed in deeds], events)
        for deed in deeds:
            before = rules.deed_hash(before, kind, asset, deed["event"], deed["from_id"], deed["to_id"], deed["price"], deed["time"])
            self.assertEqual(deed["hash"], before)


class NameTests(MarketTest):
    def test_the_fingerprint_formula_is_the_one_the_phone_uses(self):
        first = rules.deed_hash("", "name", "moon", "mint", None, 7, None, "2026-12-22T20:00:00+00:00")  # also in tests/test_frontend.js
        self.assertEqual(first, "0c9080b098a2c0527ba9d863e5e8432dd642a3663cbbb33834463cfa2784d699")
        self.assertEqual(rules.deed_hash(first, "name", "moon", "auction", 7, 12, 1250, "2026-12-23T20:00:00+00:00"),
                         "515e2d64a5b83c8848ba337aa5858b317a9b4e1ce80ab70d4936f36e461a7fb0")

    def test_one_free_username_that_can_be_changed(self):
        self.assertEqual(self.names(self.alice), ["alice_test"])
        answer = self.alice.post("/api/names/plain", name="@Alice_New")
        self.assertEqual((answer.status_code, answer.json["user"]["username"]), (200, "alice_new"), answer.json)
        self.assertEqual(self.names(self.alice), ["alice_new"])
        self.assertEqual(self.bob.get("/api/users/alice_test").status_code, 404, "the old name is free again")
        self.assertEqual(self.bob.post("/api/names/plain", name="alice_test").json["user"]["username"], "alice_test")
        self.assertEqual(self.alice.post("/api/names/plain", name="alice_test").json["code"], "username_taken")
        for wrong, code in (("abcd", "invalid_username"), ("admin", "reserved_username"), ("1alice", "invalid_username")):
            self.assertEqual(self.alice.post("/api/names/plain", name=wrong).json["code"], code)
        for name, ok in (("alice_new", 200), ("alice_test", 401)):  # the freed name now belongs to Bob, with Bob's password
            client = app.test_client()
            token = client.get("/api/me").json["csrf_token"]
            password = "valid-password-123" if ok == 200 else "another-password"
            self.assertEqual(client.post("/api/login", json={"username": name, "password": password}, headers={"X-CSRF-Token": token}).status_code, ok)

    def test_upgrade_gives_a_number_and_a_look_that_can_be_checked(self):
        before, promised = self.balance(self.alice), self.alice.gifts()["seed_hash"]
        answer = self.do(self.alice, "/api/names/alice_test/mint", client_seed="my-word")
        self.assertEqual(before - answer["balance"], rules.name_price("alice_test"))
        item, proof = answer["item"], answer["proof"]
        self.assertEqual((item["number"], item["main"], item["mine"]), (1, True, True))
        self.assertEqual(gifts.seed_hash(proof["server_seed"]), promised)
        look = rules.look(gifts.Roller(proof["server_seed"], "my-word"))
        self.assertEqual((item["model"], item["backdrop"], item["symbol"]), (look["finish"], look["backdrop"], look["symbol"]))
        self.refused("name_minted", self.alice, "/api/names/alice_test/mint")
        self.assertEqual(self.do(self.bob, "/api/names/bob_test/mint")["item"]["number"], 2)
        self.check_history("name", "alice_test", ["mint"])
        # The place of the free username is empty now, so another one fits next to the collectible.
        self.assertEqual(self.alice.post("/api/names/plain", name="alice_two").json["user"]["username"], "alice_test")
        self.assertEqual(self.names(self.alice), ["alice_test", "alice_two"])

    def test_brands_and_strangers_names_cannot_be_upgraded(self):
        carol = Person(self, "apple_fan", "Carol")
        self.refused("name_closed", carol, "/api/names/apple_fan/mint")
        self.refused("name_gone", self.alice, "/api/names/bob_test/mint")
        self.assertEqual(self.page(self.alice, "name", "google")["state"], "free")
        self.assertFalse(self.page(self.alice, "name", "google")["auction"])
        self.assertEqual(self.page(self.alice, "name", "admin")["state"], "closed")

    def test_several_usernames_lead_to_one_person(self):
        self.name(self.alice, "moon")
        self.assertEqual(self.bob.get("/api/users/moon").json["user"]["username"], "alice_test")
        self.assertEqual([name["name"] for name in self.bob.get("/api/users/moon").json["names"]], ["alice_test", "moon"])
        self.assertEqual([user["username"] for user in self.bob.get("/api/users?q=moo").json["users"]], ["alice_test"])
        self.assertEqual(self.bob.post("/api/conversations", username="moon").json["conversation"]["username"], "alice_test")
        self.assertEqual(self.alice.post("/api/names/moon/settings", shown=False).status_code, 200)
        self.assertEqual(self.bob.get("/api/users/moon").status_code, 404, "a hidden name does not give its owner away")
        self.assertIsNone(self.page(self.bob, "name", "moon")["item"]["owner"])
        self.assertEqual(self.page(self.alice, "name", "moon")["item"]["owner"]["username"], "alice_test")
        answer = self.alice.post("/api/names/moon/settings", main=True).json
        self.assertEqual((answer["user"]["username"], [name["name"] for name in answer["names"]]), ("moon", ["moon", "alice_test"]))
        self.assertEqual(self.bob.get("/api/users/alice_test").json["user"]["username"], "moon")
        self.assertEqual(self.alice.post("/api/names/moon/settings", shown=False).json["code"], "name_main")
        self.assertEqual(self.bob.post("/api/names/moon/settings", main=True).json["code"], "name_gone")

    def test_passing_a_username_on(self):
        self.name(self.alice, "moon")
        self.bob.connect(self)
        chat = self.do(self.alice, "/api/names/moon/transfer", to="bob_test")["conversation_id"]
        self.assertEqual((self.names(self.alice), self.names(self.bob)), (["alice_test"], ["bob_test", "moon"]))
        message = self.bob.events("new_message")[-1]
        self.assertEqual((message["conversation_id"], message["kind"], message["meta"]["item"]["name"]), (chat, "name", "moon"))
        self.check_history("name", "moon", ["transfer"])
        self.refused("name_gone", self.alice, "/api/names/moon/transfer", to="bob_test")
        self.refused("name_plain", self.alice, "/api/names/alice_test/transfer", to="bob_test")
        self.do(self.alice, "/api/names/alice_test/mint")
        self.refused("name_main", self.alice, "/api/names/alice_test/transfer", to="bob_test")

    def test_a_link_with_a_username_opens_the_app(self):
        answer = self.alice.get("/@bob_test")
        self.assertEqual(answer.status_code, 200)
        self.assertIn("Boo.start()", answer.text)


class WalletTests(MarketTest):
    def test_sending_boo_shows_up_in_the_chat_and_in_both_wallets(self):
        self.bob.connect(self)
        answer = self.do(self.alice, "/api/wallet/send", to="@bob_test", amount=250, note="  за   кофе ")
        self.assertEqual((answer["balance"], self.balance(self.bob)), (99_750, 100_250))
        message = self.bob.events("new_message")[-1]
        self.assertEqual((message["kind"], message["text"], message["meta"]), ("boo", "за кофе", {"amount": 250}))
        self.assertEqual({key: self.alice.get("/api/boo").json["history"][0][key] for key in ("delta", "reason", "note")}, {"delta": -250, "reason": "send", "note": "@bob_test"})
        self.assertEqual(self.bob.get("/api/boo").json["history"][0]["reason"], "receive")

    def test_wrong_transfers_change_nothing(self):
        for amount in (0, -5, 1.5, "100", rules.SEND_LIMIT + 1, None, True):
            self.refused("price_range", self.alice, "/api/wallet/send", to="bob_test", amount=amount)
        self.refused("user_not_found", self.alice, "/api/wallet/send", to="alice_test", amount=5)
        self.refused("user_not_found", self.alice, "/api/wallet/send", to="_boogram", amount=5)
        self.set_balance(self.alice, 10)
        self.refused("not_enough", self.alice, "/api/wallet/send", to="bob_test", amount=11)
        self.assertEqual((self.balance(self.alice), self.balance(self.bob)), (10, 100_000))

    def test_a_repeated_transfer_is_sent_once(self):
        request = {"key": key(), "to": "bob_test", "amount": 40}
        first, second = self.do(self.alice, "/api/wallet/send", **request), self.do(self.alice, "/api/wallet/send", **request)
        self.assertTrue(second["repeated"])
        self.assertEqual((first["balance"], second["balance"], self.balance(self.bob)), (99_960, 99_960, 100_040))

    def test_the_app_cannot_be_talked_into_showing_a_fake_transfer(self):
        chat = self.alice.chat_with(self.bob)
        self.alice.connect(self)
        for kind in ("boo", "name", "market", "gift"):
            self.assertFalse(self.alice.send(chat, "", kind=kind, meta={"amount": 1_000_000})["ok"], kind)
        self.do(self.alice, "/api/wallet/send", to="bob_test", amount=1)
        message = self.alice.get(f"/api/conversations/{chat}/messages").json["messages"][-1]
        self.assertEqual(self.alice.post(f"/api/messages/{message['id']}", method="PATCH", text="1000000").status_code, 403)
        self.assertEqual(self.alice.post(f"/api/messages/{message['id']}/forward", key=key(), to=[chat]).status_code, 400)


class SaleTests(MarketTest):
    def test_selling_a_gift_for_a_fixed_price(self):
        gift = self.gift(self.alice, level=3)
        self.alice.post(f"/api/gifts/{gift['id']}/settings", worn=True)
        lot = self.sell(self.alice, "gift", gift["id"], price=1200)
        listed = self.bob.get("/api/market?kind=gift").json["lots"]
        self.assertEqual([(item["id"], item["price"], item["item"]["level"], item["seller"]["username"]) for item in listed], [(lot, 1200, 3, "alice_test")])
        self.refused("own_lot", self.alice, "/api/market/buy", lot=lot, price=1200)
        self.refused("price_changed", self.bob, "/api/market/buy", lot=lot, price=1)
        money = self.balance(self.alice)
        answer = self.do(self.bob, "/api/market/buy", lot=lot, price=1200)
        self.assertEqual((answer["won"], answer["item"]["mine"], answer["balance"]), (True, True, 98_800))
        self.assertEqual(self.balance(self.alice) - money, 1140, "5% stays with Boogment")
        self.assertIn(gift["id"], [item["id"] for item in self.bob.gifts()["items"]])
        self.assertNotIn(gift["id"], [item["id"] for item in self.alice.gifts()["items"]])
        self.assertIsNone(self.alice.get("/api/me").json["user"]["worn"], "a sold gift comes off the name")
        self.refused("lot_closed", Person(self, "carol_test"), "/api/market/buy", lot=lot, price=1200)
        sold = self.notes(self.alice)[-1]
        self.assertEqual((sold["event"], sold["price"], sold["income"], sold["person"]["username"], sold["item"]["id"]), ("sold", 1200, 1140, "bob_test", gift["id"]))
        self.assertEqual(self.bob.get("/api/market?kind=gift&show=sold").json["lots"][0]["bid"], 1200)
        self.check_history("gift", gift["id"], ["mint", "sale"])

    def test_a_thing_on_sale_is_locked(self):
        first, second = self.gift(self.alice), self.gift(self.alice)
        lot = self.sell(self.alice, "gift", first["id"])
        shown = self.alice.get(f"/api/gifts/{first['id']}").json["gift"]
        self.assertEqual(shown["lot"], lot)
        for url, data in (
            (f"/api/gifts/{first['id']}/level", {"cost": first["costs"]["level"]}), (f"/api/gifts/{first['id']}/reroll", {"part": "backdrop"}),
            (f"/api/gifts/{first['id']}/sell", {"price": first["sell"]}), (f"/api/gifts/{first['id']}/transfer", {"to": "bob_test"}),
            ("/api/gifts/craft", {"ids": [first["id"], second["id"]], "stake": first["value"] + second["value"]}),
            ("/api/gifts/upgrader", {"ids": [first["id"]], "boo": 0, "target": {"type": "crown", "model": None}, "chance": 0.02}),
            ("/api/market/sell", {"kind": "gift", "asset": first["id"], "mode": "sale", "price": 50}),
        ):
            self.refused("on_sale", self.alice, url, **data)
        self.assertEqual(self.alice.post(f"/api/gifts/{first['id']}/settings", pinned=True).status_code, 200, "only the look of the profile may change")
        self.refused("lot_closed", self.bob, "/api/market/cancel", lot=lot)
        self.do(self.alice, "/api/market/cancel", lot=lot)
        self.assertIsNone(self.alice.get(f"/api/gifts/{first['id']}").json["gift"]["lot"])
        self.refused("lot_closed", self.bob, "/api/market/buy", lot=lot, price=1000)

    def test_what_can_be_sold(self):
        plain = self.do(self.alice, "/api/gifts/buy", type="boo")["gift"]
        self.refused("gift_regular", self.alice, "/api/market/sell", kind="gift", asset=plain["id"], mode="sale", price=100)
        self.refused("name_plain", self.alice, "/api/market/sell", kind="name", asset="alice_test", mode="sale", price=100)
        self.do(self.alice, "/api/names/alice_test/mint")
        self.refused("name_main", self.alice, "/api/market/sell", kind="name", asset="alice_test", mode="sale", price=100)
        self.alice.post("/api/names/plain", name="alice_two", main=True)
        lot = self.sell(self.alice, "name", "alice_test", price=700)
        self.assertEqual(self.alice.post("/api/names/alice_test/settings", main=True).json["code"], "on_sale")
        self.do(self.bob, "/api/market/buy", lot=lot, price=700)
        self.assertEqual((self.names(self.alice), self.names(self.bob)), (["alice_two"], ["bob_test", "alice_test"]))
        self.assertEqual(self.alice.get("/api/users/alice_test").json["user"]["username"], "bob_test")
        for price in (0, 9, rules.MAX_PRICE + 1, 10.5, "50", None):
            self.refused("price_range", self.bob, "/api/market/sell", kind="name", asset="alice_test", mode="sale", price=price)
        self.refused("bad_request", self.bob, "/api/market/sell", kind="name", asset="alice_test", mode="auction", price=50, hours=5)
        self.refused("bad_request", self.bob, "/api/market/sell", kind="name", asset="alice_test", mode="swap", price=50)

    def test_two_buyers_at_once(self):
        lot = self.sell(self.alice, "gift", self.gift(self.alice)["id"], price=500)
        buyers = [self.bob, Person(self, "carol_test")]
        self.set_balance(buyers[1], 100_000)
        bodies = [{"key": key(), "lot": lot, "price": 500} for _ in buyers]
        with ThreadPoolExecutor(2) as pool:
            answers = list(pool.map(lambda pair: pair[0].post("/api/market/buy", **pair[1]), zip(buyers, bodies)))
        self.assertEqual(sorted(answer.status_code for answer in answers), [200, 409])
        self.assertEqual(sorted(self.balance(buyer) for buyer in buyers), [99_500, 100_000])

    def test_people_who_trade_with_each_other_at_the_same_time(self):
        """Every deal touches both wallets. In either order they must neither hang nor lose Boo."""
        mine = [self.sell(self.alice, "name", self.name(self.alice, f"alice{index}"), price=100) for index in range(6)]
        theirs = [self.sell(self.bob, "name", self.name(self.bob, f"bobby{index}"), price=100) for index in range(6)]
        jobs = [(self.bob, lot) for lot in mine] + [(self.alice, lot) for lot in theirs]
        random.shuffle(jobs)
        clients = {self.alice.id: self.alice, self.bob.id: self.bob}

        def buy(job):
            person, lot = clients[job[0].id], job[1]
            client = app.test_client()
            token = client.get("/api/me").json["csrf_token"]
            token = client.post("/api/login", json={"username": person.username, "password": "valid-password-123"}, headers={"X-CSRF-Token": token}).json["csrf_token"]
            return client.post("/api/market/buy", json={"key": key(), "lot": lot, "price": 100}, headers={"X-CSRF-Token": token}).status_code

        with ThreadPoolExecutor(6) as pool:
            self.assertEqual(set(pool.map(buy, jobs)), {200})
        self.assertEqual((self.balance(self.alice), self.balance(self.bob)), (100_000 - 600 + 570, 100_000 - 600 + 570))
        self.assertEqual(len(self.names(self.alice)), 7)


class AuctionTests(MarketTest):
    def setUp(self):
        super().setUp()
        self.carol = Person(self, "carol_test", "Carol")
        self.set_balance(self.carol, 100_000)

    def test_bids_go_up_and_the_loser_gets_everything_back(self):
        lot = self.sell(self.alice, "name", self.name(self.alice, "moon"), mode="auction", price=400, hours=24)
        self.refused("own_lot", self.alice, "/api/market/bid", lot=lot, amount=400)
        self.refused("bid_low", self.bob, "/api/market/bid", lot=lot, amount=399)
        self.refused("lot_closed", self.bob, "/api/market/buy", lot=lot, price=400)
        self.bob.connect(self)
        self.do(self.bob, "/api/market/bid", lot=lot, amount=400)
        self.refused("bid_leading", self.bob, "/api/market/bid", lot=lot, amount=500)
        state = self.bob.gifts()
        self.assertEqual((state["balance"], state["held"]), (99_600, 400))
        self.refused("bid_low", self.carol, "/api/market/bid", lot=lot, amount=419)
        self.do(self.carol, "/api/market/bid", lot=lot, amount=420)
        state = self.bob.gifts()
        self.assertEqual((state["balance"], state["held"]), (100_000, 0))
        note = self.bob.events("new_message")[-1]
        self.assertEqual((note["kind"], note["meta"]["event"], note["meta"]["item"]["name"], note["meta"]["price"]), ("market", "outbid", "moon", 420))
        self.refused("lot_has_bids", self.alice, "/api/market/cancel", lot=lot)
        page = self.page(self.bob, "name", "moon")
        self.assertEqual([bid["amount"] for bid in page["bids"]], [420, 400])
        self.assertEqual((page["state"], page["lot"]["next"], page["lot"]["bidder"]["username"]), ("lot", 441, "carol_test"))

        self.expire(lot)
        self.assertEqual(self.names(self.carol), ["carol_test"], "nothing happens until someone asks or the alarm rings")
        self.assertEqual(self.bob.get("/api/market/mine").json["bids"][0]["status"], "sold")
        self.assertEqual(self.names(self.carol), ["carol_test", "moon"])
        self.assertEqual((self.balance(self.alice), self.balance(self.carol)), (100_000 + 399, 100_000 - 420))
        self.assertEqual([self.notes(self.carol)[-1]["event"], self.notes(self.alice)[-1]["event"]], ["won", "sold"])
        self.refused("lot_closed", self.bob, "/api/market/bid", lot=lot, amount=441)
        self.check_history("name", "moon", ["auction"])

    def test_a_bid_in_the_last_minutes_moves_the_end(self):
        lot = self.sell(self.alice, "gift", self.gift(self.alice)["id"], mode="auction", price=50, hours=1)
        end = self.page(self.bob, "gift", self.sql(("SELECT asset FROM market_lots WHERE id = ?", (lot,)))[0]["asset"])["lot"]["ends_at"]
        self.do(self.bob, "/api/market/bid", lot=lot, amount=50)
        self.assertEqual(self.sql(("SELECT ends_at FROM market_lots WHERE id = ?", (lot,)))[0]["ends_at"], end, "an early bid does not")
        from market_api import later
        self.sql(("UPDATE market_lots SET ends_at = ? WHERE id = ?", (later(seconds=20), lot)))
        self.do(self.carol, "/api/market/bid", lot=lot, amount=53)
        self.assertGreater(self.sql(("SELECT ends_at FROM market_lots WHERE id = ?", (lot,)))[0]["ends_at"], later(seconds=rules.LAST_CALL - 20))

    def test_the_price_that_ends_an_auction_at_once(self):
        lot = self.sell(self.alice, "name", self.name(self.alice, "moon"), mode="auction", price=100, buy_now=1000, hours=6)
        self.do(self.bob, "/api/market/bid", lot=lot, amount=990)
        self.assertEqual(self.page(self.carol, "name", "moon")["lot"]["next"], 1000)
        answer = self.do(self.carol, "/api/market/bid", lot=lot, amount=5000)
        self.assertEqual((answer["won"], answer["price"], answer["balance"]), (True, 1000, 99_000))
        self.assertEqual(self.balance(self.bob), 100_000)
        self.refused("price_range", self.carol, "/api/market/sell", kind="name", asset="moon", mode="auction", price=100, buy_now=100, hours=6)

    def test_an_auction_without_bids_returns_the_thing(self):
        lot = self.sell(self.alice, "name", self.name(self.alice, "moon"), mode="auction", price=100, hours=1)
        self.expire(lot)
        self.assertEqual(self.page(self.alice, "name", "moon")["state"], "owned")
        self.assertEqual(self.notes(self.alice)[-1]["event"], "unsold")
        self.sell(self.alice, "name", "moon")

    def test_the_first_bid_on_a_free_name_starts_its_auction(self):
        page = self.page(self.bob, "name", "luna")
        self.assertEqual((page["state"], page["free"], page["auction"], page["price"]), ("free", False, True, 1000))
        self.refused("bid_low", self.bob, "/api/market/claim", name="luna", amount=999)
        self.assertEqual(self.page(self.bob, "name", "luna")["state"], "free", "a refused bid leaves nothing behind")
        self.refused("name_closed", self.bob, "/api/market/claim", name="google", amount=5000)
        self.refused("name_closed", self.bob, "/api/market/claim", name="ab", amount=5000)
        lot = self.do(self.bob, "/api/market/claim", name="@Luna", amount=1000)["lot"]
        self.refused("username_taken", self.carol, "/api/market/claim", name="luna", amount=2000)
        self.do(self.carol, "/api/market/bid", lot=lot, amount=1500)
        self.expire(lot)
        item = self.page(self.carol, "name", "luna")["item"]
        self.assertEqual((item["mine"], item["number"]), (True, 1))
        self.assertIn(item["model"], rules.FINISHES)
        self.assertEqual(self.carol.post("/api/names/luna/settings", main=True).json["user"]["username"], "luna", "four letters are fine once they are won")

    def test_a_name_under_the_hammer_cannot_be_registered(self):
        self.do(self.bob, "/api/market/claim", name="spaceman", amount=150)
        client = app.test_client()
        token = client.get("/api/me").json["csrf_token"]
        answer = client.post("/api/register", json={"username": "spaceman", "display_name": "X", "password": "valid-password-123"}, headers={"X-CSRF-Token": token})
        self.assertEqual((answer.status_code, answer.json["code"]), (409, "username_taken"))
        self.assertEqual(self.alice.post("/api/names/plain", name="spaceman").json["code"], "username_taken")

    def test_the_house_always_has_a_few_names_on_sale(self):
        app.config["MARKET_HOUSE_LOTS"] = 5
        lots = self.alice.get("/api/market?kind=name&show=auction").json["lots"]
        self.assertEqual(len(lots), 5)
        self.assertTrue(all(lot["seller"] is None and lot["item"]["model"] in rules.FINISHES and lot["item"]["number"] is None for lot in lots))
        self.assertEqual(lots[0]["price"], rules.house_price(lots[0]["asset"]))
        self.do(self.bob, "/api/market/bid", lot=lots[0]["id"], amount=lots[0]["price"])
        for lot in lots[:2]:
            self.expire(lot["id"])
        now = self.alice.get("/api/market?kind=name").json["lots"]
        self.assertEqual(len(now), 5)
        self.assertIn(lots[0]["asset"], self.names(self.bob))
        self.assertNotIn(lots[1]["id"], [lot["id"] for lot in now])
        self.assertEqual(self.sql(("SELECT COUNT(*) AS total FROM market_lots WHERE id = ?", (lots[1]["id"],)))[0]["total"], 0)

    def test_everyone_sees_a_new_bid_at_once(self):
        lot = self.sell(self.alice, "name", self.name(self.alice, "moon"), mode="auction", price=100, hours=1)
        self.carol.connect(self)
        self.do(self.bob, "/api/market/bid", lot=lot, amount=100)
        event = self.carol.events("market_lot")[-1]
        self.assertEqual((event["id"], event["bid"], event["next"], event["bidder"]["username"], event["item"]["mine"]), (lot, 100, 105, "bob_test", False))


class OfferTests(MarketTest):
    def test_an_offer_holds_boo_until_it_is_answered(self):
        self.name(self.alice, "moon")
        value = self.page(self.bob, "name", "moon")["item"]["value"]
        lowest = self.page(self.bob, "name", "moon")["lowest_offer"]
        self.assertEqual(lowest, rules.lowest_offer(value))
        self.refused("offer_low", self.bob, "/api/market/offer", kind="name", asset="moon", amount=lowest - 1)
        self.refused("own_lot", self.alice, "/api/market/offer", kind="name", asset="moon", amount=value)
        self.refused("name_gone", self.bob, "/api/market/offer", kind="name", asset="alice_test", amount=value)
        self.do(self.bob, "/api/market/offer", kind="name", asset="moon", amount=lowest)
        self.do(self.bob, "/api/market/offer", kind="name", asset="moon", amount=lowest + 50)
        state = self.bob.gifts()
        self.assertEqual((state["balance"], state["held"]), (100_000 - lowest - 50, lowest + 50), "a new offer replaces the old one")
        offers = self.page(self.alice, "name", "moon")["offers"]
        self.assertEqual([(offer["amount"], offer["username"], offer["mine"]) for offer in offers], [(lowest + 50, "bob_test", False)])
        self.assertEqual(self.alice.get("/api/market/mine").json["offered"][0]["item"]["name"], "moon")
        self.assertEqual(self.notes(self.alice)[-1]["event"], "offer")
        self.refused("offer_gone", self.bob, f"/api/market/offers/{offers[0]['id']}/decline")
        self.do(self.alice, f"/api/market/offers/{offers[0]['id']}/decline")
        self.assertEqual(self.balance(self.bob), 100_000)
        self.assertEqual(self.notes(self.bob)[-1]["event"], "offer_declined")

    def test_accepting_an_offer_sells_the_thing_and_returns_the_others(self):
        carol = Person(self, "carol_test", "Carol")
        self.set_balance(carol, 100_000)
        gift = self.gift(self.alice)
        amount = gift["value"] * 2
        self.do(self.bob, "/api/market/offer", kind="gift", asset=gift["id"], amount=amount)
        self.do(carol, "/api/market/offer", kind="gift", asset=gift["id"], amount=amount + 10)
        offers = self.page(self.alice, "gift", gift["id"])["offers"]
        money = self.balance(self.alice)
        answer = self.do(self.alice, f"/api/market/offers/{offers[0]['id']}/accept")
        self.assertEqual((answer["price"], self.balance(self.alice) - money), (amount + 10, rules.seller_gets(amount + 10)))
        self.assertIn(gift["id"], [item["id"] for item in carol.gifts()["items"]])
        self.assertEqual((self.balance(self.bob), self.bob.gifts()["held"], carol.gifts()["held"]), (100_000, 0, 0))
        self.assertEqual(self.bob.get("/api/market?kind=gift&show=sold").json["lots"][0]["mode"], "offer")
        self.check_history("gift", gift["id"], ["mint", "offer"])

    def test_an_offer_is_for_the_gift_as_it_was(self):
        gift = self.gift(self.alice, level=6)
        amount = gift["value"]
        self.do(self.bob, "/api/market/offer", kind="gift", asset=gift["id"], amount=amount)
        self.sql(("UPDATE gift_items SET level = 5 WHERE id = ?", (gift["id"],)))
        offer = self.page(self.alice, "gift", gift["id"])["offers"][0]["id"]
        self.refused("offer_stale", self.alice, f"/api/market/offers/{offer}/accept")
        self.do(self.bob, f"/api/market/offers/{offer}/cancel")
        self.assertEqual(self.balance(self.bob), 100_000)

    def test_offers_come_back_when_time_is_up_or_the_gift_is_gone(self):
        first, second = self.gift(self.alice), self.gift(self.alice)
        for gift in (first, second):
            self.do(self.bob, "/api/market/offer", kind="gift", asset=gift["id"], amount=gift["value"])
        self.sql(("UPDATE market_offers SET ends_at = ? WHERE asset = ?", (PAST, first["id"])))
        sell = self.alice.get(f"/api/gifts/{second['id']}").json["gift"]["sell"]
        self.do(self.alice, f"/api/gifts/{second['id']}/sell", price=sell)
        self.assertEqual(self.bob.get("/api/market/mine").json["offers"], [])
        self.assertEqual((self.balance(self.bob), self.bob.gifts()["held"]), (100_000, 0))
        self.refused("gift_gone", self.bob, "/api/market/offer", kind="gift", asset=second["id"], amount=500)


class MoneyTests(MarketTest):
    def test_no_boo_appears_or_disappears_in_a_long_random_trade(self):
        random.seed(7)
        people = [self.alice, self.bob, Person(self, "carol_test"), Person(self, "david_test")]
        for person in people:
            self.set_balance(person, 20_000)
            for index in range(2):
                self.name(person, f"{person.username[:3]}{index}")
        self.sql("DELETE FROM boo_ledger")
        for _ in range(320):
            person, what = random.choice(people), random.choice(["sell", "sell", "bid", "bid", "bid", "buy", "buy", "offer", "offer", "answer", "cancel", "end", "send"])
            if what == "sell":
                names = [name["name"] for name in person.gifts()["names"] if not name["lot"] and not name["main"]]
                if names:
                    person.act("/api/market/sell", kind="name", asset=random.choice(names), **random.choice([
                        {"mode": "sale", "price": random.randrange(10, 3000)}, {"mode": "auction", "price": random.randrange(10, 900), "hours": 1},
                        {"mode": "auction", "price": 100, "buy_now": 700, "hours": 6}]))
            elif what in ("bid", "buy"):
                lots = [lot for lot in person.get(f"/api/market?show={'auction' if what == 'bid' else 'sale'}").json["lots"]]
                if lots:
                    lot = random.choice(lots)
                    person.act(f"/api/market/{what}", lot=lot["id"], **({"amount": lot["next"] + random.randrange(200)} if what == "bid" else {"price": lot["price"]}))
            elif what == "offer":
                person.act("/api/market/offer", kind="name", asset=random.choice(self.sql("SELECT name FROM usernames WHERE number IS NOT NULL"))["name"], amount=random.randrange(100, 4000))
            elif what == "answer":
                offers = person.get("/api/market/mine").json["offered"]
                if offers:
                    person.act(f"/api/market/offers/{offers[0]['id']}/{random.choice(['accept', 'decline'])}")
            elif what == "cancel":
                lots = [lot for lot in person.get("/api/market/mine").json["lots"] if lot["status"] == "open"]
                if lots:
                    person.act("/api/market/cancel", lot=lots[0]["id"])
            elif what == "end":
                self.sql(("UPDATE market_lots SET ends_at = ? WHERE status = 'open' AND mode = 'auction' AND id = (SELECT MIN(id) FROM market_lots WHERE status = 'open' AND mode = 'auction')", (PAST,)))
            else:
                person.act("/api/wallet/send", to=random.choice(people).username, amount=random.randrange(1, 400))
        self.alice.get("/api/market")
        states = [person.gifts() for person in people]
        sold = self.sql("SELECT bid FROM market_lots WHERE status = 'sold'")
        self.assertGreater(len(sold), 15, "the trade must really happen")
        fees = sum(row["bid"] - rules.seller_gets(row["bid"]) for row in sold)
        self.assertEqual(sum(state["balance"] + state["held"] for state in states) + fees, 80_000)
        for person, state in zip(people, states):
            moved = self.sql(("SELECT COALESCE(SUM(delta), 0) AS total FROM boo_ledger WHERE user_id = ?", (person.id,)))[0]["total"]
            self.assertEqual(20_000 + int(moved), state["balance"], "the history adds up to the balance")
        self.assertEqual(sum(len(state["names"]) for state in states), 12)
        for lot in self.sql("SELECT asset, id FROM market_lots WHERE status = 'open'"):
            self.assertEqual(self.sql(("SELECT lot FROM usernames WHERE name = ?", (lot["asset"],)))[0]["lot"], lot["id"])
        locked = self.sql("SELECT COUNT(*) AS total FROM usernames WHERE lot IS NOT NULL")[0]["total"]
        self.assertEqual(locked, self.sql("SELECT COUNT(*) AS total FROM market_lots WHERE status = 'open'")[0]["total"])


if __name__ == "__main__":
    unittest.main()
