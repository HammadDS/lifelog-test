"""Questions Lifelog asks on its own (PLAN.md "Trigger engine"). One a day, the first of these that applies:

follow_up    something they mentioned with a future edge ("match on Saturday"), from the extractor
decay_check  an interest that has gone quiet ("How's swimming going these days?")
quiet        nothing written for a few days ("How's the week going?")
check_in     in the evening, when nothing is written yet today ("How was today?")

On Saturdays, one more: weekly, a look back at the week (it opens Home's weekly look back, not a chat).
Each comes with a one-sentence reason. Ignored checks go quiet themselves: two unanswered decay checks mark the
interest as fading, and dropped interests are never asked about.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update

from app.auth import current_user
from app.db import Conversation, Entry, Interest, Notification, Session, User, now

router = APIRouter(prefix="/notifications", tags=["notifications"])

DAILY = 1  # questions a day, not counting Saturday's look back
CHECK_IN_FROM = 19  # local hour the evening check-in can show from
SATURDAY = 5
FOLLOW_UP_AFTER = timedelta(hours=2)  # wait until the chat has gone quiet
DECAY_AFTER = timedelta(days=14)
DECAY_REPEAT = timedelta(days=21)
EXPIRE_AFTER = timedelta(days=7)
QUIET_AFTER = timedelta(days=3)


def _clock(user: User) -> datetime:
    """The time where they are. Only the weekday and the hour are read from it (tests set it to a chosen day)."""
    return now().astimezone(ZoneInfo(user.timezone))


def _today(user: User) -> datetime:
    """Midnight at the start of their day."""
    return now().astimezone(ZoneInfo(user.timezone)).replace(hour=0, minute=0, second=0, microsecond=0)


def _sent_today(s, user: User, weekly: bool = False) -> int:
    """Questions (or with weekly, look backs) created since midnight their time. Replaced ones don't count.

    ponytail: counted by the day it was made; a follow-up made at 23:00 shows after midnight, so that day can get two.
    """
    kind = Notification.kind == "weekly" if weekly else Notification.kind != "weekly"
    return s.scalar(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, kind, Notification.status != "expired",
        Notification.created_at >= _today(user)))


def add_follow_up(s, user: User, question: str, reason: str) -> None:
    """One open follow-up at a time: a newer one replaces a pending one."""
    if not user.checkins_enabled or not question.strip():
        return
    s.execute(update(Notification).where(Notification.user_id == user.id, Notification.kind == "follow_up",
                                         Notification.status == "pending").values(status="expired"))
    if _sent_today(s, user) >= DAILY:
        return
    s.add(Notification(user_id=user.id, kind="follow_up", question=question.strip()[:300],
                       reason=(reason.strip() or "You mentioned it last time.")[:300],
                       deliver_at=now() + FOLLOW_UP_AFTER))


def run_triggers(s, user: User) -> None:
    """Idempotent, so it runs whenever the app opens (the unread badge reads notifications), and every few hours for
    people with push notifications on (push.deliver), so their questions come without opening the app."""
    for n in s.scalars(select(Notification).where(
            Notification.user_id == user.id, Notification.kind == "decay_check", Notification.status == "pending",
            Notification.deliver_at < now() - EXPIRE_AFTER)).all():
        n.status = "expired"
        s.flush()
        ignored = s.scalar(select(func.count()).select_from(Notification).where(
            Notification.interest_id == n.interest_id, Notification.kind == "decay_check",
            Notification.status == "expired")) if n.interest_id else 0
        interest = s.get(Interest, n.interest_id) if n.interest_id else None
        if interest and interest.status == "active" and ignored >= 2:
            interest.status = "fading"  # no reply twice: stop asking

    if not user.checkins_enabled:
        return
    budget = DAILY - _sent_today(s, user)
    last_chat = s.scalar(select(func.max(Conversation.updated_at)).where(Conversation.user_id == user.id))
    last_entry = s.scalar(select(func.max(Entry.updated_at)).where(Entry.user_id == user.id))
    wrote = max((t for t in (last_chat, last_entry) if t is not None), default=None)

    if budget > 0:
        quiet_interests = s.scalars(select(Interest).where(
            Interest.user_id == user.id, Interest.kind == "interest", Interest.status == "active",
            Interest.last_confirmed < now() - DECAY_AFTER,
        ).order_by(Interest.last_confirmed)).all()
        for interest in quiet_interests:
            asked = s.scalar(select(func.count()).select_from(Notification).where(
                Notification.interest_id == interest.id, Notification.kind == "decay_check",
                Notification.created_at > now() - DECAY_REPEAT))
            if asked:
                continue
            days = (now() - interest.last_confirmed).days
            s.add(Notification(user_id=user.id, kind="decay_check", interest_id=interest.id,
                               question=f"How's {interest.name} going these days?",
                               reason=f"You haven't mentioned {interest.name} in {days} days."))
            budget -= 1
            break  # one at a time

    if budget > 0:
        last = max(wrote or user.created_at, user.created_at)
        recent_hello = s.scalar(select(func.count()).select_from(Notification).where(
            Notification.user_id == user.id, Notification.kind == "quiet",
            Notification.created_at > now() - timedelta(days=7)))
        if now() - last > QUIET_AFTER and not recent_hello:
            s.add(Notification(user_id=user.id, kind="quiet", question="How's the week going?",
                               reason=f"It's been {(now() - last).days} days since you last wrote."))
            budget -= 1

    clock = _clock(user)
    if budget > 0 and clock.hour >= CHECK_IN_FROM and (wrote is None or wrote < _today(user)):
        s.add(Notification(user_id=user.id, kind="check_in", question="How was today?",
                           reason="Your evening check-in. Nothing written today yet."))

    monday = clock.date() - timedelta(days=clock.weekday())
    if (clock.weekday() == SATURDAY and not _sent_today(s, user, weekly=True)
            and wrote is not None and wrote.astimezone(clock.tzinfo).date() >= monday):
        s.add(Notification(user_id=user.id, kind="weekly", question="Your week, looked back",
                           reason=f"It's Saturday. Here's how {monday:%A %-d %B} to today went."))


def _out(n: Notification, interest: str | None) -> dict:
    return {"id": n.id, "kind": n.kind, "question": n.question, "reason": n.reason, "interest": interest,
            "status": n.status, "deliver_at": n.deliver_at, "read": n.read_at is not None,
            "conversation_id": n.conversation_id}


def _owned(s, user_id: int, notification_id: int) -> Notification:
    n = s.get(Notification, notification_id, with_for_update=True)
    if n is None or n.user_id != user_id or n.deliver_at > now():
        raise HTTPException(404, "Not found")
    return n


@router.get("")
def notifications(limit: int = Query(default=50, ge=1, le=100), offset: int = Query(default=0, ge=0),
                  user_id: int = Depends(current_user)):
    with Session.begin() as s:
        run_triggers(s, s.get(User, user_id))
        s.flush()
        rows = s.execute(
            select(Notification, Interest.name).outerjoin(Interest, Notification.interest_id == Interest.id)
            .where(Notification.user_id == user_id, Notification.deliver_at <= now(), Notification.status != "expired")
            .order_by(Notification.deliver_at.desc(), Notification.id.desc()).limit(limit).offset(offset)
        ).all()
        return [_out(n, name) for n, name in rows]


@router.get("/unread")
def unread(user_id: int = Depends(current_user)):
    with Session.begin() as s:
        run_triggers(s, s.get(User, user_id))
        s.flush()
        return {"count": s.scalar(select(func.count()).select_from(Notification).where(
            Notification.user_id == user_id, Notification.status == "pending", Notification.read_at.is_(None),
            Notification.deliver_at <= now()))}


@router.post("/read", status_code=204)
def mark_read(user_id: int = Depends(current_user)):
    with Session.begin() as s:
        s.execute(update(Notification).where(Notification.user_id == user_id, Notification.read_at.is_(None),
                                             Notification.deliver_at <= now()).values(read_at=now()))


@router.post("/{notification_id}/answer")
def answer(notification_id: int, user_id: int = Depends(current_user)):
    """Opens a chat that Lifelog starts with the question. Answering twice returns the same chat.
    The weekly look back has no chat (conversation_id is null): it lives on Home."""
    with Session.begin() as s:
        n = _owned(s, user_id, notification_id)
        if n.status == "answered" and (n.conversation_id or n.kind == "weekly"):
            return {"conversation_id": n.conversation_id}
        if n.status != "pending":
            raise HTTPException(409, "That question is no longer open.")
        if n.kind == "weekly":
            n.status, n.read_at = "answered", n.read_at or now()
            return {"conversation_id": None}
        convo = Conversation(user_id=user_id, started_by="bot", trigger_reason=n.kind, title=n.question[:80],
                             transcript=[{"role": "assistant", "text": n.question, "at": now().isoformat()}],
                             updated_at=now())
        s.add(convo)
        s.flush()
        n.status, n.conversation_id, n.read_at = "answered", convo.id, n.read_at or now()
        return {"conversation_id": convo.id}


@router.post("/{notification_id}/dismiss", status_code=204)
def dismiss(notification_id: int, user_id: int = Depends(current_user)):
    with Session.begin() as s:
        n = _owned(s, user_id, notification_id)
        if n.status == "pending":
            n.status, n.read_at = "dismissed", n.read_at or now()


@router.post("/{notification_id}/still", status_code=204)
def still_doing_it(notification_id: int, user_id: int = Depends(current_user)):
    """Decay check answered "yes, still": the interest stays active and won't be asked about for a while."""
    with Session.begin() as s:
        n = _owned(s, user_id, notification_id)
        interest = s.get(Interest, n.interest_id) if n.kind == "decay_check" and n.interest_id else None
        if interest is None or n.status != "pending":
            raise HTTPException(409, "That question is no longer open.")
        interest.last_confirmed, interest.status = now(), "active"
        n.status, n.read_at = "answered", n.read_at or now()


@router.post("/{notification_id}/stopped", status_code=204)
def stopped(notification_id: int, user_id: int = Depends(current_user)):
    """Decay check answered "I stopped": dropped, and dropped stays dropped."""
    with Session.begin() as s:
        n = _owned(s, user_id, notification_id)
        interest = s.get(Interest, n.interest_id) if n.kind == "decay_check" and n.interest_id else None
        if interest is None or n.status != "pending":
            raise HTTPException(409, "That question is no longer open.")
        interest.status = "dropped"
        n.status, n.read_at = "answered", n.read_at or now()
