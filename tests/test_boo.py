import base64
import json

from app import app, liqpay_signature
from tests.helpers import BoogramTest


class BooTests(BoogramTest):
    def setUp(self):
        super().setUp()
        app.config.update(LIQPAY_PUBLIC_KEY="public", LIQPAY_PRIVATE_KEY="private", PUBLIC_BASE_URL="https://boogram.example")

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
        self.assertEqual(self.sql("SELECT status FROM boo_payments"), [{"status": "review"}])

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
        self.assertEqual(self.sql("SELECT status FROM boo_payments"), [{"status": "review"}])
        self.assertEqual(client.get("/api/boo").json["balance"], 100)

    def test_checkout_disabled_and_amount_validation(self):
        client, csrf = self.register("alice_test")
        for amount in (True, 0, -1, 10001, 1.5, "100"):
            self.assertEqual(client.post("/api/boo/checkout", json={"amount": amount},
                                         headers={"X-CSRF-Token": csrf}).status_code, 400)
        app.config["LIQPAY_PRIVATE_KEY"] = ""
        self.assertFalse(client.get("/api/boo").json["payments_available"])
        self.assertEqual(client.post("/api/boo/checkout", json={"amount": 100},
                                     headers={"X-CSRF-Token": csrf}).status_code, 503)
