import asyncio
import base64
import calendar
import hashlib
import hmac
import io
import json
import logging
import os
import re
import secrets
import threading
import uuid
from collections import Counter
from collections.abc import Iterable, Iterator
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
from typing import Annotated, Literal, NoReturn
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import anyio
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, StreamingResponse
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from starlette.middleware.body_limit import RequestBodyLimitMiddleware

from app import auth, config, llm, mail, notify, push, recall, voice
from app.auth import any_user, confirm_password, current_user
from app.db import (AuthSession, Conversation, EmailToken, Engagement, Entry, Fact, Interest, Lock, Mention,
                    OutboxEmail, Photo, Recollection, Reflection, Session, User, engine, erase_content, now)
from app.security import digest, limiter

log = logging.getLogger("uvicorn.error")  # shows up in the server log next to uvicorn's own lines


def _without_query(record: logging.LogRecord) -> bool:
    """uvicorn's access log line, minus the query string: ?q= on /search is words from someone's journal."""
    if isinstance(record.args, tuple):
        record.args = tuple(a.split("?", 1)[0] if isinstance(a, str) and a.startswith("/") else a for a in record.args)
    return True


logging.getLogger("uvicorn.access").addFilter(_without_query)

DAILY_LIMIT = 200
HISTORY = 20  # messages sent to the model; older context lives in the profile
MOODS = {1: "rough", 2: "low", 3: "okay", 4: "good", 5: "great"}
DEFAULT_ACTIVITIES = ["work", "exercise", "friends", "family", "reading", "outdoors", "rest", "learning"]
UNLOCK_FOR = timedelta(hours=12)  # an unlocked session lasts this long at most
MAX_TRIES, BLOCK_FOR = 5, timedelta(minutes=5)  # wrong passcodes before a pause; each pause doubles
PIN_ROUNDS = 3  # rounds of MAX_TRIES misses, then only the account password helps (POST /me/pin/reset)
MAX_PHOTO_BYTES = 12 * 1024 * 1024
PHOTOS_PER_DAY = 6
PHOTO_SPACE = 1024**3  # per account, counted after re-encoding (about 3,000 photos)
PILLOW = threading.BoundedSemaphore(2)  # photos decoding at once; one at the pixel cap takes about 0.7 GB
MAX_VOICE_BYTES = 5 * 1024 * 1024
WHISPER = threading.BoundedSemaphore(2)  # voice notes transcribing at once; each keeps several CPU cores busy
THREADS = 100  # worker threads for sync endpoints (AnyIO's default is 40)
MAX_BODY_BYTES = 1024 * 1024  # any other request body (JSON); photos and voice notes have their own limits
Image.MAX_IMAGE_PIXELS = 60_000_000  # refuse decompression bombs
REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")



async def _every(seconds: int, job, what: str) -> None:
    """Runs a job in the background forever: mail.deliver sends what a mail server outage or a restart left in the
    outbox, push.deliver runs the question triggers and pushes new questions."""
    # ponytail: an in-process loop is the worker (SKIP LOCKED makes several safe); move it to a real worker or the
    # provider's API with its own retries when there is a lot to send
    while True:
        await asyncio.sleep(seconds)
        try:
            await run_in_threadpool(job)
        except Exception:
            log.exception("%s run failed", what)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Sync endpoints share one thread pool, and a model call (60 s timeout, see llm.py) holds a thread while it waits,
    # so 40 slow calls used to stall sign-in too. Waiting threads are cheap; CPU-heavy Whisper and argon2 have own caps.
    # ponytail: one process, since the rate limiter lives in its memory, so about THREADS slow calls still fill it.
    # Upgrade path: a Redis limiter, then several workers, then Whisper as its own service.
    anyio.to_thread.current_default_thread_limiter().total_tokens = THREADS
    tasks = [asyncio.create_task(_every(mail.RETRY_EVERY, mail.deliver, "email delivery")),
             asyncio.create_task(_every(push.EVERY, push.deliver, "push"))]
    yield
    for task in tasks:
        task.cancel()


# Schema changes go through Alembic (backend/migrations); the app never creates tables itself.
app = FastAPI(title="Lifelog API", docs_url=None if config.PRODUCTION else "/docs", redoc_url=None,
              openapi_url=None if config.PRODUCTION else "/openapi.json", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(notify.router)
app.include_router(push.router)
# Counts the bytes as they arrive and answers 413 once past the limit, so a chunked body (no content-length) can't
# fill memory before anything checks it. Photos and voice notes raise it on their own routes, see _allow_body.
app.add_middleware(RequestBodyLimitMiddleware, max_body_size=MAX_BODY_BYTES)


@app.middleware("http")
async def request_context(request: Request, call_next):
    """A request id on every response (and in error logs), and a per-IP ceiling on every endpoint."""
    rid = request.headers.get("x-request-id", "")
    request.state.rid = rid if REQUEST_ID.match(rid) else uuid.uuid4().hex
    try:
        limiter.check(f"ip:{request.client.host if request.client else ''}", 600, 60)
    except HTTPException as e:
        return JSONResponse({"detail": e.detail}, status_code=429, headers=e.headers)
    response = await call_next(request)
    response.headers["x-request-id"] = request.state.rid
    return response


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    # Details stay in the server log; the client only gets a generic message and the id to quote.
    rid = getattr(request.state, "rid", "-")
    log.exception("unhandled error on %s %s rid=%s", request.method, request.url.path, rid)
    return JSONResponse({"detail": "Something went wrong. Please try again.", "request_id": rid}, status_code=500)


# Both probes stay off the shared worker threads, so a pool full of slow model calls can't make them time out.
@app.get("/healthz", include_in_schema=False)
async def healthz():
    return {"status": "ok"}


def _ping_db() -> None:
    with engine.connect() as c:
        c.execute(text("SELECT 1"))


@app.get("/readyz", include_in_schema=False)
async def readyz():
    try:
        await asyncio.to_thread(_ping_db)  # asyncio's own executor, not AnyIO's pool that the endpoints share
    except Exception as e:
        raise HTTPException(503, "Database unavailable") from e
    return {"status": "ready"}


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class TitleIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)


# The colour palettes in web/lib/palettes.ts: the five favourite colours of men, then of women, in colour surveys.
PALETTES = ("navy", "forest", "graphite", "crimson", "ember", "sky", "lavender", "sage", "rose", "berry")


class MeIn(BaseModel):
    name: str | None = Field(default=None, max_length=60)
    timezone: str | None = Field(default=None, max_length=64)
    checkins_enabled: bool | None = None
    gender: Literal["woman", "man", ""] | None = None  # "" means not saying
    palette: Literal[PALETTES] | None = None  # type: ignore[valid-type]


class PinIn(BaseModel):
    pin: str = Field(pattern=r"^\d{4,8}$")
    current: str | None = Field(default=None, max_length=8)


class UnlockIn(BaseModel):
    pin: str = Field(max_length=8)


class InterestIn(BaseModel):
    status: Literal["active", "dropped"]


class FactIn(BaseModel):
    value: str = Field(min_length=1, max_length=500)


# --- account ---


@app.delete("/users/me", status_code=204)
def delete_user(body: auth.PasswordIn, user_id: int = Depends(current_user)):
    """Deleting everything needs the password again, not just a live session."""
    confirm_password(user_id, body.password)
    erase_user(user_id)


def erase_user(user_id: int) -> None:
    with Session.begin() as s:
        email = s.scalar(select(User.email).where(User.id == user_id))
        erase_content(s, user_id)
        s.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
        s.execute(delete(EmailToken).where(EmailToken.user_id == user_id))
        if email:
            s.execute(delete(OutboxEmail).where(OutboxEmail.to == email))
        s.execute(delete(User).where(User.id == user_id))


@app.get("/me")
def me(user_id: int = Depends(current_user)):
    with Session() as s:
        user = s.get(User, user_id)
        conversations, messages = s.execute(
            select(func.count(), func.coalesce(func.sum(func.json_array_length(Conversation.transcript)), 0))
            .where(Conversation.user_id == user_id)
        ).one()
        interests = s.scalar(
            select(func.count()).select_from(Interest).where(Interest.user_id == user_id, Interest.status == "active")
        )
        pin_enabled = s.get(Lock, user_id) is not None
    return {
        "email": user.email,
        "email_verified": user.email_verified_at is not None,
        "name": user.name,
        "timezone": user.timezone,
        "checkins_enabled": user.checkins_enabled,
        "gender": user.gender,
        "palette": user.palette or "ember",
        "pin_enabled": pin_enabled,
        "created_at": user.created_at,
        "stats": {"conversations": conversations, "messages": messages, "interests": interests},
    }


@app.patch("/me")
def update_me(body: MeIn, user_id: int = Depends(current_user)):
    changes = body.model_dump(exclude_unset=True)
    if changes.get("timezone") is not None:
        try:
            ZoneInfo(changes["timezone"])
        except (ZoneInfoNotFoundError, ValueError):
            raise HTTPException(422, "Unknown timezone")
    with Session.begin() as s:
        user = s.get(User, user_id)
        if "name" in changes:
            user.name = (changes["name"] or "").strip() or None
        if "gender" in changes:
            user.gender = changes["gender"] or None
        for field in ("timezone", "checkins_enabled", "palette"):
            if changes.get(field) is not None:
                setattr(user, field, changes[field])
    return me(user_id)


@app.get("/me/export")
def export(user_id: int = Depends(current_user)):
    """Everything as one JSON document, written while it is read: a year of photos never sits in memory at once."""
    limiter.check(f"export:{user_id}", 5, 3600)
    return StreamingResponse(_export(user_id), media_type="application/json")


def _export(user_id: int) -> Iterator[str]:
    yield '{"account":' + _json(me(user_id)) + ',"memory":' + _json(profile(user_id))
    with Session() as s:  # yield_per: rows come from a server-side cursor, a few at a time
        convos = s.scalars(select(Conversation).where(Conversation.user_id == user_id).order_by(Conversation.id)
                           .execution_options(yield_per=20))
        yield from _json_list("conversations", map(_conversation, convos))
        entries = s.scalars(select(Entry).where(Entry.user_id == user_id).order_by(Entry.day)
                            .execution_options(yield_per=200))
        yield from _json_list("journal", map(_entry, entries))
        yield ',"reflections":' + _json(reflections(user_id))
        photos = s.execute(select(Photo.day, Photo.mime, Photo.data).where(Photo.user_id == user_id).order_by(Photo.id)
                           .execution_options(yield_per=1))
        yield from _json_list("photos", (
            {"day": p.day, "data_url": f"data:{p.mime};base64,{base64.b64encode(p.data).decode()}"} for p in photos))
    yield "}"


def _json(value) -> str:
    """The JSON FastAPI would have sent for `value`."""
    return json.dumps(jsonable_encoder(value), ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def _json_list(key: str, items: Iterable) -> Iterator[str]:
    yield f',"{key}":['
    for i, item in enumerate(items):
        yield ("," if i else "") + _json(item)
    yield "]"


# --- chats ---


@app.get("/conversations")
def conversations(limit: int = Query(default=50, ge=1, le=100), offset: int = Query(default=0, ge=0),
                  user_id: int = Depends(current_user)):
    """Most recently active first; the id breaks ties so pages never skip or repeat a chat."""
    with Session() as s:
        convos = s.scalars(
            select(Conversation).where(Conversation.user_id == user_id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc()).limit(limit).offset(offset)
        ).all()
        return [_summary(c) for c in convos]


@app.post("/conversations", status_code=201)
def start_conversation(body: ChatIn, background: BackgroundTasks, user_id: int = Depends(current_user)):
    """A new chat, opened with its first message."""
    return _say(None, body.text, background, user_id)


@app.get("/conversations/{conversation_id}")
def conversation(conversation_id: int, user_id: int = Depends(current_user)):
    with Session() as s:
        return _conversation(_owned_conversation(s, user_id, conversation_id))


@app.post("/conversations/{conversation_id}/messages")
def send_message(conversation_id: int, body: ChatIn, background: BackgroundTasks,
                 user_id: int = Depends(current_user)):
    return _say(conversation_id, body.text, background, user_id)


@app.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: int, body: TitleIn, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        c = _owned_conversation(s, user_id, conversation_id)
        c.title = body.title.strip()
        return _summary(c)


@app.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: int, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        c = _owned_conversation(s, user_id, conversation_id)
        s.execute(delete(Engagement).where(Engagement.conversation_id == c.id))
        s.execute(delete(Recollection).where(Recollection.conversation_id == c.id))
        s.delete(c)


def _say(conversation_id: int | None, text: str, background: BackgroundTasks, user_id: int) -> dict:
    limiter.check(f"chat:{user_id}", 20, 60)
    with Session.begin() as s:
        user = s.get(User, user_id, with_for_update=True)
        history = _owned_conversation(s, user_id, conversation_id).transcript if conversation_id else []
        _spend_quota(user)
        profile_text = _profile(s, user)

    user_msg = {"role": "user", "text": text, "at": now().isoformat()}
    transcript = history + [user_msg]
    recent = transcript[-HISTORY:]
    if recent[0]["role"] != "user":
        # The model needs a user turn first; when Lifelog opened the chat, say so instead of dropping its question.
        recent = [{"role": "user", "text": "[opens the app]"}] + recent
    # Older messages this one brings to mind, from any chat; the last HISTORY are already in `recent`.
    recalled = recall.search(user_id, text, conversation_id, len(transcript) - HISTORY, user.timezone)

    # The model call runs outside any transaction so no row stays locked while it thinks.
    try:
        reply = llm.reply(profile_text, recent, recalled)
    except llm.Unavailable as e:
        log.exception("model call failed for user %s", user_id)
        raise HTTPException(502, "Lifelog is offline, try again") from e

    # Save both sides together only once the reply exists: a failed send leaves nothing to duplicate.
    with Session.begin() as s:
        if conversation_id:
            convo = _owned_conversation(s, user_id, conversation_id, lock=True)  # 404 if deleted meanwhile
        else:
            convo = Conversation(user_id=user_id, started_by="user", transcript=[])
            s.add(convo)
        index = len(convo.transcript)  # where user_msg lands
        convo.transcript = convo.transcript + [user_msg, {"role": "assistant", "text": reply, "at": now().isoformat()}]
        convo.updated_at = now()
        s.flush()
        _record_engagement(s, convo)
        summary = _summary(convo)

    # push.reply and recall.remember go first: a background task that raises skips the ones after it, and neither
    # raises. The push is first so the notification comes before the slower memory work.
    background.add_task(push.reply, user_id, summary["id"], reply)
    background.add_task(recall.remember, user_id, summary["id"], index, user_msg["at"], text)
    background.add_task(learn, user_id, summary["id"], transcript[-4:], summary["title"] is None)
    return {"conversation": summary, "reply": reply}


if not config.PRODUCTION:

    @app.get("/dev/outbox", include_in_schema=False)
    def outbox(email: str = Query(max_length=254)):
        """Dev only: the emails that would have been sent, newest first."""
        with Session() as s:
            rows = s.scalars(select(OutboxEmail).where(OutboxEmail.to == email.lower())
                             .order_by(OutboxEmail.id.desc()).limit(20)).all()
            return [{"subject": r.subject, "body": r.body, "created_at": r.created_at} for r in rows]


# --- memory ---


@app.get("/profile")
def profile(user_id: int = Depends(current_user)):
    with Session() as s:
        interests = s.scalars(
            select(Interest).where(Interest.user_id == user_id).order_by(Interest.last_mentioned.desc())
        ).all()
        days: dict[int, list[date]] = {}
        for interest_id, day in s.execute(select(Mention.interest_id, Mention.day).join(Interest)
                                          .where(Interest.user_id == user_id).order_by(Mention.day)):
            days.setdefault(interest_id, []).append(day)
        return [
            {
                "id": i.id,
                "name": i.name,
                "kind": i.kind,
                "status": i.status,
                "source": i.source,
                "first_seen": i.first_seen,
                "last_mentioned": i.last_mentioned,
                "days": days.get(i.id, []),
                "strength": _strength(days.get(i.id, [])),
                "facts": [_fact(f) for f in i.facts],
                "history": [{**_fact(f), "valid_to": f.valid_to} for f in i.history],
            }
            for i in interests
        ]


def _fact(f: Fact) -> dict:
    return {"id": f.id, "key": f.key, "value": f.value, "category": f.category, "quote": f.quote,
            "learned_at": f.learned_at}


def _strength(days: list[date]) -> str:
    """Counted, never judged by the model (docs/memory-standard.md): under three separate days is a mention, three or
    more is recurring, and three or more spread over at least two weeks is established."""
    if len(days) < 3:
        return "mentioned"
    return "established" if (days[-1] - days[0]).days >= 14 else "recurring"


@app.patch("/interests/{interest_id}")
def update_interest(interest_id: int, body: InterestIn, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        _owned_interest(s, user_id, interest_id).status = body.status
    return {"id": interest_id, "status": body.status}


@app.delete("/interests/{interest_id}", status_code=204)
def delete_interest(interest_id: int, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        interest = _owned_interest(s, user_id, interest_id)
        s.execute(delete(Fact).where(Fact.interest_id == interest.id))
        s.delete(interest)


@app.patch("/facts/{fact_id}")
def update_fact(fact_id: int, body: FactIn, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        fact = _owned_fact(s, user_id, fact_id)
        # A correction, not a change over time: fixed in place, and no longer backed by a quote of theirs.
        fact.value, fact.learned_at, fact.quote = body.value.strip(), now(), None
        return {"id": fact.id, "key": fact.key, "value": fact.value}


@app.delete("/facts/{fact_id}", status_code=204)
def delete_fact(fact_id: int, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        s.delete(_owned_fact(s, user_id, fact_id))


# --- journal ---


class PromptsIn(BaseModel):
    """Morning: grateful (3), great (what would make today great), kind (a kind word to self).
    Evening: good (3 good things), better (what would have made today better)."""

    model_config = {"extra": "forbid"}
    grateful: list[Annotated[str, Field(max_length=300)]] | None = Field(default=None, max_length=3)
    great: str | None = Field(default=None, max_length=300)
    kind: str | None = Field(default=None, max_length=300)
    good: list[Annotated[str, Field(max_length=300)]] | None = Field(default=None, max_length=3)
    better: str | None = Field(default=None, max_length=300)


class DayIn(BaseModel):
    mood: int | None = Field(default=None, ge=1, le=5)
    activities: list[Annotated[str, Field(max_length=30)]] | None = Field(default=None, max_length=12)
    text: str | None = Field(default=None, max_length=20000)
    prompts: PromptsIn | None = None


@app.get("/days")
def days(start: date, end: date, user_id: int = Depends(current_user)):
    """Per-day summary for the calendar: only days that have something."""
    if end < start or (end - start).days > 400:
        raise HTTPException(422, "Range must be 0 to 400 days")
    with Session() as s:
        user = s.get(User, user_id)
        by_day = _messages_by_day(s, user, start, end)
        entries = {e.day: e for e in s.scalars(
            select(Entry).where(Entry.user_id == user_id, Entry.day >= start, Entry.day <= end))}
        photos = dict(s.execute(select(Photo.day, func.count()).where(
            Photo.user_id == user_id, Photo.day >= start, Photo.day <= end).group_by(Photo.day)).all())
    out = []
    for d in sorted(set(by_day) | set(entries) | set(photos)):
        e = entries.get(d)
        out.append({
            "day": d,
            "mood": e.mood if e else None,
            "activities": e.activities if e else [],
            "has_entry": bool(e and e.text),
            "messages": len(by_day.get(d, [])),
            "photos": photos.get(d, 0),
        })
    return out


@app.get("/days/{day}")
def day_detail(day: date, user_id: int = Depends(current_user)):
    with Session() as s:
        user = s.get(User, user_id)
        messages = _messages_by_day(s, user, day, day).get(day, [])
        entry = s.scalar(select(Entry).where(Entry.user_id == user_id, Entry.day == day))
        interests = s.scalars(
            select(Interest.name).where(Interest.user_id == user_id, Interest.status != "dropped")
            .order_by(Interest.last_mentioned.desc())
        ).all()
        photos = [{"id": p.id, "width": p.width, "height": p.height} for p in s.execute(
            select(Photo.id, Photo.width, Photo.height).where(Photo.user_id == user_id, Photo.day == day).order_by(Photo.id))]
    data = _entry(entry) if entry else _entry(Entry(day=day, activities=[], prompts={}, written_from=0))
    data["messages"] = messages
    data["stale"] = bool(messages) and data["text_by"] != "user" and len(messages) > data["written_from"]
    data["suggestions"] = list(dict.fromkeys([*interests, *DEFAULT_ACTIVITIES]))
    data["photos"] = photos
    return data


@app.patch("/days/{day}")
def update_day(day: date, body: DayIn, user_id: int = Depends(current_user)):
    changes = body.model_dump(exclude_unset=True)
    with Session.begin() as s:
        user = s.get(User, user_id)
        if day > _today(user) + timedelta(days=1):
            raise HTTPException(422, "That day hasn't happened yet")
        entry = _get_entry(s, user_id, day)
        if "mood" in changes:
            entry.mood = changes["mood"]
        if "activities" in changes:
            cleaned = [a.strip().lower()[:30] for a in changes["activities"] or [] if a.strip()]
            entry.activities = list(dict.fromkeys(cleaned))
        if "text" in changes:
            text = (changes["text"] or "").strip()
            # Clearing the entry hands it back to Lifelog; writing it makes it theirs.
            entry.text, entry.text_by = (text, "user") if text else (None, None)
        if "prompts" in changes:
            entry.prompts = {**entry.prompts, **{k: v for k, v in (changes["prompts"] or {}).items() if v is not None}}
        s.flush()
        return _entry(entry)


@app.post("/days/{day}/write")
def write_day(day: date, force: bool = False, user_id: int = Depends(current_user)):
    """Lifelog writes the day's entry from that day's chat. Never overwrites the user's own text unless forced."""
    limiter.check(f"write:{user_id}", 10, 60)
    with Session() as s:
        user = s.get(User, user_id)
        messages = _messages_by_day(s, user, day, day).get(day, [])
        entry = s.scalar(select(Entry).where(Entry.user_id == user_id, Entry.day == day))
        notes = _notes(entry) if entry else ""
        if entry and entry.text_by == "user" and not force:
            raise HTTPException(409, "You wrote this one yourself")
    if not messages and not notes:
        raise HTTPException(422, "Nothing to write from yet")
    with Session.begin() as s:
        _spend_quota(s.get(User, user_id, with_for_update=True))
    try:
        text = llm.write_entry(day.strftime("%A %d %B %Y"), notes, [m for m in messages if m["role"] == "user"])
    except llm.Unavailable as e:
        log.exception("entry writing failed for user %s", user_id)
        raise HTTPException(502, "Lifelog couldn't write it right now") from e
    with Session.begin() as s:
        entry = _get_entry(s, user_id, day)
        entry.text, entry.text_by, entry.written_from = text, "ai", len(messages)
        s.flush()
        return _entry(entry)


@app.get("/insights")
def insights(user_id: int = Depends(current_user)):
    with Session() as s:
        user = s.get(User, user_id)
        today = _today(user)
        # ponytail: streaks and patterns look back 400 days; widen if someone journals longer than that
        start = today - timedelta(days=400)
        message_days = set(_messages_by_day(s, user, start, today))
        entries = s.scalars(select(Entry).where(Entry.user_id == user_id, Entry.day >= start)).all()
    active_days = message_days | {e.day for e in entries if e.mood or e.text or e.prompts}
    moods = {e.day: e.mood for e in entries if e.mood}

    monday = today - timedelta(days=today.weekday())

    def avg(days: list[date]) -> float | None:
        values = [moods[d] for d in days if d in moods]
        return round(sum(values) / len(values), 1) if values else None

    return {
        "today": today,
        "streak": _streak(active_days, today),
        "days_journaled": len(active_days),
        "mood_week": {
            "this_week": avg([monday + timedelta(days=i) for i in range(7)]),
            "last_week": avg([monday - timedelta(days=7 - i) for i in range(7)]),
        },
        "patterns": _patterns([e for e in entries if e.mood and e.day > today - timedelta(days=90)]),
        "year": [{"day": d, "mood": m} for d, m in sorted(moods.items()) if d > today - timedelta(days=371)],
    }


MAX_LOOK_BACK_DAYS = 31


class LookBackIn(BaseModel):
    first_day: date
    last_day: date


@app.get("/reflections")
def reflections(user_id: int = Depends(current_user)):
    with Session() as s:
        rows = s.scalars(select(Reflection).where(Reflection.user_id == user_id)
                         .order_by(Reflection.last_day.desc(), Reflection.first_day.desc()))
        return [{"first_day": r.first_day, "last_day": r.last_day, "content": r.content, "created_at": r.created_at}
                for r in rows]


@app.post("/reflections", status_code=201)
def write_reflection(body: LookBackIn, user_id: int = Depends(current_user)):
    """Lifelog's look back at first_day to last_day (a week unless they picked other dates, at most 31 days).
    Writing the same days again replaces it."""
    first, last = body.first_day, body.last_day
    if not 0 <= (last - first).days < MAX_LOOK_BACK_DAYS:
        raise HTTPException(422, f"Pick 1 to {MAX_LOOK_BACK_DAYS} days, the first before the last")
    limiter.check(f"reflect:{user_id}", 10, 60)
    with Session() as s:
        user = s.get(User, user_id)
        if first > _today(user):
            raise HTTPException(422, "Those days haven't started yet")
        by_day = _messages_by_day(s, user, first, last)
        entries = {e.day: e for e in s.scalars(
            select(Entry).where(Entry.user_id == user_id, Entry.day >= first, Entry.day <= last))}
    lines = []
    for d in (first + timedelta(days=i) for i in range((last - first).days + 1)):
        e = entries.get(d)
        said = " ".join(m["text"] for m in by_day.get(d, []) if m["role"] == "user")
        body_text = (e.text if e and e.text else said)[:1500]
        notes = _notes(e) if e else ""
        if body_text or notes:
            lines.append(f"{d:%A %d %B}: {notes} {body_text}".strip())
    if not lines:
        raise HTTPException(422, "Nothing in your journal on those days yet")
    with Session.begin() as s:
        _spend_quota(s.get(User, user_id, with_for_update=True))
    try:
        content = llm.reflect(f"{first:%d %B} to {last:%d %B %Y}", "\n".join(lines))
    except llm.Unavailable as e:
        log.exception("reflection failed for user %s", user_id)
        raise HTTPException(502, "Lifelog couldn't write it right now") from e
    with Session.begin() as s:
        row = s.scalar(select(Reflection).where(Reflection.user_id == user_id, Reflection.first_day == first,
                                                Reflection.last_day == last))
        if row is None:
            row = Reflection(user_id=user_id, first_day=first, last_day=last, content=content)
            s.add(row)
        row.content, row.created_at = content, now()
    return {"first_day": first, "last_day": last, "content": content}


# --- passcode lock ---


@app.put("/me/pin")
def set_pin(body: PinIn, user_id: int = Depends(current_user)):
    """Turn the passcode on, or change it (needs the current one). Returns an unlock token for this session."""
    with Session.begin() as s:
        lock = s.get(Lock, user_id, with_for_update=True)
        outcome = _try_pin(lock, body.current or "") if lock else "ok"
        if outcome == "ok":
            if lock is None:
                lock = Lock(user_id=user_id, pin_hash="")
                s.add(lock)
            lock.pin_hash, lock.failures, lock.blocked_until = _pin_hash(body.pin), 0, None
            return {"unlock": _start_unlock(lock)}
    _refuse_pin(outcome)


@app.post("/me/pin/disable", status_code=204)
def disable_pin(body: UnlockIn, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        lock = s.get(Lock, user_id, with_for_update=True)
        if lock is None:
            return
        outcome = _try_pin(lock, body.pin)
        if outcome == "ok":
            s.delete(lock)
            return
    _refuse_pin(outcome)


@app.post("/unlock")
def unlock(body: UnlockIn, who: auth.Auth = Depends(auth.signed_in)):
    with Session.begin() as s:
        lock = s.get(Lock, who.user_id, with_for_update=True)
        if lock is None:
            return {"unlock": None}  # nothing to unlock
        # Each device has its own 15 tries: the owner unlocking elsewhere resets the pauses, never this count.
        device = s.get(AuthSession, who.session_id, with_for_update=True)
        outcome = "password" if device.pin_failures >= MAX_TRIES * PIN_ROUNDS else _try_pin(lock, body.pin)
        if outcome == "ok":
            device.pin_failures = 0
            return {"unlock": _start_unlock(lock)}
        if outcome == "wrong":
            device.pin_failures += 1
    _refuse_pin(outcome)


@app.post("/me/pin/reset", status_code=204)
def reset_pin(body: auth.PasswordIn, user_id: int = Depends(any_user)):
    """Forgot the passcode: the account password removes it, and every device gets its tries back."""
    confirm_password(user_id, body.password)
    with Session.begin() as s:
        lock = s.get(Lock, user_id, with_for_update=True)  # before the sessions, in the same order as unlock
        if lock is not None:
            s.delete(lock)
        for device in s.scalars(select(AuthSession).where(AuthSession.user_id == user_id)):
            device.pin_failures = 0


@app.post("/lock", status_code=204)
def lock_now(user_id: int = Depends(any_user)):
    with Session.begin() as s:
        lock = s.get(Lock, user_id)
        if lock is not None:
            lock.unlock_hash = lock.unlock_until = None


# --- on this day ---


@app.get("/days/{day}/memories")
def memories(day: date, user_id: int = Depends(current_user)):
    """The same date a week, a month and one to five years earlier, where there is something to show."""
    targets = [("A week ago", day - timedelta(days=7)), ("A month ago", _months_back(day, 1))] + [
        ("A year ago" if n == 1 else f"{n} years ago", _months_back(day, 12 * n)) for n in range(1, 6)
    ]
    out = []
    with Session() as s:
        user = s.get(User, user_id)
        for label, d in targets:
            messages = _messages_by_day(s, user, d, d).get(d, [])
            entry = s.scalar(select(Entry).where(Entry.user_id == user_id, Entry.day == d))
            photo = s.scalar(select(Photo.id).where(Photo.user_id == user_id, Photo.day == d).order_by(Photo.id).limit(1))
            if not (messages or photo or (entry and (entry.mood or entry.text or entry.prompts))):
                continue
            said = next((m["text"] for m in messages if m["role"] == "user"), "")
            text = entry.text if entry and entry.text else said
            out.append({"label": label, "day": d, "mood": entry.mood if entry else None, "text": text[:280],
                        "photo": photo})
    return out


# --- search + tags ---


@app.get("/search")
def search(
    q: str = Query(default="", max_length=100),
    tag: str = Query(default="", max_length=30),
    mood: int | None = Query(default=None, ge=1, le=5),
    user_id: int = Depends(current_user),
):
    """Days whose entry, prompt answers or chat mention `q`, optionally only days with a tag or a mood."""
    q, tag = q.strip(), tag.strip().lower()
    if not (q or tag or mood):
        raise HTTPException(422, "Search for a word, a tag or a mood")
    if q and len(q) < 2:
        raise HTTPException(422, "Search for at least 2 letters")
    with Session() as s:
        user = s.get(User, user_id)
        entries = {e.day: e for e in s.scalars(select(Entry).where(Entry.user_id == user_id))}
        first = s.scalar(select(func.min(Conversation.at)).where(Conversation.user_id == user_id))
        # ponytail: scans every chat in Python; switch to Postgres full-text search (tsvector) when it gets slow
        by_day = _messages_by_day(s, user, first.astimezone(ZoneInfo(user.timezone)).date(), _today(user)) if first else {}
        photos = dict(s.execute(select(Photo.day, func.count()).where(Photo.user_id == user_id).group_by(Photo.day)).all())
    results = []
    for d in sorted(set(entries) | set(by_day), reverse=True):
        e = entries.get(d)
        if (tag and not (e and tag in e.activities)) or (mood and not (e and e.mood == mood)):
            continue
        texts = ([("entry", e.text)] if e and e.text else []) + [("prompt", t) for t in _prompt_texts(e)] + [
            ("chat", m["text"]) for m in by_day.get(d, [])
        ]
        if q:
            snippets = [{"source": src, "text": _snippet(t, q)} for src, t in texts if q.lower() in t.lower()][:3]
            if not snippets:
                continue
        else:
            snippets = [{"source": texts[0][0], "text": texts[0][1][:200]}] if texts else []
        results.append({"day": d, "mood": e.mood if e else None, "activities": e.activities if e else [],
                        "snippets": snippets, "photos": photos.get(d, 0)})
    return {"results": results[:100], "total": len(results)}


@app.get("/tags")
def tags(user_id: int = Depends(current_user)):
    with Session() as s:
        lists = s.scalars(select(Entry.activities).where(Entry.user_id == user_id)).all()
    return [{"tag": t, "days": n} for t, n in Counter(a for acts in lists for a in acts).most_common()]


# --- photos ---


@app.post("/days/{day}/photos", status_code=201)
async def add_photo(day: date, request: Request, user_id: int = Depends(current_user)):
    """Raw image bytes in the body. Re-encoded as WebP, at most 2000px, without EXIF (so no GPS location)."""
    limiter.check(f"photo:{user_id}", 60, 3600)
    data = await request.body()  # at most MAX_PHOTO_BYTES, see below
    if not PILLOW.acquire(blocking=False):
        raise HTTPException(503, "Lifelog is busy, try again in a moment", headers={"Retry-After": "5"})
    try:
        return await run_in_threadpool(_save_photo, user_id, day, data)
    finally:
        PILLOW.release()


def _allow_body(path: str, max_bytes: int) -> None:
    """A bigger body limit for one route, as Starlette's Route(max_body_size=...) does; FastAPI doesn't pass it on."""
    route = next(r for r in app.routes if getattr(r, "path", None) == path)
    route.app = RequestBodyLimitMiddleware(route.app, max_body_size=max_bytes)


_allow_body("/days/{day}/photos", MAX_PHOTO_BYTES)


@app.get("/photos/{photo_id}")
def get_photo(photo_id: int, user_id: int = Depends(current_user)):
    with Session() as s:
        p = s.get(Photo, photo_id)
        if p is None or p.user_id != user_id:
            raise HTTPException(404, "Not found")
        return Response(p.data, media_type=p.mime, headers={"Cache-Control": "private, no-store"})


@app.delete("/photos/{photo_id}", status_code=204)
def delete_photo(photo_id: int, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        p = s.get(Photo, photo_id)
        if p is None or p.user_id != user_id:
            raise HTTPException(404, "Not found")
        s.delete(p)


# --- voice notes ---


@app.post("/transcribe")
async def transcribe(request: Request, user_id: int = Depends(current_user)):
    """Raw audio bytes from the browser's recorder. Returns the words for the message box; the audio is not kept."""
    limiter.check(f"voice:{user_id}", 10, 60)
    data = await request.body()  # at most MAX_VOICE_BYTES, see below
    if not WHISPER.acquire(blocking=False):
        raise HTTPException(503, "Lifelog is busy, try again in a moment", headers={"Retry-After": "5"})
    try:
        return {"text": await run_in_threadpool(voice.transcribe, data)}
    except voice.Unusable as e:
        raise HTTPException(422, "That voice note couldn't be read") from e
    finally:
        WHISPER.release()


_allow_body("/transcribe", MAX_VOICE_BYTES)


# --- helpers ---


def _pin_hash(pin: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    return f"{salt.hex()}${hashlib.scrypt(pin.encode(), salt=salt, n=2**14, r=8, p=1).hex()}"


def _pin_ok(pin: str, stored: str) -> bool:
    salt = stored.split("$")[0]
    return hmac.compare_digest(_pin_hash(pin, bytes.fromhex(salt)), stored)


def _try_pin(lock: Lock, pin: str) -> str:
    """"ok", "wrong", "paused" or "password". Counts the miss on the row (loaded FOR UPDATE); callers commit it before
    answering, so retries can't skip a pause. Unlocking, changing and turning off the passcode all count."""
    if lock.failures >= MAX_TRIES * PIN_ROUNDS:
        return "password"
    if lock.blocked_until and lock.blocked_until > now():
        return "paused"
    if _pin_ok(pin, lock.pin_hash):
        lock.failures = 0
        return "ok"
    lock.failures += 1
    if lock.failures % MAX_TRIES == 0:
        lock.blocked_until = now() + BLOCK_FOR * 2 ** (lock.failures // MAX_TRIES - 1)
    return "wrong"


def _refuse_pin(outcome: str) -> NoReturn:
    if outcome == "password":
        raise HTTPException(429, "Too many wrong passcodes. Use your account password to remove it.")
    if outcome == "paused":
        raise HTTPException(429, "Too many tries. Wait a few minutes, then try again.")
    raise HTTPException(403, "That passcode is wrong")


def _start_unlock(lock: Lock) -> str:
    token = secrets.token_urlsafe(32)
    lock.unlock_hash, lock.unlock_until = digest(token), now() + UNLOCK_FOR
    return token


def _months_back(d: date, months: int) -> date:
    y, m = divmod(d.year * 12 + d.month - 1 - months, 12)
    return date(y, m + 1, min(d.day, calendar.monthrange(y, m + 1)[1]))  # 31 March -> 28/29 February


def _prompt_texts(e: Entry | None) -> list[str]:
    if e is None:
        return []
    values = [v for v in (e.prompts or {}).values()]
    return [t for v in values for t in (v if isinstance(v, list) else [v]) if t]


def _snippet(text: str, q: str) -> str:
    i = text.lower().find(q.lower())
    start, end = max(0, i - 60), min(len(text), i + len(q) + 80)
    return ("..." if start else "") + text[start:end] + ("..." if end < len(text) else "")


def _save_photo(user_id: int, day: date, data: bytes) -> dict:
    try:
        with Image.open(io.BytesIO(data)) as original:
            if original.format not in {"JPEG", "PNG", "WEBP", "GIF"}:
                raise ValueError(original.format)
            # Pillow itself only refuses twice MAX_IMAGE_PIXELS; the size is in the header, so check before decoding.
            if original.width * original.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("too many pixels")
            # Turn it upright first, in place so there is no second full-size copy; re-encoding then drops all
            # metadata, GPS location included.
            ImageOps.exif_transpose(original, in_place=True)
            img = original if original.mode == "RGB" else original.convert("RGB")
        img.thumbnail((2000, 2000))
        out = io.BytesIO()
        img.save(out, "WEBP", quality=82)
    except (OSError, ValueError, Image.DecompressionBombError) as e:
        raise HTTPException(422, "That file isn't a photo Lifelog can read") from e
    with Session.begin() as s:
        user = s.get(User, user_id, with_for_update=True)  # one upload at a time per account, so the caps hold
        if day > _today(user) + timedelta(days=1):
            raise HTTPException(422, "That day hasn't happened yet")
        count = s.scalar(select(func.count()).select_from(Photo).where(Photo.user_id == user_id, Photo.day == day))
        if count >= PHOTOS_PER_DAY:
            raise HTTPException(409, f"Up to {PHOTOS_PER_DAY} photos a day")
        used = s.scalar(select(func.coalesce(func.sum(func.length(Photo.data)), 0)).where(Photo.user_id == user_id))
        if used + len(out.getvalue()) > PHOTO_SPACE:
            raise HTTPException(507, "Your photo space is full. Delete some photos to add new ones.")
        photo = Photo(user_id=user_id, day=day, mime="image/webp", data=out.getvalue(), width=img.width, height=img.height)
        s.add(photo)
        s.flush()
        return {"id": photo.id, "width": photo.width, "height": photo.height}


def _today(user: User) -> date:
    return now().astimezone(ZoneInfo(user.timezone)).date()


def _spend_quota(user: User) -> None:
    """One paid model call (chat, entry or reflection) against the daily limit. `user` must be locked for update."""
    today = now().date().isoformat()
    if user.quota_day != today:
        user.quota_day, user.messages_today = today, 0
    if user.messages_today >= DAILY_LIMIT:
        raise HTTPException(429, "Daily message limit reached")
    user.messages_today += 1


def _messages_by_day(s, user: User, start: date, end: date) -> dict[date, list[dict]]:
    """The user's messages from start to end (inclusive), grouped by day in their time zone."""
    tz = ZoneInfo(user.timezone)
    since = datetime.combine(start - timedelta(days=2), datetime.min.time(), tz)  # conversations can span midnight
    until = datetime.combine(end + timedelta(days=1), datetime.max.time(), tz)
    convos = s.scalars(
        select(Conversation)
        .where(Conversation.user_id == user.id, Conversation.at >= since, Conversation.at <= until)
        .order_by(Conversation.id)
    )
    out: dict[date, list[dict]] = {}
    for c in convos:
        for m in c.transcript:
            d = datetime.fromisoformat(m["at"]).astimezone(tz).date()
            if start <= d <= end:
                out.setdefault(d, []).append(m)
    return out


def _get_entry(s, user_id: int, day: date) -> Entry:
    entry = s.scalar(select(Entry).where(Entry.user_id == user_id, Entry.day == day))
    if entry is None:
        entry = Entry(user_id=user_id, day=day, activities=[], prompts={})
        s.add(entry)
    return entry


def _entry(e: Entry) -> dict:
    return {
        "day": e.day,
        "mood": e.mood,
        "activities": e.activities,
        "text": e.text,
        "text_by": e.text_by,
        "written_from": e.written_from or 0,
        "prompts": e.prompts,
    }


def _notes(e: Entry) -> str:
    """The day's mood, activities and prompt answers as one line, for Lifelog and the entry writer."""
    p = e.prompts or {}
    parts = [
        f"mood {MOODS[e.mood]} ({e.mood} of 5)" if e.mood else "",
        f"did: {', '.join(e.activities)}" if e.activities else "",
        f"grateful for: {'; '.join(x for x in p.get('grateful', []) if x)}" if any(p.get("grateful", [])) else "",
        f"hoped today would be great because: {p['great']}" if p.get("great") else "",
        f"kind words to self: {p['kind']}" if p.get("kind") else "",
        f"good things: {'; '.join(x for x in p.get('good', []) if x)}" if any(p.get("good", [])) else "",
        f"could have been better: {p['better']}" if p.get("better") else "",
    ]
    return "; ".join(x for x in parts if x)


def _streak(days: set[date], today: date) -> dict:
    """Current run of journal days (still alive if today isn't done yet) and the longest run."""
    current, d = 0, today if today in days else today - timedelta(days=1)
    while d in days:
        current, d = current + 1, d - timedelta(days=1)
    longest = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        longest, prev = max(longest, run), d
    return {"current": current, "longest": longest}


def _patterns(entries: list[Entry]) -> list[dict]:
    """How mood differs on days with each activity. Needs 3+ days with and 3+ without to say anything."""
    out = []
    for activity in {a for e in entries for a in e.activities}:
        with_ = [e.mood for e in entries if activity in e.activities]
        without = [e.mood for e in entries if activity not in e.activities]
        if len(with_) >= 3 and len(without) >= 3:
            a, b = sum(with_) / len(with_), sum(without) / len(without)
            if abs(a - b) >= 0.3:
                out.append({"activity": activity, "with": round(a, 1), "without": round(b, 1), "days": len(with_),
                            "delta": round(a - b, 1)})
    return sorted(out, key=lambda p: -abs(p["delta"]))[:6]


def _owned_conversation(s, user_id: int, conversation_id: int, lock: bool = False) -> Conversation:
    c = s.get(Conversation, conversation_id, with_for_update=lock)
    if c is None or c.user_id != user_id:
        raise HTTPException(404, "Not found")
    return c


def _summary(c: Conversation) -> dict:
    return {
        "id": c.id,
        "title": c.title,
        "started_by": c.started_by,
        "trigger_reason": c.trigger_reason,
        "at": c.transcript[0]["at"],
        "last_at": c.transcript[-1]["at"],
        "messages": len(c.transcript),
        "preview": c.transcript[-1]["text"][:140],
    }


def _conversation(c: Conversation) -> dict:
    return {**_summary(c), "transcript": c.transcript}


def _owned_interest(s, user_id: int, interest_id: int) -> Interest:
    interest = s.get(Interest, interest_id)
    if interest is None or interest.user_id != user_id:
        raise HTTPException(404, "Not found")
    return interest


def _owned_fact(s, user_id: int, fact_id: int) -> Fact:
    fact = s.get(Fact, fact_id)
    if fact is None:
        raise HTTPException(404, "Not found")
    _owned_interest(s, user_id, fact.interest_id)
    return fact


def _profile(s, user: User) -> str:
    interests = s.scalars(
        select(Interest).where(Interest.user_id == user.id, Interest.status == "active").order_by(Interest.id)
    ).all()
    local = now().astimezone(ZoneInfo(user.timezone))
    lines = [f"It is {local:%A %d %B %Y, %H:%M} where they are."]
    if user.name:
        lines.append(f"Their name is {user.name}.")
    today = s.scalar(select(Entry).where(Entry.user_id == user.id, Entry.day == local.date()))
    if today:
        notes = _notes(today)
        if notes:
            lines.append(f"From their journal today: {notes}")
    lines.append("What you remember about them:")
    for kind, heading in (("interest", None), ("person", "People in their life:")):
        group = [i for i in interests if i.kind == kind]
        if heading and group:
            lines.append(heading)
        for i in group:
            # Goals, beliefs and preferences are labelled so a wish isn't taken for a done deal, or a view for a fact.
            facts = "; ".join(f"{f.key}: {f.value}" + (f" ({f.category})" if f.category != "fact" else "")
                              for f in i.facts)
            lines.append(f"- {i.name}" + (f" ({facts})" if facts else ""))
    if not interests:
        lines.append("- nothing yet")
    return "\n".join(lines)


def _said(quote: str, recent: list[dict]) -> bool:
    """The quote is the user's own words: in one of their messages, ignoring case, spacing and curly quotes, and long
    enough to show something on its own (three words or more: "Saad." proves nothing)."""
    def plain(t: str) -> str:
        return " ".join(t.lower().translate(str.maketrans("\u2018\u2019\u201c\u201d", "''\"\"")).split())
    words = plain(quote).strip(" .,!?")
    return len(words.split()) >= 3 and any(words in plain(m["text"]) for m in recent if m["role"] == "user")


def _literal_and_theirs(statement: dict, recent: list[dict]) -> bool:
    """Meant literally (no joke, no what-if) and in the user's own words, not the model's or Lifelog's. Anything less
    says nothing about anyone. Kept only if its category is also in KEPT; otherwise it just counts a day."""
    return (statement["serious"] == "yes" and statement["category"] not in ("joke", "hypothetical")
            and _said(statement["quote"], recent))


def _known(s, user_id: int) -> tuple[dict[str, list[str]], dict[str, list[str]], list[str]]:
    """What the extractor is told is stored already: topics and people with their keys, and the dropped topics."""
    stored = s.scalars(select(Interest).where(Interest.user_id == user_id)).all()
    topics = {i.name: [f.key for f in i.facts] for i in stored if i.kind == "interest"}
    people = {i.name: [f.key for f in i.facts] for i in stored if i.kind == "person"}
    return topics, people, [i.name for i in stored if i.status == "dropped"]


def _remember(s, user_id: int, today: date, statement: dict, recent: list[dict], at: datetime | None = None) -> None:
    """One labelled statement through the memory standard's rules. `at`: when it was said, if not just now."""
    at = at or now()
    if not _literal_and_theirs(statement, recent):
        return
    about = statement["about"].strip()
    person = about.lower() != "user"
    name = (about if person else statement["topic"].strip().lower())[:100]
    kept = statement["category"] in KEPT
    if not name:
        return
    interest = s.scalar(select(Interest).where(Interest.user_id == user_id, func.lower(Interest.name) == name.lower()))
    if interest is None:
        if not kept:
            return  # a question or a passing mood doesn't start a new topic
        interest = Interest(user_id=user_id, name=name, kind="person" if person else "interest", source="chat",
                            confidence=1.0, first_seen=at)
        s.add(interest)
        s.flush()
    elif interest.status == "dropped":
        return  # dropped stays dropped
    # They brought it up: one more day it came up, and a fading topic is back.
    interest.confidence, interest.status = 1.0, "active"
    interest.last_mentioned = interest.last_confirmed = at
    s.execute(insert(Mention).values(interest_id=interest.id, day=today).on_conflict_do_nothing())

    key, value = statement["key"].strip().lower()[:100], statement["value"].strip()
    if not (kept and key and value):
        return
    category = "fact" if statement["category"] == "interest" else statement["category"]
    current = s.scalar(select(Fact).where(Fact.interest_id == interest.id, Fact.key == key, Fact.category == category,
                                          Fact.valid_to.is_(None)))
    if current is not None and current.value.lower() == value.lower():
        return
    if current is not None:
        current.valid_to = at  # replaced, not overwritten: the old value becomes history
        s.flush()  # one current row per key and category: end the old one before the new one goes in
    s.add(Fact(interest_id=interest.id, key=key, value=value, category=category, quote=statement["quote"].strip(),
               learned_at=at))


def _record_engagement(s, convo: Conversation) -> None:
    t = convo.transcript
    first_reply = next((m for prev, m in zip(t, t[1:]) if prev["role"] == "assistant" and m["role"] == "user"), None)
    e = s.get(Engagement, convo.id)
    if e is None:
        e = Engagement(conversation_id=convo.id)
        s.add(e)
    e.replied = first_reply is not None
    e.reply_length = len(first_reply["text"].split()) if first_reply else 0
    e.session_seconds = int((datetime.fromisoformat(t[-1]["at"]) - datetime.fromisoformat(t[0]["at"])).total_seconds())


# docs/memory-standard.md: which labels are kept about the person. Temporary things live on in the day's chat and
# entry; jokes, hypotheticals and questions are never facts about anyone.
KEPT = {"fact", "interest", "goal", "belief", "preference"}


def learn(user_id: int, conversation_id: int, recent: list[dict], needs_title: bool) -> None:
    """After each exchange: label what the user said, keep what the memory standard keeps, queue a follow-up question,
    and title a new chat."""
    with Session() as s:
        found = llm.extract(*_known(s, user_id), recent, needs_title)

    with Session.begin() as s:
        user = s.get(User, user_id)
        if user is None:
            return  # account deleted while this was running
        today = now().astimezone(ZoneInfo(user.timezone)).date()
        for statement in found["statements"]:
            _remember(s, user_id, today, statement, recent)
        notify.add_follow_up(s, user, found.get("open_thread", ""), found.get("open_thread_reason", ""))
        convo = s.get(Conversation, conversation_id) if needs_title else None
        if convo is not None and convo.title is None and found.get("title", "").strip():
            convo.title = found["title"].strip()[:80]
