# Lifelog

A journal you keep by talking. Lifelog (the app and the friend you talk to) writes the day's entry from your chats,
tracks your mood, remembers what matters, and asks follow-up questions. The product plan is in `PLAN.md`.

## Run it locally

```
make setup     # once: checks docker, uv and Node 20.9+, installs everything, database, models, demo data
make up        # Postgres (docker) + migrations + backend on :8008 + web on http://localhost:3000
make down      # stop everything
```

In Claude Code, `/setup` runs the same setup, fixes what's missing, checks access to Claude and starts the app.
`make demo` reloads the four demo people (12 days each: chats, entries, moods, photos, notifications).

Demo sign-ins (password `lifelog-demo-2026`): `hammad@lifelog.dev`, `ayesha@lifelog.dev`, `zainab@lifelog.dev`,
`faraz@lifelog.dev`. Their data lives in `backend/demo/*.json`; `uv run python -m demo.check <file>` checks the format.

Other targets: `make backend` / `make web` (foreground), `make test`, `make e2e`, `make migrate`, `make db-reset`,
`make recall`, `make logs`, `make psql`, `make profile`.

Locally, emails (verification, password reset) are not sent; they land in an outbox table, readable at
`http://127.0.0.1:8008/dev/outbox?email=you@example.com` (dev only). With SMTP set up, every email still goes into that
table first and is deleted once the mail server takes it; a failed send is retried every minute, up to 12 times.

## What's in it

- **Chat**: many chats, each titled by Lifelog after the first exchange; rename, delete, continue any of them.
  Voice notes: tap the mic, talk, and the words land in the message box to check before sending (self-hosted
  Whisper; the audio isn't kept). Recall: a new message brings back related things said in older chats (self-hosted
  multilingual-e5-small embeddings in pgvector; `make recall` embeds chats loaded from elsewhere).
- **Notifications**: questions Lifelog asks on its own (follow-ups, quiet-interest checks, a hello after a quiet
  spell, an evening check-in), one a day, each with a one-sentence reason. Answering opens a chat Lifelog starts.
  On Saturdays, one more: a look back at the week, which opens Home's weekly section.
  Push notifications (Settings, "Notifications on this device"): every 5 minutes the backend runs the triggers and
  sends each new question to the devices that turned them on, so the question brings you to the app. Android and
  desktop browsers work as they are; an iPhone needs Lifelog added to the Home Screen first (iOS 16.4+). Push needs
  HTTPS, or `localhost` on the machine itself. A journal with a passcode shows no journal words in the notification.
- **Journal**: a page per day with mood, activities, the entry Lifelog writes, prompts, photos, calendar, streak,
  On this day. **Home**: a map of what you've been into lately, a look back over this week or days you pick
  (up to 31), mood patterns, a year of moods.
- **Memory**: what Lifelog keeps from chats, by the rules in `docs/memory-standard.md`: only literal statements in your
  own words (each detail shows the quote), other people kept apart, history kept, strength counted from days.
  `make eval-memory` measures it. **Search**, **Settings**.

## Accounts and security

- Email + password (argon2id, 10+ characters, common passwords refused). Email verification and password reset by
  single-use links (hashed, 2 days / 30 minutes).
- Short-lived JWT access tokens (15 min, HS256 only, issuer/audience checked, key rotation via
  `JWT_PREVIOUS_SECRET`) and opaque refresh tokens rotated on every use. An old refresh token used again ends the
  session; a 30-second grace covers two tabs refreshing at once. Sessions are checked on every request, so sign-out,
  "sign out everywhere" and password changes take effect immediately.
- Tokens live in httpOnly, SameSite=Lax cookies on the Next.js server (`web/proxy.ts` refreshes them); the browser
  never sees one, and never talks to the backend directly.
- Rate limits on every endpoint, stricter on sign-in, sign-up, reset and chat. Sign-in is throttled per IP and email,
  never by locking the account, so a stranger can't keep the owner out. Deleting the account or removing the passcode
  asks for the password again.
- Security headers (CSP, frame denial, nosniff, referrer and permissions policies, HSTS in production), generic
  error messages with a request id, health checks at `/healthz` and `/readyz`.
- The in-memory rate limiter is per process: run one backend instance, or move it to Redis before scaling out.

## Deploying

```
cp .env.example .env      # fill in every value
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

Migrations run once as their own step before the backend starts. Put a TLS-terminating proxy in front of `web`
(the only published service). The proxy must append the visitor's address to `X-Forwarded-For` (nginx:
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`; Caddy's `reverse_proxy` does it by default). `web`
passes only that last entry to the backend, so per-IP rate limits see the real visitor and a client can't pick its
own address. Let clients reach `web` only through the proxy (firewall port 3000, or publish it as
`127.0.0.1:3000:3000` when the proxy runs on the same host): anyone who reaches it directly can write that header.
Without a proxy setting the header, every visitor shows up as one address and they all share one set of IP limits.
Any `APP_ENV` other than `development` counts as production, and the backend then
refuses to start without a strong `JWT_SECRET`, an SMTP server, its own `DATABASE_URL` and an `https://` `APP_URL`,
or with the local-only `CLAUDE_CMD` set.
Push notifications need `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`cd backend && uv run python -m app.push keys`);
without them questions only show in the app. The Whisper model for voice notes (`small`, about 460 MB) is baked
into the backend image; build with `--build-arg WHISPER_MODEL=base` for a smaller, faster, less accurate one. So is
the recall model (multilingual-e5-small, about 490 MB); `--build-arg RECALL_MODEL=model_qint8_avx512_vnni.onnx` is a
quarter of the size (see `app/config.py` first).
CI (`.github/workflows/ci.yml`) runs migrations-vs-models, the backend tests, lint, types, build, a dependency
audit, and both image builds.

## Layout

- `backend/` FastAPI + SQLAlchemy + Alembic (`migrations/`). `app/auth.py` accounts and sessions, `app/notify.py`
  the question engine, `app/push.py` push notifications, `app/main.py` everything else, `app/llm.py` the Claude calls.
- `web/` Next.js 16 (App Router, Cache Components) + Tailwind. `proxy.ts` session refresh and route guarding,
  `lib/backend.ts` the only place that calls the backend.
