import base64
import json
import os
import sqlite3
import tempfile
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor

from app import app, initialize_database, liqpay_signature


class BooTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_config = {key: app.config[key] for key in
                           ("TESTING", "DATABASE_PATH", "SECRET_KEY", "LIQPAY_PUBLIC_KEY", "LIQPAY_PRIVATE_KEY", "PUBLIC_BASE_URL")}
        app.config.update(TESTING=True, DATABASE_PATH=os.path.join(self.temp.name, "test.sqlite3"),
                          SECRET_KEY="test", LIQPAY_PUBLIC_KEY="public", LIQPAY_PRIVATE_KEY="private",
                          PUBLIC_BASE_URL="https://boogram.example")
        initialize_database(app.config["DATABASE_PATH"])
        self.addCleanup(self.cleanup)

    def cleanup(self):
        app.config.update(self.old_config)
        self.temp.cleanup()

    def register(self, username):
        client = app.test_client()
        csrf = client.get("/api/me").json["csrf_token"]
        response = client.post("/api/register", json={"username": username, "display_name": username,
                                                     "password": "valid-password-123"},
                               headers={"X-CSRF-Token": csrf})
        self.assertEqual(response.status_code, 201)
        return client, response.json["csrf_token"]

    def checkout(self, client, csrf, amount=100):
        response = client.post("/api/boo/checkout", json={"amount": amount}, headers={"X-CSRF-Token": csrf})
        self.assertEqual(response.status_code, 200)
        data = response.json["data"]
        self.assertEqual(response.json["signature"], liqpay_signature(data, "private"))
        return json.loads(base64.b64decode(data))

    def callback(self, payload, signature=None):
        data = base64.b64encode(json.dumps(payload).encode()).decode()
        return app.test_client().post("/api/boo/liqpay/callback",
                                      data={"data": data, "signature": signature or liqpay_signature(data, "private")})

    def test_payments_are_checked_and_credited_once(self):
        client, csrf = self.register("alice_test")
        order = self.checkout(client, csrf)
        callback = {**order, "status": "success"}
        self.assertEqual(self.callback(callback, "x" * 43 + "=").status_code, 400)
        self.assertEqual(self.callback({**callback, "amount": 101}).status_code, 400)
        self.assertEqual(self.callback({**callback, "currency": "USD"}).status_code, 400)
        self.assertEqual(client.get("/api/boo").json["balance"], 0)
        self.assertEqual(self.callback(callback).status_code, 200)
        self.assertEqual(self.callback(callback).status_code, 200)
        self.assertEqual(client.get("/api/boo").json["balance"], 100)
        self.assertEqual(self.callback({**callback, "status": "reversed"}).status_code, 200)
        self.assertEqual(self.callback(callback).status_code, 200)
        self.assertEqual(client.get("/api/boo").json["balance"], 100)
        with sqlite3.connect(app.config["DATABASE_PATH"]) as db:
            self.assertEqual(db.execute("SELECT status FROM boo_payments").fetchone()[0], "review")

    def test_reversal_before_success_does_not_credit(self):
        client, csrf = self.register("alice_test")
        order = self.checkout(client, csrf)
        self.callback({**order, "status": "reversed"})
        self.callback({**order, "status": "success"})
        self.assertEqual(client.get("/api/boo").json["balance"], 0)

    def test_partial_refund_is_flagged_even_if_amount_differs(self):
        client, csrf = self.register("alice_test")
        order = self.checkout(client, csrf)
        self.callback({**order, "status": "success"})
        self.assertEqual(self.callback({**order, "status": "success", "action": "refund",
                                        "amount": 20, "refund_amount": 20}).status_code, 200)
        with sqlite3.connect(app.config["DATABASE_PATH"]) as db:
            self.assertEqual(db.execute("SELECT status FROM boo_payments").fetchone()[0], "review")
        self.assertEqual(client.get("/api/boo").json["balance"], 100)

    def test_send_gift_is_private_atomic_and_idempotent(self):
        alice, csrf = self.register("alice_test")
        bob, _ = self.register("bob_test")
        outsider, outsider_csrf = self.register("outside_test")
        conversation = alice.post("/api/conversations", json={"username": "bob_test"},
                                  headers={"X-CSRF-Token": csrf}).json["conversation"]["id"]
        gift_id = str(uuid.uuid4())
        payload = {"gift_type": "star", "idempotency_key": gift_id}
        url = f"/api/conversations/{conversation}/gifts"
        self.assertEqual(outsider.post(url, json=payload, headers={"X-CSRF-Token": outsider_csrf}).status_code, 404)
        self.assertEqual(alice.post(url, json=payload).status_code, 400)
        self.assertEqual(alice.post(url, json=payload, headers={"X-CSRF-Token": csrf}).status_code, 400)
        self.callback({**self.checkout(alice, csrf, 50), "status": "success"})
        self.assertEqual(alice.post(url, json=payload, headers={"X-CSRF-Token": csrf}).status_code, 200)
        self.assertEqual(alice.post(url, json=payload, headers={"X-CSRF-Token": csrf}).status_code, 200)
        self.assertEqual(alice.post(url, json={**payload, "gift_type": "heart"},
                                    headers={"X-CSRF-Token": csrf}).status_code, 409)
        self.assertEqual(alice.get("/api/boo").json["balance"], 0)
        collection = bob.get("/api/boo").json["received"]
        self.assertEqual(len(collection), 1)
        self.assertEqual(collection[0]["gift_type"], "star")
        self.assertEqual(collection[0]["username"], "alice_test")
        self.assertEqual(outsider.get("/api/boo").json["received"], [])

    def test_concurrent_gifts_cannot_overspend(self):
        alice, csrf = self.register("alice_test")
        self.register("bob_test")
        conversation = alice.post("/api/conversations", json={"username": "bob_test"},
                                  headers={"X-CSRF-Token": csrf}).json["conversation"]["id"]
        self.callback({**self.checkout(alice, csrf, 50), "status": "success"})
        with alice.session_transaction() as session:
            user_id = session["user_id"]
        barrier = threading.Barrier(2)

        def send():
            client = app.test_client()
            with client.session_transaction() as session:
                session["user_id"] = user_id
                session["csrf_token"] = csrf
            barrier.wait()
            return client.post(f"/api/conversations/{conversation}/gifts",
                               json={"gift_type": "star", "idempotency_key": str(uuid.uuid4())},
                               headers={"X-CSRF-Token": csrf}).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(lambda _: send(), range(2))), [200, 400])
        self.assertEqual(alice.get("/api/boo").json["balance"], 0)
        with sqlite3.connect(app.config["DATABASE_PATH"]) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM gifts").fetchone()[0], 1)

    def test_checkout_disabled_and_amount_validation(self):
        client, csrf = self.register("alice_test")
        for amount in (True, 0, -1, 10001, 1.5, "100"):
            self.assertEqual(client.post("/api/boo/checkout", json={"amount": amount},
                                         headers={"X-CSRF-Token": csrf}).status_code, 400)
        app.config["LIQPAY_PRIVATE_KEY"] = ""
        self.assertFalse(client.get("/api/boo").json["payments_available"])
        self.assertEqual(client.post("/api/boo/checkout", json={"amount": 100},
                                     headers={"X-CSRF-Token": csrf}).status_code, 503)
