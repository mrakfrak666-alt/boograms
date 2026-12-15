# Boogram

Boogram is a responsive, multi-user private messenger. People can register with a username and password, find other members, start one-to-one conversations, and exchange messages in real time. Conversations and complete message history are stored in the configured database and follow the account across browsers and devices. Local development uses SQLite; the Render deployment uses PostgreSQL. Online presence updates while a connected Boogram session is open.

Passwords are stored as Werkzeug password hashes, not plaintext. Authenticated API and socket actions use a per-session CSRF token, and conversation access is checked on the server. Messages are not end-to-end encrypted; use HTTPS in deployment. The included `bot.py` remains a separate legacy Telegram form bot and is not part of Boogram.

## Run locally

- Python 3.10+

```sh
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Set SECRET_KEY to a unique random value in .env before deployment.
python app.py
```

Open `http://localhost:8000` in a browser, create an account, and sign in from a second browser or device to test messaging. Set `COOKIE_SECURE=1` when using HTTPS. Keep `SECRET_KEY` stable across restarts and store `DATABASE_PATH` on a persistent disk.

For deployment, follow [DEPLOYMENT.md](DEPLOYMENT.md). Local development continues to use SQLite; setting `DATABASE_URL` switches the app to PostgreSQL.

## Username moderation

Registration applies Boogram's own username policy from `username_policy.json`, in addition to the required username format. Operators can extend the reserved names, protected-brand/official-role pairs, and categorized moderation terms in that file without changing the validator. The policy list stays server-side; API responses return only a generic reason. Matching normalizes common leetspeak, separators, and Russian transliteration and checks term boundaries to reduce accidental substring matches. Protected brand names are not blocked by themselves; the official-role combination is what triggers impersonation checks. This is Boogram's configurable policy, not Telegram's internal moderation system, and it is not an exhaustive substitute for human review.

## Tests

```sh
python -m unittest discover -s tests -v
```

The integration test creates two accounts and separate Socket.IO clients, verifies live delivery and private-chat authorization, and confirms history survives a fresh login.

## Boo and gifts

Boo is an in-app balance, not a cryptocurrency; 1 Boo costs 1 UAH. Members can send original illustrated collectibles to an open conversation and see received gifts in their collection. These are not blockchain NFTs and cannot be transferred outside Boogram. The current gifts cost 25, 50 and 100 Boo.

Purchases are disabled until `LIQPAY_PUBLIC_KEY`, `LIQPAY_PRIVATE_KEY`, and `PUBLIC_BASE_URL` are configured. LiqPay sends a signed server callback; returning to Boogram does not itself credit a balance. Purchases and gifts are recorded in the database, and retries do not duplicate a credit or gift. See [DEPLOYMENT.md](DEPLOYMENT.md) before enabling real payments, especially for manual refunds and reconciliation.

## Runtime

Production uses Gunicorn's threaded worker with `simple-websocket`, PostgreSQL, HTTPS-only session cookies, and one app process for Socket.IO presence. Do not scale to multiple instances until shared Socket.IO coordination is configured.
