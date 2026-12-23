"""Shared set-up for the tests. SQLite by default; set TEST_DATABASE_URL to run the same tests on PostgreSQL.

The database behind TEST_DATABASE_URL is wiped before every test: never point it at real data.
"""
import os
import tempfile
import unittest
import uuid

import app as app_module
from app import app, initialize_database, socketio

POSTGRES_URL = os.environ.get("TEST_DATABASE_URL", "")


def key():
    return str(uuid.uuid4())


class Person:
    """A signed-in account with an HTTP client and, on request, a live connection."""

    def __init__(self, test, username, display_name=None, bootstrap=True, language="en"):
        self.client, self.username = app.test_client(), username
        self.csrf = self.client.get("/api/me").json["csrf_token"]
        answer = self.post("/api/register", username=username, display_name=display_name or username, password="valid-password-123")
        test.assertEqual(answer.status_code, 201, answer.json)
        self.csrf, self.id = answer.json["csrf_token"], answer.json["user"]["id"]
        self.socket = None
        self.start = self.post("/api/bootstrap", language=language).json if bootstrap else None

    def post(self, url, method="POST", **data):
        return self.client.open(url, method=method, json=data, headers={"X-CSRF-Token": self.csrf})

    def get(self, url):
        return self.client.get(url)

    def gifts(self):
        return self.get("/api/gifts").json

    def act(self, url, **data):
        """A gift action the way the app sends it: fresh key, client seed and the seed hash on screen."""
        state = self.gifts()
        return self.post(url, **{"key": key(), "client_seed": "test-seed", "seed_hash": state["seed_hash"], **data})

    def connect(self, test):
        self.socket = socketio.test_client(app, flask_test_client=self.client)
        test.addCleanup(lambda: self.socket.disconnect() if self.socket.is_connected() else None)
        return self.socket

    def send(self, conversation_id, text="", **data):
        return self.socket.emit("send_message", {
            "conversation_id": conversation_id, "text": text, "csrf_token": self.csrf, "idempotency_key": key(), **data,
        }, callback=True)

    def events(self, name):
        return [event["args"][0] for event in self.socket.get_received() if event["name"] == name]

    def chat_with(self, other):
        return self.post("/api/conversations", username=other.username).json["conversation"]["id"]


class BoogramTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_config = {name: app.config[name] for name in (
            "TESTING", "DATABASE_PATH", "DATABASE_URL", "PGSSLMODE", "SECRET_KEY", "BOO_WELCOME", "BOO_DAILY",
            "LIQPAY_PUBLIC_KEY", "LIQPAY_PRIVATE_KEY", "PUBLIC_BASE_URL", "MARKET_HOUSE_LOTS", "BOO_GAMES_DAILY",
        )}
        app.config.update(TESTING=True, SECRET_KEY="test-only-secret", MARKET_HOUSE_LOTS=0, DATABASE_PATH=os.path.join(self.temp.name, "test.sqlite3"))
        app.extensions["boogram_online_users"].clear()
        app.extensions.pop("boogram_system_ids", None)
        if POSTGRES_URL:
            app.config.update(DATABASE_URL=POSTGRES_URL, PGSSLMODE="disable")
            self.sql("DROP SCHEMA public CASCADE", "CREATE SCHEMA public")
        initialize_database(app.config["DATABASE_PATH"], app.config["DATABASE_URL"], app.config["PGSSLMODE"])
        self.addCleanup(self.restore)

    def restore(self):
        app.extensions["boogram_online_users"].clear()
        app.extensions.pop("boogram_system_ids", None)
        app.config.update(self.old_config)
        self.temp.cleanup()

    def sql(self, *statements):
        """Run statements directly; returns the rows of the last one as dictionaries."""
        rows = []
        with app.app_context():
            db = app_module.get_db()
            for statement in statements:
                query, parameters = (statement, ()) if isinstance(statement, str) else statement
                cursor = db.execute(query, parameters)
                rows = [dict(row) for row in cursor.fetchall()] if query.lstrip().upper().startswith("SELECT") else []
            db.commit()
        return rows

    def set_balance(self, person, amount):
        self.sql(("UPDATE wallets SET balance = ? WHERE user_id = ?", (amount, person.id)))
