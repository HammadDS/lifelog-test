from datetime import date, datetime, timezone

from pgvector.sqlalchemy import Vector
from sqlalchemy import (JSON, Date, DateTime, ForeignKey, Index, LargeBinary, String, Text, UniqueConstraint,
                        create_engine, delete, select, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

from app.config import DATABASE_URL

# pool_pre_ping drops dead connections after a database restart; statement_timeout stops runaway queries;
# hide_parameters keeps query values (journal text, emails, password hashes) out of error messages and so the logs.
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=10, max_overflow=20, hide_parameters=True,
                       connect_args={"options": "-c statement_timeout=15000"})
Session = sessionmaker(engine, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)  # stored lowercased
    password_hash: Mapped[str] = mapped_column(String(200))  # argon2id
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Unused since sign-in is throttled per IP and email instead of locking the account (auth.login); drop them in a
    # migration once no running backend reads them.
    failed_logins: Mapped[int] = mapped_column(default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # ponytail: daily message cap counted on the user row; move to a sliding window if abuse shows up
    quota_day: Mapped[str] = mapped_column(String(10), default="")
    messages_today: Mapped[int] = mapped_column(default=0)
    name: Mapped[str | None] = mapped_column(String(60))  # what Lifelog calls them
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    checkins_enabled: Mapped[bool] = mapped_column(default=True)  # proactive questions, one a day (see notify.py)
    gender: Mapped[str | None] = mapped_column(String(12))  # woman | man | None (not said); orders the palettes in Settings
    palette: Mapped[str | None] = mapped_column(String(20))  # the app's colours (web/lib/palettes.ts); None is Ember


class AuthSession(Base):
    """One signed-in device. The refresh token rotates on every use; every earlier one is kept (RetiredToken) to spot
    reuse, and previous_hash says which one a second tab racing the rotation may still bring."""

    __tablename__ = "sessions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)  # uuid4, the JWT "sid"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    refresh_hash: Mapped[str] = mapped_column(String(64), unique=True)
    previous_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str] = mapped_column(String(200), default="")
    ip: Mapped[str] = mapped_column(String(45), default="")
    # Wrong passcodes on this device since its last right one: an unlock elsewhere never clears them (main.unlock).
    pin_failures: Mapped[int] = mapped_column(default=0, server_default="0")


class RetiredToken(Base):
    """A refresh token a session has rotated past. One coming back means a copy is in someone else's hands."""

    __tablename__ = "retired_tokens"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)


class EmailToken(Base):
    """Single-use link tokens for verifying an email or resetting a password. Only the hash is stored."""

    __tablename__ = "email_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    purpose: Mapped[str] = mapped_column(String(20))  # verify | reset
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class OutboxEmail(Base):
    """Every outgoing email, written before it is sent so a restart or a mail server error can't lose it (see mail.py).
    Sent ones are deleted. Without SMTP (local dev) nothing is sent: this table is the inbox, see /dev/outbox."""

    __tablename__ = "outbox"
    id: Mapped[int] = mapped_column(primary_key=True)
    to: Mapped[str] = mapped_column(String(254), index=True)
    subject: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")  # failed sends so far


class Interest(Base):
    __tablename__ = "interests"
    __table_args__ = (UniqueConstraint("user_id", "name"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    source: Mapped[str] = mapped_column(String(20))  # chat | calendar | maps
    confidence: Mapped[float]
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_confirmed: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_mentioned: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    status: Mapped[str] = mapped_column(String(10), default="active")  # active | fading | dropped
    kind: Mapped[str] = mapped_column(String(10), default="interest", server_default="interest")  # interest | person
    # What is true now; `history` holds the values each one replaced.
    facts: Mapped[list["Fact"]] = relationship(
        primaryjoin="and_(Fact.interest_id == Interest.id, Fact.valid_to.is_(None))", order_by="Fact.id", viewonly=True)
    history: Mapped[list["Fact"]] = relationship(
        primaryjoin="and_(Fact.interest_id == Interest.id, Fact.valid_to.is_not(None))", order_by="Fact.valid_to",
        viewonly=True)


class Fact(Base):
    """One detail about an interest or a person. A new value for the same key and category ends the old row instead
    of overwriting it, so history stays (see docs/memory-standard.md). A belief never ends a fact."""
    __tablename__ = "facts"
    __table_args__ = (Index("uq_facts_current_key", "interest_id", "key", "category", unique=True,
                            postgresql_where=text("valid_to IS NULL")),)
    id: Mapped[int] = mapped_column(primary_key=True)
    interest_id: Mapped[int] = mapped_column(ForeignKey("interests.id"), index=True)
    key: Mapped[str] = mapped_column(String(100))  # free text on purpose, no taxonomy
    value: Mapped[str] = mapped_column(Text)
    learned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    category: Mapped[str] = mapped_column(String(12), default="fact", server_default="fact")  # fact|goal|belief|preference
    quote: Mapped[str | None] = mapped_column(Text)  # the user's own words it came from; None if they typed it in
    valid_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # set when a newer value replaced it


class Mention(Base):
    """A day the user brought an interest or person up in a chat. How established something is gets counted from
    these, not judged by the model, which only ever sees the end of one chat."""
    __tablename__ = "mentions"
    interest_id: Mapped[int] = mapped_column(ForeignKey("interests.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (Index("ix_conversations_user_updated", "user_id", "updated_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str | None] = mapped_column(String(80))  # written by the model after the first exchange
    started_by: Mapped[str] = mapped_column(String(4))  # user | bot
    trigger_reason: Mapped[str | None] = mapped_column(Text)
    # [{"role": "user" | "assistant", "text": ..., "at": iso8601}]; reassign the list to save changes
    transcript: Mapped[list] = mapped_column(JSON, default=list)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)  # last message


class Recollection(Base):
    """One message the user wrote in a chat, embedded so a later message can bring it back (see recall.py)."""

    __tablename__ = "recollections"
    __table_args__ = (Index("ix_recollections_embedding", "embedding", postgresql_using="hnsw",
                            postgresql_ops={"embedding": "vector_cosine_ops"}),)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id"), primary_key=True)
    message_index: Mapped[int] = mapped_column(primary_key=True)  # position in Conversation.transcript
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float]] = mapped_column(Vector(384))  # multilingual-e5-small


class Engagement(Base):
    __tablename__ = "engagement"
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id"), primary_key=True)
    replied: Mapped[bool] = mapped_column(default=False)
    reply_length: Mapped[int] = mapped_column(default=0)  # words in the first reply to the bot
    session_seconds: Mapped[int] = mapped_column(default=0)


class Entry(Base):
    """One journal day: mood, activities, the written entry, and the morning/evening prompts."""

    __tablename__ = "entries"
    __table_args__ = (UniqueConstraint("user_id", "day"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    day: Mapped[date] = mapped_column(Date)  # in the user's time zone
    mood: Mapped[int | None]  # 1 rough .. 5 great
    activities: Mapped[list] = mapped_column(JSON, default=list)
    text: Mapped[str | None] = mapped_column(Text)
    text_by: Mapped[str | None] = mapped_column(String(5))  # ai | user; Lifelog never overwrites "user"
    written_from: Mapped[int] = mapped_column(default=0)  # messages Lifelog's draft covered, to spot new ones
    prompts: Mapped[dict] = mapped_column(JSON, default=dict)  # morning/evening answers, see main.PROMPT_FIELDS
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Reflection(Base):
    """Lifelog's look back at a stretch of days: a week (Monday to Sunday) unless they picked other dates."""

    __tablename__ = "reflections"
    __table_args__ = (UniqueConstraint("user_id", "first_day", "last_day"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    first_day: Mapped[date] = mapped_column(Date)
    last_day: Mapped[date] = mapped_column(Date)
    content: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Lock(Base):
    """Passcode lock. A row means the journal is locked until a valid unlock token comes with each request."""

    __tablename__ = "locks"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    pin_hash: Mapped[str] = mapped_column(String(200))  # scrypt, "salt$hash" in hex
    failures: Mapped[int] = mapped_column(default=0)
    blocked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # ponytail: one unlocked session at a time; unlocking on a second device signs the first out
    unlock_hash: Mapped[str | None] = mapped_column(String(64))
    unlock_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Photo(Base):
    """A picture on a journal day, re-encoded on upload (resized, location data stripped)."""

    __tablename__ = "photos"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    day: Mapped[date] = mapped_column(Date)
    mime: Mapped[str] = mapped_column(String(20))
    # ponytail: image bytes live in Postgres; move to object storage (S3/R2) once photos outgrow the database
    data: Mapped[bytes] = mapped_column(LargeBinary)
    width: Mapped[int]
    height: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notification(Base):
    """A question Lifelog asks on its own: a follow-up, a check on a quiet interest, or a hello after a quiet spell."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_status", "user_id", "status"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # follow_up | decay_check | quiet | check_in | weekly
    question: Mapped[str] = mapped_column(String(300))
    reason: Mapped[str] = mapped_column(String(300))  # one sentence; no reason, no question
    interest_id: Mapped[int | None] = mapped_column(ForeignKey("interests.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(10), default="pending")  # pending | answered | dismissed | expired
    deliver_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("conversations.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    pushed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # sent as a push notification


class PushSubscription(Base):
    """A browser that shows Lifelog's questions as notifications (push.py). It belongs to the signed-in session, so
    signing out stops them on that device."""

    __tablename__ = "push_subscriptions"
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(2000), unique=True)  # this browser's address at its push service
    p256dh: Mapped[str] = mapped_column(String(200))  # the browser's keys: what is sent is encrypted to them
    auth: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


def erase_content(s, user_id: int) -> None:
    """Everything they wrote and Lifelog learned about them, and the passcode. The account and its sign-ins stay: used
    by account deletion (main.erase_user) and by a fresh start on reset (auth.reset)."""
    interest_ids = select(Interest.id).where(Interest.user_id == user_id)
    convo_ids = select(Conversation.id).where(Conversation.user_id == user_id)
    s.execute(delete(Notification).where(Notification.user_id == user_id))
    s.execute(delete(Fact).where(Fact.interest_id.in_(interest_ids)))
    s.execute(delete(Interest).where(Interest.user_id == user_id))  # mentions go with them (ON DELETE CASCADE)
    s.execute(delete(Engagement).where(Engagement.conversation_id.in_(convo_ids)))
    s.execute(delete(Recollection).where(Recollection.user_id == user_id))
    s.execute(delete(Entry).where(Entry.user_id == user_id))
    s.execute(delete(Reflection).where(Reflection.user_id == user_id))
    s.execute(delete(Photo).where(Photo.user_id == user_id))
    s.execute(delete(Lock).where(Lock.user_id == user_id))
    s.execute(delete(Conversation).where(Conversation.user_id == user_id))
