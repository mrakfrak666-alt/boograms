import sqlite3
from contextlib import closing

from app import app, initialize_database
from tests.helpers import BoogramTest, Person, key

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 200
WEBM = b"\x1aE\xdf\xa3" + b"0" * 200


class ChatTests(BoogramTest):
    def pair(self):
        alice, bob = Person(self, "alice_test", "Alice"), Person(self, "bob_test", "Bob")
        chat = alice.chat_with(bob)
        alice.connect(self), bob.connect(self)
        return alice, bob, chat

    def messages(self, person, chat, query=""):
        return person.get(f"/api/conversations/{chat}/messages{query}").json["messages"]

    def test_first_visit_greets_once_and_the_service_chat_is_read_only(self):
        alice = Person(self, "alice_test", "Alice", language="uk")
        chats = alice.start["conversations"]
        self.assertEqual([chat["username"] for chat in chats], ["_boogram"])
        self.assertTrue(chats[0]["read_only"])
        self.assertEqual(chats[0]["unread"], 3)
        history = self.messages(alice, chats[0]["id"])
        self.assertEqual([message["kind"] for message in history], ["text", "gift", "text"])
        self.assertIn("Привіт, Alice", history[0]["text"])
        self.assertTrue(history[1]["gift"]["prepaid"])
        again = alice.post("/api/bootstrap", language="ru").json
        self.assertEqual(len(again["gifts"]["items"]), 1)
        self.assertEqual(again["gifts"]["balance"], app.config["BOO_WELCOME"])
        alice.connect(self)
        self.assertEqual(alice.send(chats[0]["id"], "hello")["code"], "read_only")

    def test_system_accounts_cannot_be_found_or_signed_in_to(self):
        alice = Person(self, "alice_test")
        for name in ("_boogram", "_saved"):
            self.assertEqual(alice.post("/api/conversations", username=name).status_code, 404)
            self.assertEqual(alice.get(f"/api/users/{name}").status_code, 404)
        self.assertEqual(alice.get("/api/users?q=boogram").json["users"], [])
        guest = app.test_client()
        csrf = guest.get("/api/me").json["csrf_token"]
        for password in ("", "!", "valid-password-123"):
            answer = guest.post("/api/login", json={"username": "_boogram", "password": password}, headers={"X-CSRF-Token": csrf})
            self.assertEqual(answer.status_code, 401)

    def test_saved_messages_are_private_notes(self):
        alice = Person(self, "alice_test")
        saved = alice.post("/api/conversations/saved").json["conversation"]
        self.assertTrue(saved["saved"])
        self.assertEqual(alice.post("/api/conversations/saved").json["conversation"]["id"], saved["id"])
        alice.connect(self)
        self.assertTrue(alice.send(saved["id"], "note")["message"]["read"])
        self.assertEqual([item["text"] for item in self.messages(alice, saved["id"])], ["note"])

    def test_reply_edit_reaction_delete_reach_both_people(self):
        alice, bob, chat = self.pair()
        first = alice.send(chat, "first")["message"]
        reply = bob.send(chat, "second", reply_to=first["id"])["message"]
        self.assertEqual(reply["reply"]["text"], "first")
        self.assertEqual(alice.events("new_message")[-1]["reply"]["sender_id"], alice.id)

        self.assertEqual(bob.post(f"/api/messages/{first['id']}", "PATCH", text="hacked").status_code, 403)
        self.assertEqual(alice.post(f"/api/messages/{first['id']}", "PATCH", text="").status_code, 400)
        self.assertEqual(alice.post(f"/api/messages/{first['id']}", "PATCH", text="fixed").status_code, 200)
        update = bob.events("message_updated")[-1]
        self.assertEqual((update["text"], update["edited"], update["from"]), ("fixed", True, "them"))

        for emoji in ("🔥", "❤️"):
            self.assertEqual(bob.post(f"/api/messages/{first['id']}/reaction", emoji=emoji).status_code, 200)
        self.assertEqual(alice.events("message_updated")[-1]["reactions"], [{"user_id": bob.id, "emoji": "❤️"}])
        self.assertEqual(bob.post(f"/api/messages/{first['id']}/reaction", emoji="<b>").status_code, 400)
        bob.post(f"/api/messages/{first['id']}/reaction", emoji=None)
        self.assertEqual(self.messages(alice, chat)[0]["reactions"], [])

        self.assertEqual(alice.post(f"/api/messages/{first['id']}", "DELETE").status_code, 200)
        self.assertEqual(bob.events("message_deleted"), [{"conversation_id": chat, "id": first["id"]}])
        left = self.messages(bob, chat)
        self.assertEqual([(item["text"], item["reply"]) for item in left], [("second", None)])

    def test_outsiders_cannot_touch_a_chat(self):
        alice, bob, chat = self.pair()
        eve = Person(self, "eve_test")
        eve.connect(self)
        message = alice.send(chat, "secret")["message"]["id"]
        self.assertEqual(eve.get(f"/api/conversations/{chat}/messages").status_code, 404)
        self.assertEqual(eve.get(f"/api/conversations/{chat}/media").status_code, 404)
        self.assertEqual(eve.send(chat, "hi")["code"], "conversation_not_found")
        self.assertEqual(eve.post(f"/api/messages/{message}", "PATCH", text="x").status_code, 404)
        self.assertEqual(eve.post(f"/api/messages/{message}", "DELETE").status_code, 404)
        self.assertEqual(eve.post(f"/api/messages/{message}/reaction", emoji="🔥").status_code, 404)
        self.assertEqual(eve.post(f"/api/conversations/{chat}/clear", for_both=True).status_code, 404)
        self.assertEqual(eve.post(f"/api/conversations/{chat}/pin", message_id=message).status_code, 404)
        self.assertEqual(eve.get("/api/search?q=secret").json["messages"], [])
        bob.socket.get_received()
        eve.socket.emit("typing", {"conversation_id": chat, "action": "typing"})
        self.assertEqual(bob.events("typing"), [])

    def test_read_marks_typing_and_unread_counters(self):
        alice, bob, chat = self.pair()
        sent = [alice.send(chat, text)["message"] for text in ("one", "two")]
        self.assertFalse(sent[0]["read"])
        self.assertEqual(self.of(bob, chat)["unread"], 2)
        bob.socket.emit("mark_read", {"conversation_id": chat, "up_to": sent[0]["id"]})
        self.assertEqual(alice.events("messages_read"), [{"conversation_id": chat, "reader_id": bob.id, "up_to": sent[0]["id"]}])
        self.assertEqual(self.of(bob, chat)["unread"], 1)
        self.assertEqual([item["read"] for item in self.messages(alice, chat)], [True, False])
        self.assertFalse(self.of(alice, chat)["last"]["read"])
        self.messages(bob, chat)
        self.assertEqual(self.of(bob, chat)["unread"], 0)
        self.assertTrue(self.of(alice, chat)["last"]["read"])
        bob.socket.emit("typing", {"conversation_id": chat, "action": "voice"})
        self.assertEqual(alice.events("typing"), [{"conversation_id": chat, "user_id": bob.id, "action": "voice"}])

    def of(self, person, chat):
        return next(item for item in person.get("/api/conversations").json["conversations"] if item["id"] == chat)

    def test_photos_and_voice_are_checked_and_private(self):
        alice, bob, chat = self.pair()
        eve = Person(self, "eve_test")

        def upload(person, data, kind, chat_id=chat):
            return person.client.post(f"/api/media?kind={kind}&conversation_id={chat_id}", data=data, headers={"X-CSRF-Token": person.csrf})

        self.assertEqual(upload(alice, b"<svg onload=alert(1)>" + b" " * 100, "photo").status_code, 400)
        self.assertEqual(upload(alice, WEBM, "photo").status_code, 400)
        self.assertEqual(upload(alice, b"\xff\xd8\xff" + b"0" * 4_000_000, "photo").status_code, 413)
        self.assertEqual(upload(eve, JPEG, "photo").status_code, 404)
        self.assertEqual(alice.client.post(f"/api/media?kind=photo&conversation_id={chat}", data=JPEG).status_code, 400)
        photo = upload(alice, JPEG, "photo").json["id"]
        voice = upload(alice, WEBM, "voice").json["id"]
        self.assertEqual(alice.send(chat, "look", kind="photo", meta={"media": photo, "w": 100, "h": 50})["message"]["meta"]["w"], 100)
        wave = alice.send(chat, kind="voice", meta={"media": voice, "duration": 2.55, "wave": [1, 99, "x", 31]})["message"]["meta"]
        self.assertEqual((wave["duration"], wave["wave"]), (2.5, [1, 0, 0, 31]))
        self.assertEqual(bob.send(chat, kind="photo", meta={"media": photo})["code"], "file_type", "only the uploader can post a file")
        shown = bob.get(f"/media/{photo}")
        self.assertEqual((shown.status_code, shown.data, shown.mimetype), (200, JPEG, "image/jpeg"))
        self.assertIn("sandbox", shown.headers["Content-Security-Policy"])
        self.assertEqual(eve.get(f"/media/{photo}").status_code, 404)
        self.assertEqual(app.test_client().get(f"/media/{photo}").status_code, 401)
        self.assertEqual(len(bob.get(f"/api/conversations/{chat}/media?kind=voice").json["media"]), 1)

    def test_stickers_and_unknown_kinds(self):
        alice, _, chat = self.pair()
        self.assertTrue(alice.send(chat, kind="sticker", meta={"sticker": "hi"})["ok"])
        self.assertFalse(alice.send(chat, kind="sticker", meta={"sticker": "../../etc"})["ok"])
        self.assertFalse(alice.send(chat, "x", kind="gift", meta={"gift": "1"})["ok"], "gift messages only come from the shop")
        self.assertFalse(alice.send(chat, "x" * 2001)["ok"])

    def test_forwarding_copies_files_and_keeps_the_author(self):
        alice, bob, chat = self.pair()
        eve = Person(self, "eve_test", "Eve")
        other = bob.chat_with(eve)
        photo = alice.client.post(f"/api/media?kind=photo&conversation_id={chat}", data=JPEG, headers={"X-CSRF-Token": alice.csrf}).json["id"]
        message = alice.send(chat, "caption", kind="photo", meta={"media": photo})["message"]["id"]
        request = {"key": key(), "to": [other]}
        for _ in range(2):
            self.assertEqual(bob.post(f"/api/messages/{message}/forward", **request).status_code, 200)
        copies = self.messages(eve, other)
        self.assertEqual([(item["text"], item["meta"]["fwd"]) for item in copies], [("caption", "Alice")])
        self.assertEqual(eve.get(f"/media/{copies[0]['meta']['media']}").data, JPEG)
        self.assertEqual(eve.get(f"/media/{photo}").status_code, 404)
        self.assertEqual(eve.post(f"/api/messages/{message}/forward", key=key(), to=[other]).status_code, 404)
        self.assertEqual(bob.post(f"/api/messages/{message}/forward", key=key(), to=[alice.start["conversations"][0]["id"]]).status_code, 404)

    def test_profile_changes_are_announced(self):
        alice, bob, _ = self.pair()
        avatar = alice.client.post("/api/media?kind=avatar", data=JPEG, headers={"X-CSRF-Token": alice.csrf}).json["id"]
        user = alice.post("/api/me", "PATCH", display_name="  Alice   Cooper ", bio="hi", avatar=avatar).json["user"]
        self.assertEqual((user["display_name"], user["bio"], user["avatar"]), ("Alice Cooper", "hi", f"/media/{avatar}"))
        self.assertEqual(bob.events("person_updated")[-1]["user"]["display_name"], "Alice Cooper")
        self.assertEqual(bob.get(f"/media/{avatar}").status_code, 200)
        self.assertEqual(alice.post("/api/me", "PATCH", bio="x" * 141).status_code, 400)
        self.assertEqual(bob.post("/api/me", "PATCH", avatar=avatar).status_code, 400)

    def test_pin_mute_clear_and_search(self):
        alice, bob, chat = self.pair()
        message = alice.send(chat, "Привет, МИР 100%")["message"]["id"]
        self.assertTrue(alice.post(f"/api/conversations/{chat}/prefs", pinned=True, muted=True).json["conversation"]["pinned"])
        self.assertEqual(alice.get("/api/conversations").json["conversations"][0]["id"], chat)
        self.assertFalse(self.of(bob, chat)["pinned"])
        self.assertEqual(bob.post(f"/api/conversations/{chat}/pin", message_id=message).status_code, 200)
        self.assertEqual(self.of(alice, chat)["pinned_message"], message)
        for query, found in (("привет", 1), ("100%", 1), ("1%0", 0), ("_ривет", 0)):
            self.assertEqual(len(bob.client.get("/api/search", query_string={"q": query}).json["messages"]), found, query)
        alice.post(f"/api/conversations/{chat}/clear")
        self.assertNotIn(chat, [item["id"] for item in alice.get("/api/conversations").json["conversations"]])
        self.assertEqual(self.messages(alice, chat), [])
        self.assertEqual(len(self.messages(bob, chat)), 1)
        bob.send(chat, "again")
        self.assertEqual([item["text"] for item in self.messages(alice, chat)], ["again"])
        alice.post(f"/api/conversations/{chat}/clear", for_both=True)
        self.assertEqual(self.messages(bob, chat), [])
        self.assertIsNone(self.of(bob, chat)["pinned_message"])

    def test_history_comes_in_pages(self):
        alice, bob, chat = self.pair()
        self.sql(*[
            ("INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)", (chat, alice.id, f"m{i}", "2026-01-01T00:00:00+00:00"))
            for i in range(130)
        ])
        page = bob.get(f"/api/conversations/{chat}/messages").json
        self.assertEqual((len(page["messages"]), page["more"], page["messages"][-1]["text"]), (60, True, "m129"))
        older = bob.get(f"/api/conversations/{chat}/messages?before={page['messages'][0]['id']}").json
        self.assertEqual((older["messages"][0]["text"], older["messages"][-1]["text"]), ("m10", "m69"))
        target = older["messages"][0]["id"]
        around = bob.get(f"/api/conversations/{chat}/messages?around={target}").json["messages"]
        self.assertIn(target, [item["id"] for item in around])
        self.assertEqual(around[-1]["text"], "m129")

    def test_username_search_treats_underscore_literally(self):
        alice = Person(self, "alice_test")
        Person(self, "aliceXtest"), Person(self, "alice_two")
        found = [user["username"] for user in alice.get("/api/users?q=alice_").json["users"]]
        self.assertEqual(found, ["alice_two"])

    def test_large_json_is_refused(self):
        alice = Person(self, "alice_test")
        self.assertEqual(alice.post("/api/me", "PATCH", bio="x" * 70_000).status_code, 413)


class UpgradeFromFirstReleaseTests(BoogramTest):
    """A database created by the first public version must keep its people and messages."""

    OLD = """
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL COLLATE NOCASE UNIQUE, display_name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, participant_low INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, participant_high INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL, UNIQUE(participant_low, participant_high), CHECK(participant_low < participant_high));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE message_reads (message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, read_at TEXT NOT NULL, PRIMARY KEY(message_id, user_id));
    INSERT INTO users VALUES (1, 'old_alice', 'Old Alice', 'x', '2026-11-16T00:00:00+00:00'), (2, 'old_bob', 'Old Bob', 'x', '2026-11-16T00:00:00+00:00');
    INSERT INTO conversations VALUES (1, 1, 2, '2026-11-16T00:00:00+00:00');
    INSERT INTO messages VALUES (1, 1, 2, 'from the old days', '2026-11-16T00:00:00+00:00');
    CREATE TABLE gifts (id TEXT PRIMARY KEY, sender_id INTEGER NOT NULL REFERENCES users(id), recipient_id INTEGER NOT NULL REFERENCES users(id), conversation_id INTEGER NOT NULL REFERENCES conversations(id), gift_type TEXT NOT NULL, price INTEGER NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO gifts VALUES ('00000000-0000-4000-8000-000000000001', 2, 1, 1, 'heart', 100, '2026-11-17T00:00:00+00:00');
    """

    def test_old_data_survives_and_opens(self):
        if app.config["DATABASE_URL"]:
            self.skipTest("SQLite only")
        path = f"{self.temp.name}/old.sqlite3"
        with closing(sqlite3.connect(path)) as db:
            db.executescript(self.OLD)
        for _ in range(2):
            initialize_database(path)
        app.config["DATABASE_PATH"] = path
        client = app.test_client()
        csrf = client.get("/api/me").json["csrf_token"]
        with client.session_transaction() as session:
            session["user_id"] = 1
        start = client.post("/api/bootstrap", json={}, headers={"X-CSRF-Token": csrf}).json
        self.assertEqual({chat["username"] for chat in start["conversations"]}, {"old_bob", "_boogram"})
        history = client.get("/api/conversations/1/messages").json["messages"]
        self.assertEqual((history[0]["text"], history[0]["kind"]), ("from the old days", "text"))
        old = [gift for gift in start["gifts"]["items"] if gift["id"].endswith("0001")]
        self.assertEqual([(gift["type"], gift["value"], gift["sender"]["username"]) for gift in old], [("loaf", 100, "old_bob")])
        self.assertEqual([(name["name"], name["main"]) for name in start["gifts"]["names"]], [("old_alice", True)])
        self.assertEqual(client.get("/api/users/old_bob").json["names"][0]["name"], "old_bob")
