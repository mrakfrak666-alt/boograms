# Deploy Boogram on Render

This guide deploys the app to Render with a public HTTPS address and a Render-managed PostgreSQL database. The local SQLite setup remains unchanged: without `DATABASE_URL`, Boogram uses `instance/boogram.sqlite3`.

## Before you start

- A GitHub account with this project pushed to a repository.
- A Render account.
- A paid Render web service and PostgreSQL instance. The included Blueprint uses the `starter` web plan and `basic-256mb` database plan; check Render's current pricing before creating resources.

## Create the Render services

1. Push the `telegram-message-bot` project to GitHub, including `render.yaml`.
2. In Render, choose **New +** then **Blueprint** and connect the repository.
3. Select the repository branch containing `render.yaml` and create the Blueprint resources. Render creates the `boogram` web service and `boogram-db` PostgreSQL database.
4. Open the web service's **Environment** page and confirm these values are present:
   - `APP_ENV=production`
   - `SECRET_KEY` is a Render-generated secret. Keep it private and stable across deploys.
   - `DATABASE_URL` is linked to the `boogram-db` internal connection string.
   - `COOKIE_SECURE=1` and `PGSSLMODE=require`.
5. Wait for the first deploy to finish and for the `/healthz` check to pass.

The Gunicorn command runs one threaded worker with 100 threads. `simple-websocket` supplies the WebSocket transport for Flask-SocketIO. Keep the service at one instance: presence and Socket.IO rooms are in-process and are not shared across instances.

## Open the public HTTPS address

1. On the Render web service page, open **Settings** and find its `onrender.com` URL.
2. Open that URL using `https://`. Render provisions TLS for its service hostname.
3. Register a first account on a computer connected to one network.
4. Open the same public URL on a phone using cellular data, register a second account, and start a conversation by entering the first account's username.
5. Send messages in both directions. Confirm each appears in the other account's open conversation without refreshing.
6. Sign out and back in, then confirm the conversation history remains.

Do not treat deployment as verified until the public HTTPS page is reachable and the two accounts exchange messages from different networks. Automated local tests do not establish that the Render URL or external network path is working.

## Use a custom domain (optional)

1. In the Render service's **Settings**, add your domain under **Custom Domains**.
2. Add the DNS records Render provides at your domain registrar.
3. Wait for Render to verify DNS and issue a TLS certificate.
4. Open the custom `https://` domain and repeat the two-network messaging check above.

## Data, secrets, and operations

- User accounts, private conversations, messages, and read state use the PostgreSQL database connected through `DATABASE_URL`. Render redeploys do not recreate or erase that database.
- Keep `SECRET_KEY` unchanged. Rotating it signs out active sessions but does not delete database records.
- Keep the database on a paid persistent plan and configure/verify backups in Render. Do not use an expiring/free database for real user data.
- `COOKIE_SECURE=1` requires HTTPS and prevents session cookies from being sent over plain HTTP. Keep HTTPS enabled.
- Messages are not end-to-end encrypted. Do not describe them as such.
- Do not add Gunicorn workers or scale the service horizontally until a shared Socket.IO message queue and cross-instance presence coordination have been configured and tested.
- The included `bot.py` is a separate legacy Telegram form bot; it is not part of Boogram deployment.

## Keep local development

Continue using the existing local setup:

```sh
cp .env.example .env
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Leave `DATABASE_URL` empty for SQLite and use `http://localhost:8000`. Set a real `SECRET_KEY` in `.env` if you want browser sessions to survive local restarts.