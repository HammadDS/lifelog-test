import itertools
import os
import re
import zlib
from datetime import timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://buddy:buddy@localhost:5434/buddy_test")
os.environ.setdefault("JWT_SECRET", "test-only-secret-that-is-long-enough-1234567890")

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import llm, main, notify, recall
from app.db import engine, now
from app.security import limiter, read_access_token

# The suite wipes its database, so refuse to run against anything but a *_test one.
assert engine.url.database.endswith("_test"), f"tests wipe the database; got {engine.url.database}"
with engine.begin() as c:
    c.execute(text("DROP SCHEMA public CASCADE"))
    c.execute(text("CREATE SCHEMA public"))
# Tests run on the real migrations, so a migration that drifts from the models fails here first.
command.upgrade(Config(str(Path(__file__).parent.parent / "alembic.ini")), "head")

PASSWORD = "correct horse battery"
_n = itertools.count()


def signup(c, email: str | None = None, password: str = PASSWORD, **extra) -> dict:
    email = email or f"user{next(_n)}@example.com"
    r = c.post("/auth/signup", json={"email": email, "password": password, **extra})
    assert r.status_code == 201, r.text
    return r.json() | {"email": email}


def bearer(tokens: dict) -> dict:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def user_id(api) -> int:
    return read_access_token(api.headers["Authorization"][7:])[0]


def say(api, text: str, new: bool = False):
    """Send a message in the client's current chat, or start one."""
    convo = None if new else api.convo
    r = api.post(f"/conversations/{convo}/messages" if convo else "/conversations", json={"text": text})
    if r.status_code == 201:
        api.convo = r.json()["conversation"]["id"]
    return r


def stranger(c) -> dict:
    return bearer(signup(c))


def statement(quote: str, **fields) -> dict:
    """One labelled statement as the extractor returns it: a serious fact about the user unless fields say otherwise."""
    return {"quote": quote, "about": "user", "category": "fact", "serious": "yes", "topic": "", "key": "", "value": "",
            **fields}


def shorthand(interests: list[dict], recent: list[dict]) -> list[dict]:
    """[{"name", "facts"}] as statements quoting the user's latest message, so older tests read the same."""
    quote = next(m["text"] for m in reversed(recent) if m["role"] == "user")
    out = []
    for i in interests:
        out.append(statement(quote, category="interest", topic=i["name"]))
        out += [statement(quote, topic=i["name"], **f) for f in i["facts"]]
    return out


@pytest.fixture(autouse=True)
def wednesday_noon(monkeypatch):
    """Notifications read the weekday and hour where the user is: an ordinary afternoon unless a test says otherwise."""
    def clock(user):
        local = now().astimezone(ZoneInfo(user.timezone))
        return (local + timedelta(days=2 - local.weekday())).replace(hour=12)
    monkeypatch.setattr(notify, "_clock", clock)


@pytest.fixture
def fake_llm(monkeypatch):
    calls = {"profiles": [], "sent": [], "recalled": [], "extract": [], "entries": [], "reflections": [], "fail": False}

    def reply(profile, transcript, recalled=()):
        if calls["fail"]:
            raise llm.EmptyReply
        calls["profiles"].append(profile)
        calls["sent"].append(transcript)
        calls["recalled"].append(recalled)
        return "Nice. How did it go?"

    def extract(topics, people, dropped, recent, title=False):
        # Tests queue a full result (labelled "statements" and the rest), or the shorthand [{"name", "facts"}].
        # Missing fields default to empty.
        item = calls["extract"].pop(0) if calls["extract"] else []
        result = item if isinstance(item, dict) else {"statements": shorthand(item, recent)}
        return {"statements": [], "open_thread": "", "open_thread_reason": "", "title": "", **result}

    def write_entry(day, notes, messages):
        calls["entries"].append((day, notes, messages))
        return f"Wrote about {len(messages)} things."

    def reflect(period, days):
        calls["reflections"].append(days)
        return {"summary": "A good week.", "themes": ["table tennis"], "mood": "Up and down.", "wins": ["won"],
                "carry_forward": ["rest"]}

    monkeypatch.setattr(llm, "reply", reply)
    monkeypatch.setattr(llm, "extract", extract)
    monkeypatch.setattr(llm, "write_entry", write_entry)
    monkeypatch.setattr(llm, "reflect", reflect)
    return calls


@pytest.fixture
def fake_embed(monkeypatch):
    """Bag of words in 384 dimensions instead of the real model: messages that share words come out similar."""
    state = {"fail": False}

    def embed(texts):
        if state["fail"]:
            raise RuntimeError("no model")
        vectors = []
        for t in texts:
            v = [0.0] * 384
            for word in re.findall(r"\w+", t.split(": ", 1)[1].lower()):  # drop the query:/passage: prefix
                v[zlib.crc32(word.encode()) % 384] += 1
            vectors.append(v)
        return vectors

    monkeypatch.setattr(recall, "embed", embed)
    return state


@pytest.fixture
def client(fake_llm, fake_embed):
    limiter.clear()
    with TestClient(main.app) as c:
        c.convo = None
        yield c


@pytest.fixture
def api(client):
    client.tokens = signup(client)
    client.headers["Authorization"] = f"Bearer {client.tokens['access_token']}"
    yield client
