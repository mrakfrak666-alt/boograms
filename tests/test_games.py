import json
import time
from datetime import datetime, timedelta, timezone

import games
import games_api
from app import app
from tests.helpers import BoogramTest, Person, key


def ago(**parts):
    return (datetime.now(timezone.utc) - timedelta(**parts)).isoformat(timespec="seconds")


class GameTests(BoogramTest):
    def setUp(self):
        super().setUp()
        app.config["BOO_GAMES_DAILY"] = 100

    def round(self, game="run", score=1000, seconds=60, **more):
        return {"key": key(), "game": game, "score": score, "seconds": seconds, **more}

    def play(self, person, *rounds):
        answer = person.act("/api/games/results", results=list(rounds))
        self.assertEqual(answer.status_code, 200, answer.json)
        return answer.json

    def rested(self, person, **parts):
        """As if this person had last played this long ago; the allowance stays as it is."""
        self.sql(("UPDATE arcade SET played_to = ? WHERE user_id = ?", (ago(**parts), person.id)))

    def test_a_round_is_paid_once(self):
        alice = Person(self, "alice_test")
        self.assertEqual(alice.start["arcade"]["left"], 100)
        self.assertEqual(alice.start["arcade"]["best"], {})
        self.assertEqual(alice.start["arcade"]["rules"]["run"], {"rate": 40, "most": 40})
        self.rested(alice, hours=1)
        before, first = alice.gifts()["balance"], self.round()
        answer = self.play(alice, first)
        self.assertEqual(answer["results"], [{"key": first["key"], "reward": 25, "status": "counted"}])
        self.assertEqual((answer["earned"], answer["balance"], answer["arcade"]["left"]), (25, before + 25, 75))
        self.assertEqual(answer["arcade"]["best"], {"run": {"best": 1000, "week": 1000}})
        again = self.play(alice, first)  # the answer was lost, so the phone asks once more
        self.assertEqual([item["status"] for item in again["results"]], ["repeated"])
        self.assertEqual((again["earned"], again["balance"]), (0, before + 25))
        ledger = alice.get("/api/boo").json["history"]
        self.assertEqual([(row["delta"], row["reason"]) for row in ledger if row["reason"].startswith("game")], [(25, "game_run")])

    def test_somebody_elses_key_brings_nothing(self):
        alice, bob = Person(self, "alice_test"), Person(self, "bob_test")
        for person in (alice, bob):
            self.rested(person, hours=1)
        first = self.round()
        self.play(alice, first)
        answer = self.play(bob, first)
        self.assertEqual((answer["results"][0]["status"], answer["earned"], answer["arcade"]["best"]), ("repeated", 0, {}))

    def test_the_allowance_is_shared_and_fills_up_slowly(self):
        alice = Person(self, "alice_test")
        self.rested(alice, hours=5)
        answer = self.play(alice, self.round(score=4000), self.round("jar", 4000), self.round("tower", 600), self.round("match", 8000), self.round("walk", 30, 100))
        self.assertEqual([item["reward"] for item in answer["results"]], [40, 40, 20, 0, 0])
        self.assertEqual(answer["arcade"]["left"], 0)
        self.assertEqual(answer["arcade"]["best"]["match"], {"best": 8000, "week": 8000}, "records count without a reward too")
        self.assertNotIn("walk", answer["arcade"]["best"])
        self.sql(("UPDATE arcade SET filled_at = ? WHERE user_id = ?", (ago(hours=12), alice.id)))
        self.assertEqual(alice.post("/api/bootstrap").json["arcade"]["left"], 50)
        self.sql(("UPDATE arcade SET filled_at = ? WHERE user_id = ?", (ago(days=30), alice.id)))
        self.assertEqual(alice.post("/api/bootstrap").json["arcade"]["left"], 200)

    def test_impossible_results_bring_nothing(self):
        alice = Person(self, "alice_test")
        self.rested(alice, hours=1)
        before = alice.gifts()["balance"]
        answer = self.play(alice, self.round(score=10**9), self.round(score=0), self.round("tower", 61 + 55 * 2, 2), self.round("walk", 5000, 60))
        self.assertEqual({item["status"] for item in answer["results"]}, {"refused"})
        self.assertEqual((answer["balance"], answer["arcade"]["best"], answer["arcade"]["left"]), (before, {}, 100))
        self.assertEqual(self.sql("SELECT MAX(score) AS most FROM arcade_results")[0]["most"], 0)
        for game, rule in games.GAMES.items():
            self.assertTrue(games.possible(game, rule["head"] + rule["pace"] * 60, 60))
            self.assertFalse(games.possible(game, rule["head"] + rule["pace"] * 60 + 1, 60))

    def test_play_time_cannot_overlap(self):
        alice = Person(self, "alice_test")
        fresh = self.play(alice, self.round(seconds=20), self.round(seconds=20), self.round(seconds=20))
        self.assertEqual([item["status"] for item in fresh["results"]], ["counted", "counted", "refused"], "a new account has a little slack, not more")
        bob = Person(self, "bob_test")
        self.rested(bob, hours=2)  # a flight: three rounds of an hour in two hours
        answer = self.play(bob, self.round(score=40, seconds=3600), self.round(score=40, seconds=3600), self.round(score=40, seconds=3600))
        self.assertEqual([item["status"] for item in answer["results"]], ["counted", "counted", "refused"])
        self.rested(bob, days=90)
        self.play(bob, self.round(score=40, seconds=60))
        played_to = games.parse(self.sql(("SELECT played_to FROM arcade WHERE user_id = ?", (bob.id,)))[0]["played_to"])
        self.assertAlmostEqual((datetime.now(timezone.utc) - played_to).total_seconds(), games.PATIENCE.total_seconds() - 60, delta=30)

    def test_strange_requests_are_refused_as_a_whole(self):
        alice = Person(self, "alice_test")
        self.rested(alice, hours=1)
        good = self.round()
        for results in (None, [], {}, "x", [1], [self.round("chess")], [self.round(score=-1)], [self.round(score=1.5)], [self.round(score=True)], [self.round(seconds=10**6)],
                        [self.round(seconds="60")], [{**good, "key": "short"}], [{**good, "key": 5}], [good, {}], [self.round() for _ in range(41)]):
            answer = alice.act("/api/games/results", results=results)
            self.assertEqual((answer.status_code, answer.json["code"]), (400, "bad_request"), results)
        self.assertEqual(self.sql("SELECT COUNT(*) AS total FROM arcade_results")[0]["total"], 0)
        self.assertEqual(app.test_client().post("/api/games/results", json={}).status_code, 401)

    def test_records(self):
        people = [Person(self, f"player_{index:02d}", f"Player {index}") for index in range(24)]
        alice, bob = people[0], people[1]
        for index, person in enumerate(people):
            self.rested(person, hours=1)
            self.play(person, self.round(score=100 + index * 10))
        self.play(alice, self.round(score=50))  # a worse round changes nothing
        board = alice.get("/api/games/top?game=run").json
        self.assertEqual([row["score"] for row in board["top"][:3]], [330, 320, 310])
        self.assertEqual((len(board["top"]), [row["place"] for row in board["top"]][-1]), (20, 20))
        self.assertEqual((board["mine"]["place"], board["mine"]["score"], board["mine"]["me"]), (24, 100, True))
        self.assertEqual(board["mine"]["user"]["username"], "player_00")
        self.assertFalse(any(row["me"] for row in board["top"]))
        alice.chat_with(bob)
        friends = alice.get("/api/games/top?game=run&who=friends").json
        self.assertEqual([(row["place"], row["user"]["username"]) for row in friends["top"]], [(1, "player_01"), (2, "player_00")])
        self.assertEqual(friends["mine"]["place"], 2)
        self.sql("UPDATE arcade_scores SET week = '2020-W01' WHERE week != 'all'")
        self.assertEqual(alice.get("/api/games/top?game=run").json, {"top": [], "mine": None})
        self.assertEqual(alice.get("/api/games/top?game=run&who=all").json["mine"]["place"], 24)
        for query in ("", "?game=walk", "?game=run&who=me", "?game=chess"):
            self.assertEqual(alice.get(f"/api/games/top{query}").status_code, 400, query)

    def test_two_with_the_same_score_the_first_one_leads(self):
        alice, bob = Person(self, "alice_test"), Person(self, "bob_test")
        for person in (bob, alice):
            self.rested(person, hours=1)
            self.play(person, self.round(score=700))
        self.sql(("UPDATE arcade_scores SET reached_at = ? WHERE user_id = ?", (ago(minutes=5), bob.id)))
        board = alice.get("/api/games/top?game=run").json
        self.assertEqual([row["user"]["username"] for row in board["top"]], ["bob_test", "alice_test"])
        self.assertEqual(board["mine"]["place"], 2)

    def test_weeks_start_on_monday(self):
        self.assertEqual(games.week_of(datetime(2026, 12, 27, 23, 59, tzinfo=timezone.utc)), "2026-W52")
        self.assertEqual(games.week_of(datetime(2026, 12, 28, 0, 0, tzinfo=timezone.utc)), "2026-W53")
        self.assertEqual(games.week_of(datetime(2027, 1, 3, 12, 0, tzinfo=timezone.utc)), "2026-W53")


class CityTests(BoogramTest):
    def walk(self, person, at=(1, 0, 2, 0), pets=()):
        return person.socket.emit("city_enter", {"at": list(at), "pets": list(pets)}, callback=True)

    def pair(self):
        alice, bob = Person(self, "alice_test", "Alice"), Person(self, "bob_test", "Bob")
        for person in (alice, bob):
            person.connect(self)
        return alice, bob

    def collectible(self, person):
        self.set_balance(person, 10000)
        gift = person.act("/api/gifts/buy", type="heart").json["gift"]
        return person.act(f"/api/gifts/{gift['id']}/mint").json["gift"]

    def test_people_meet_with_their_own_gifts_only(self):
        alice, bob = self.pair()
        mine, foreign, plain = self.collectible(alice), self.collectible(bob), alice.start["gifts"]["items"][0]
        self.assertEqual(self.walk(alice, pets=[mine["id"], foreign["id"], plain["id"], "nonsense", 5]), {"ok": True, "people": []})
        answer = self.walk(bob, at=(3, 0, 4, 1))
        self.assertEqual(len(answer["people"]), 1)
        person = answer["people"][0]
        self.assertEqual((person["id"], person["display_name"], person["at"], person["title"]), (alice.id, "Alice", [1.0, 0.0, 2.0, 0.0], None))
        self.assertEqual([(pet["id"], pet["model"]) for pet in person["pets"]], [(mine["id"], mine["model"])])
        joined = alice.events("city_joined")
        self.assertEqual([(item["person"]["id"], item["person"]["at"]) for item in joined], [(bob.id, [3.0, 0.0, 4.0, 1.0])])
        self.assertEqual(bob.events("city_joined"), [], "nobody hears about themselves")

    def test_steps_and_waves_reach_the_others(self):
        alice, bob = self.pair()
        self.walk(alice), self.walk(bob)
        alice.socket.get_received(), bob.socket.get_received()
        alice.socket.emit("city_move", {"at": [5, 0, 5, 7]})
        alice.socket.emit("city_move", {"at": [6, 0, 6, 0]})  # too soon after the last one
        self.assertEqual(bob.events("city_moved"), [{"id": alice.id, "at": [5.0, 0.0, 5.0, 0.72]}])
        time.sleep(0.1)
        alice.socket.emit("city_move", {"at": [99999, -80, 6, 0]})
        self.assertEqual(bob.events("city_moved")[0]["at"], [165, -5.0, 6.0, 0.0], "nobody leaves the town")
        alice.socket.emit("city_act", {"act": "emote", "sticker": "hi"})
        alice.socket.emit("city_act", {"act": "emote", "sticker": "hi"})
        alice.socket.emit("city_act", {"act": "fireworks"})
        for wrong in ({"sticker": "<b>"}, {"sticker": 5}, "x", None, {"at": 1}):
            alice.socket.emit("city_act", wrong)
        for wrong in ({"at": [1, 2]}, {"at": ["a", 0, 0, 0]}, {"at": [float("nan"), 0, 0, 0]}, {"at": [True, 0, 0, 0]}, None, {}):
            time.sleep(0.1)
            alice.socket.emit("city_move", wrong)
        received = bob.socket.get_received()
        self.assertEqual([event["args"][0] for event in received if event["name"] == "city_acted"], [
            {"id": alice.id, "act": "emote", "sticker": "hi"}, {"id": alice.id, "act": "fireworks", "sticker": None}])
        self.assertEqual([event for event in received if event["name"] == "city_moved"], [])
        self.assertNotIn("city_moved", [event["name"] for event in alice.socket.get_received()])

    def test_leaving_and_lost_connections(self):
        alice, bob = self.pair()
        self.walk(alice), self.walk(bob)
        alice.socket.get_received()
        bob.socket.emit("city_leave", {})
        self.assertEqual(alice.events("city_left"), [{"id": bob.id}])
        bob.socket.emit("city_move", {"at": [1, 1, 1, 1]})
        self.assertEqual(alice.events("city_moved"), [], "someone who has left cannot walk")
        self.walk(bob)
        alice.socket.get_received()
        bob.socket.disconnect()
        self.assertEqual(alice.events("city_left"), [{"id": bob.id}])
        self.assertEqual(self.walk(alice)["people"], [])

    def test_a_second_tab_takes_over(self):
        alice, bob = self.pair()
        first = alice.socket
        self.walk(bob), self.walk(alice)
        alice.connect(self)
        self.walk(alice, at=(9, 0, 9, 0))
        bob.socket.get_received()
        first.emit("city_move", {"at": [1, 0, 1, 0]})
        first.disconnect()
        self.assertEqual([event["name"] for event in bob.socket.get_received() if event["name"].startswith("city")], [], "the old tab does not matter any more")
        alice.socket.emit("city_move", {"at": [2, 0, 2, 0]})
        self.assertEqual(len(bob.events("city_moved")), 1)

    def test_a_full_town_and_strangers(self):
        alice, bob = self.pair()
        most, games_api.CROWD = games_api.CROWD, 1
        self.addCleanup(setattr, games_api, "CROWD", most)
        self.assertEqual(self.walk(alice)["people"], [])
        self.assertEqual(self.walk(bob), {"ok": True, "people": [], "full": True}, "one can still walk alone")
        self.assertEqual(alice.events("city_joined"), [])
        self.assertEqual(self.walk(alice), {"ok": True, "people": []}, "who is inside may come back")
        self.assertEqual(alice.socket.emit("city_enter", {"at": "here"}, callback=True), {"ok": False})
        self.assertEqual(alice.socket.emit("city_enter", None, callback=True), {"ok": False})

    def test_the_name_over_the_head_is_the_collectible_one(self):
        alice, bob = self.pair()
        self.set_balance(alice, 10000)
        answer = alice.act("/api/names/alice_test/mint")
        self.assertEqual(answer.status_code, 200, answer.json)
        self.walk(alice)
        title = self.walk(bob)["people"][0]["title"]
        self.assertEqual(title["name"], "alice_test")
        self.assertIn(title["model"], json.dumps(alice.start["catalog"]["names"]))
