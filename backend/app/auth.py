"""Accounts and sessions: sign up, sign in, refresh, sign out, email verification, password reset and change.

Access tokens are short-lived JWTs (15 min). Refresh tokens are random strings stored hashed, rotated on every
use; presenting an already-rotated one outside a short grace window ends the session (likely theft).
Every request also checks the session row, so signing out or changing a password takes effect immediately.
"""

import hmac
import logging
from dataclasses import dataclass
from datetime import timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import config, mail
from app.db import (AuthSession, Conversation, EmailToken, Entry, Interest, Lock, Photo, Reflection, RetiredToken,
                    Session, User, erase_content, now)
from app.security import (access_token, check_password, digest, hash_password, limiter, needs_rehash,
                          new_session_id, new_token, password_problem, read_access_token)

log = logging.getLogger("uvicorn.error")
router = APIRouter(prefix="/auth", tags=["auth"])

SLOW_DOWN = "Too many attempts. Try again in a few minutes, or reset your password."
TOO_MANY_EMAILS = "Too many emails to that address today. Try again tomorrow."
VERIFY_FOR, RESET_FOR = timedelta(days=2), timedelta(minutes=30)


# --- who is asking ---


@dataclass
class Auth:
    user_id: int
    session_id: str


def signed_in(authorization: str = Header(default="")) -> Auth:
    """A valid access token for a live session. Says nothing about the passcode lock."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Not signed in", headers={"WWW-Authenticate": "Bearer"})
    user_id, session_id = read_access_token(authorization[7:])
    with Session() as s:
        row = s.get(AuthSession, session_id)
    if row is None or row.user_id != user_id or row.revoked_at is not None or row.expires_at <= now():
        raise HTTPException(401, "Session ended", headers={"WWW-Authenticate": 'Bearer error="invalid_token"'})
    return Auth(user_id, session_id)


def any_user(auth: Auth = Depends(signed_in)) -> int:
    """Signed in, locked or not. Only for unlocking, locking and resetting the passcode."""
    return auth.user_id


def current_user(auth: Auth = Depends(signed_in), x_unlock: str = Header(default="")) -> int:
    """Signed in and, if the journal has a passcode, unlocked (a live unlock token comes with the request)."""
    with Session() as s:
        lock = s.get(Lock, auth.user_id)
    if lock and not (
        lock.unlock_hash and lock.unlock_until and lock.unlock_until > now()
        and hmac.compare_digest(lock.unlock_hash, digest(x_unlock))
    ):
        raise HTTPException(423, "Journal is locked")
    return auth.user_id


def client(request: Request) -> tuple[str, str]:
    return (request.client.host if request.client else ""), request.headers.get("user-agent", "")[:200]


# --- requests ---


class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    name: str | None = Field(default=None, max_length=60)
    timezone: str | None = Field(default=None, max_length=64)


class LoginIn(BaseModel):
    email: str = Field(max_length=254)  # no format check here: a typo should fail like any wrong login
    password: str = Field(max_length=128)


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=200)


class EmailIn(BaseModel):
    email: str = Field(max_length=254)


class TokenIn(BaseModel):
    token: str = Field(min_length=1, max_length=200)


class ResetIn(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    password: str = Field(max_length=128)
    fresh_start: bool | None = None  # asked only when the account is unclaimed (see _claim)


class PasswordChangeIn(BaseModel):
    current: str = Field(max_length=128)
    new: str = Field(max_length=128)


class PasswordIn(BaseModel):
    password: str = Field(max_length=128)


# --- helpers ---


def public(user: User) -> dict:
    return {"id": user.id, "email": user.email, "name": user.name, "email_verified": user.email_verified_at is not None}


def _issue(s, user: User, ip: str, ua: str) -> dict:
    session_id, refresh = new_session_id(), new_token()
    s.add(AuthSession(id=session_id, user_id=user.id, refresh_hash=digest(refresh), expires_at=now() + config.REFRESH_TTL,
                      user_agent=ua, ip=ip))
    return {"access_token": access_token(user.id, session_id), "refresh_token": refresh,
            "expires_in": int(config.ACCESS_TTL.total_seconds()), "user": public(user)}


def _email_token(s, user_id: int, purpose: str, ttl: timedelta) -> str:
    """A new single-use link token; any older unused one for the same purpose stops working."""
    s.execute(update(EmailToken).where(EmailToken.user_id == user_id, EmailToken.purpose == purpose,
                                       EmailToken.used_at.is_(None)).values(used_at=now()))
    token = new_token()
    s.add(EmailToken(user_id=user_id, purpose=purpose, token_hash=digest(token), expires_at=now() + ttl))
    return token


def _use_email_token(s, token: str, purpose: str) -> EmailToken:
    row = s.scalar(select(EmailToken).where(EmailToken.token_hash == digest(token), EmailToken.purpose == purpose)
                   .with_for_update())
    if row is None or row.used_at is not None or row.expires_at <= now():
        raise HTTPException(400, "This link has expired or was already used.")
    row.used_at = now()
    return row


def _claim(s, user: User) -> dict:
    """Anyone can sign up with an address that isn't theirs. So an account never confirmed that holds journal days,
    chats, memories, photos or look-backs is unclaimed: whoever reads the inbox and resets the password chooses to keep
    it or start fresh, or Lifelog would show someone else's writing back to them as their own."""
    days, chats, memories, photos, looks = (s.scalar(select(func.count()).select_from(m).where(m.user_id == user.id))
                                           for m in (Entry, Conversation, Interest, Photo, Reflection))
    return {"unclaimed": user.email_verified_at is None and days + chats + memories + photos + looks > 0,
            "days": days, "chats": chats, "memories": memories, "photos": photos}


def revoke_sessions(s, user_id: int, keep: str | None = None) -> None:
    query = update(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
    if keep:
        query = query.where(AuthSession.id != keep)
    s.execute(query.values(revoked_at=now()))


def _valid_timezone(tz: str | None) -> str:
    try:
        return tz if tz and ZoneInfo(tz) else "UTC"
    except (ZoneInfoNotFoundError, ValueError):
        return "UTC"


# --- endpoints ---


@router.post("/signup", status_code=201)
def signup(body: SignupIn, request: Request, background: BackgroundTasks):
    ip, ua = client(request)
    limiter.check(f"signup:{ip}", 5, 3600)
    email = body.email.lower()
    if problem := password_problem(body.password, email):
        raise HTTPException(422, problem)
    try:
        with Session.begin() as s:
            # ponytail: 409 tells the caller the email is taken; the signup rate limit keeps that from being a lookup tool
            if s.scalar(select(User.id).where(User.email == email)) is not None:
                raise HTTPException(409, "An account with that email already exists. Sign in instead.")
            user = User(email=email, password_hash=hash_password(body.password),
                        name=(body.name or "").strip() or None, timezone=_valid_timezone(body.timezone))
            s.add(user)
            s.flush()
            # Counted per address, so deleting the account and signing up again doesn't start the count over. Past the
            # cap the account is still made, without the email: refusing it would let a stranger keep the owner out.
            try:
                limiter.check(f"verify-email:{email}", 5, 86400, TOO_MANY_EMAILS)
            except HTTPException:
                pass  # they can resend it tomorrow
            else:
                mail.verify_email(s, email, _email_token(s, user.id, "verify", VERIFY_FOR))
            result = _issue(s, user, ip, ua)
    except IntegrityError:  # two signups for the same email at the same moment
        raise HTTPException(409, "An account with that email already exists. Sign in instead.")
    background.add_task(mail.deliver)
    return result


@router.post("/login")
def login(body: LoginIn, request: Request):
    ip, ua = client(request)
    email = body.email.strip().lower()
    # Throttled per IP and email, never by locking the account: a stranger failing on purpose can't keep the owner out.
    limiter.check(f"login-ip:{ip}", 20, 300)
    limiter.check(f"login:{ip}:{email}", 10, 900, SLOW_DOWN)
    with Session.begin() as s:
        user = s.scalar(select(User).where(User.email == email).with_for_update())
        # Guesses spread over many IPs meet a looser cap per email, which a device that signed in to it before skips.
        known = user is not None and s.scalar(
            select(AuthSession.id).where(AuthSession.user_id == user.id, AuthSession.ip == ip).limit(1)) is not None
        if not known:
            limiter.check(f"login-email:{email}", 50, 3600, SLOW_DOWN)
        if not check_password(body.password, user.password_hash if user else None):
            raise HTTPException(401, "Email or password is wrong.")
        if needs_rehash(user.password_hash):
            user.password_hash = hash_password(body.password)
        return _issue(s, user, ip, ua)


@router.post("/refresh")
def refresh(body: RefreshIn, request: Request):
    ip, ua = client(request)
    limiter.check(f"refresh:{ip}", 60, 60)
    token_hash = digest(body.refresh_token)
    with Session.begin() as s:
        row = s.scalar(select(AuthSession).where(AuthSession.refresh_hash == token_hash).with_for_update())
        if row is not None:
            if row.revoked_at or row.expires_at <= now() or row.created_at + config.SESSION_MAX_AGE <= now():
                outcome = "ended"
            else:
                fresh = new_token()
                s.add(RetiredToken(token_hash=row.refresh_hash, session_id=row.id))
                row.previous_hash, row.refresh_hash, row.rotated_at = row.refresh_hash, digest(fresh), now()
                row.last_used_at, row.expires_at = now(), now() + config.REFRESH_TTL
                row.ip, row.user_agent = ip, ua or row.user_agent
                return {"access_token": access_token(row.user_id, row.id), "refresh_token": fresh,
                        "expires_in": int(config.ACCESS_TTL.total_seconds())}
        else:
            old = s.scalar(select(AuthSession).join(RetiredToken).where(RetiredToken.token_hash == token_hash)
                           .with_for_update(of=AuthSession))
            if (old and not old.revoked_at and old.previous_hash == token_hash and old.rotated_at
                    and now() - old.rotated_at <= config.REFRESH_GRACE):
                # Two requests refreshed at once; one already rotated. Hand out an access token and keep the newer
                # refresh token where it is (refresh_token: null tells the client not to replace its cookie).
                return {"access_token": access_token(old.user_id, old.id), "refresh_token": None,
                        "expires_in": int(config.ACCESS_TTL.total_seconds())}
            if old and not old.revoked_at:
                old.revoked_at = now()  # an old token came back later: treat it as stolen and end that session
                log.warning("refresh token reused; session %s ended", old.id)
            outcome = "reused" if old else "unknown"
    raise HTTPException(401, "Session ended. Sign in again.")


@router.post("/logout", status_code=204)
def logout(body: RefreshIn):
    """Works with only the refresh token, so signing out never fails because the access token expired."""
    with Session.begin() as s:
        s.execute(update(AuthSession).where(AuthSession.refresh_hash == digest(body.refresh_token),
                                            AuthSession.revoked_at.is_(None)).values(revoked_at=now()))


@router.post("/logout-all", status_code=204)
def logout_all(auth: Auth = Depends(signed_in)):
    with Session.begin() as s:
        revoke_sessions(s, auth.user_id)


@router.get("/sessions")
def sessions(auth: Auth = Depends(signed_in)):
    with Session() as s:
        rows = s.scalars(select(AuthSession).where(
            AuthSession.user_id == auth.user_id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now(),
        ).order_by(AuthSession.last_used_at.desc())).all()
        return [{"id": r.id, "user_agent": r.user_agent, "ip": r.ip, "created_at": r.created_at,
                 "last_used_at": r.last_used_at, "current": r.id == auth.session_id} for r in rows]


@router.delete("/sessions/{session_id}", status_code=204)
def end_session(session_id: str, auth: Auth = Depends(signed_in)):
    with Session.begin() as s:
        row = s.get(AuthSession, session_id)
        if row is None or row.user_id != auth.user_id:
            raise HTTPException(404, "Not found")
        row.revoked_at = row.revoked_at or now()


@router.get("/me")
def me(auth: Auth = Depends(signed_in)):
    with Session() as s:
        return public(s.get(User, auth.user_id))


@router.post("/verify", status_code=204)
def verify(body: TokenIn):
    with Session.begin() as s:
        row = _use_email_token(s, body.token, "verify")
        user = s.get(User, row.user_id)
        user.email_verified_at = user.email_verified_at or now()


@router.post("/verify/resend", status_code=204)
def resend_verification(background: BackgroundTasks, auth: Auth = Depends(signed_in)):
    limiter.check(f"verify:{auth.user_id}", 3, 3600)
    with Session.begin() as s:
        user = s.get(User, auth.user_id)
        if user.email_verified_at:
            return
        limiter.check(f"verify-email:{user.email}", 5, 86400, TOO_MANY_EMAILS)
        mail.verify_email(s, user.email, _email_token(s, user.id, "verify", VERIFY_FOR))
    background.add_task(mail.deliver)


@router.post("/forgot", status_code=202)
def forgot(body: EmailIn, request: Request, background: BackgroundTasks):
    """Always the same answer, so it can't be used to find out who has an account."""
    ip, _ = client(request)
    email = body.email.strip().lower()
    limiter.check(f"forgot-ip:{ip}", 5, 3600)
    limiter.check(f"forgot-email:{email}", 3, 3600)
    with Session.begin() as s:
        user = s.scalar(select(User).where(User.email == email))
        if user:
            mail.reset_password(s, email, _email_token(s, user.id, "reset", RESET_FOR))
    background.add_task(mail.deliver)
    return {"detail": "If that email has an account, a reset link is on its way."}


@router.post("/reset/check")
def reset_check(body: TokenIn, request: Request):
    """Before a reset: whether the account is unclaimed and what it holds (see _claim). The link stays unused."""
    ip, _ = client(request)
    limiter.check(f"reset:{ip}", 10, 3600)
    with Session() as s:  # never committed, so looking doesn't use up the link
        return _claim(s, s.get(User, _use_email_token(s, body.token, "reset").user_id))


@router.post("/reset")
def reset(body: ResetIn, request: Request, background: BackgroundTasks):
    """Sets a new password, signs out every device, and signs this one in."""
    ip, ua = client(request)
    limiter.check(f"reset:{ip}", 10, 3600)
    with Session.begin() as s:
        row = _use_email_token(s, body.token, "reset")
        user = s.get(User, row.user_id, with_for_update=True)
        if problem := password_problem(body.password, user.email):
            raise HTTPException(422, problem)
        if _claim(s, user)["unclaimed"]:
            if body.fresh_start is None:  # raising rolls back, so the link still works for the answer
                raise HTTPException(409, "Choose whether to keep what's in this account.")
            if body.fresh_start:
                erase_content(s, user.id)
                user.name = user.gender = None  # set by whoever signed up; timezone and colours are plain settings
        user.password_hash = hash_password(body.password)
        user.email_verified_at = user.email_verified_at or now()  # they just proved they read that inbox
        revoke_sessions(s, user.id)
        mail.password_changed(s, user.email)
        result = _issue(s, user, ip, ua)
    background.add_task(mail.deliver)
    return result


@router.post("/password", status_code=204)
def change_password(body: PasswordChangeIn, background: BackgroundTasks, auth: Auth = Depends(signed_in),
                    _: int = Depends(current_user)):
    limiter.check(f"password:{auth.user_id}", 5, 900)
    with Session.begin() as s:
        user = s.get(User, auth.user_id, with_for_update=True)
        if not check_password(body.current, user.password_hash):
            raise HTTPException(403, "Your current password is wrong.")
        if problem := password_problem(body.new, user.email):
            raise HTTPException(422, problem)
        user.password_hash = hash_password(body.new)
        revoke_sessions(s, user.id, keep=auth.session_id)  # other devices sign in again with the new password
        mail.password_changed(s, user.email)
    background.add_task(mail.deliver)


def confirm_password(user_id: int, password: str) -> None:
    """Re-authentication before destructive actions (deleting the account, removing the passcode)."""
    limiter.check(f"confirm:{user_id}", 5, 900)
    with Session() as s:
        stored = s.scalar(select(User.password_hash).where(User.id == user_id))
    if not check_password(password, stored):
        raise HTTPException(403, "That password is wrong.")
