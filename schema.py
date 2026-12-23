"""Database tables for SQLite (local) and PostgreSQL (production), written once for both."""

TABLES = """
CREATE TABLE IF NOT EXISTS users (
    id {serial},
    username TEXT NOT NULL {nocase} UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
    id {serial},
    participant_low {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_high {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(participant_low, participant_high),
    CHECK(participant_low < participant_high)
);
CREATE TABLE IF NOT EXISTS messages (
    id {serial},
    conversation_id {int} NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_conversation_id_id ON messages(conversation_id, id);
CREATE TABLE IF NOT EXISTS message_idempotency (
    idempotency_key TEXT PRIMARY KEY,
    conversation_id {int} NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    message_id {int} UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_reads (
    message_id {int} NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at TEXT NOT NULL,
    PRIMARY KEY(message_id, user_id)
);
CREATE TABLE IF NOT EXISTS message_reactions (
    message_id {int} NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(message_id, user_id)
);
CREATE TABLE IF NOT EXISTS conversation_prefs (
    conversation_id {int} NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pinned INTEGER NOT NULL DEFAULT 0,
    muted INTEGER NOT NULL DEFAULT 0,
    cleared_to {int} NOT NULL DEFAULT 0,
    PRIMARY KEY(conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    owner_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id {int} REFERENCES conversations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data {blob} NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wallets (
    user_id {int} PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    balance {int} NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS boo_payments (
    id TEXT PRIMARY KEY,
    user_id {int} NOT NULL REFERENCES users(id),
    amount INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boo_ledger (
    id {serial},
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta {int} NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS boo_ledger_user ON boo_ledger(user_id, id);
CREATE TABLE IF NOT EXISTS daily_bonus (
    user_id {int} PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_day TEXT NOT NULL,
    streak INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gift_items (
    id TEXT PRIMARY KEY,
    owner_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_id {int} REFERENCES users(id) ON DELETE SET NULL,
    gift_type TEXT NOT NULL,
    price INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    anonymous INTEGER NOT NULL DEFAULT 0,
    prepaid INTEGER NOT NULL DEFAULT 0,
    origin TEXT NOT NULL DEFAULT 'shop',
    number INTEGER,
    model TEXT,
    backdrop TEXT,
    symbol TEXT,
    level INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    changed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gift_items_owner ON gift_items(owner_id, status, created_at);
CREATE TABLE IF NOT EXISTS gift_counters (
    gift_type TEXT PRIMARY KEY,
    sold INTEGER NOT NULL DEFAULT 0,
    minted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gift_ops (
    id TEXT PRIMARY KEY,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gift_ops_user ON gift_ops(user_id, created_at);
CREATE TABLE IF NOT EXISTS gift_feed (
    id {serial},
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    gift_type TEXT NOT NULL,
    model TEXT NOT NULL,
    backdrop TEXT NOT NULL,
    symbol TEXT NOT NULL,
    chance INTEGER NOT NULL,
    value INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fair_seeds (
    user_id {int} PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    seed TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usernames (
    name TEXT PRIMARY KEY,
    owner_id {int} REFERENCES users(id) ON DELETE CASCADE,
    shown INTEGER NOT NULL DEFAULT 1,
    number INTEGER,
    finish TEXT,
    backdrop TEXT,
    symbol TEXT,
    lot TEXT,
    minted_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS usernames_owner ON usernames(owner_id);
CREATE TABLE IF NOT EXISTS market_state (
    id INTEGER PRIMARY KEY,
    names_minted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS market_lots (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    asset TEXT NOT NULL,
    seller_id {int} REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    price INTEGER NOT NULL,
    buy_now INTEGER,
    bid INTEGER,
    bidder_id {int} REFERENCES users(id) ON DELETE SET NULL,
    bids INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    opened_at TEXT NOT NULL,
    ends_at TEXT,
    closed_at TEXT
);
CREATE INDEX IF NOT EXISTS market_lots_status ON market_lots(status, kind, ends_at);
CREATE INDEX IF NOT EXISTS market_lots_seller ON market_lots(seller_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS market_lots_one ON market_lots(kind, asset) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS market_bids (
    id {serial},
    lot_id TEXT NOT NULL REFERENCES market_lots(id) ON DELETE CASCADE,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS market_bids_lot ON market_bids(lot_id, id);
CREATE INDEX IF NOT EXISTS market_bids_user ON market_bids(user_id, id);
CREATE TABLE IF NOT EXISTS market_offers (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    asset TEXT NOT NULL,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    value INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    ends_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS market_offers_asset ON market_offers(kind, asset, status);
CREATE INDEX IF NOT EXISTS market_offers_user ON market_offers(user_id, status);
CREATE TABLE IF NOT EXISTS deeds (
    id {serial},
    kind TEXT NOT NULL,
    asset TEXT NOT NULL,
    event TEXT NOT NULL,
    from_id {int} REFERENCES users(id) ON DELETE SET NULL,
    to_id {int} REFERENCES users(id) ON DELETE SET NULL,
    price INTEGER,
    created_at TEXT NOT NULL,
    hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS deeds_asset ON deeds(kind, asset, id);
CREATE TABLE IF NOT EXISTS arcade (
    user_id {int} PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    amount {int} NOT NULL,
    filled_at TEXT NOT NULL,
    played_to TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arcade_results (
    id TEXT PRIMARY KEY,
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game TEXT NOT NULL,
    score {int} NOT NULL,
    seconds INTEGER NOT NULL,
    reward INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS arcade_results_user ON arcade_results(user_id, created_at);
CREATE TABLE IF NOT EXISTS arcade_scores (
    user_id {int} NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game TEXT NOT NULL,
    week TEXT NOT NULL,
    best {int} NOT NULL,
    rounds INTEGER NOT NULL DEFAULT 0,
    reached_at TEXT NOT NULL,
    PRIMARY KEY(user_id, game, week)
);
CREATE INDEX IF NOT EXISTS arcade_scores_top ON arcade_scores(game, week, best);
"""

# Columns added after the first release: (table, column, definition).
COLUMNS = (
    ("users", "bio", "TEXT NOT NULL DEFAULT ''"),
    ("users", "avatar_id", "TEXT"),
    ("users", "last_seen", "TEXT"),
    ("users", "worn_gift", "TEXT"),
    ("messages", "kind", "TEXT NOT NULL DEFAULT 'text'"),
    ("messages", "reply_to", "{int}"),
    ("messages", "edited_at", "TEXT"),
    ("messages", "meta", "TEXT"),
    ("conversations", "pinned_message", "{int}"),
    ("gift_items", "lot", "TEXT"),
)

# The three gifts of the first version and the new gifts with the same price.
OLD_GIFTS = (("sprout", "shroom"), ("star", "boo"), ("heart", "loaf"))
CARRY_OVER = """INSERT INTO gift_items (id, owner_id, sender_id, gift_type, price, created_at, changed_at)
    SELECT id, recipient_id, sender_id, '{new}', price, created_at, created_at FROM gifts WHERE gift_type = '{old}'
    ON CONFLICT DO NOTHING"""

# Accounts nobody can register or sign in to: usernames never start with an underscore,
# and "!" is not a valid password hash.
SYSTEM_USERS = (("_boogram", "Boogram"), ("_saved", "Saved Messages"))

DIALECTS = {
    "sqlite": {"serial": "INTEGER PRIMARY KEY AUTOINCREMENT", "int": "INTEGER", "blob": "BLOB", "nocase": "COLLATE NOCASE"},
    "postgres": {
        "serial": "BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY",
        "int": "BIGINT", "blob": "BYTEA", "nocase": "",
    },
}


def statements(dialect):
    return [part.strip() for part in TABLES.format(**DIALECTS[dialect]).split(";") if part.strip()]


def prepare(connection, dialect, created_at):
    """Create missing tables and columns. Safe to run on every start and on a database with data."""
    for statement in statements(dialect):
        connection.execute(statement)
    for table, column, definition in COLUMNS:
        definition = definition.format(**DIALECTS[dialect])
        if dialect == "postgres":
            connection.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {definition}")
        elif column not in {row[1] for row in connection.execute(f"PRAGMA table_info({table})").fetchall()}:
            connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
    moves = [CARRY_OVER.format(old=old, new=new) for old, new in OLD_GIFTS]
    if dialect == "postgres":
        connection.execute(f"DO $$ BEGIN IF to_regclass('gifts') IS NOT NULL THEN {'; '.join(moves)}; END IF; END $$")
    elif connection.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gifts'").fetchone():
        for move in moves:
            connection.execute(move)
    mark = "%s" if dialect == "postgres" else "?"
    for username, display_name in SYSTEM_USERS:
        connection.execute(
            f"INSERT INTO users (username, display_name, password_hash, created_at) VALUES ({mark}, {mark}, '!', {mark})"
            " ON CONFLICT DO NOTHING",
            (username, display_name, created_at),
        )
    connection.execute("INSERT INTO market_state (id) VALUES (1) ON CONFLICT DO NOTHING")
    # Accounts made before usernames got their own table.
    connection.execute(
        """INSERT INTO usernames (name, owner_id, created_at)
           SELECT lower(username), id, created_at FROM users WHERE substr(username, 1, 1) <> '_' ORDER BY id ON CONFLICT DO NOTHING"""
    )
