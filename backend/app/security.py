"""Passwords, JWT access tokens, opaque refresh tokens and a small rate limiter."""

import hashlib
import secrets
import threading
import time
import uuid
from collections import deque

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException

from app import config
from app.db import now

_hasher = PasswordHasher()  # argon2id with the library's current OWASP-aligned defaults
# Verified against when the email is unknown, so a missing account takes as long as a wrong password.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))

# A short list of passwords people actually use; longer lists belong in a breach check (e.g. HIBP k-anonymity).
COMMON_PASSWORDS = {
    "password", "password1", "password123", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop",
    "iloveyou", "11111111", "00000000", "abc12345", "letmein1", "welcome1", "admin123", "pakistan", "pakistan1",
    "football", "baseball", "sunshine", "princess", "trustno1", "passw0rd", "starwars", "whatever",
}


def password_problem(password: str, email: str = "") -> str | None:
    """NIST-style: length over complexity rules. Returns why it's refused, or None."""
    if len(password) < 10:
        return "Use at least 10 characters."
    if len(password) > 128:
        return "Use at most 128 characters."
    if password.lower() in COMMON_PASSWORDS or len(set(password)) < 4:
        return "That password is too easy to guess."
    if email and password.lower() == email.split("@")[0].lower():
        return "Don't use your email as your password."
    return None


# argon2 takes 64 MiB a hash: a burst of sign-ins on every worker thread at once could run the box out of memory.
_hashing = threading.BoundedSemaphore(4)


def hash_password(password: str) -> str:
    with _hashing:
        return _hasher.hash(password)


def check_password(password: str, stored: str | None) -> bool:
    try:
        with _hashing:
            return _hasher.verify(stored or _DUMMY_HASH, password) and stored is not None
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(stored: str) -> bool:
    return _hasher.check_needs_rehash(stored)


def digest(token: str) -> str:
    """Tokens are high-entropy, so a plain SHA-256 is enough to store them without keeping them."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def new_session_id() -> str:
    return str(uuid.uuid4())


def access_token(user_id: int, session_id: str) -> str:
    issued = now()
    return jwt.encode(
        {
            "sub": str(user_id), "sid": session_id, "iss": config.JWT_ISSUER, "aud": config.JWT_AUDIENCE,
            "iat": issued, "nbf": issued, "exp": issued + config.ACCESS_TTL, "jti": uuid.uuid4().hex, "typ": "access",
        },
        config.JWT_SECRET,
        algorithm="HS256",
        headers={"kid": "current"},
    )


def read_access_token(token: str) -> tuple[int, str]:
    """Returns (user_id, session_id) or raises 401. Only HS256 is accepted, so "none" and RS/HS confusion can't work."""
    keys = [config.JWT_SECRET] + ([config.JWT_PREVIOUS_SECRET] if config.JWT_PREVIOUS_SECRET else [])
    for key in keys:
        try:
            claims = jwt.decode(
                token, key, algorithms=["HS256"], audience=config.JWT_AUDIENCE, issuer=config.JWT_ISSUER,
                leeway=30, options={"require": ["exp", "iat", "sub", "sid", "aud", "iss"]},
            )
        except jwt.ExpiredSignatureError:
            raise HTTPException(401, "Session expired", headers={"WWW-Authenticate": 'Bearer error="invalid_token"'})
        except jwt.InvalidSignatureError:
            continue  # maybe signed with the previous key
        except jwt.PyJWTError:
            break
        if claims.get("typ") != "access" or not str(claims["sub"]).isdigit():
            break
        return int(claims["sub"]), str(claims["sid"])
    raise HTTPException(401, "Not signed in", headers={"WWW-Authenticate": "Bearer"})


class Limiter:
    """Sliding-window rate limits keyed by IP, email or user.

    ponytail: in-process memory; with more than one backend instance this needs a shared store (Redis).
    """

    def __init__(self) -> None:
        self._hits: dict[str, tuple[int, deque[float]]] = {}  # key -> (window, hit times)
        self._lock = threading.Lock()
        self._swept = time.monotonic()

    def check(self, key: str, limit: int, window_seconds: int,
              detail: str = "Too many requests. Try again shortly.") -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            if now - self._swept > 60:
                # Once a minute, forget keys whose hits have all expired, so one-off IPs and emails don't stay forever.
                # ponytail: a full scan under the lock; fine for a few hundred thousand keys, Redis TTLs beyond that
                self._swept = now
                self._hits = {k: (w, h) for k, (w, h) in self._hits.items() if h and h[-1] >= now - w}
            hits = self._hits.setdefault(key, (window_seconds, deque()))[1]
            while hits and hits[0] < cutoff:
                hits.popleft()
            if len(hits) >= limit:
                retry = int(hits[0] - cutoff) + 1
                raise HTTPException(429, detail, headers={"Retry-After": str(retry)})
            hits.append(time.monotonic())

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = Limiter()
