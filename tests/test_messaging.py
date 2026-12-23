import os
import sqlite3
import tempfile
import unittest
import uuid
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import app as app_module
from app import app, initialize_database, normalize_database_url, socketio, username_policy_issue
from flask import session as flask_session


class MessengerIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = os.path.join(self.temp_dir.name, "test.sqlite3")
        self.original_database_path = app.config["DATABASE_PATH"]
        app.config.update(TESTING=True, DATABASE_PATH=self.database_path, SECRET_KEY="test-only-secret")
        app.extensions["boogram_online_users"].clear()
        initialize_database(self.database_path)
        self.addCleanup(self.cleanup)

    def cleanup(self):
        app.extensions["boogram_online_users"].clear()
        app.config["DATABASE_PATH"] = self.original_database_path
        self.temp_dir.cleanup()

    def register(self, username, display_name, password):
        client = app.test_client()
        csrf = client.get("/api/me").json["csrf_token"]
        response = client.post(
            "/api/register",
            json={"username": username, "display_name": display_name, "password": password},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(response.status_code, 201, response.json)
        return client, response.json["csrf_token"], response.json["user"]

    def test_private_socket_delivery_and_history_survive_login(self):
        alice, alice_csrf, alice_user = self.register("alice_test", "Alice Test", "alice-password-123")
        bob, bob_csrf, bob_user = self.register("bob_test", "Bob Test", "bob-password-123")

        with closing(sqlite3.connect(self.database_path)) as db:
            password_hash = db.execute("SELECT password_hash FROM users WHERE username = 'alice_test'").fetchone()[0]
        self.assertNotEqual(password_hash, "alice-password-123")

        conversation_response = alice.post(
            "/api/conversations",
            json={"username": "bob_test"},
            headers={"X-CSRF-Token": alice_csrf},
        )
        self.assertEqual(conversation_response.status_code, 201, conversation_response.json)
        conversation_id = conversation_response.json["conversation"]["id"]
        bob_conversations = bob.get("/api/conversations").json["conversations"]
        self.assertEqual([item["id"] for item in bob_conversations], [conversation_id])

        alice_socket = socketio.test_client(app, flask_test_client=alice)
        bob_socket = socketio.test_client(app, flask_test_client=bob)
        self.addCleanup(lambda: alice_socket.disconnect() if alice_socket.is_connected() else None)
        self.addCleanup(lambda: bob_socket.disconnect() if bob_socket.is_connected() else None)
        self.assertTrue(alice_socket.is_connected())
        self.assertTrue(bob_socket.is_connected())
        alice_socket.emit("join_conversation", {"conversation_id": conversation_id}, callback=True)
        bob_socket.emit("join_conversation", {"conversation_id": conversation_id}, callback=True)

        sent = alice_socket.emit(
            "send_message",
            {
                "conversation_id": conversation_id,
                "text": "A real message over the socket",
                "csrf_token": alice_csrf,
                "idempotency_key": str(uuid.uuid4()),
            },
            callback=True,
        )
        self.assertTrue(sent["ok"], sent)
        received = [event["args"][0] for event in bob_socket.get_received() if event["name"] == "new_message"]
        self.assertEqual(len(received), 1)
        self.assertEqual(received[0]["text"], "A real message over the socket")
        self.assertEqual(received[0]["sender_id"], alice_user["id"])
        self.assertEqual(received[0]["from"], "them")

        self.assertTrue(alice.get("/api/conversations").json["conversations"][0]["online"])
        self.assertTrue(bob.get("/api/conversations").json["conversations"][0]["online"])
        history = bob.get(f"/api/conversations/{conversation_id}/messages").json["messages"]
        self.assertEqual([message["text"] for message in history], ["A real message over the socket"])
        self.assertEqual(history[0]["sender_id"], alice_user["id"])

        outsider, outsider_csrf, _ = self.register("outsider_test", "Outsider Test", "outsider-password-123")
        self.assertEqual(outsider.get(f"/api/conversations/{conversation_id}/messages").status_code, 404)
        outsider_socket = socketio.test_client(app, flask_test_client=outsider)
        self.addCleanup(lambda: outsider_socket.disconnect() if outsider_socket.is_connected() else None)
        joined = outsider_socket.emit("join_conversation", {"conversation_id": conversation_id}, callback=True)
        self.assertFalse(joined["ok"])
        rejected = outsider_socket.emit(
            "send_message",
            {
                "conversation_id": conversation_id,
                "text": "This must not arrive",
                "csrf_token": outsider_csrf,
                "idempotency_key": str(uuid.uuid4()),
            },
            callback=True,
        )
        self.assertFalse(rejected["ok"])

        alice_socket.disconnect()
        bob_socket.disconnect()
        outsider_socket.disconnect()
        self.assertFalse(alice.get("/api/conversations").json["conversations"][0]["online"])

        returning_alice = app.test_client()
        login_csrf = returning_alice.get("/api/me").json["csrf_token"]
        login = returning_alice.post(
            "/api/login",
            json={"username": "alice_test", "password": "alice-password-123"},
            headers={"X-CSRF-Token": login_csrf},
        )
        self.assertEqual(login.status_code, 200, login.json)
        persisted = returning_alice.get(f"/api/conversations/{conversation_id}/messages").json["messages"]
        self.assertEqual(persisted[0]["text"], "A real message over the socket")

    def test_auth_rejects_missing_csrf_and_malformed_payload(self):
        client = app.test_client()
        csrf = client.get("/api/me").json["csrf_token"]
        missing_csrf = client.post(
            "/api/register",
            json={"username": "csrf_user", "display_name": "CSRF User", "password": "valid-password-123"},
        )
        malformed = client.post(
            "/api/register",
            json=["not", "an", "object"],
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(missing_csrf.status_code, 400)
        self.assertEqual(malformed.status_code, 400)

    def test_registration_username_rules(self):
        valid_usernames = ("Alex_123", "abcde", "A1234")
        invalid_usernames = (
            "12345",
            "ab",
            "abcdefghijklmnopqrstuvwxyz",
            "Alex-123",
            "Алексей",
            " abcde",
            "abcde ",
            "Kbcde",
        )

        for index, username in enumerate(valid_usernames):
            with self.subTest(username=username):
                client = app.test_client()
                csrf = client.get("/api/me").json["csrf_token"]
                response = client.post(
                    "/api/register",
                    json={"username": username, "display_name": f"Valid User {index}", "password": "valid-password-123"},
                    headers={"X-CSRF-Token": csrf},
                )
                self.assertEqual(response.status_code, 201, response.json)

        for username in invalid_usernames:
            with self.subTest(username=username):
                client = app.test_client()
                csrf = client.get("/api/me").json["csrf_token"]
                response = client.post(
                    "/api/register",
                    json={"username": username, "display_name": "Invalid User", "password": "valid-password-123"},
                    headers={"X-CSRF-Token": csrf},
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json["error_code"], "invalid_username")
                self.assertIn("English letter", response.json["error"])
                self.assertIn("английской буквы", response.json["error_ru"])

    def test_username_uniqueness_is_case_insensitive(self):
        first_client = app.test_client()
        csrf = first_client.get("/api/me").json["csrf_token"]
        first = first_client.post(
            "/api/register",
            json={"username": "Alex_123", "display_name": "First User", "password": "valid-password-123"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(first.status_code, 201, first.json)

        second_client = app.test_client()
        csrf = second_client.get("/api/me").json["csrf_token"]
        duplicate = second_client.post(
            "/api/register",
            json={"username": "aLEX_123", "display_name": "Second User", "password": "valid-password-456"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(duplicate.status_code, 409)

    def test_username_moderation_blocks_reserved_abuse_and_evasion(self):
        blocked = {
            "admin": "reserved_username",
            "admin_alex": "reserved_username",
            "telegramofficial": "impersonating_username",
            "official_telegram": "impersonating_username",
            "bitch": "blocked_username",
            "s_h_i_t": "blocked_username",
            "f4ke": "blocked_username",
            "m0shennik": "blocked_username",
            "m_o_s_h_e_n_n_i_k": "blocked_username",
            "k1ll": "blocked_username",
            "p0rn123": "blocked_username",
            "whitesupremacy": "blocked_username",
            "scam123": "blocked_username",
        }
        for username, expected_issue in blocked.items():
            with self.subTest(username=username):
                self.assertEqual(username_policy_issue(username), expected_issue)

    def test_moderation_avoids_partial_word_false_positives(self):
        for username in ("scamper", "shitake", "skillful", "administer", "classical", "Alexandra"):
            with self.subTest(username=username):
                self.assertIsNone(username_policy_issue(username))

    def test_username_preflight_localizes_and_hides_policy_terms(self):
        for language, expected_phrase in (("en", "not allowed"), ("ru", "не разрешено")):
            with self.subTest(language=language):
                client = app.test_client()
                csrf = client.get("/api/me").json["csrf_token"]
                response = client.post(
                    "/api/username/check",
                    json={"username": "f4ke5"},
                    headers={"X-CSRF-Token": csrf, "Accept-Language": language},
                )
                self.assertEqual(response.status_code, 200)
                self.assertFalse(response.json["valid"])
                self.assertIn(expected_phrase, response.json["error"].lower())
                self.assertNotIn("fake", response.get_data(as_text=True).lower())
                self.assertNotIn("f4ke5", response.get_data(as_text=True).lower())

    def test_registration_api_rechecks_moderation_and_brand_rules(self):
        invalid_usernames = ("f4ke5", "google_official", "t3legram_support", "s_h_i_t")
        for username in invalid_usernames:
            with self.subTest(username=username):
                client = app.test_client()
                csrf = client.get("/api/me").json["csrf_token"]
                response = client.post(
                    "/api/register",
                    json={"username": username, "display_name": "Moderation Test", "password": "valid-password-123"},
                    headers={"X-CSRF-Token": csrf},
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn(response.json["error_code"], {"blocked_username", "impersonating_username"})

        allowed_client = app.test_client()
        csrf = allowed_client.get("/api/me").json["csrf_token"]
        allowed = allowed_client.post(
            "/api/register",
            json={"username": "googlefan", "display_name": "Brand Fan", "password": "valid-password-123"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(allowed.status_code, 201, allowed.json)

    def test_render_postgres_url_is_normalized(self):
        self.assertEqual(
            normalize_database_url("postgres://boogram:secret@db.example/boogram"),
            "postgresql://boogram:secret@db.example/boogram",
        )

    def test_database_url_sslmode_is_normalized(self):
        for sslmode in ("Require", "REQUIRE", "require"):
            with self.subTest(sslmode=sslmode):
                url = normalize_database_url(
                    f"postgres://boogram:secret@db.example/boogram?sslmode={sslmode}&application_name=boogram"
                )
                parsed = urlsplit(url)
                self.assertEqual(parsed.scheme, "postgresql")
                self.assertEqual(parse_qs(parsed.query)["sslmode"], ["require"])

    def test_initialize_database_passes_normalized_sslmode(self):
        for sslmode in ("Require", "REQUIRE", "require"):
            with self.subTest(sslmode=sslmode):
                connect = MagicMock(return_value=MagicMock())
                fake_psycopg = SimpleNamespace(connect=connect)
                with patch.object(app_module, "psycopg", fake_psycopg):
                    initialize_database("unused.sqlite3", "postgresql://db.example/boogram", sslmode)
                self.assertEqual(connect.call_args.kwargs["sslmode"], "require")

    def test_request_connection_passes_normalized_sslmode(self):
        original_url = app.config["DATABASE_URL"]
        original_mode = app.config["PGSSLMODE"]
        for sslmode in ("Require", "REQUIRE", "require"):
            with self.subTest(sslmode=sslmode):
                connect = MagicMock(return_value=MagicMock())
                fake_psycopg = SimpleNamespace(connect=connect)
                app.config.update(DATABASE_URL="postgresql://db.example/boogram", PGSSLMODE=sslmode)
                with patch.object(app_module, "psycopg", fake_psycopg), app.app_context():
                    app_module.get_db()
                self.assertEqual(connect.call_args.kwargs["sslmode"], "require")
        app.config.update(DATABASE_URL=original_url, PGSSLMODE=original_mode)

    def test_postgres_socket_send_returns_id_and_notifies_recipient(self):
        class PostgresCursor:
            def __init__(self, row):
                self.row = row
                self.lastrowid = None

            def fetchone(self):
                return self.row

        class PostgresConnection:
            is_postgres = True

            def __init__(self):
                self.message_sql = ""
                self.read_params = None
                self.updated_mapping = None
                self.commits = 0

            def insert(self, query, parameters=()):
                return self.execute(query + " RETURNING id", parameters).fetchone()["id"]

            def execute(self, query, parameters=()):
                if "username IN ('_boogram', '_saved')" in query:
                    return SimpleNamespace(fetchall=lambda: [{"id": 1, "username": "_boogram"}, {"id": 2, "username": "_saved"}])
                if "INSERT INTO message_idempotency" in query:
                    return PostgresCursor({"idempotency_key": parameters[0]})
                if "INSERT INTO messages" in query:
                    self.message_sql = query
                    return PostgresCursor({"id": 7341})
                if "UPDATE message_idempotency" in query:
                    self.updated_mapping = parameters
                    return PostgresCursor(None)
                if "INSERT INTO message_reads" in query:
                    self.read_params = parameters
                    if parameters[0] is None:
                        raise ValueError("message_reads.message_id cannot be NULL")
                    return PostgresCursor(None)
                raise AssertionError(f"Unexpected PostgreSQL statement: {query}")

            def commit(self):
                self.commits += 1

        db = PostgresConnection()
        alice_client = app.test_client()
        bob_client = app.test_client()
        with alice_client.session_transaction() as session_data:
            session_data.update(user_id=101, csrf_token="alice-csrf")
        with bob_client.session_transaction() as session_data:
            session_data.update(user_id=202, csrf_token="bob-csrf")

        def socket_user_id():
            return flask_session.get("user_id")

        with (
            patch.object(app_module, "current_socket_user_id", side_effect=socket_user_id),
            patch.object(app_module, "get_db", return_value=db),
            patch.object(
                app_module,
                "conversation_for_user",
                return_value={"id": 88, "participant_low": 101, "participant_high": 202},
            ),
        ):
            alice_socket = socketio.test_client(app, flask_test_client=alice_client)
            bob_socket = socketio.test_client(app, flask_test_client=bob_client)
            self.addCleanup(lambda: alice_socket.disconnect() if alice_socket.is_connected() else None)
            self.addCleanup(lambda: bob_socket.disconnect() if bob_socket.is_connected() else None)

            result = alice_socket.emit(
                "send_message",
                {
                    "conversation_id": 88,
                    "text": "Hello from PostgreSQL",
                    "csrf_token": "alice-csrf",
                    "idempotency_key": str(uuid.uuid4()),
                },
                callback=True,
            )

        self.assertTrue(result["ok"], result)
        self.assertIn("RETURNING id", db.message_sql)
        self.assertEqual(db.updated_mapping[0], 7341)
        self.assertEqual(db.read_params[0], 7341)
        self.assertEqual(db.commits, 1)
        delivered = [event["args"][0] for event in bob_socket.get_received() if event["name"] == "new_message"]
        self.assertEqual(len(delivered), 1)
        self.assertEqual(delivered[0]["id"], 7341)
        self.assertEqual(delivered[0]["text"], "Hello from PostgreSQL")
        self.assertEqual(delivered[0]["from"], "them")

    def test_rapid_retries_with_same_key_create_one_message_and_one_event(self):
        alice, alice_csrf, _ = self.register("alice_retry", "Alice Retry", "alice-password-123")
        bob, _, _ = self.register("bob_retry", "Bob Retry", "bob-password-123")
        conversation_response = alice.post(
            "/api/conversations",
            json={"username": "bob_retry"},
            headers={"X-CSRF-Token": alice_csrf},
        )
        conversation_id = conversation_response.json["conversation"]["id"]
        alice_socket = socketio.test_client(app, flask_test_client=alice)
        bob_socket = socketio.test_client(app, flask_test_client=bob)
        self.addCleanup(lambda: alice_socket.disconnect() if alice_socket.is_connected() else None)
        self.addCleanup(lambda: bob_socket.disconnect() if bob_socket.is_connected() else None)
        request = {
            "conversation_id": conversation_id,
            "text": "One deliberate send",
            "csrf_token": alice_csrf,
            "idempotency_key": str(uuid.uuid4()),
        }

        results = [alice_socket.emit("send_message", request, callback=True) for _ in range(8)]

        self.assertTrue(all(result["ok"] for result in results))
        self.assertEqual(len({result["message_id"] for result in results}), 1)
        self.assertEqual(sum(not result["duplicate"] for result in results), 1)
        conflict = alice_socket.emit(
            "send_message",
            {**request, "text": "Different body with reused key"},
            callback=True,
        )
        self.assertFalse(conflict["ok"])
        received = [event for event in bob_socket.get_received() if event["name"] == "new_message"]
        self.assertEqual(len(received), 1)
        with closing(sqlite3.connect(self.database_path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM messages").fetchone()[0], 1)
        reloaded_history = bob.get(f"/api/conversations/{conversation_id}/messages").json["messages"]
        self.assertEqual(len(reloaded_history), 1)
        self.assertEqual(reloaded_history[0]["text"], "One deliberate send")

    def test_same_text_with_different_keys_creates_distinct_messages(self):
        alice, alice_csrf, _ = self.register("alice_same", "Alice Same", "alice-password-123")
        bob, _, _ = self.register("bob_same", "Bob Same", "bob-password-123")
        conversation_response = alice.post(
            "/api/conversations",
            json={"username": "bob_same"},
            headers={"X-CSRF-Token": alice_csrf},
        )
        conversation_id = conversation_response.json["conversation"]["id"]
        alice_socket = socketio.test_client(app, flask_test_client=alice)
        bob_socket = socketio.test_client(app, flask_test_client=bob)
        self.addCleanup(lambda: alice_socket.disconnect() if alice_socket.is_connected() else None)
        self.addCleanup(lambda: bob_socket.disconnect() if bob_socket.is_connected() else None)
        results = [
            alice_socket.emit(
                "send_message",
                {
                    "conversation_id": conversation_id,
                    "text": "Same words, intentional second message",
                    "csrf_token": alice_csrf,
                    "idempotency_key": str(uuid.uuid4()),
                },
                callback=True,
            )
            for _ in range(2)
        ]

        self.assertTrue(all(result["ok"] and not result["duplicate"] for result in results))
        self.assertEqual(len({result["message_id"] for result in results}), 2)
        received = [event for event in bob_socket.get_received() if event["name"] == "new_message"]
        self.assertEqual(len(received), 2)
        with closing(sqlite3.connect(self.database_path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM messages").fetchone()[0], 2)


if __name__ == "__main__":
    unittest.main()