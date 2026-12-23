# Boogram

Boogram is a private messenger with 3D gifts. People register with a username and password, find each other, and chat in real time: text, photos, voice messages, stickers, replies, reactions, pinned messages, forwarding, search, read receipts and "typing" states. The interface is in Russian, Ukrainian and English, with light and dark themes, and works on phones and wide screens.

There are also four mini-games that bring Boo, and Bootown, a 3D town where people walk with their collectible gifts and meet each other. The app can be added to the home screen and opens without a network.

Conversations are stored in the configured database and follow the account across devices. Local development uses SQLite; the Render deployment uses PostgreSQL. Online presence updates while a connected Boogram session is open.

## Where things are

| Path | What it holds |
| --- | --- |
| `app.py` | Accounts, chats, media, wallet, live events |
| `gift_api.py`, `gifts.py`, `gifts_catalog.json` | Gift actions, rules and odds, the list of gifts |
| `market_api.py`, `market.py`, `names_catalog.json` | Usernames, sending Boo, the Boogment market: actions, rules, finishes |
| `games_api.py`, `games.py` | Rewards and records of the mini-games, people in the town |
| `offline.py`, `templates/sw.js`, `tools/build_offline.py` | What the phone keeps to work without a network; a build that needs no server |
| `schema.py`, `errors.py` | Tables with safe upgrades of older databases; error texts |
| `templates/index.html`, `static/js`, `static/css` | The interface: plain scripts, no build step |
| `static/js/gift3d.js` | 3D models. Generated: edit `tools/gift3d` instead |
| `static/js/letters.js` | Boogram's own lettering for usernames, flat and in 3D |
| `static/js/engine.js`, `props.js`, `city.js`, `world.js` | The 3D engine, the models, the town and the walk. Loaded when first needed |
| `static/js/play.js`, `game-*.js` | The frame around every mini-game and the games |
| `static/js/offline.js`, `local.js` | Kept chats and the outbox; the game on one phone without an account |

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

Registration, changing a username and Boogment apply Boogram's own username policy from `username_policy.json`, in addition to the required username format. Operators can extend the reserved names, protected-brand/official-role pairs, and categorized moderation terms in that file without changing the validator. The policy list stays server-side; API responses return only a generic reason. Matching normalizes common leetspeak, separators, and Russian transliteration and checks term boundaries to reduce accidental substring matches. Protected brand names are not blocked by themselves; the official-role combination is what triggers impersonation checks. This is Boogram's configurable policy, not Telegram's internal moderation system, and it is not an exhaustive substitute for human review.

## Tests

```sh
python -m unittest discover -s tests -v
```

The page scripts have their own checks: `node tests/test_frontend.js`.

The tests cover live delivery between two accounts, access to private chats, edits, reactions, media, every gift and market action, repeated and simultaneous requests, random trading that must not create or lose any Boo, and upgrading an older database, rewards of the mini-games, meetings in the town, and the files a phone keeps. To run the same tests on PostgreSQL, set `TEST_DATABASE_URL`. **That database is wiped before every test.**

## Boo and gifts

Boo is an in-app balance, not a cryptocurrency; 1 Boo costs 1 UAH. New accounts get 300 Boo and a gift, and a daily bonus adds more. Players buy gifts for themselves or friends, upgrade them into one of a kind collectibles, level them up, mix them in the cauldron or stake them in the upgrader. Rules, odds and how to add a gift: [GIFTS.md](GIFTS.md).

People can send Boo to each other, turn usernames into collectibles with 3D letters, and trade gifts and usernames at Boogment: fixed prices, auctions and offers. The app calls these collectibles NFTs, but they exist only in Boogram's database, not on a blockchain, and cannot be taken outside. Rules and fees: [MARKET.md](MARKET.md).

Mini-games and walks bring up to 100 Boo a day. The rules, the limits against cheating, the town and the offline mode: [GAMES.md](GAMES.md).

Purchases are disabled until `LIQPAY_PUBLIC_KEY`, `LIQPAY_PRIVATE_KEY`, and `PUBLIC_BASE_URL` are configured. LiqPay sends a signed server callback; returning to Boogram does not itself credit a balance. Purchases and gifts are recorded in the database, and retries do not duplicate a credit or gift. See [DEPLOYMENT.md](DEPLOYMENT.md) before enabling real payments, especially for manual refunds and reconciliation.

Selling Boo for money while Boo can be staked on chance and passed to other people may count as gambling in some countries. Ask a lawyer before turning purchases on.

## Runtime

Production uses Gunicorn's threaded worker with `simple-websocket`, PostgreSQL, HTTPS-only session cookies, and one app process for Socket.IO presence. Do not scale to multiple instances until shared Socket.IO coordination is configured.
