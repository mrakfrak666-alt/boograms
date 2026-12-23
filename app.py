import base64
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import threading
import unicodedata
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from functools import wraps
from types import SimpleNamespace
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from dotenv import load_dotenv
from flask import Flask, Response, current_app, g, jsonify, render_template, request, send_file, session
from flask_socketio import SocketIO, emit, join_room, leave_room
from werkzeug.security import check_password_hash, generate_password_hash

import gifts as gift_rules
import market as market_rules
import offline
import schema
from errors import ERRORS, Problem, error_texts, failure
from games_api import register_city, register_game_routes
from gift_api import GIFT_QUERY, gift_payload, register_gift_routes
from market_api import register_market_routes

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None

load_dotenv()
socketio = SocketIO()
_presence_lock = threading.Lock()
SOCKET_SCRIPT = "https://cdn.socket.io/4.8.1/socket.io.min.js"
MESSAGE_LIMIT = 2000
PAGE_SIZE = 60
JSON_LIMIT = 64 * 1024
MEDIA_LIMITS = {"photo": 3 * 1024 * 1024, "voice": 2 * 1024 * 1024, "avatar": 600 * 1024}
MEDIA_ID = re.compile(r"[A-Za-z0-9_-]{22}")
_USERNAME_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_]{4,24}$")
_USERNAME_POLICY_PATH = os.path.join(os.path.dirname(__file__), "username_policy.json")
_USERNAME_CHARACTER_MAP = str.maketrans({
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "i", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
    "і": "i", "ї": "yi", "є": "ye", "ґ": "g",
    "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ο": "o",
    "ρ": "p", "τ": "t", "υ": "y", "χ": "x",
})
_LEETSPEAK_MAP = str.maketrans({"0": "o", "1": "i", "2": "z", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g"})


def normalize_sslmode(sslmode):
    return str(sslmode or "require").strip().lower()


def load_username_policy():
    with open(_USERNAME_POLICY_PATH, encoding="utf-8") as policy_file:
        return json.load(policy_file)


def normalize_moderation_text(value):
    value = unicodedata.normalize("NFKD", str(value)).casefold().translate(_USERNAME_CHARACTER_MAP)
    trailing_digits = len(value) - len(value.rstrip("0123456789"))
    trailing_start = len(value) - trailing_digits
    normalized = []
    for index, character in enumerate(value):
        if unicodedata.combining(character):
            continue
        if character == "_":
            normalized.append("_")
        elif character in "0123456789":
            normalized.append(character if index >= trailing_start else character.translate(_LEETSPEAK_MAP))
        elif character in "abcdefghijklmnopqrstuvwxyz":
            normalized.append(character)
        else:
            normalized.append("_")
    return re.sub(r"_+", "_", "".join(normalized)).strip("_")


def moderation_segments(username):
    return [segment for segment in normalize_moderation_text(username).split("_") if segment]


def contains_policy_term(segments, term):
    term_parts = [part for part in normalize_moderation_text(term).split("_") if part]
    target = "".join(term_parts)
    if not target:
        return False
    soft_boundaries = {"a", "i", "my", "the", "real", "best", "new"}
    for start in range(len(segments)):
        combined = ""
        for end in range(start, len(segments)):
            combined += segments[end]
            if len(combined) > len(target) + 10:
                break
            if combined != target and not re.fullmatch(rf"{re.escape(target)}[0-9]{{1,6}}", combined):
                continue
            left = start == 0 or len(segments[start - 1]) >= 2 or segments[start - 1].isdigit() or segments[start - 1] in soft_boundaries
            right = end == len(segments) - 1 or len(segments[end + 1]) >= 2 or segments[end + 1].isdigit() or segments[end + 1] in soft_boundaries
            if left and right:
                return True
    return False


def username_policy_issue(username):
    policy = load_username_policy()
    segments = moderation_segments(username)
    brands = policy.get("protected_brands", [])
    roles = policy.get("impersonation_terms", [])
    has_brand = any(contains_policy_term(segments, brand) for brand in brands)
    has_role = any(contains_policy_term(segments, role) for role in roles)
    if has_brand and has_role:
        return "impersonating_username"

    for reserved in policy.get("reserved_usernames", []):
        if contains_policy_term(segments, reserved):
            return "reserved_username"

    for terms in policy.get("blocked_terms", {}).values():
        if any(contains_policy_term(segments, term) for term in terms):
            return "blocked_username"

    for role in policy.get("reserved_roles", []):
        if contains_policy_term(segments, role):
            return "reserved_username"

    compact = "".join(segments)
    for brand in brands:
        brand_key = "".join(moderation_segments(brand))
        for role in roles:
            role_key = "".join(moderation_segments(role))
            if re.fullmatch(rf"(?:{re.escape(brand_key + role_key)}|{re.escape(role_key + brand_key)})[0-9]{{0,6}}", compact):
                return "impersonating_username"
    return None


def username_error(issue, language):
    return ERRORS[issue][1 if language == "ru" else 0]


def username_issue(username):
    """Why this cannot be somebody's free username; None if it can."""
    if not isinstance(username, str) or not _USERNAME_PATTERN.fullmatch(username):
        return "invalid_username"
    return username_policy_issue(username)


def collectible_issue(name):
    """Why this name cannot be auctioned or upgraded. Short names are fine here, other companies' brands are not."""
    if not market_rules.NAME_PATTERN.fullmatch(name):
        return "invalid_username"
    issue = username_policy_issue(name)
    if issue:
        return issue
    segments = moderation_segments(name)
    if any(contains_policy_term(segments, brand) for brand in load_username_policy().get("protected_brands", [])):
        return "reserved_username"
    return None


def normalize_database_url(database_url):
    if not database_url:
        return database_url
    parsed = urlsplit(database_url)
    scheme = "postgresql" if parsed.scheme == "postgres" else parsed.scheme
    query = [
        (key, normalize_sslmode(value) if key.lower() == "sslmode" else value)
        for key, value in parse_qsl(parsed.query, keep_blank_values=True)
    ]
    return urlunsplit((scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment))


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def liqpay_signature(data, private_key):
    digest = hashlib.sha3_256((private_key + data + private_key).encode()).digest()
    return base64.b64encode(digest).decode()


# ---------------------------------------------------------------- database

class DatabaseConnection:
    def __init__(self, connection, postgres=False):
        self.connection = connection
        self.is_postgres = postgres

    def _dialect(self, query):
        return query.replace("?", "%s").replace(" LIKE ", " ILIKE ") if self.is_postgres else query

    def execute(self, query, parameters=()):
        return self.connection.execute(self._dialect(query), parameters)

    def executemany(self, query, parameters):
        cursor = self.connection.cursor()
        cursor.executemany(self._dialect(query), parameters)
        return cursor

    def insert(self, query, parameters=()):
        """Run an INSERT and return the new row's id."""
        cursor = self.execute(query + (" RETURNING id" if self.is_postgres else ""), parameters)
        return cursor.fetchone()["id"] if self.is_postgres else cursor.lastrowid

    def commit(self):
        self.connection.commit()

    def rollback(self):
        self.connection.rollback()

    def close(self):
        self.connection.close()


def get_db():
    if "db" not in g:
        database_url = current_app.config["DATABASE_URL"]
        if database_url:
            if psycopg is None:
                raise RuntimeError("DATABASE_URL requires psycopg. Install the project requirements.")
            connection = psycopg.connect(
                database_url,
                connect_timeout=15,
                sslmode=normalize_sslmode(current_app.config["PGSSLMODE"]),
                row_factory=dict_row,
                prepare_threshold=None,  # Neon's pooled address does not keep prepared statements
            )
            g.db = DatabaseConnection(connection, postgres=True)
        else:
            connection = sqlite3.connect(current_app.config["DATABASE_PATH"], timeout=15)
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            # SQLite's own lower() ignores Cyrillic letters.
            connection.create_function("lower", 1, lambda value: value.lower() if isinstance(value, str) else value)
            g.db = DatabaseConnection(connection)
    return g.db


def initialize_database(path, database_url=None, sslmode="require"):
    database_url = normalize_database_url(database_url)
    if database_url:
        if psycopg is None:
            raise RuntimeError("DATABASE_URL requires psycopg. Install the project requirements.")
        connection = psycopg.connect(database_url, connect_timeout=15, sslmode=normalize_sslmode(sslmode))
        try:
            schema.prepare(connection, "postgres", now_iso())
            connection.commit()
        finally:
            connection.close()
        return

    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    connection = sqlite3.connect(path, timeout=15)
    try:
        connection.execute("PRAGMA journal_mode = WAL")
        schema.prepare(connection, "sqlite", now_iso())
        connection.commit()
    finally:
        connection.close()


def marks(values):
    return ",".join("?" for _ in values)


def add_ledger(db, user_id, delta, reason, note=""):
    db.execute(
        "INSERT INTO boo_ledger (user_id, delta, reason, note, created_at) VALUES (?, ?, ?, ?, ?)",
        (user_id, delta, reason, note, now_iso()),
    )


# ---------------------------------------------------------------- people

USER_COLUMNS = """u.id, u.username, u.display_name, u.bio, u.avatar_id, u.last_seen, u.worn_gift,
    w.gift_type AS worn_type, w.model AS worn_model, w.backdrop AS worn_backdrop, w.symbol AS worn_symbol,
    w.level AS worn_level, w.number AS worn_number"""
WORN_JOIN = "LEFT JOIN gift_items w ON w.id = u.worn_gift AND w.owner_id = u.id AND w.status = 'active' AND w.model IS NOT NULL"
USER_TABLES = f"users u {WORN_JOIN}"


def get_user(user_id):
    if not user_id:
        return None
    return get_db().execute(f"SELECT {USER_COLUMNS} FROM {USER_TABLES} WHERE u.id = ?", (user_id,)).fetchone()


def find_user(username):
    """Look a person up by any username they show. System accounts cannot be found this way."""
    name = market_rules.clean_name(username)
    if not market_rules.NAME_PATTERN.fullmatch(name):
        return None
    return get_db().execute(
        f"""SELECT {USER_COLUMNS} FROM {USER_TABLES}
            WHERE lower(u.username) = ? OR u.id = (SELECT owner_id FROM usernames WHERE name = ? AND shown = 1)
            ORDER BY CASE WHEN lower(u.username) = ? THEN 0 ELSE 1 END LIMIT 1""", (name, name, name),
    ).fetchone()


def user_payload(user):
    system = user["username"].startswith("_")
    return {
        "id": user["id"],
        "username": user["username"],
        "display_name": user["display_name"],
        "initials": "".join(part[0] for part in user["display_name"].split()[:2]).upper(),
        "color": user["id"] % 7,
        "system": system,
        "bio": user["bio"],
        "avatar": f"/media/{user['avatar_id']}" if user["avatar_id"] else None,
        "last_seen": user["last_seen"],
        "online": not system and is_online(user["id"]),
        "worn": {
            "id": user["worn_gift"], "type": user["worn_type"], "model": user["worn_model"],
            "backdrop": user["worn_backdrop"], "symbol": user["worn_symbol"],
            "level": user["worn_level"], "number": user["worn_number"],
        } if user["worn_model"] else None,
    }


def system_ids():
    """Ids of the built-in accounts: _boogram (service messages) and _saved (notes to self)."""
    cache = current_app.extensions.setdefault("boogram_system_ids", {})
    key = current_app.config["DATABASE_URL"] or current_app.config["DATABASE_PATH"]
    if key not in cache:
        rows = get_db().execute("SELECT id, username FROM users WHERE username IN ('_boogram', '_saved')").fetchall()
        cache[key] = {row["username"]: row["id"] for row in rows}
    return cache[key]


def csrf_matches(value=None):
    expected = session.get("csrf_token", "")
    supplied = value or request.headers.get("X-CSRF-Token", "")
    return bool(expected and supplied and hmac.compare_digest(expected, supplied))


def json_payload():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def require_login(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if g.user is None:
            return failure("sign_in", 401)
        if request.method != "GET" and not csrf_matches():
            return failure("csrf")
        return view(*args, **kwargs)

    return wrapped


def current_socket_user_id():
    user_id = session.get("user_id")
    if not user_id or get_user(user_id) is None:
        return None
    return int(user_id)


def online_users():
    return current_app.extensions["boogram_online_users"]


def is_online(user_id):
    with _presence_lock:
        return bool(online_users().get(int(user_id)))


# ---------------------------------------------------------------- conversations

def conversation_for_user(conversation_id, user_id):
    return get_db().execute(
        """SELECT * FROM conversations
           WHERE id = ? AND (participant_low = ? OR participant_high = ?)""",
        (conversation_id, user_id, user_id),
    ).fetchone()


def other_participant(conversation, user_id):
    low, high = conversation["participant_low"], conversation["participant_high"]
    return high if low == user_id else low


def cleared_to(db, conversation_id, user_id):
    """Messages up to this one are hidden from a person who cleared the chat for themselves."""
    prefs = db.execute(
        "SELECT cleared_to FROM conversation_prefs WHERE conversation_id = ? AND user_id = ?", (conversation_id, user_id)
    ).fetchone()
    return prefs["cleared_to"] if prefs else 0


def open_conversation(db, user_id, other_id):
    """Return the chat between two people, creating it if needed."""
    low, high = sorted((user_id, other_id))
    db.execute(
        "INSERT INTO conversations (participant_low, participant_high, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        (low, high, now_iso()),
    )
    return db.execute(
        "SELECT * FROM conversations WHERE participant_low = ? AND participant_high = ?", (low, high)
    ).fetchone()


def list_conversation_rows(db, user_id, conversation_id=None):
    only = " AND c.id = ?" if conversation_id is not None else ""
    parameters = [user_id, user_id, user_id, user_id, user_id, user_id]
    if conversation_id is not None:
        parameters.append(conversation_id)
    return db.execute(
        f"""SELECT {USER_COLUMNS}, c.id AS conversation_id, c.created_at AS conversation_created, c.pinned_message,
               COALESCE(p.pinned, 0) AS pinned, COALESCE(p.muted, 0) AS muted, COALESCE(p.cleared_to, 0) AS cleared_to,
               m.id AS last_id, m.sender_id AS last_sender, m.body AS last_body, m.kind AS last_kind,
               m.meta AS last_meta, m.created_at AS last_time,
               (SELECT COUNT(*) FROM message_reads r WHERE r.message_id = m.id AND r.user_id <> m.sender_id) AS last_read,
               (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = c.id AND x.sender_id <> ?
                  AND x.id > COALESCE(p.cleared_to, 0) AND NOT EXISTS (
                    SELECT 1 FROM message_reads r WHERE r.message_id = x.id AND r.user_id = ?)) AS unread
            FROM conversations c
            JOIN users u ON u.id = CASE WHEN c.participant_low = ? THEN c.participant_high ELSE c.participant_low END
            {WORN_JOIN}
            LEFT JOIN conversation_prefs p ON p.conversation_id = c.id AND p.user_id = ?
            LEFT JOIN messages m ON m.id = (
                SELECT MAX(y.id) FROM messages y WHERE y.conversation_id = c.id AND y.id > COALESCE(p.cleared_to, 0))
            WHERE (c.participant_low = ? OR c.participant_high = ?){only}""",
        parameters,
    ).fetchall()


def conversation_payload(row, user_id):
    person = user_payload(row)
    saved = person["username"] == "_saved"
    last = None
    if row["last_id"]:
        last = {
            "id": row["last_id"], "sender_id": row["last_sender"], "kind": row["last_kind"], "text": row["last_body"],
            "meta": json.loads(row["last_meta"]) if row["last_meta"] else {}, "time": row["last_time"],
            "read": saved or bool(row["last_read"]),
        }
    return {
        "id": row["conversation_id"],
        "user": person,
        "name": person["display_name"],
        "username": person["username"],
        "online": person["online"],
        "last": last,
        "time": row["last_time"] or row["conversation_created"],
        "unread": row["unread"],
        "pinned": bool(row["pinned"]),
        "muted": bool(row["muted"]),
        "pinned_message": row["pinned_message"] if (row["pinned_message"] or 0) > row["cleared_to"] else None,
        "read_only": person["username"] == "_boogram",
        "saved": saved,
    }


def list_conversations_for(db, user_id):
    rows = [row for row in list_conversation_rows(db, user_id) if row["last_id"] or not row["cleared_to"]]
    items = [conversation_payload(row, user_id) for row in rows]
    items.sort(key=lambda item: (item["pinned"], item["time"], item["id"]), reverse=True)
    return items


def one_conversation(db, user_id, conversation_id):
    rows = list_conversation_rows(db, user_id, conversation_id)
    return conversation_payload(rows[0], user_id) if rows else None


# ---------------------------------------------------------------- messages

MESSAGE_COLUMNS = "id, conversation_id, sender_id, body, created_at, kind, reply_to, edited_at, meta"


def insert_message(db, conversation_id, sender_id, body, kind="text", reply_to=None, meta=None, created_at=None):
    created_at = created_at or now_iso()
    message_id = db.insert(
        """INSERT INTO messages (conversation_id, sender_id, body, created_at, kind, reply_to, meta)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (conversation_id, sender_id, body, created_at, kind, reply_to,
         json.dumps(meta, ensure_ascii=False, separators=(",", ":")) if meta else None),
    )
    db.execute("INSERT INTO message_reads (message_id, user_id, read_at) VALUES (?, ?, ?)", (message_id, sender_id, created_at))
    return message_id


def serialize_messages(db, rows, viewer_id, other_id):
    """Messages as one of the two people sees them, with replies, reactions, gifts and read marks attached."""
    if not rows:
        return []
    ids = [row["id"] for row in rows]
    metas = {row["id"]: json.loads(row["meta"]) if row["meta"] else {} for row in rows}
    saved = other_id == system_ids().get("_saved")
    read = {
        row["message_id"] for row in db.execute(
            f"SELECT message_id FROM message_reads WHERE user_id = ? AND message_id IN ({marks(ids)})", (other_id, *ids)
        ).fetchall()
    }
    reactions = {}
    for row in db.execute(
        f"SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id IN ({marks(ids)}) ORDER BY created_at", ids
    ).fetchall():
        reactions.setdefault(row["message_id"], []).append({"user_id": row["user_id"], "emoji": row["emoji"]})
    reply_ids = sorted({row["reply_to"] for row in rows if row["reply_to"]})
    replies = {}
    if reply_ids:
        for row in db.execute(
            f"SELECT id, sender_id, body, kind, meta FROM messages WHERE id IN ({marks(reply_ids)})", reply_ids
        ).fetchall():
            replies[row["id"]] = {
                "id": row["id"], "sender_id": row["sender_id"], "kind": row["kind"], "text": row["body"][:160],
                "meta": json.loads(row["meta"]) if row["meta"] else {},
            }
    gift_ids = sorted({meta["gift"] for meta in metas.values() if meta.get("gift")})
    presents = {}
    if gift_ids:
        for row in db.execute(
            f"{GIFT_QUERY} WHERE i.id IN ({marks(gift_ids)})", gift_ids
        ).fetchall():
            presents[row["id"]] = gift_payload(row, viewer_id)
    result = []
    for row in rows:
        mine = row["sender_id"] == viewer_id
        meta = metas[row["id"]]
        result.append({
            "id": row["id"],
            "conversation_id": row["conversation_id"],
            "sender_id": row["sender_id"],
            "from": "me" if mine else "them",
            "kind": row["kind"],
            "text": row["body"],
            "time": row["created_at"],
            "edited": bool(row["edited_at"]),
            "read": saved or (row["id"] in read if mine else True),
            "reply_to": row["reply_to"],
            "reply": replies.get(row["reply_to"]),
            "reactions": reactions.get(row["id"], []),
            "meta": meta,
            "gift": presents.get(meta.get("gift")),
        })
    return result


def push_message(db, conversation, message_id, event):
    """Send the current state of a message to both people, each from their own side."""
    row = db.execute(f"SELECT {MESSAGE_COLUMNS} FROM messages WHERE id = ?", (message_id,)).fetchone()
    if row is None:
        return
    low, high = conversation["participant_low"], conversation["participant_high"]
    for viewer, other in ((low, high), (high, low)):
        socketio.emit(event, serialize_messages(db, [row], viewer, other)[0], to=f"user:{viewer}")


def mark_read(db, conversation, user_id, up_to=None):
    """Remember that the person has seen the incoming messages and tell the sender."""
    limit = " AND m.id <= ?" if up_to else ""
    parameters = [user_id, now_iso(), conversation["id"], user_id, user_id] + ([up_to] if up_to else [])
    fresh = db.execute(
        f"""INSERT INTO message_reads (message_id, user_id, read_at)
            SELECT m.id, ?, ? FROM messages m
            WHERE m.conversation_id = ? AND m.sender_id <> ? AND NOT EXISTS (
                SELECT 1 FROM message_reads r WHERE r.message_id = m.id AND r.user_id = ?){limit}
            ON CONFLICT DO NOTHING RETURNING message_id""",
        parameters,
    ).fetchall()
    if not fresh:
        return
    db.commit()
    event = {"conversation_id": conversation["id"], "reader_id": user_id, "up_to": max(row["message_id"] for row in fresh)}
    for participant in (conversation["participant_low"], conversation["participant_high"]):
        socketio.emit("messages_read", event, to=f"user:{participant}")


def announce_person(user_id):
    """Tell everyone who has a chat with this person that their name, picture or worn gift changed."""
    db = get_db()
    person = user_payload(get_user(user_id))
    rows = db.execute(
        "SELECT participant_low, participant_high FROM conversations WHERE participant_low = ? OR participant_high = ?", (user_id, user_id)
    ).fetchall()
    for listener in {user_id} | {other_participant(row, user_id) for row in rows}:
        socketio.emit("person_updated", {"user": person}, to=f"user:{listener}")


def valid_media(db, media_id, kind, user_id):
    if not isinstance(media_id, str) or not MEDIA_ID.fullmatch(media_id):
        return False
    row = db.execute("SELECT owner_id, kind FROM media WHERE id = ?", (media_id,)).fetchone()
    return bool(row and row["owner_id"] == user_id and row["kind"] == kind)


def whole_number(value, low, high, default):
    return value if type(value) in (int, float) and low <= value <= high else default


def clean_message(db, payload, user_id):
    """Check a message from the client. Returns (kind, text, meta) or raises Problem."""
    kind = payload.get("kind", "text")
    text = payload.get("text", "")
    source = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
    if not isinstance(text, str) or len(text.strip()) > MESSAGE_LIMIT:
        raise Problem("message_length")
    text, meta = text.strip(), {}
    if kind == "text":
        if not text:
            raise Problem("message_length")
    elif kind == "sticker":
        if source.get("sticker") not in gift_rules.STICKERS:
            raise Problem("bad_request")
        text, meta = "", {"sticker": source["sticker"]}
    elif kind == "photo":
        if not valid_media(db, source.get("media"), "photo", user_id):
            raise Problem("file_type")
        meta = {"media": source["media"], "w": whole_number(source.get("w"), 1, 8000, 4), "h": whole_number(source.get("h"), 1, 8000, 3)}
    elif kind == "voice":
        if not valid_media(db, source.get("media"), "voice", user_id):
            raise Problem("file_type")
        wave = source.get("wave") if isinstance(source.get("wave"), list) else []
        text = ""
        meta = {
            "media": source["media"],
            "duration": round(whole_number(source.get("duration"), 0, 3600, 0), 1),
            "wave": [int(whole_number(value, 0, 31, 0)) for value in wave[:60]],
        }
    else:
        raise Problem("bad_request")
    return kind, text, meta


def sniff_media(data, kind):
    """Trust the bytes, not the name: returns a safe content type or None."""
    if kind in ("photo", "avatar"):
        if data[:3] == b"\xff\xd8\xff":
            return "image/jpeg"
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            return "image/png"
        if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            return "image/webp"
        if data[:4] == b"GIF8" and kind == "photo":
            return "image/gif"
    if kind == "voice":
        if data[:4] == b"\x1aE\xdf\xa3":
            return "audio/webm"
        if data[:4] == b"OggS":
            return "audio/ogg"
        if data[4:8] == b"ftyp":
            return "audio/mp4"
    return None


def search_pattern(text):
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


# ---------------------------------------------------------------- application

def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    database_url = normalize_database_url(os.environ.get("DATABASE_URL", "").strip())
    database_path = os.environ.get("DATABASE_PATH", os.path.join(app.instance_path, "boogram.sqlite3"))
    secret_key = os.environ.get("SECRET_KEY")
    production = os.environ.get("APP_ENV", "development").lower() == "production"
    if production and not secret_key:
        raise RuntimeError("SECRET_KEY must be configured for production.")
    app.config.from_mapping(
        APP_ENV="production" if production else "development",
        SECRET_KEY=secret_key or secrets.token_urlsafe(32),
        DATABASE_URL=database_url,
        DATABASE_PATH=database_path,
        PGSSLMODE=normalize_sslmode(os.environ.get("PGSSLMODE", "require")),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("COOKIE_SECURE", "0").lower() in ("1", "true", "yes") or production,
        PERMANENT_SESSION_LIFETIME=60 * 60 * 24 * 90,
        MAX_CONTENT_LENGTH=max(MEDIA_LIMITS.values()) + 1024,
        SEND_FILE_MAX_AGE_DEFAULT=60 * 60 * 24 * 7,
        LIQPAY_PUBLIC_KEY=os.environ.get("LIQPAY_PUBLIC_KEY", ""),
        LIQPAY_PRIVATE_KEY=os.environ.get("LIQPAY_PRIVATE_KEY", ""),
        PUBLIC_BASE_URL=os.environ.get("PUBLIC_BASE_URL", "").rstrip("/"),
        MARKET_HOUSE_LOTS=max(0, int(os.environ.get("BOOGMENT_LOTS", "8"))),
        BOO_WELCOME=max(0, int(os.environ.get("BOO_WELCOME", "300"))),
        BOO_GAMES_DAILY=max(0, int(os.environ.get("BOO_GAMES_DAILY", "100"))),
        BOO_DAILY=tuple(max(1, int(part)) for part in os.environ.get("BOO_DAILY", "25,35,45,60,80,100,150").split(",")),
    )
    if test_config:
        app.config.update(test_config)
    app.json.sort_keys = False  # models are listed from common to mythic, not alphabetically
    if app.config["APP_ENV"] == "production" and not app.config["SESSION_COOKIE_SECURE"]:
        raise RuntimeError("SESSION_COOKIE_SECURE must be enabled for production.")
    app.extensions["boogram_online_users"] = {}
    if not app.config["DATABASE_URL"]:
        os.makedirs(app.instance_path, exist_ok=True)
    initialize_database(
        app.config["DATABASE_PATH"],
        app.config["DATABASE_URL"],
        app.config["PGSSLMODE"],
    )

    socketio.init_app(app, async_mode="threading")
    static_files = os.path.join(app.root_path, "static")
    asset_version = str(int(max(
        os.path.getmtime(os.path.join(folder, name)) for folder, _, names in os.walk(static_files) for name in names
    )))

    def payments_ready():
        return bool(app.config["LIQPAY_PUBLIC_KEY"] and app.config["LIQPAY_PRIVATE_KEY"]
                    and app.config["PUBLIC_BASE_URL"].startswith("https://"))

    @app.before_request
    def load_request_user():
        if request.path != "/api/media" and (request.content_length or 0) > JSON_LIMIT:
            return failure("file_size", 413)
        user_id = session.get("user_id")
        g.user = None
        if user_id and not request.path.startswith("/static/"):
            g.user = get_user(user_id)
            if g.user is None:
                session.clear()

    @app.teardown_appcontext
    def close_db(_error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        return response

    @app.errorhandler(Problem)
    def show_problem(problem):
        if "db" in g:
            g.db.rollback()
        return failure(problem.code, problem.status)

    @app.get("/")
    @app.get("/@<name>")
    def index(name=None):
        """The app. A link like /@anna opens that person's profile."""
        language = request.accept_languages.best_match(["ru", "uk", "en"]) or "en"
        return render_template("index.html", interface_language=language, version=asset_version, socket=SOCKET_SCRIPT)

    # What the app needs to work without a network: the list of its files and the rules of gifts.
    public_catalog = {**gift_rules.public_catalog(), **dict(zip(("names", "market"), market_rules.public_rules()))}
    offline_rules = json.dumps(offline.rules(public_catalog, app.config), ensure_ascii=False, separators=(",", ":"))
    worker_files = {**offline.prints(static_files), "offline.json": offline.print_of(offline_rules.encode())}

    @app.get("/sw.js")
    def service_worker():
        answer = Response(render_template("sw.js", version=asset_version, files=worker_files, socket=SOCKET_SCRIPT), mimetype="text/javascript")
        answer.headers["Cache-Control"] = "no-cache"
        return answer

    @app.get("/offline.json")
    def offline_data():
        return Response(offline_rules, mimetype="application/json", headers={"Cache-Control": "no-cache"})

    @app.get("/healthz")
    def health_check():
        get_db().execute("SELECT 1").fetchone()
        return jsonify(status="ok")

    # ------------------------------------------------------------ accounts

    @app.get("/api/me")
    def api_me():
        token = session.setdefault("csrf_token", secrets.token_urlsafe(32))
        return jsonify(user=user_payload(g.user) if g.user else None, csrf_token=token)

    @app.post("/api/username/check")
    def check_username():
        if not csrf_matches():
            return failure("csrf")
        username = json_payload().get("username")
        issue = username_issue(username)
        if issue:
            language = request.accept_languages.best_match(["en", "ru"]) or "en"
            return jsonify(valid=False, error_code=issue, error=username_error(issue, language), error_ru=username_error(issue, "ru"))
        return jsonify(valid=True)

    def sign_in(user_id):
        session.clear()
        session.permanent = True
        session["user_id"] = user_id
        session["csrf_token"] = secrets.token_urlsafe(32)
        return {"user": user_payload(get_user(user_id)), "csrf_token": session["csrf_token"]}

    @app.post("/api/register")
    def register():
        if not csrf_matches():
            return failure("csrf")
        data = json_payload()
        username = data.get("username", "")
        display_name = " ".join(str(data.get("display_name", "")).split())
        password = data.get("password", "")
        language = request.accept_languages.best_match(["en", "ru"]) or "en"
        issue = username_issue(username)
        if issue:
            return jsonify(error_code=issue, error=username_error(issue, language), error_ru=username_error(issue, "ru")), 400
        username = username.lower()
        if not 1 <= len(display_name) <= 48:
            return failure("display_name")
        if not isinstance(password, str) or len(password) < 10 or len(password) > 256:
            return failure("password")
        db = get_db()
        try:
            user_id = db.insert(
                "INSERT INTO users (username, display_name, password_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?)",
                (username, display_name, generate_password_hash(password), now_iso(), now_iso()),
            )
            db.execute("INSERT INTO usernames (name, owner_id, created_at) VALUES (?, ?, ?)", (username, user_id, now_iso()))
            db.commit()
        except Exception as error:
            is_integrity_error = isinstance(error, sqlite3.IntegrityError) or (
                psycopg is not None and isinstance(error, psycopg.IntegrityError)
            )
            if not is_integrity_error:
                raise
            db.rollback()
            return failure("username_taken", 409)
        return jsonify(sign_in(user_id)), 201

    @app.post("/api/login")
    def login():
        if not csrf_matches():
            return failure("csrf")
        data = json_payload()
        username = str(data.get("username", "")).strip().lstrip("@")
        password = data.get("password", "")
        user = get_db().execute(  # any of a person's usernames works
            """SELECT id, password_hash FROM users
               WHERE lower(username) = lower(?) OR id = (SELECT owner_id FROM usernames WHERE name = lower(?))
               ORDER BY CASE WHEN lower(username) = lower(?) THEN 0 ELSE 1 END LIMIT 1""", (username, username, username)
        ).fetchone()
        if not user or not isinstance(password, str) or not check_password_hash(user["password_hash"], password):
            return failure("login", 401)
        return jsonify(sign_in(user["id"]))

    @app.post("/api/logout")
    @require_login
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.patch("/api/me")
    @require_login
    def update_me():
        data, db, changes = json_payload(), get_db(), {}
        if "display_name" in data:
            changes["display_name"] = " ".join(str(data["display_name"]).split())
            if not 1 <= len(changes["display_name"]) <= 48:
                return failure("display_name")
        if "bio" in data:
            changes["bio"] = str(data["bio"] or "").strip()
            if len(changes["bio"]) > 140:
                return failure("bio")
        if "avatar" in data:
            if data["avatar"] and not valid_media(db, data["avatar"], "avatar", g.user["id"]):
                return failure("file_type")
            changes["avatar_id"] = data["avatar"] or None
        for column, value in changes.items():
            db.execute(f"UPDATE users SET {column} = ? WHERE id = ?", (value, g.user["id"]))
        db.commit()
        announce_person(g.user["id"])
        return jsonify(user=user_payload(get_user(g.user["id"])))

    @app.get("/api/users")
    @require_login
    def search_users():
        query = request.args.get("q", "").strip().lstrip("@")
        if len(query) < 2:
            return jsonify(users=[])
        pattern = search_pattern(query)
        matches = get_db().execute(
            f"""SELECT {USER_COLUMNS} FROM {USER_TABLES}
                WHERE u.id <> ? AND substr(u.username, 1, 1) <> '_'
                  AND (lower(u.username) LIKE lower(?) ESCAPE '\\' OR lower(u.display_name) LIKE lower(?) ESCAPE '\\'
                       OR u.id IN (SELECT owner_id FROM usernames WHERE shown = 1 AND name LIKE lower(?) ESCAPE '\\'))
                ORDER BY u.username LIMIT 20""",
            (g.user["id"], pattern, pattern, pattern),
        ).fetchall()
        return jsonify(users=[user_payload(user) for user in matches])

    @app.get("/api/users/<username>")
    @require_login
    def show_user(username):
        user = find_user(username)
        if user is None:
            return failure("not_found", 404)
        return jsonify(user=user_payload(user), names=names_of(get_db(), user["id"], g.user["id"]))

    # ------------------------------------------------------------ conversations

    @app.get("/api/conversations")
    @require_login
    def list_conversations():
        return jsonify(conversations=list_conversations_for(get_db(), g.user["id"]))

    @app.post("/api/conversations")
    @require_login
    def start_conversation():
        other = find_user(json_payload().get("username"))
        if not other or other["id"] == g.user["id"]:
            return failure("user_not_found", 404)
        db = get_db()
        row = open_conversation(db, g.user["id"], other["id"])
        db.commit()
        return jsonify(conversation=one_conversation(db, g.user["id"], row["id"])), 201

    @app.post("/api/conversations/saved")
    @require_login
    def open_saved():
        db = get_db()
        row = open_conversation(db, g.user["id"], system_ids()["_saved"])
        db.commit()
        return jsonify(conversation=one_conversation(db, g.user["id"], row["id"])), 201

    def own_conversation(conversation_id):
        conversation = conversation_for_user(conversation_id, g.user["id"])
        if not conversation:
            raise Problem("conversation_not_found", 404)
        return conversation

    @app.get("/api/conversations/<int:conversation_id>/messages")
    @require_login
    def list_messages(conversation_id):
        conversation, db = own_conversation(conversation_id), get_db()
        before = request.args.get("before", type=int)
        around = request.args.get("around", type=int)
        start = cleared_to(db, conversation_id, g.user["id"])
        limit = PAGE_SIZE
        if around:  # everything from a little above the wanted message down to the newest one
            above = db.execute(
                "SELECT id FROM messages WHERE conversation_id = ? AND id <= ? AND id > ? ORDER BY id DESC LIMIT 15",
                (conversation_id, around, start),
            ).fetchall()
            if above:
                newer = db.execute(
                    "SELECT COUNT(*) AS total FROM messages WHERE conversation_id = ? AND id >= ?", (conversation_id, above[-1]["id"])
                ).fetchone()["total"]
                limit = min(max(PAGE_SIZE, newer), 600)
        rows = db.execute(
            f"""SELECT {MESSAGE_COLUMNS} FROM messages
                WHERE conversation_id = ? AND id > ?{" AND id < ?" if before else ""}
                ORDER BY id DESC LIMIT {limit + 1}""",
            (conversation_id, start, before) if before else (conversation_id, start),
        ).fetchall()
        more = len(rows) > limit
        rows = rows[:limit][::-1]
        if not before and "peek" not in request.args:  # the app also loads chats ahead of time, for later without a network
            mark_read(db, conversation, g.user["id"])
        return jsonify(messages=serialize_messages(db, rows, g.user["id"], other_participant(conversation, g.user["id"])), more=more)

    @app.get("/api/conversations/<int:conversation_id>/media")
    @require_login
    def list_media(conversation_id):
        own_conversation(conversation_id)
        kind, db = "voice" if request.args.get("kind") == "voice" else "photo", get_db()
        rows = db.execute(
            "SELECT id, sender_id, meta, created_at FROM messages WHERE conversation_id = ? AND kind = ? AND id > ? ORDER BY id DESC LIMIT 90",
            (conversation_id, kind, cleared_to(db, conversation_id, g.user["id"])),
        ).fetchall()
        return jsonify(media=[
            {"id": row["id"], "sender_id": row["sender_id"], "meta": json.loads(row["meta"] or "{}"), "time": row["created_at"]} for row in rows
        ])

    @app.post("/api/conversations/<int:conversation_id>/prefs")
    @require_login
    def change_prefs(conversation_id):
        own_conversation(conversation_id)
        data, db = json_payload(), get_db()
        db.execute(
            "INSERT INTO conversation_prefs (conversation_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING", (conversation_id, g.user["id"])
        )
        for column in ("pinned", "muted"):
            if isinstance(data.get(column), bool):
                db.execute(
                    f"UPDATE conversation_prefs SET {column} = ? WHERE conversation_id = ? AND user_id = ?",
                    (int(data[column]), conversation_id, g.user["id"]),
                )
        db.commit()
        socketio.emit("conversation_updated", {"conversation_id": conversation_id}, to=f"user:{g.user['id']}")
        return jsonify(conversation=one_conversation(db, g.user["id"], conversation_id))

    @app.post("/api/conversations/<int:conversation_id>/clear")
    @require_login
    def clear_conversation(conversation_id):
        """Empty the chat for me, or delete every message for both people."""
        conversation, db = own_conversation(conversation_id), get_db()
        if json_payload().get("for_both") is True:
            db.execute("UPDATE conversations SET pinned_message = NULL WHERE id = ?", (conversation_id,))
            db.execute("DELETE FROM messages WHERE conversation_id = ?", (conversation_id,))
            db.commit()
            for participant in (conversation["participant_low"], conversation["participant_high"]):
                socketio.emit("conversation_cleared", {"conversation_id": conversation_id}, to=f"user:{participant}")
            return jsonify(ok=True)
        last = db.execute("SELECT MAX(id) AS last FROM messages WHERE conversation_id = ?", (conversation_id,)).fetchone()["last"] or 0
        db.execute(
            """INSERT INTO conversation_prefs (conversation_id, user_id, cleared_to) VALUES (?, ?, ?)
               ON CONFLICT (conversation_id, user_id) DO UPDATE SET cleared_to = excluded.cleared_to, pinned = 0""",
            (conversation_id, g.user["id"], last),
        )
        db.commit()
        socketio.emit("conversation_cleared", {"conversation_id": conversation_id}, to=f"user:{g.user['id']}")
        return jsonify(ok=True)

    @app.post("/api/conversations/<int:conversation_id>/pin")
    @require_login
    def pin_message(conversation_id):
        conversation, db = own_conversation(conversation_id), get_db()
        message_id = json_payload().get("message_id")
        if message_id is not None and (type(message_id) is not int or not db.execute(
            "SELECT 1 AS found FROM messages WHERE id = ? AND conversation_id = ?", (message_id, conversation_id)
        ).fetchone()):
            return failure("not_found", 404)
        db.execute("UPDATE conversations SET pinned_message = ? WHERE id = ?", (message_id, conversation_id))
        db.commit()
        for participant in (conversation["participant_low"], conversation["participant_high"]):
            socketio.emit("message_pinned", {"conversation_id": conversation_id, "message_id": message_id}, to=f"user:{participant}")
        return jsonify(ok=True)

    @app.get("/api/search")
    @require_login
    def search_messages():
        query = request.args.get("q", "").strip()
        if len(query) < 2:
            return jsonify(messages=[])
        only = request.args.get("conversation_id", type=int)
        parameters = [g.user["id"], g.user["id"], g.user["id"], search_pattern(query)] + ([only] if only else [])
        rows = get_db().execute(
            f"""SELECT m.id, m.conversation_id, m.sender_id, m.body, m.kind, m.created_at FROM messages m
                JOIN conversations c ON c.id = m.conversation_id
                LEFT JOIN conversation_prefs p ON p.conversation_id = c.id AND p.user_id = ?
                WHERE (c.participant_low = ? OR c.participant_high = ?) AND m.id > COALESCE(p.cleared_to, 0)
                  AND lower(m.body) LIKE lower(?) ESCAPE '\\'{" AND c.id = ?" if only else ""}
                ORDER BY m.id DESC LIMIT 40""",
            parameters,
        ).fetchall()
        return jsonify(messages=[
            {"id": row["id"], "conversation_id": row["conversation_id"], "sender_id": row["sender_id"],
             "text": row["body"], "kind": row["kind"], "time": row["created_at"]} for row in rows
        ])

    # ------------------------------------------------------------ single messages

    def message_with_chat(message_id):
        db = get_db()
        message = db.execute(f"SELECT {MESSAGE_COLUMNS} FROM messages WHERE id = ?", (message_id,)).fetchone()
        conversation = message and conversation_for_user(message["conversation_id"], g.user["id"])
        if not conversation:
            raise Problem("not_found", 404)
        return db, message, conversation

    @app.patch("/api/messages/<int:message_id>")
    @require_login
    def edit_message(message_id):
        db, message, conversation = message_with_chat(message_id)
        text = str(json_payload().get("text", "")).strip()
        if message["sender_id"] != g.user["id"] or message["kind"] not in ("text", "photo"):
            return failure("not_yours", 403)
        if len(text) > MESSAGE_LIMIT or (not text and message["kind"] == "text"):
            return failure("message_length")
        db.execute("UPDATE messages SET body = ?, edited_at = ? WHERE id = ?", (text, now_iso(), message_id))
        db.commit()
        push_message(db, conversation, message_id, "message_updated")
        return jsonify(ok=True)

    @app.delete("/api/messages/<int:message_id>")
    @require_login
    def delete_message(message_id):
        db, message, conversation = message_with_chat(message_id)
        if conversation["pinned_message"] == message_id:
            db.execute("UPDATE conversations SET pinned_message = NULL WHERE id = ?", (conversation["id"],))
        db.execute("DELETE FROM messages WHERE id = ?", (message_id,))
        db.commit()
        for participant in (conversation["participant_low"], conversation["participant_high"]):
            socketio.emit("message_deleted", {"conversation_id": conversation["id"], "id": message_id}, to=f"user:{participant}")
        return jsonify(ok=True)

    @app.post("/api/messages/<int:message_id>/forward")
    @require_login
    def forward_message(message_id):
        """Copy a message into other chats of the same person, marked with the original author's name."""
        db, message, _ = message_with_chat(message_id)
        data = json_payload()
        request_key, targets = data.get("key"), data.get("to")
        if (message["kind"] in ("gift", "boo", "name", "market") or not isinstance(request_key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", request_key)
                or not isinstance(targets, list) or not 1 <= len(targets) <= 10 or not all(type(item) is int for item in targets)):
            return failure("bad_request")
        source = json.loads(message["meta"]) if message["meta"] else {}
        source.setdefault("fwd", get_user(message["sender_id"])["display_name"])
        sent = []
        for conversation_id in dict.fromkeys(targets):
            conversation = own_conversation(conversation_id)
            if other_participant(conversation, g.user["id"]) == system_ids()["_boogram"]:
                raise Problem("read_only")
            reserved = db.execute(
                """INSERT INTO message_idempotency (idempotency_key, conversation_id, sender_id, body, message_id, created_at)
                   VALUES (?, ?, ?, ?, NULL, ?) ON CONFLICT(idempotency_key) DO NOTHING RETURNING idempotency_key""",
                (f"{request_key}:{conversation_id}", conversation_id, g.user["id"], f"forward:{message_id}", now_iso()),
            ).fetchone()
            if not reserved:
                continue
            meta = dict(source)
            if meta.get("media"):  # files are visible only inside their chat, so the new chat gets its own copy
                media_id = secrets.token_urlsafe(16)
                db.execute(
                    """INSERT INTO media (id, owner_id, conversation_id, kind, mime, size, data, created_at)
                       SELECT ?, ?, ?, kind, mime, size, data, ? FROM media WHERE id = ?""",
                    (media_id, g.user["id"], conversation_id, now_iso(), meta["media"]),
                )
                meta["media"] = media_id
            copy_id = insert_message(db, conversation_id, g.user["id"], message["body"], message["kind"], None, meta)
            db.execute(
                "UPDATE message_idempotency SET message_id = ? WHERE idempotency_key = ?", (copy_id, f"{request_key}:{conversation_id}")
            )
            sent.append((conversation, copy_id))
        db.commit()
        for conversation, copy_id in sent:
            push_message(db, conversation, copy_id, "new_message")
        return jsonify(ok=True, sent=len(sent))

    @app.post("/api/messages/<int:message_id>/reaction")
    @require_login
    def react(message_id):
        db, _, conversation = message_with_chat(message_id)
        emoji = json_payload().get("emoji")
        if emoji is not None and (not isinstance(emoji, str) or not 1 <= len(emoji) <= 16 or emoji.isascii()):
            return failure("bad_request")
        db.execute("DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?", (message_id, g.user["id"]))
        if emoji:
            db.execute(
                "INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
                (message_id, g.user["id"], emoji, now_iso()),
            )
        db.commit()
        push_message(db, conversation, message_id, "message_updated")
        return jsonify(ok=True)

    # ------------------------------------------------------------ files

    @app.post("/api/media")
    @require_login
    def upload_media():
        kind = request.args.get("kind")
        if kind not in MEDIA_LIMITS:
            return failure("bad_request")
        conversation_id = None
        if kind != "avatar":
            conversation_id = own_conversation(request.args.get("conversation_id", type=int))["id"]
        if (request.content_length or 0) > MEDIA_LIMITS[kind]:
            return failure("file_size", 413)
        data = request.get_data(cache=False)
        if len(data) > MEDIA_LIMITS[kind]:
            return failure("file_size", 413)
        mime = sniff_media(data, kind)
        if not mime:
            return failure("file_type")
        media_id, db = secrets.token_urlsafe(16), get_db()
        db.execute(
            "INSERT INTO media (id, owner_id, conversation_id, kind, mime, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (media_id, g.user["id"], conversation_id, kind, mime, len(data), data, now_iso()),
        )
        db.commit()
        return jsonify(id=media_id), 201

    @app.get("/media/<media_id>")
    @require_login
    def show_media(media_id):
        row = get_db().execute("SELECT conversation_id, mime, data FROM media WHERE id = ?", (media_id,)).fetchone()
        if row is None or (row["conversation_id"] is not None and not conversation_for_user(row["conversation_id"], g.user["id"])):
            return failure("not_found", 404)
        response = send_file(io.BytesIO(bytes(row["data"])), mimetype=row["mime"], conditional=True, etag=media_id, max_age=31536000)
        response.headers["Cache-Control"] = "private, max-age=31536000, immutable"
        response.headers["Content-Security-Policy"] = "default-src 'none'; sandbox"
        return response

    # ------------------------------------------------------------ Boo purchases

    @app.get("/api/boo")
    @require_login
    def boo_info():
        db = get_db()
        wallet = db.execute("SELECT balance FROM wallets WHERE user_id = ?", (g.user["id"],)).fetchone()
        payments = db.execute(
            "SELECT id, amount, status, created_at FROM boo_payments WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 25",
            (g.user["id"],),
        ).fetchall()
        history = db.execute(
            "SELECT delta, reason, note, created_at FROM boo_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 40", (g.user["id"],)
        ).fetchall()
        return jsonify(balance=wallet["balance"] if wallet else 0, payments=[dict(row) for row in payments],
                       history=[dict(row) for row in history], payments_available=payments_ready())

    @app.post("/api/boo/checkout")
    @require_login
    def boo_checkout():
        if not csrf_matches():
            return failure("csrf")
        public_key, private_key = app.config["LIQPAY_PUBLIC_KEY"], app.config["LIQPAY_PRIVATE_KEY"]
        base_url = app.config["PUBLIC_BASE_URL"]
        if not public_key or not private_key or not base_url.startswith("https://"):
            return failure("payments_off", 503)
        amount = json_payload().get("amount")
        if type(amount) is not int or not 1 <= amount <= 10000:
            return failure("payment_amount")
        order_id = secrets.token_hex(16)
        db = get_db()
        db.execute("INSERT INTO boo_payments (id, user_id, amount, status, created_at) VALUES (?, ?, ?, ?, ?)",
                   (order_id, g.user["id"], amount, "pending", now_iso()))
        db.commit()
        params = {"public_key": public_key, "version": 7, "action": "pay", "amount": amount,
                  "currency": "UAH", "description": f"{amount} Boo", "order_id": order_id,
                  "server_url": base_url + "/api/boo/liqpay/callback", "result_url": base_url + "/"}
        data = base64.b64encode(json.dumps(params, separators=(",", ":")).encode()).decode()
        return jsonify(data=data, signature=liqpay_signature(data, private_key),
                       checkout_url="https://www.liqpay.ua/api/3/checkout")

    @app.post("/api/boo/liqpay/callback")
    def boo_callback():
        private_key = app.config["LIQPAY_PRIVATE_KEY"]
        data, signature = request.form.get("data", ""), request.form.get("signature", "")
        if (not private_key or not data or not re.fullmatch(r"[A-Za-z0-9+/]{43}=", signature)
                or not hmac.compare_digest(liqpay_signature(data, private_key), signature)):
            return jsonify(error="Invalid signature."), 400
        try:
            payload = json.loads(base64.b64decode(data, validate=True))
            if not isinstance(payload, dict):
                raise ValueError("Invalid callback")
            amount = Decimal(str(payload.get("amount")))
            refunded = Decimal(str(payload.get("refund_amount", 0)))
            if not amount.is_finite() or not refunded.is_finite() or refunded < 0:
                raise ValueError("Invalid amount")
        except (ValueError, InvalidOperation, UnicodeDecodeError):
            return jsonify(error="Invalid callback."), 400
        db = get_db()
        order_id = payload.get("order_id")
        if not isinstance(order_id, str) or not re.fullmatch(r"[0-9a-f]{32}", order_id):
            return jsonify(error="Invalid callback."), 400
        order = db.execute("SELECT * FROM boo_payments WHERE id = ?", (order_id,)).fetchone()
        if not order or payload.get("currency") != "UAH" or payload.get("public_key") != app.config["LIQPAY_PUBLIC_KEY"]:
            return jsonify(error="Payment does not match order."), 400
        status = payload.get("status")
        refund = status in ("reversed", "refunded", "chargeback") or payload.get("action") == "refund" or refunded > 0
        if refund:
            db.execute("UPDATE boo_payments SET status = ? WHERE id = ?", ("review", order["id"]))
            current_app.logger.warning("LiqPay order %s requires manual refund reconciliation", order["id"])
        elif status == "success":
            if amount != Decimal(order["amount"]):
                return jsonify(error="Payment does not match order."), 400
            updated = db.execute(
                "UPDATE boo_payments SET status = ? WHERE id = ? AND status = ? RETURNING user_id, amount",
                ("paid", order["id"], "pending"),
            ).fetchone()
            if updated:
                db.execute(
                    """INSERT INTO wallets (user_id, balance) VALUES (?, ?)
                       ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + excluded.balance""",
                    (updated["user_id"], updated["amount"]),
                )
                add_ledger(db, updated["user_id"], updated["amount"], "purchase")
        db.commit()
        return jsonify(ok=True)

    # ------------------------------------------------------------ gifts and start-up

    tools = SimpleNamespace(
        socketio=socketio, get_db=get_db, require_login=require_login, json_payload=json_payload, now_iso=now_iso,
        marks=marks, search_pattern=search_pattern, add_ledger=add_ledger, get_user=get_user, find_user=find_user,
        system_ids=system_ids, user_payload=user_payload, open_conversation=open_conversation,
        insert_message=insert_message, push_message=push_message, announce_person=announce_person,
        username_issue=username_issue, collectible_issue=collectible_issue,
    )
    deals = register_gift_routes(app, tools)
    settle_market, names_of = register_market_routes(app, tools, deals)
    arcade_state = register_game_routes(app, tools, deals)

    @app.post("/api/bootstrap")
    @require_login
    def bootstrap():
        """Everything the app needs on launch in one answer. Greets new people on their first visit."""
        db = get_db()
        settle_market()
        gifts_state = deals.onboard(db, g.user, str(json_payload().get("language", "en")))
        arcade = arcade_state(db, g.user["id"])
        db.commit()
        return jsonify(
            user=user_payload(g.user),
            conversations=list_conversations_for(db, g.user["id"]),
            gifts=gifts_state,
            arcade=arcade,
            catalog=public_catalog,
            payments_available=payments_ready(),
        )

    return app


app = create_app()


# ---------------------------------------------------------------- live events

@socketio.on("connect")
def socket_connect(auth=None):
    user_id = current_socket_user_id()
    if user_id is None:
        return False
    join_room(f"user:{user_id}")
    users = online_users()
    with _presence_lock:
        was_online = bool(users.get(user_id))
        users.setdefault(user_id, set()).add(request.sid)
        current_online = [other_id for other_id in users if other_id != user_id]
    for other_id in current_online:
        emit("presence", {"user_id": other_id, "online": True})
    if not was_online:
        socketio.emit("presence", {"user_id": user_id, "online": True})


@socketio.on("disconnect")
def socket_disconnect(_reason=None):
    user_id = session.get("user_id")
    if not user_id:
        return
    leave_city()
    users = online_users()
    with _presence_lock:
        sessions = users.get(int(user_id), set())
        sessions.discard(request.sid)
        is_still_online = bool(sessions)
        if not is_still_online:
            users.pop(int(user_id), None)
    if not is_still_online:
        last_seen, db = now_iso(), get_db()
        db.execute("UPDATE users SET last_seen = ? WHERE id = ?", (last_seen, int(user_id)))
        db.commit()
        socketio.emit("presence", {"user_id": int(user_id), "online": False, "last_seen": last_seen})


def socket_conversation(data):
    """The chat named in an event, if the signed-in person takes part in it."""
    user_id = current_socket_user_id()
    payload = data if isinstance(data, dict) else {}
    conversation_id = payload.get("conversation_id")
    if user_id is None or type(conversation_id) is not int:
        return user_id, payload, None
    return user_id, payload, conversation_for_user(conversation_id, user_id)


@socketio.on("join_conversation")
def socket_join_conversation(data):
    _, _, conversation = socket_conversation(data)
    if not conversation:
        return {"ok": False, "error": "Conversation not found."}
    join_room(f"conversation:{conversation['id']}")
    return {"ok": True}


@socketio.on("typing")
def socket_typing(data):
    user_id, payload, conversation = socket_conversation(data)
    if conversation and payload.get("action") in ("typing", "voice", "photo", "sticker", "stop"):
        socketio.emit(
            "typing", {"conversation_id": conversation["id"], "user_id": user_id, "action": payload["action"]},
            to=f"user:{other_participant(conversation, user_id)}",
        )


@socketio.on("mark_read")
def socket_mark_read(data):
    user_id, payload, conversation = socket_conversation(data)
    if conversation and type(payload.get("up_to")) is int:
        mark_read(get_db(), conversation, user_id, payload["up_to"])


@socketio.on("send_message")
def socket_send_message(data):
    user_id = current_socket_user_id()
    payload = data if isinstance(data, dict) else {}
    conversation_id = payload.get("conversation_id")
    idempotency_key = payload.get("idempotency_key")

    def refuse(code):
        return {"ok": False, **error_texts(code)}

    if user_id is None:
        return refuse("sign_in")
    if not csrf_matches(payload.get("csrf_token")):
        return refuse("csrf")
    if type(conversation_id) is not int or not isinstance(payload.get("text", ""), str):
        return refuse("bad_request")
    if not isinstance(idempotency_key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,128}", idempotency_key):
        return refuse("bad_request")
    conversation = conversation_for_user(conversation_id, user_id)
    if not conversation:
        return refuse("conversation_not_found")

    db = get_db()
    other_id = other_participant(conversation, user_id)
    if other_id == system_ids().get("_boogram"):
        return refuse("read_only")
    try:
        kind, text, meta = clean_message(db, payload, user_id)
    except Problem as problem:
        return refuse(problem.code)
    reply_to = payload.get("reply_to")
    if reply_to is not None and (type(reply_to) is not int or not db.execute(
        "SELECT 1 AS found FROM messages WHERE id = ? AND conversation_id = ?", (reply_to, conversation_id)
    ).fetchone()):
        reply_to = None

    created_at = now_iso()
    fingerprint = text if kind == "text" else json.dumps([kind, text, meta], ensure_ascii=False)
    reservation = db.execute(
        """INSERT INTO message_idempotency
           (idempotency_key, conversation_id, sender_id, body, message_id, created_at)
           VALUES (?, ?, ?, ?, NULL, ?)
           ON CONFLICT(idempotency_key) DO NOTHING
           RETURNING idempotency_key""",
        (idempotency_key, conversation_id, user_id, fingerprint, created_at),
    ).fetchone()

    if reservation is None:
        existing = db.execute(
            """SELECT conversation_id, sender_id, body, message_id
               FROM message_idempotency WHERE idempotency_key = ?""",
            (idempotency_key,),
        ).fetchone()
        if (
            existing is None
            or existing["conversation_id"] != conversation_id
            or existing["sender_id"] != user_id
            or existing["body"] != fingerprint
            or existing["message_id"] is None
        ):
            return refuse("key_used")
        original = db.execute(
            f"SELECT {MESSAGE_COLUMNS} FROM messages WHERE id = ?", (existing["message_id"],)
        ).fetchone()
        if original is None:
            return refuse("not_found")
        return {
            "ok": True, "duplicate": True, "message_id": original["id"],
            "message": serialize_messages(db, [original], user_id, other_id)[0],
        }

    message_id = insert_message(db, conversation_id, user_id, text, kind, reply_to, meta, created_at)
    db.execute(
        "UPDATE message_idempotency SET message_id = ? WHERE idempotency_key = ?",
        (message_id, idempotency_key),
    )
    db.commit()
    message = {
        "id": message_id, "conversation_id": conversation_id, "sender_id": user_id, "from": "me",
        "kind": kind, "text": text, "time": created_at, "edited": False,
        "read": other_id == system_ids().get("_saved"),
        "reply_to": reply_to, "reply": None, "reactions": [], "meta": meta, "gift": None,
    }
    if reply_to:
        row = db.execute(f"SELECT {MESSAGE_COLUMNS} FROM messages WHERE id = ?", (message_id,)).fetchone()
        message = serialize_messages(db, [row], user_id, other_id)[0]
    for participant_id in (conversation["participant_low"], conversation["participant_high"]):
        # The key lets the sender's own devices match this event with the message they already show.
        side = {"from": "me", "key": idempotency_key} if participant_id == user_id else {"from": "them"}
        socketio.emit("new_message", {**message, **side}, to=f"user:{participant_id}")
    return {"ok": True, "duplicate": False, "message_id": message_id, "message": message}


leave_city = register_city(
    socketio, SimpleNamespace(get_db=get_db, get_user=get_user, user_payload=user_payload, marks=marks), emit, join_room, leave_room
)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    socketio.run(app, host="0.0.0.0", port=port, debug=False, allow_unsafe_werkzeug=True)
