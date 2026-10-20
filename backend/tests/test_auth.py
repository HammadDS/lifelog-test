import re
import ssl
import threading
import time
from datetime import timedelta

import jwt
import pytest
from anyio import to_thread
from fastapi.testclient import TestClient
from sqlalchemy import select
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app import config, mail, main, security, voice
from app.db import AuthSession, Lock, Session, User, now
from app.security import access_token, limiter
from conftest import PASSWORD, bearer, say, signup


def outbox(c, email: str) -> list[dict]:
    return c.get("/dev/outbox", params={"email": email}).json()


def link_token(c, email: str, kind: str) -> str:
    body = next(e["body"] for e in outbox(c, email) if f"/{kind}?token=" in e["body"])
    return re.search(rf"/{kind}\?token=([\w-]+)", body).group(1)


# --- sign up ---


def test_signup_signs_in_and_sends_a_verification_email(client):
    tokens = signup(client, email="Ayesha@Example.COM", name="Ayesha", timezone="Asia/Karachi")
    assert tokens["user"] == {"id": tokens["user"]["id"], "email": "ayesha@example.com", "name": "Ayesha",
                              "email_verified": False}
    assert client.get("/me", headers=bearer(tokens)).json()["timezone"] == "Asia/Karachi"
    assert outbox(client, "ayesha@example.com")[0]["subject"] == "Confirm your email for Lifelog"


def test_signup_refuses_duplicates_bad_emails_and_weak_passwords(client):
    signup(client, email="sam@example.com")
    r = client.post("/auth/signup", json={"email": "SAM@example.com", "password": PASSWORD})
    assert r.status_code == 409  # same email, different case
    for password, why in [("short", "at least 10"), ("password123", "too easy"), ("aaaaaaaaaaaa", "too easy"),
                          ("newperson12", "your email")]:
        limiter.clear()  # failed attempts count toward the signup limit too
        r = client.post("/auth/signup", json={"email": "newperson12@example.com", "password": password})
        assert r.status_code == 422 and why in r.json()["detail"], password
    assert client.post("/auth/signup", json={"email": "not-an-email", "password": PASSWORD}).status_code == 422


def test_signup_is_rate_limited_per_ip(client):
    for _ in range(5):
        signup(client)
    assert client.post("/auth/signup", json={"email": "one-more@example.com", "password": PASSWORD}).status_code == 429


def test_ip_limits_key_on_the_address_web_forwards(fake_llm, fake_embed):
    # Run as the Dockerfile runs it: uvicorn trusts X-Forwarded-For from web, which sends the edge proxy's entry only.
    limiter.clear()
    with TestClient(ProxyHeadersMiddleware(main.app, trusted_hosts="*")) as c:
        def signup_from(ip: str, n: int):
            return c.post("/auth/signup", json={"email": f"forwarded{n}@example.com", "password": PASSWORD},
                          headers={"x-forwarded-for": ip})

        assert all(signup_from("203.0.113.7", n).status_code == 201 for n in range(5))
        assert signup_from("203.0.113.7", 5).status_code == 429
        other = signup_from("198.51.100.2", 6)  # someone else behind the same web server keeps their own limit
        assert other.status_code == 201
        assert c.get("/auth/sessions", headers=bearer(other.json())).json()[0]["ip"] == "198.51.100.2"


# --- sign in ---


def test_login_gives_the_same_answer_for_unknown_email_and_wrong_password(client):
    signup(client, email="real@example.com")
    wrong = client.post("/auth/login", json={"email": "real@example.com", "password": "not the password"})
    missing = client.post("/auth/login", json={"email": "ghost@example.com", "password": "not the password"})
    assert wrong.status_code == missing.status_code == 401 and wrong.json() == missing.json()
    ok = client.post("/auth/login", json={"email": " REAL@example.com ", "password": PASSWORD})
    assert ok.status_code == 200 and ok.json()["user"]["email"] == "real@example.com"


def test_repeated_wrong_passwords_pause_the_account(client, monkeypatch):
    signup(client, email="target@example.com")
    for i in range(10):
        limiter.clear()  # isolate the account lockout from the per-IP limit
        assert client.post("/auth/login", json={"email": "target@example.com", "password": f"guess {i}"}).status_code == 401
    limiter.clear()
    paused = client.post("/auth/login", json={"email": "target@example.com", "password": PASSWORD})
    assert paused.status_code == 429  # even the right password waits
    with Session.begin() as s:
        s.scalar(select(User).where(User.email == "target@example.com")).locked_until = now() - timedelta(seconds=1)
    assert client.post("/auth/login", json={"email": "target@example.com", "password": PASSWORD}).status_code == 200


# --- access tokens ---


def test_tampered_none_expired_and_wrong_audience_tokens_are_refused(client):
    tokens = signup(client)
    good = tokens["access_token"]
    claims = jwt.decode(good, options={"verify_signature": False})
    forged = [
        good[:-4] + ("AAAA" if not good.endswith("AAAA") else "BBBB"),  # bad signature
        jwt.encode(claims, key="", algorithm="none"),  # alg none
        jwt.encode({**claims, "exp": now() - timedelta(minutes=5)}, config.JWT_SECRET, algorithm="HS256"),  # expired
        jwt.encode({**claims, "aud": "someone-else"}, config.JWT_SECRET, algorithm="HS256"),  # wrong audience
        jwt.encode({**claims, "typ": "refresh"}, config.JWT_SECRET, algorithm="HS256"),  # wrong token type
        jwt.encode(claims, "a-different-secret-that-is-long-enough-123", algorithm="HS256"),  # wrong key
        tokens["refresh_token"],  # a refresh token is not an access token
    ]
    assert client.get("/auth/me", headers=bearer(tokens)).status_code == 200
    for token in forged:
        assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401, token


def test_previous_key_still_works_during_rotation(client, monkeypatch):
    tokens = signup(client)
    monkeypatch.setattr(config, "JWT_PREVIOUS_SECRET", config.JWT_SECRET)
    monkeypatch.setattr(config, "JWT_SECRET", "the-new-key-after-rotation-0123456789abcdef")
    assert client.get("/auth/me", headers=bearer(tokens)).status_code == 200  # signed with the old key
    monkeypatch.setattr(config, "JWT_PREVIOUS_SECRET", "")
    assert client.get("/auth/me", headers=bearer(tokens)).status_code == 401  # old key retired


# --- refresh rotation ---


def test_refresh_rotates_and_a_reused_token_ends_the_session(client):
    tokens = signup(client)
    first = client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
    assert first["refresh_token"] and first["refresh_token"] != tokens["refresh_token"]

    # A second tab using the old token moments later: allowed, but it keeps the newer refresh token.
    race = client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
    assert race["refresh_token"] is None and race["access_token"]

    with Session.begin() as s:  # later, the old token shows up again: assume it was stolen
        s.scalar(select(AuthSession).where(AuthSession.user_id == tokens["user"]["id"])).rotated_at = now() - timedelta(minutes=5)
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]}).status_code == 401
    assert client.get("/auth/me", headers=bearer(first)).status_code == 401  # access tokens die with the session


def test_refresh_refuses_unknown_and_too_old_sessions(client):
    assert client.post("/auth/refresh", json={"refresh_token": "made-up"}).status_code == 401
    tokens = signup(client)
    with Session.begin() as s:
        s.scalar(select(AuthSession).where(AuthSession.user_id == tokens["user"]["id"])).created_at = now() - timedelta(days=181)
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


# --- sign out, sessions ---


def test_logout_ends_the_session_at_once(client):
    tokens = signup(client)
    assert client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]}).status_code == 204
    assert client.get("/auth/me", headers=bearer(tokens)).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_sessions_list_end_one_and_end_all(client):
    phone = signup(client, email="multi@example.com")
    laptop = client.post("/auth/login", json={"email": "multi@example.com", "password": PASSWORD}).json()
    listed = client.get("/auth/sessions", headers=bearer(laptop)).json()
    assert len(listed) == 2 and sum(s["current"] for s in listed) == 1
    phone_id = next(s["id"] for s in listed if not s["current"])
    assert client.delete(f"/auth/sessions/{phone_id}", headers=bearer(laptop)).status_code == 204
    assert client.get("/auth/me", headers=bearer(phone)).status_code == 401

    other = signup(client)
    assert client.delete(f"/auth/sessions/{phone_id}", headers=bearer(other)).status_code == 404
    assert client.post("/auth/logout-all", headers=bearer(laptop)).status_code == 204
    assert client.get("/auth/me", headers=bearer(laptop)).status_code == 401


def test_deleted_account_tokens_stop_working(client):
    tokens = signup(client)
    client.request("DELETE", "/users/me", json={"password": PASSWORD}, headers=bearer(tokens))
    assert client.get("/auth/me", headers=bearer(tokens)).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


# --- passwords ---


def test_change_password_signs_out_other_devices(client):
    here = signup(client, email="change@example.com")
    there = client.post("/auth/login", json={"email": "change@example.com", "password": PASSWORD}).json()
    h = bearer(here)
    assert client.post("/auth/password", json={"current": "wrong one!!", "new": "a fresh long password"}, headers=h).status_code == 403
    assert client.post("/auth/password", json={"current": PASSWORD, "new": "short"}, headers=h).status_code == 422
    assert client.post("/auth/password", json={"current": PASSWORD, "new": "a fresh long password"}, headers=h).status_code == 204
    assert client.get("/auth/me", headers=h).status_code == 200  # this device stays in
    assert client.get("/auth/me", headers=bearer(there)).status_code == 401  # the other one is out
    assert client.post("/auth/login", json={"email": "change@example.com", "password": "a fresh long password"}).status_code == 200
    assert outbox(client, "change@example.com")[0]["subject"] == "Your Lifelog password was changed"


def test_forgot_and_reset_password(client):
    old = signup(client, email="forgetful@example.com")
    unknown = client.post("/auth/forgot", json={"email": "nobody@example.com"})
    known = client.post("/auth/forgot", json={"email": "Forgetful@example.com"})
    assert unknown.status_code == known.status_code == 202 and unknown.json() == known.json()  # no hint either way
    assert outbox(client, "nobody@example.com") == []

    first = link_token(client, "forgetful@example.com", "reset")
    client.post("/auth/forgot", json={"email": "forgetful@example.com"})
    second = link_token(client, "forgetful@example.com", "reset")
    assert client.post("/auth/reset", json={"token": first, "password": "brand new password"}).status_code == 400  # replaced
    assert client.post("/auth/reset", json={"token": second, "password": "weak"}).status_code == 422

    limiter.clear()
    fresh = client.post("/auth/forgot", json={"email": "forgetful@example.com"})
    assert fresh.status_code == 202
    token = link_token(client, "forgetful@example.com", "reset")
    signed_in = client.post("/auth/reset", json={"token": token, "password": "brand new password"})
    assert signed_in.status_code == 200 and signed_in.json()["user"]["email_verified"] is True
    assert client.post("/auth/reset", json={"token": token, "password": "another new password"}).status_code == 400  # once only
    assert client.get("/auth/me", headers=bearer(old)).status_code == 401  # every old session ended
    assert client.post("/auth/login", json={"email": "forgetful@example.com", "password": "brand new password"}).status_code == 200


def test_reset_links_expire(client):
    signup(client, email="slow@example.com")
    client.post("/auth/forgot", json={"email": "slow@example.com"})
    token = link_token(client, "slow@example.com", "reset")
    from app.db import EmailToken
    with Session.begin() as s:
        for row in s.scalars(select(EmailToken)):
            row.expires_at = now() - timedelta(seconds=1)
    assert client.post("/auth/reset", json={"token": token, "password": "brand new password"}).status_code == 400


def test_verify_email_once(client):
    tokens = signup(client, email="verify@example.com")
    token = link_token(client, "verify@example.com", "verify")
    assert client.post("/auth/verify", json={"token": token}).status_code == 204
    assert client.get("/auth/me", headers=bearer(tokens)).json()["email_verified"] is True
    assert client.post("/auth/verify", json={"token": token}).status_code == 400
    assert client.post("/auth/verify/resend", headers=bearer(tokens)).status_code == 204  # already verified: no-op


def test_smtp_checks_the_mail_servers_certificate(monkeypatch):
    seen = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            pass

        def starttls(self, context=None):
            seen["context"] = context

        def send_message(self, message):
            seen["to"] = message["To"]

    monkeypatch.setattr(config, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(mail.smtplib, "SMTP", FakeSMTP)
    mail.send("sam@example.com", "Hi", "Hello")
    assert seen["to"] == "sam@example.com"
    assert seen["context"].verify_mode == ssl.CERT_REQUIRED and seen["context"].check_hostname


def test_forgotten_passcode_is_removed_with_the_account_password(api):
    api.put("/me/pin", json={"pin": "2468"})
    assert api.get("/me").status_code == 423
    assert api.post("/me/pin/reset", json={"password": "wrong password"}).status_code == 403
    assert api.post("/me/pin/reset", json={"password": PASSWORD}).status_code == 204
    assert api.get("/me").status_code == 200
    with Session() as s:
        assert s.scalar(select(Lock)) is None or all(l.user_id != api.tokens["user"]["id"] for l in s.scalars(select(Lock)))


# --- operations ---


def test_health_checks_and_request_ids(client):
    assert client.get("/healthz").json() == {"status": "ok"}
    assert client.get("/readyz").json() == {"status": "ready"}
    assert client.get("/healthz", headers={"x-request-id": "abc-123"}).headers["x-request-id"] == "abc-123"
    assert len(client.get("/healthz", headers={"x-request-id": "bad id\n"}).headers["x-request-id"]) == 32


def test_slow_calls_get_more_worker_threads_than_anyios_40(client):
    assert client.portal.call(lambda: to_thread.current_default_thread_limiter().total_tokens) == main.THREADS > 40


def test_health_checks_answer_while_every_worker_thread_is_busy(client):
    pool = client.portal.call(to_thread.current_default_thread_limiter)
    holders = [object() for _ in range(int(pool.total_tokens))]
    for h in holders:
        client.portal.call(pool.acquire_on_behalf_of, h)

    def free():
        for h in holders:
            client.portal.call(pool.release_on_behalf_of, h)

    timer = threading.Timer(3, free)  # a probe that needs a worker thread only answers once this frees them
    timer.start()
    started = time.monotonic()
    try:
        assert client.get("/healthz").status_code == 200
        assert client.get("/readyz").status_code == 200
        assert time.monotonic() - started < 2
    finally:
        timer.cancel()
        timer.join()
        if pool.borrowed_tokens:
            free()


def test_voice_notes_get_a_busy_answer_when_whisper_is_full(api, monkeypatch):
    monkeypatch.setattr(voice, "transcribe", lambda audio: "Went for a run.")
    taken = 0
    while main.WHISPER.acquire(blocking=False):  # other people's voice notes fill every slot
        taken += 1
    try:
        r = api.post("/transcribe", content=b"audio")
        assert r.status_code == 503 and "busy" in r.json()["detail"] and r.headers["retry-after"]
    finally:
        for _ in range(taken):
            main.WHISPER.release()
    assert taken and api.post("/transcribe", content=b"audio").json() == {"text": "Went for a run."}


def test_password_hashing_runs_a_few_at_a_time(monkeypatch):
    # argon2 takes 64 MiB a hash; a burst of sign-ins on every worker thread at once could run out of memory.
    running, peak, lock = 0, 0, threading.Lock()

    class SlowHasher:
        def hash(self, password):
            nonlocal running, peak
            with lock:
                running += 1
                peak = max(peak, running)
            time.sleep(0.05)
            with lock:
                running -= 1
            return "hash"

    monkeypatch.setattr(security, "_hasher", SlowHasher())
    threads = [threading.Thread(target=security.hash_password, args=("x",)) for _ in range(16)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert 1 <= peak <= 4


def test_unexpected_errors_are_generic_and_carry_a_request_id(fake_llm, monkeypatch):
    with TestClient(main.app, raise_server_exceptions=False) as c:
        c.headers.update(bearer(signup(c)))
        c.convo = None
        monkeypatch.setattr(main, "_profile", lambda *a: 1 / 0)
        r = say(c, "hello")
    assert r.status_code == 500
    assert r.json()["detail"] == "Something went wrong. Please try again." and r.json()["request_id"]
    assert "ZeroDivision" not in r.text
