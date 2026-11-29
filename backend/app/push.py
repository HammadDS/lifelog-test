"""Push notifications: each question Lifelog asks (notify.py) arrives on the phone or computer, so it brings people back
to the app instead of waiting for them to open it. Web Push with VAPID keys: the browser gives us its address at its
push service (Google, Mozilla, Apple or Microsoft), and every few hours the triggers run and new questions go there.
"""

import base64
import json
import logging
import sys
from datetime import timedelta
from urllib.parse import urlparse

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pywebpush import WebPushException, webpush
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from app import config, notify
from app.auth import Auth, current_user, signed_in
from app.db import AuthSession, Lock, Notification, PushSubscription, Session, User, now

log = logging.getLogger("uvicorn.error")
router = APIRouter(prefix="/push", tags=["push"])

EVERY = int(config.PUSH_EVERY_HOURS * 3600)  # seconds between runs (main.lifespan); opening the app runs them at once
FRESH = timedelta(hours=12)  # questions older than this stay in the app and are never pushed
TTL = 12 * 3600  # seconds a push service keeps a question for a phone that is off
# The backend sends to these addresses, so only the browsers' own push services are accepted, never anywhere else.
SERVICES = ("fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com")
MAX_DEVICES = 5  # per user: a new one replaces the least recently saved, so a chat reply goes out a few times at most
_http = requests.Session()
_http.max_redirects = 0  # a push service never redirects; following one would send the backend anywhere


class Keys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=200)
    auth: str = Field(min_length=1, max_length=100)


class SubscriptionIn(BaseModel):
    """What the browser's PushSubscription.toJSON() gives."""

    endpoint: str = Field(max_length=2000)
    keys: Keys


class EndpointIn(BaseModel):
    endpoint: str = Field(max_length=2000)


def _push_service(endpoint: str) -> bool:
    """Only https on one of SERVICES, and only the host before the path: no port (push services use 443) and no user@
    part. A backslash is refused too: urllib3, which sends the request, ends the host there and urlparse doesn't."""
    try:
        url = urlparse(endpoint)
        host = url.hostname or ""
    except ValueError:  # a broken [IPv6] host: a 422 like any other bad address, not a 500
        return False
    return (url.scheme == "https" and "\\" not in endpoint and url.netloc == host
            and any(host == s or host.endswith("." + s) for s in SERVICES))


def _live(user_id: int):
    return select(PushSubscription).join(AuthSession, PushSubscription.session_id == AuthSession.id).where(
        AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now())


@router.get("/key")
def key():
    """The public VAPID key, which the browser needs to subscribe. null when push isn't set up on this server."""
    return {"key": config.VAPID_PUBLIC_KEY or None}


@router.post("/subscriptions", status_code=204, dependencies=[Depends(current_user)])
def subscribe(body: SubscriptionIn, auth: Auth = Depends(signed_in)):
    """Notifications on for this device. A browser keeps one address: signing in again moves it to the new session."""
    if not _push_service(body.endpoint):
        raise HTTPException(422, "Not a push service")
    with Session.begin() as s:
        values = {"session_id": auth.session_id, "p256dh": body.keys.p256dh, "auth": body.keys.auth,
                  "created_at": now()}  # saved again on every app open, so the least recent is the one gone stale
        s.execute(insert(PushSubscription).values(endpoint=body.endpoint, **values)
                  .on_conflict_do_update(index_elements=["endpoint"], set_=values))
        mine = select(AuthSession.id).where(AuthSession.user_id == auth.user_id)
        s.execute(delete(PushSubscription).where(PushSubscription.id.in_(
            select(PushSubscription.id).where(PushSubscription.session_id.in_(mine))
            .order_by(PushSubscription.created_at.desc()).offset(MAX_DEVICES))))


@router.delete("/subscriptions", status_code=204)
def unsubscribe(body: EndpointIn, auth: Auth = Depends(signed_in)):
    """Notifications off for this device. Works while locked: turning them off should never need the passcode."""
    with Session.begin() as s:
        mine = select(AuthSession.id).where(AuthSession.user_id == auth.user_id)
        s.execute(delete(PushSubscription).where(PushSubscription.endpoint == body.endpoint,
                                                 PushSubscription.session_id.in_(mine)))


def deliver() -> None:
    """Runs the triggers for everyone with notifications on, then pushes each question that is due and new.
    Best effort: a question is marked pushed after one try, so no device gets it twice; it is in the app either way.

    ponytail: one pass over every subscribed user, one at a time; batch them or use a worker queue once a pass takes
    longer than EVERY.
    """
    if not config.VAPID_PRIVATE_KEY:
        return
    with Session() as s:
        users = s.scalars(select(AuthSession.user_id).join(PushSubscription).where(
            AuthSession.revoked_at.is_(None), AuthSession.expires_at > now()).distinct()).all()
    for user_id in users:
        try:
            _deliver_to(user_id)
        except Exception:
            log.exception("push run failed for user %d", user_id)  # the others still get theirs


def _deliver_to(user_id: int) -> None:
    with Session.begin() as s:
        notify.run_triggers(s, s.get(User, user_id))
    with Session.begin() as s:
        # SKIP LOCKED: two runs (or two backend processes) never push the same question
        due = s.scalars(select(Notification).where(
            Notification.user_id == user_id, Notification.status == "pending", Notification.read_at.is_(None),
            Notification.pushed_at.is_(None), Notification.deliver_at <= now(),
            Notification.deliver_at > now() - FRESH,
        ).order_by(Notification.id).with_for_update(skip_locked=True)).all()
        if not due:
            return
        locked = s.get(Lock, user_id) is not None
        for n in due:
            n.pushed_at = now()
        _to_devices(s, user_id, [_message(n, locked) for n in due])


def reply(user_id: int, conversation_id: int, text: str) -> None:
    """Lifelog's answer in a chat, as a notification too: it arrives even if they left the app while it was thinking.
    Never raises (main._say runs it as a background task, and one that raises skips the rest)."""
    if not config.VAPID_PRIVATE_KEY:
        return
    try:
        with Session.begin() as s:
            locked = s.get(Lock, user_id) is not None
            body = "Lifelog sent you a message." if locked else text if len(text) <= 300 else text[:299] + "…"
            # One notification per chat: a newer reply replaces the older one (and alerts again).
            _to_devices(s, user_id, [{"title": "Lifelog", "body": body, "url": f"/chat/{conversation_id}",
                                      "tag": f"chat{conversation_id}"}])
    except Exception:
        log.exception("push of a chat reply failed")


def _message(n: Notification, locked: bool) -> dict:
    """What the notification says. A journal with a passcode shows none of its words on the lock screen."""
    title, body = ("Lifelog", "Lifelog has a question for you.") if locked else (n.question, n.reason)
    return {"title": title, "body": body, "url": "/notifications", "tag": f"n{n.id}"}


def _to_devices(s, user_id: int, messages: list[dict]) -> None:
    """Sends each message to every signed-in device with notifications on, and forgets devices that have gone."""
    data = [json.dumps(m) for m in messages]
    for sub in s.scalars(_live(user_id)).all():
        for d in data:
            if not _send(sub, d):
                s.delete(sub)
                break


def _send(sub: PushSubscription, data: str) -> bool:
    """False once the browser has gone (unsubscribed, or notifications blocked): its subscription should be deleted.
    Also False for an address saved before subscribe checked it as it does now."""
    if not _push_service(sub.endpoint):
        return False
    try:
        # A fresh claims dict each time: webpush writes the push service's address into it.
        webpush({"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}}, data,
                vapid_private_key=config.VAPID_PRIVATE_KEY, vapid_claims={"sub": config.VAPID_SUBJECT},
                ttl=TTL, timeout=10, requests_session=_http)
    except WebPushException as e:
        status = e.response.status_code if e.response is not None else None
        if status in (404, 410):
            return False
        log.warning("push to %s failed: %s", urlparse(sub.endpoint).hostname, status)  # the address is a secret
    except OSError:  # requests' connection errors and timeouts
        log.warning("push to %s failed: unreachable", urlparse(sub.endpoint).hostname)
    return True


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


if __name__ == "__main__":
    if sys.argv[1:] != ["keys"]:
        sys.exit("usage: python -m app.push keys")
    k = ec.generate_private_key(ec.SECP256R1())
    public = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    print(f"VAPID_PUBLIC_KEY={_b64(public)}")
    print(f"VAPID_PRIVATE_KEY={_b64(k.private_numbers().private_value.to_bytes(32, 'big'))}")
