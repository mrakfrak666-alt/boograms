import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

import gifts as rules
from app import app
from tests.helpers import BoogramTest, Person, key


def item(gift_type, model=None, backdrop="mint", symbol="heart", level=0):
    return {"gift_type": gift_type, "model": model, "backdrop": backdrop if model else None, "symbol": symbol if model else None, "level": level}


class RulesTests(unittest.TestCase):
    """The numbers themselves: nothing may be worth more, on average, than what it costs."""

    def test_catalog_is_complete(self):
        for gift_type, gift in rules.GIFTS.items():
            models = list(gift["models"].values())
            self.assertEqual(sum(model["weight"] for model in models), 1000, gift_type)
            self.assertEqual([model["tier"] for model in models if not model["weight"]], ["mythic"], gift_type)
            for thing in (gift, *models):
                self.assertEqual(set(thing["name"]), {"ru", "uk", "en"})
        for pool in (rules.BACKDROPS, rules.SYMBOLS):
            self.assertEqual(sum(info["weight"] for info in pool.values()), 1000)

    def test_upgrading_and_leveling_never_pay_off_on_average(self):
        look = (sum(b["weight"] * rules.BACKDROP_FACTOR[b["tier"]] for b in rules.BACKDROPS.values()) / 1000
                * sum(s["weight"] * rules.SYMBOL_FACTOR[s["tier"]] for s in rules.SYMBOLS.values()) / 1000)
        for gift_type, gift in rules.GIFTS.items():
            paid = gift["price"] + rules.mint_cost(gift_type)
            average = sum(info["weight"] / 1000 * rules.model_value(gift_type, model) for model, info in gift["models"].items()) * look
            self.assertLess(average, paid)
            self.assertGreater(average, 0.9 * paid)
            self.assertLess(average * rules.SELL_COLLECTIBLE, paid)
        for level, chance in enumerate(rules.LEVEL_CHANCE):
            failed = rules.LEVEL_FACTOR[rules.level_after_failure(level)]
            gain = chance * rules.LEVEL_FACTOR[level + 1] + (1 - chance) * failed - rules.LEVEL_FACTOR[level]
            self.assertLess(gain, rules.LEVEL_FEE[level])
            self.assertGreater(gain, 0.85 * rules.LEVEL_FEE[level])

    def test_cauldron_odds_add_up_and_follow_the_stake(self):
        cases = {
            "cheap": [item("boo", "marshmallow")] * 2,
            "mixed": [item("boo", "imp"), item("crown", "silver"), item("donut", "gold")],
            "rich": [item("boo", "king"), item("boo", "gent", level=5), item("boo", "king")],
        }
        rare_share = {}
        for name, items in cases.items():
            outcomes = rules.craft_outcomes(items)
            stake = sum(map(rules.gift_value, items))
            self.assertAlmostEqual(sum(outcome["chance"] for outcome in outcomes), 1.0, places=9)
            self.assertLessEqual(sum(outcome["chance"] * outcome["value"] for outcome in outcomes), stake * 0.94)
            rare_share[name] = sum(outcome["chance"] for outcome in outcomes if outcome["tier"] in ("epic", "legendary", "mythic"))
        self.assertLess(rare_share["cheap"], rare_share["rich"])

    def test_upgrader_chance_is_the_share_paid_minus_the_edge(self):
        self.assertEqual(rules.upgrader_chance(500, 1000), 0.46)
        self.assertEqual(rules.upgrader_chance(10**9, 1), 1.0)
        for stake in range(1, 200):
            self.assertLessEqual(rules.upgrader_chance(stake, 1000) * 1000, stake)

    def test_rolls_are_reproducible_and_even(self):
        seed = rules.new_seed()
        self.assertEqual([rules.Roller(seed, "me").next() for _ in range(2)], [rules.Roller(seed, "me").next()] * 2)
        self.assertNotEqual(rules.Roller(seed, "me").next(), rules.Roller(seed, "you").next())
        roller = rules.Roller("fixed-seed", "fixed-client")
        numbers = [roller.next() for _ in range(20000)]
        self.assertTrue(all(0 <= number < 1 for number in numbers))
        for share in (0.1, 0.25, 0.5, 0.9):
            self.assertAlmostEqual(sum(number < share for number in numbers) / len(numbers), share, delta=0.012)
        picked = [roller.model("boo") for _ in range(20000)]
        self.assertAlmostEqual(picked.count("marshmallow") / 20000, 0.2, delta=0.012)
        self.assertNotIn("holo", picked)


class GiftTests(BoogramTest):
    def setUp(self):
        super().setUp()
        self.alice = Person(self, "alice_test", "Alice")
        self.set_balance(self.alice, 1_000_000)

    def buy(self, person, gift_type, **data):
        answer = person.act("/api/gifts/buy", type=gift_type, **data)
        self.assertEqual(answer.status_code, 200, answer.json)
        return answer.json["gift"]

    def collectible(self, person, gift_type="boo", **changes):
        gift = self.buy(person, gift_type)
        person.act(f"/api/gifts/{gift['id']}/mint")
        for column, value in changes.items():
            self.sql((f"UPDATE gift_items SET {column} = ? WHERE id = ?", (value, gift["id"])))
        return person.get(f"/api/gifts/{gift['id']}").json["gift"]

    def test_starter_gift_upgrades_for_free(self):
        self.set_balance(self.alice, 0)
        gift = self.alice.start["gifts"]["items"][0]
        self.assertEqual((gift["type"], gift["prepaid"]), ("boo", True))
        answer = self.alice.act(f"/api/gifts/{gift['id']}/mint").json
        self.assertEqual((answer["cost"], answer["balance"], answer["gift"]["number"]), (0, 0, 1))
        self.assertIn(answer["gift"]["model"], rules.GIFTS["boo"]["models"])
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/mint").json["code"], "gift_unique")

    def test_every_random_result_can_be_checked(self):
        gift = self.buy(self.alice, "donut")
        promised = self.alice.gifts()["seed_hash"]
        answer = self.alice.act(f"/api/gifts/{gift['id']}/mint", client_seed="my-own-seed").json
        proof = answer["proof"]
        self.assertEqual(proof["seed_hash"], promised)
        self.assertEqual(rules.seed_hash(proof["server_seed"]), promised)
        roller = rules.Roller(proof["server_seed"], "my-own-seed")
        self.assertEqual((roller.model("donut"), roller.backdrop(), roller.symbol()),
                         (answer["gift"]["model"], answer["gift"]["backdrop"], answer["gift"]["symbol"]))
        self.assertNotEqual(answer["seed_hash"], promised, "a seed is used once")

    def test_repeating_a_request_does_not_roll_or_pay_twice(self):
        gift, request = self.buy(self.alice, "donut"), key()
        state = self.alice.gifts()
        body = {"key": request, "client_seed": "s", "seed_hash": state["seed_hash"]}
        first = self.alice.post(f"/api/gifts/{gift['id']}/mint", **body).json
        second = self.alice.post(f"/api/gifts/{gift['id']}/mint", **body).json
        self.assertTrue(second["repeated"])
        self.assertEqual((first["gift"], first["balance"]), (second["gift"], second["balance"]))
        self.assertEqual(self.alice.act("/api/gifts/buy", type="donut", key=request).json["code"], "key_used")

    def test_buying_for_a_friend_puts_the_gift_in_the_chat(self):
        bob = Person(self, "bob_test", "Bob")
        bob.connect(self)
        before = self.alice.gifts()["balance"]
        answer = self.alice.act("/api/gifts/buy", type="cactus", to="bob_test", note="С праздником!", prepay=True).json
        self.assertEqual(before - answer["balance"], 35 + rules.mint_cost("cactus"))
        message = bob.events("new_message")[-1]
        self.assertEqual((message["kind"], message["gift"]["type"], message["gift"]["note"]), ("gift", "cactus", "С праздником!"))
        self.assertTrue(message["gift"]["mine"])
        self.assertEqual(message["gift"]["sender"]["username"], "alice_test")
        self.assertEqual(bob.act(f"/api/gifts/{answer['gift']['id']}/mint").json["cost"], 0)
        history = self.alice.get(f"/api/conversations/{answer['conversation_id']}/messages").json["messages"]
        self.assertIsNotNone(history[0]["gift"]["model"], "the card in the chat shows the upgraded gift")
        self.assertNotIn("sell", history[0]["gift"], "prices of actions are for the owner only")

    def test_gift_cards_in_the_chat_follow_the_gift(self):
        bob = Person(self, "bob_test", "Bob")
        gift = self.alice.act("/api/gifts/buy", type="cactus", to="bob_test", prepay=True).json["gift"]
        self.alice.connect(self)
        bob.connect(self)
        bob.act(f"/api/gifts/{gift['id']}/mint")
        for person, mine in ((self.alice, False), (bob, True)):
            seen = person.events("gift_updated")[0]["gift"]
            self.assertEqual((seen["id"], bool(seen["model"]), seen["mine"], "sell" in seen), (gift["id"], True, mine, mine))

    def test_anonymous_gifts_hide_the_sender_from_everyone(self):
        bob = Person(self, "bob_test", "Bob")
        self.alice.act("/api/gifts/buy", type="donut", to="bob_test", anonymous=True)
        gift = next(item for item in bob.gifts()["items"] if item["type"] == "donut")
        self.assertTrue(gift["anonymous"])
        self.assertIsNone(gift["sender"])

    def test_money_and_ownership_are_enforced(self):
        bob = Person(self, "bob_test", "Bob")
        gift = self.collectible(self.alice)
        self.set_balance(self.alice, 5)
        self.assertEqual(self.alice.act("/api/gifts/buy", type="donut").json["code"], "not_enough")
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/level", cost=gift["costs"]["level"]).status_code, 200 if gift["costs"]["level"] <= 5 else 400)
        self.assertEqual(self.alice.act("/api/gifts/buy", type="../boo").json["code"], "bad_request")
        for path, body in (
            (f"/api/gifts/{gift['id']}/sell", {"price": gift["sell"]}), (f"/api/gifts/{gift['id']}/level", {"cost": 1}),
            (f"/api/gifts/{gift['id']}/reroll", {"part": "symbol"}), (f"/api/gifts/{gift['id']}/transfer", {"to": "bob_test"}),
            (f"/api/gifts/{gift['id']}/settings", {"worn": True}),
            ("/api/gifts/upgrader", {"ids": [gift["id"]], "target": {"type": "hole"}, "chance": 0.1}),
        ):
            self.assertEqual(bob.act(path, **body).json["code"], "gift_gone", path)
        self.assertEqual(self.alice.client.post("/api/gifts/buy", json={"type": "donut", "key": key()}).status_code, 400, "CSRF token is required")

    def test_leveling(self):
        gift = self.collectible(self.alice, model="marshmallow", backdrop="mint", symbol="heart")
        spent = 0
        for _ in range(200):
            if gift["level"] == rules.MAX_LEVEL:
                break
            answer = self.alice.act(f"/api/gifts/{gift['id']}/level", cost=gift["costs"]["level"]).json
            self.assertEqual(answer["from"], gift["level"])
            self.assertEqual(answer["success"], answer["roll"] < rules.LEVEL_CHANCE[gift["level"]])
            self.assertEqual(answer["to"], gift["level"] + 1 if answer["success"] else rules.level_after_failure(gift["level"]))
            spent += answer["cost"]
            gift = answer["gift"]
        self.assertGreater(spent, 0)
        self.sql(("UPDATE gift_items SET level = 10 WHERE id = ?", (gift["id"],)))
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/level", cost=1).json["code"], "gift_max")
        self.sql(("UPDATE gift_items SET level = 2 WHERE id = ?", (gift["id"],)))
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/level", cost=1).json["code"], "odds_changed")

    def test_reroll_always_changes_the_part(self):
        gift = self.collectible(self.alice)
        for part in ("backdrop", "symbol") * 4:
            before = self.alice.get(f"/api/gifts/{gift['id']}").json["gift"]
            after = self.alice.act(f"/api/gifts/{gift['id']}/reroll", part=part).json["gift"]
            self.assertNotEqual(before[part], after[part])
            self.assertEqual(before["model"], after["model"])

    def test_sell_and_transfer(self):
        bob = Person(self, "bob_test", "Bob")
        bob.connect(self)
        gift = self.collectible(self.alice)
        regular = self.buy(self.alice, "donut")
        self.assertEqual(self.alice.act(f"/api/gifts/{regular['id']}/transfer", to="bob_test").json["code"], "gift_regular")
        self.alice.post(f"/api/gifts/{gift['id']}/settings", worn=True, pinned=True)
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/transfer", to="bob_test").status_code, 200)
        self.assertEqual(bob.events("new_message")[-1]["meta"]["action"], "transfer")
        self.assertIsNone(self.alice.get("/api/me").json["user"]["worn"], "a transferred gift is no longer worn")
        self.assertEqual(self.alice.act(f"/api/gifts/{gift['id']}/sell", price=gift["sell"]).json["code"], "gift_gone")
        balance = bob.gifts()["balance"]
        self.assertEqual(bob.act(f"/api/gifts/{gift['id']}/sell", price=gift["sell"] + 1).json["code"], "odds_changed")
        self.assertEqual(bob.act(f"/api/gifts/{gift['id']}/sell", price=gift["sell"]).json["balance"], balance + gift["sell"])
        self.assertEqual(self.alice.get("/api/boo").json["history"][0]["reason"], "gift")

    def test_cauldron(self):
        gifts = [self.collectible(self.alice, model="marshmallow") for _ in range(3)]
        ids, stake = [gift["id"] for gift in gifts], sum(gift["value"] for gift in gifts)
        odds = self.alice.post("/api/gifts/craft/odds", ids=ids).json
        self.assertAlmostEqual(sum(odds["tiers"].values()), 1.0, places=6)
        self.assertIn("mythic", odds["tiers"])
        regular = self.buy(self.alice, "boo")["id"]
        for wrong in (ids[:1], ids + ids[:1], [ids[0], ids[0]], ids + [regular, regular], "x", None):
            self.assertEqual(self.alice.act("/api/gifts/craft", ids=wrong, stake=stake).json["code"], "gift_count")
        self.assertEqual(self.alice.act("/api/gifts/craft", ids=[ids[0], regular], stake=stake).json["code"], "gift_regular")
        self.assertEqual(self.alice.act("/api/gifts/craft", ids=ids, stake=stake - 1).json["code"], "odds_changed")
        answer = self.alice.act("/api/gifts/craft", ids=ids, stake=stake).json
        self.assertEqual(answer["gift"]["number"], gifts[0]["number"])
        self.assertIn(answer["gift"]["backdrop"], [gift["backdrop"] for gift in gifts])
        self.assertIn(answer["gift"]["symbol"], [gift["symbol"] for gift in gifts])
        left = {gift["id"] for gift in self.alice.gifts()["items"]}
        self.assertFalse(left & set(ids))
        self.assertIn(answer["gift"]["id"], left)

    def test_upgrader(self):
        wins, target = 0, {"type": "loaf", "model": None}
        for _ in range(60):
            gift = self.buy(self.alice, "boo")
            answer = self.alice.act("/api/gifts/upgrader", ids=[gift["id"]], boo=10, target=target, chance=rules.upgrader_chance(60, 100)).json
            self.assertEqual(answer["win"], answer["roll"] < answer["chance"])
            self.assertEqual(rules.Roller(answer["proof"]["server_seed"], "test-seed").next(), answer["roll"])
            self.assertEqual(bool(answer["gift"]), answer["win"])
            wins += answer["win"]
        self.assertTrue(18 <= wins <= 48, wins)
        owned = [gift["type"] for gift in self.alice.gifts()["items"]]
        self.assertEqual((owned.count("loaf"), owned.count("boo")), (wins, 1))
        gift = self.buy(self.alice, "boo")
        for body, code in (
            ({"target": {"type": "donut"}, "chance": 1.0}, "target_cheap"), ({"target": {"type": "hole"}, "chance": 0.0046}, "target_far"),
            ({"target": target, "chance": 0.9}, "odds_changed"), ({"target": target, "boo": -5, "chance": 0.4}, "bad_request"),
            ({"target": target, "boo": 1.5, "chance": 0.4}, "bad_request"), ({"target": target, "ids": [], "chance": 0.4}, "gift_count"),
            ({"target": {"type": "loaf", "model": "nope"}, "chance": 0.4}, "bad_request"),
            ({"target": {"type": "boo", "model": "holo"}, "chance": 0.0597}, "bad_request"),  # mythic: cauldron only
        ):
            self.assertEqual(self.alice.act("/api/gifts/upgrader", **{"ids": [gift["id"]], **body}).json["code"], code, body)
        self.assertIn(gift["id"], [item["id"] for item in self.alice.gifts()["items"]], "refused requests do not burn anything")

    def test_zones_move_the_win_but_never_change_the_chance(self):
        points = [(step + 0.5) / 2000 for step in range(2000)]  # evenly round the wheel
        for chance in (0.01, 0.37, 0.8):
            for zones in range(1, rules.UPGRADER_MAX_ZONES + 1):
                for turn in (0, 1234, 7500, 9999):
                    won = sum(rules.lands_in_zone(roll, chance, zones, turn) for roll in points) / len(points)
                    self.assertAlmostEqual(won, chance, delta=0.004, msg=(chance, zones, turn))
        self.assertTrue(rules.lands_in_zone(0.2, 0.25))
        self.assertFalse(rules.lands_in_zone(0.3, 0.25))
        # The pointer stops at roll - chance / 2: with the green on the left that is three quarters round.
        self.assertTrue(rules.lands_in_zone(0.75 + 0.125, 0.25, 1, 7500))
        self.assertFalse(rules.lands_in_zone(0.125, 0.25, 1, 7500))

    def test_upgrader_with_several_turned_zones(self):
        target, chance = {"type": "loaf", "model": None}, rules.upgrader_chance(60, 100)
        for step in range(12):
            gift = self.buy(self.alice, "boo")
            zones, turn = 1 + step % 5, (step * 2500) % 10000
            answer = self.alice.act("/api/gifts/upgrader", ids=[gift["id"]], boo=10, target=target, chance=chance, zones=zones, turn=turn).json
            self.assertEqual((answer["zones"], answer["turn"], answer["chance"]), (zones, turn, chance))
            self.assertEqual(answer["win"], rules.lands_in_zone(answer["roll"], chance, zones, turn))
            self.assertEqual(rules.Roller(answer["proof"]["server_seed"], "test-seed").next(), answer["roll"])
            self.assertEqual(bool(answer["gift"]), answer["win"])
        gift = self.buy(self.alice, "boo")
        for wrong in ({"zones": 0}, {"zones": 6}, {"zones": "2"}, {"zones": True}, {"turn": -1}, {"turn": 10000}, {"turn": 2.5}):
            body = {"ids": [gift["id"]], "target": target, "chance": rules.upgrader_chance(50, 100), **wrong}
            self.assertEqual(self.alice.act("/api/gifts/upgrader", **body).json["code"], "bad_request", wrong)
        self.assertIn(gift["id"], [item["id"] for item in self.alice.gifts()["items"]], "refused requests do not burn anything")

    def test_limited_gifts_run_out(self):
        self.sql("INSERT INTO gift_counters (gift_type, sold) VALUES ('hole', 499)")
        bob = Person(self, "bob_test", "Bob")
        bob.connect(self)
        self.buy(self.alice, "hole")
        self.assertEqual(bob.events("gift_sold"), [{"type": "hole", "sold": 500}])
        before = self.alice.gifts()["balance"]
        self.assertEqual(self.alice.act("/api/gifts/buy", type="hole").json["code"], "sold_out")
        crown = self.buy(self.alice, "crown")
        chance = rules.upgrader_chance(2500, 10000)
        self.assertEqual(self.alice.act("/api/gifts/upgrader", ids=[crown["id"]], target={"type": "hole"}, chance=chance).json["code"], "sold_out")
        self.assertEqual(self.alice.gifts()["balance"], before - 2500)

    def test_profile_shows_only_open_gifts(self):
        bob = Person(self, "bob_test", "Bob")
        gift = self.collectible(self.alice)
        self.alice.post(f"/api/gifts/{gift['id']}/settings", worn=True)
        shown = bob.get("/api/users/alice_test").json["user"]["worn"]
        self.assertEqual((shown["type"], shown["model"]), ("boo", gift["model"]))
        self.assertEqual(len(bob.get("/api/users/alice_test/gifts").json["gifts"]), 2)
        self.alice.post(f"/api/gifts/{gift['id']}/settings", hidden=True)
        self.assertEqual(len(bob.get("/api/users/alice_test/gifts").json["gifts"]), 1)
        self.assertEqual(bob.get(f"/api/gifts/{gift['id']}").status_code, 404)
        self.assertEqual(self.alice.get(f"/api/gifts/{gift['id']}").status_code, 200)

    def test_daily_bonus_once_a_day_with_a_streak(self):
        amounts = app.config["BOO_DAILY"]
        first = self.alice.act("/api/gifts/daily").json
        self.assertEqual(first["amount"], amounts[0])
        self.assertEqual(self.alice.act("/api/gifts/daily").json["code"], "bonus_taken")
        from datetime import datetime, timedelta, timezone
        yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
        self.sql(("UPDATE daily_bonus SET last_day = ? WHERE user_id = ?", (yesterday, self.alice.id)))
        self.assertEqual(self.alice.act("/api/gifts/daily").json["amount"], amounts[1])
        self.sql("UPDATE daily_bonus SET last_day = '2020-01-01', streak = 40")
        self.assertEqual(self.alice.act("/api/gifts/daily").json["amount"], amounts[0])

    def run_together(self, person, jobs):
        """Fire requests at the same moment from separate connections of one account."""
        with person.client.session_transaction() as session:
            data = dict(session)
        barrier = threading.Barrier(len(jobs))

        def work(job):
            client = app.test_client()
            with client.session_transaction() as session:
                session.update(data)
            barrier.wait()
            answer = client.post(job[0], json=job[1], headers={"X-CSRF-Token": person.csrf})
            return answer.status_code, answer.json

        with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
            return list(pool.map(work, jobs))

    def test_simultaneous_requests_cannot_double_spend(self):
        self.set_balance(self.alice, 50)
        answers = self.run_together(self.alice, [("/api/gifts/buy", {"type": "boo", "key": key()}) for _ in range(5)])
        self.assertEqual(sorted(code for code, _ in answers), [200, 400, 400, 400, 400])
        self.assertEqual(self.alice.gifts()["balance"], 0)

        gift = next(gift for gift in self.alice.gifts()["items"] if gift["origin"] == "shop")
        jobs = [(f"/api/gifts/{gift['id']}/sell", {"price": gift["sell"], "key": key()}) for _ in range(4)]
        self.assertEqual(sorted(code for code, _ in self.run_together(self.alice, jobs)), [200, 404, 404, 404])
        self.assertEqual(self.alice.gifts()["balance"], gift["sell"])

        self.set_balance(self.alice, 1000)
        gift = self.buy(self.alice, "boo")
        body = {"ids": [gift["id"]], "boo": 0, "target": {"type": "loaf"}, "chance": rules.upgrader_chance(50, 100),
                "client_seed": "s", "seed_hash": self.alice.gifts()["seed_hash"], "key": key()}
        same = self.run_together(self.alice, [("/api/gifts/upgrader", body)] * 4)
        self.assertEqual({code for code, _ in same}, {200})
        self.assertEqual(len({answer["roll"] for _, answer in same}), 1, "one key, one roll")


if __name__ == "__main__":
    unittest.main()
