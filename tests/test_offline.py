import json
import os
import pathlib
import re
import tempfile
import unittest

import gifts
import offline
from app import app
from tests.helpers import BoogramTest, Person, key
from tests.test_chats import JPEG

ROOT = pathlib.Path(__file__).resolve().parent.parent


def worker_files(text):
    return json.loads(re.search(r"FILES = (\{.*?\});", text).group(1))


class OfflineTests(BoogramTest):
    def test_the_worker_knows_every_file_of_the_app(self):
        guest = app.test_client()
        page, worker = guest.get("/").text, guest.get("/sw.js")
        self.assertEqual(worker.mimetype, "text/javascript")
        self.assertEqual(worker.headers["Cache-Control"], "no-cache")
        version = re.search(r'VERSION = "(\d+)"', worker.text).group(1)
        self.assertIn(f'version: "{version}"', page)
        files = worker_files(worker.text)
        for file, wanted in files.items():
            answer = guest.get(f"/{file}")
            self.assertEqual((answer.status_code, offline.print_of(answer.data)), (200, wanted), file)
            answer.close()
        for url in re.findall(r'(?:src|href)="/(static/[^"?]+)', page):
            self.assertIn(url, files)
        on_disk = {path.relative_to(ROOT).as_posix() for path in (ROOT / "static").rglob("*") if path.is_file() and path.name not in offline.SPARE}
        self.assertEqual(set(files), on_disk | {"offline.json"})
        socket = re.search(r'socket: "([^"]+)"', page).group(1)
        self.assertIn(f'SOCKET = "{socket}"', worker.text)

    def test_parts_that_load_later_exist(self):
        core = (ROOT / "static/js/core.js").read_text(encoding="utf-8")
        parts = set(re.findall(r'"([\w-]+)"', re.search(r"Boo\.PARTS = \{(.*?)\};", core, re.S).group(1)))
        self.assertGreaterEqual(len(parts), 8)
        for name in parts:
            self.assertTrue((ROOT / f"static/js/{name}.js").exists(), name)

    def test_the_phone_gets_the_same_rules(self):
        alice = Person(self, "alice_test")
        rules = app.test_client().get("/offline.json").json
        self.assertEqual(rules["catalog"], alice.start["catalog"])
        self.assertEqual(rules["extra"]["games"], alice.start["arcade"]["rules"])
        self.assertEqual(rules["extra"]["model_factor"], list(gifts.MODEL_FACTOR))
        for code, texts in rules["errors"].items():
            self.assertEqual(len(texts), 3, code)
        for secret in (app.config["SECRET_KEY"], "alice_test"):
            self.assertNotIn(secret, json.dumps(rules))

    def test_loading_ahead_does_not_mark_as_read(self):
        alice, bob = Person(self, "alice_test"), Person(self, "bob_test")
        chat = alice.chat_with(bob)
        alice.connect(self)
        alice.send(chat, "hello")
        unread = lambda: next(item["unread"] for item in bob.get("/api/conversations").json["conversations"] if item["id"] == chat)
        self.assertEqual(len(bob.get(f"/api/conversations/{chat}/messages?peek=1").json["messages"]), 1)
        self.assertEqual(unread(), 1)
        bob.get(f"/api/conversations/{chat}/messages")
        self.assertEqual(unread(), 0)

    def test_a_cleared_chat_shows_neither_old_photos_nor_the_old_pin(self):
        alice, bob = Person(self, "alice_test"), Person(self, "bob_test")
        chat = alice.chat_with(bob)
        alice.connect(self), bob.connect(self)

        def photo():
            media = alice.client.post(f"/api/media?kind=photo&conversation_id={chat}", data=JPEG, headers={"X-CSRF-Token": alice.csrf}).json["id"]
            return alice.send(chat, kind="photo", meta={"media": media})["message"]["id"]

        first = photo()
        self.assertEqual(alice.post(f"/api/conversations/{chat}/pin", message_id=first).status_code, 200)
        self.assertEqual(alice.post(f"/api/conversations/{chat}/clear").status_code, 200)
        second = photo()
        seen = lambda person: [item["id"] for item in person.get(f"/api/conversations/{chat}/media?kind=photo").json["media"]]
        pin = lambda person: next(item["pinned_message"] for item in person.get("/api/conversations").json["conversations"] if item["id"] == chat)
        self.assertEqual((seen(alice), pin(alice)), ([second], None))
        self.assertEqual((seen(bob), pin(bob)), ([second, first], first))

    def test_a_message_from_before_the_flight_is_stored_once(self):
        alice, bob = Person(self, "alice_test"), Person(self, "bob_test")
        chat = alice.chat_with(bob)
        alice.connect(self)
        same = key()
        first = alice.send(chat, "written on the plane", idempotency_key=same)["message"]["id"]
        alice.connect(self)
        self.assertEqual(alice.send(chat, "written on the plane", idempotency_key=same)["message"]["id"], first)
        self.assertEqual(len(bob.get(f"/api/conversations/{chat}/messages").json["messages"]), 1)


class StaticBuildTests(unittest.TestCase):
    def test_the_build_needs_no_server(self):
        from tools.build_offline import build

        with tempfile.TemporaryDirectory() as folder:
            target = pathlib.Path(folder) / "site"
            count, _ = build(target)
            page, worker = (target / "index.html").read_text(encoding="utf-8"), (target / "sw.js").read_text(encoding="utf-8")
            self.assertNotRegex(page, r'(?:src|href)="/')
            self.assertNotRegex(page, r'(?:src|href)="https?:')
            self.assertIn('"serverless": true', page)
            for url in re.findall(r'(?:src|href)="\./([^"?]+)', page):
                self.assertTrue((target / url).exists(), url)
            files = worker_files(worker)
            for file, wanted in files.items():
                self.assertEqual(offline.print_of((target / file).read_bytes()), wanted, file)
            manifest = json.loads((target / "manifest.webmanifest").read_text(encoding="utf-8"))
            self.assertEqual((manifest["start_url"], manifest["scope"]), ("./", "./"))
            for icon in manifest["icons"]:
                self.assertTrue((target / icon["src"]).exists(), icon["src"])
            self.assertGreaterEqual(count, len(files))
            self.assertEqual(sorted(os.listdir(target)), [".nojekyll", "index.html", "manifest.webmanifest", "offline.json", "static", "sw.js"])
