"""Settings from the environment. Production refuses to start with unsafe values instead of running with them."""

import os
import secrets
import sys
from datetime import timedelta

ENV = os.environ.get("APP_ENV", "development")
# Only an explicit "development" gets the dev conveniences (/dev/outbox, /docs, a temporary JWT key, the local
# database); anything else, "prod" or "staging" included, gets production's checks.
PRODUCTION = ENV != "development"

DEV_DATABASE_URL = "postgresql+psycopg://buddy:buddy@localhost:5434/buddy"
DATABASE_URL = os.environ.get("DATABASE_URL", DEV_DATABASE_URL)
APP_URL = os.environ.get("APP_URL", "http://localhost:3000")  # links in emails point here

# JWT signing. JWT_PREVIOUS_SECRET keeps tokens signed before a key rotation valid until they expire.
JWT_SECRET = os.environ.get("JWT_SECRET", "")
JWT_PREVIOUS_SECRET = os.environ.get("JWT_PREVIOUS_SECRET", "")
JWT_ISSUER = "lifelog"
JWT_AUDIENCE = "lifelog-web"
ACCESS_TTL = timedelta(minutes=15)
REFRESH_TTL = timedelta(days=30)  # sliding: each refresh pushes it out again
SESSION_MAX_AGE = timedelta(days=180)  # absolute cap, then sign in again
REFRESH_GRACE = timedelta(seconds=30)  # two tabs refreshing at once is a race, not a stolen token

SMTP_HOST = os.environ.get("SMTP_HOST", "")  # unset: emails go to the dev outbox table
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
EMAIL_FROM = os.environ.get("EMAIL_FROM", "Lifelog <hello@lifelog.app>")

# Push notifications (push.py). Unset: no push, questions only show in the app. New pair: python -m app.push keys
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY", "")
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = os.environ.get("VAPID_SUBJECT", "mailto:hello@lifelog.app")  # who push services contact about problems
PUSH_EVERY_HOURS = float(os.environ.get("PUSH_EVERY_HOURS", "6"))  # how often questions are made and pushed

CLAUDE_CMD = os.environ.get("CLAUDE_CMD")  # local dev only, see llm.py
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small")  # voice notes, see voice.py; "base" is faster, less accurate
# Recall from old chats, see recall.py: which ONNX build of multilingual-e5-small to run (470 MB).
# "model_qint8_avx512_vnni.onnx" is 4x smaller and matched it on the demo data, but int8 can lose accuracy on CPUs
# without VNNI instructions; check on the server's CPU before switching.
RECALL_MODEL = os.environ.get("RECALL_MODEL", "model.onnx")

if PRODUCTION:
    problems = []
    if len(JWT_SECRET) < 32:
        problems.append("JWT_SECRET must be set to at least 32 random characters")
    if CLAUDE_CMD:
        problems.append("CLAUDE_CMD runs Claude on a personal login and must not serve users; use ANTHROPIC_API_KEY")
    if not SMTP_HOST:
        problems.append("SMTP_HOST is required so verification and reset emails actually send")
    if DATABASE_URL == DEV_DATABASE_URL:
        problems.append("DATABASE_URL must be set; the default is the local dev database and its password")
    if not APP_URL.startswith("https://"):
        problems.append("APP_URL must be the site's https:// address; links in emails point there")
    if problems:
        sys.exit("Refusing to start: " + "; ".join(problems))
elif not JWT_SECRET:
    # Dev convenience: a per-process key. Refresh tokens live in the database, so sessions survive a restart.
    JWT_SECRET = secrets.token_urlsafe(48)
    print("WARN JWT_SECRET not set; using a temporary key (access tokens get re-issued after a restart)", file=sys.stderr)
