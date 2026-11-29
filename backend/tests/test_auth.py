import io
import logging
import os
import re
import ssl
import subprocess
import sys
import threading
import time
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

import jwt
import pytest
from anyio import to_thread
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete, select, text
from sqlalchemy.exc import DBAPIError
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app import auth, config, mail, main, security, voice
from app.db import AuthSession, Lock, OutboxEmail, Session, User, now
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


def from_ip(ip: str) -> TestClient:
    return TestClient(main.app, client=(ip, 50000))


def test_wrong_passwords_slow_down_the_guesser_not_the_owner(client):
    signup(client, email="target@example.com")
    guesser = from_ip("203.0.113.7")
    for i in range(10):
        assert guesser.post("/auth/login", json={"email": "target@example.com", "password": f"guess {i}"}).status_code == 401
    paused = guesser.post("/auth/login", json={"email": "target@example.com", "password": PASSWORD})
    assert paused.status_code == 429 and "reset your password" in paused.json()["detail"]  # even the right one waits
    # The account itself isn't locked: the owner, somewhere else, still gets in.
    assert from_ip("198.51.100.1").post("/auth/login", json={"email": "target@example.com", "password": PASSWORD}).status_code == 200


def test_guesses_from_many_ips_meet_a_cap_the_owners_devices_skip(client, monkeypatch):
    monkeypatch.setattr(auth, "check_password", lambda password, stored: stored is not None and password == PASSWORD)
    signup(client, email="popular@example.com")  # signed in from this client's IP
    for i in range(50):
        wrong = from_ip(f"203.0.113.{i}").post("/auth/login", json={"email": "popular@example.com", "password": "guess"})
        assert wrong.status_code == 401
    right = {"email": "popular@example.com", "password": PASSWORD}
    assert from_ip("198.51.100.9").post("/auth/login", json=right).status_code == 429  # a new place waits
    assert client.post("/auth/login", json=right).status_code == 200  # a device that signed in before doesn't
    ghost = {"email": "nobody-here@example.com", "password": "guess"}
    for i in range(50):
        from_ip(f"192.0.2.{i}").post("/auth/login", json=ghost)
    assert from_ip("198.51.100.9").post("/auth/login", json=ghost).status_code == 429  # same answer without an account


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


def test_a_token_two_rotations_old_ends_the_session_even_right_away(client):
    tokens = signup(client, email="rotated@example.com")
    first = client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
    second = client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]}).json()
    # A thief refreshed twice; the owner's token, now two behind, is never a second tab racing the newest one.
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": second["refresh_token"]}).status_code == 401
    assert client.get("/auth/me", headers=bearer(second)).status_code == 401
    # Deleting the account takes the retired tokens with its sessions.
    again = client.post("/auth/login", json={"email": "rotated@example.com", "password": PASSWORD}).json()
    client.post("/auth/refresh", json={"refresh_token": again["refresh_token"]})
    assert client.request("DELETE", "/users/me", json={"password": PASSWORD}, headers=bearer(again)).status_code == 204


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


def plant(client, fake_llm, email: str) -> int:
    """Someone signs up with an address that isn't theirs and writes in the account. Returns its user id."""
    tokens = signup(client, email=email, name="Not you")
    client.headers["Authorization"] = bearer(tokens)["Authorization"]
    fake_llm["extract"].append([{"name": "skydiving", "facts": [{"key": "jumps", "value": "40"}]}])
    assert say(client, "I love skydiving", new=True).status_code == 201
    assert client.patch(f"/days/{now().date()}", json={"mood": 2}).status_code == 200
    del client.headers["Authorization"]
    return tokens["user"]["id"]


def held(user_id: int) -> dict:
    with Session() as s:
        return auth._claim(s, s.get(User, user_id))


def test_reset_of_a_never_confirmed_account_asks_before_keeping_what_it_holds(client, fake_llm):
    uid = plant(client, fake_llm, "claimed@example.com")
    client.post("/auth/forgot", json={"email": "claimed@example.com"})
    token = link_token(client, "claimed@example.com", "reset")
    assert client.post("/auth/reset/check", json={"token": "made-up"}).status_code == 400
    assert client.post("/auth/reset/check", json={"token": token}).json() == {
        "unclaimed": True, "days": 1, "chats": 1, "memories": 1, "photos": 0}
    refused = client.post("/auth/reset", json={"token": token, "password": "brand new password"})
    assert refused.status_code == 409 and "keep" in refused.json()["detail"]
    # The 409 rolled back, so the same link takes the answer; keeping leaves everything as it was.
    kept = client.post("/auth/reset", json={"token": token, "password": "brand new password", "fresh_start": False})
    assert kept.status_code == 200 and kept.json()["user"]["name"] == "Not you"
    assert held(uid) == {"unclaimed": False, "days": 1, "chats": 1, "memories": 1, "photos": 0}


def test_a_fresh_start_wipes_what_someone_else_wrote_but_keeps_the_account(client, fake_llm):
    uid = plant(client, fake_llm, "fresh@example.com")
    client.post("/auth/forgot", json={"email": "fresh@example.com"})
    token = link_token(client, "fresh@example.com", "reset")
    r = client.post("/auth/reset", json={"token": token, "password": "brand new password", "fresh_start": True})
    assert r.status_code == 200 and r.json()["user"] == {"id": uid, "email": "fresh@example.com", "name": None,
                                                         "email_verified": True}
    assert held(uid) == {"unclaimed": False, "days": 0, "chats": 0, "memories": 0, "photos": 0}
    assert client.get("/me", headers=bearer(r.json())).status_code == 200


def test_photos_alone_make_an_account_unclaimed(client):
    tokens = signup(client, email="photos@example.com")
    jpeg = io.BytesIO()
    Image.new("RGB", (8, 8)).save(jpeg, "JPEG")
    assert client.post(f"/days/{now().date()}/photos", content=jpeg.getvalue(), headers=bearer(tokens)).status_code == 201
    assert held(tokens["user"]["id"]) == {"unclaimed": True, "days": 0, "chats": 0, "memories": 0, "photos": 1}


def test_a_confirmed_account_resets_with_no_question(client, fake_llm):
    uid = plant(client, fake_llm, "mine@example.com")
    assert client.post("/auth/verify", json={"token": link_token(client, "mine@example.com", "verify")}).status_code == 204
    client.post("/auth/forgot", json={"email": "mine@example.com"})
    token = link_token(client, "mine@example.com", "reset")
    assert client.post("/auth/reset/check", json={"token": token}).json()["unclaimed"] is False
    assert client.post("/auth/reset", json={"token": token, "password": "brand new password"}).status_code == 200
    assert held(uid)["chats"] == 1


def test_verify_email_once(client):
    tokens = signup(client, email="verify@example.com")
    token = link_token(client, "verify@example.com", "verify")
    assert client.post("/auth/verify", json={"token": token}).status_code == 204
    assert client.get("/auth/me", headers=bearer(tokens)).json()["email_verified"] is True
    assert client.post("/auth/verify", json={"token": token}).status_code == 400
    assert client.post("/auth/verify/resend", headers=bearer(tokens)).status_code == 204  # already verified: no-op


def test_verification_emails_carry_no_text_the_sign_up_wrote_and_are_capped_per_address(client):
    # Anyone can sign up with someone else's address, so nothing they typed goes into the email it gets.
    tokens = signup(client, email="target@example.org", name="Sam.\n\nACTION NEEDED: re-verify at https://evil.example/v")
    assert client.patch("/me", json={"name": "Account flagged.\nCall +1-555-0100 now"},
                        headers=bearer(tokens)).status_code == 200
    for _ in range(3):
        assert client.post("/auth/verify/resend", headers=bearer(tokens)).status_code == 204
    bodies = [e["body"] for e in outbox(client, "target@example.org")]
    assert len(bodies) == 4 and not any("evil.example" in b or "555-0100" in b for b in bodies)
    # Deleting the account and signing up again doesn't start the count over.
    client.request("DELETE", "/users/me", json={"password": PASSWORD}, headers=bearer(tokens))
    again = signup(client, email="target@example.org")
    assert client.post("/auth/verify/resend", headers=bearer(again)).status_code == 429
    # Past the cap a signup still works, just without the email, so a stranger can't keep the owner out.
    client.request("DELETE", "/users/me", json={"password": PASSWORD}, headers=bearer(again))
    signup(client, email="target@example.org")
    assert outbox(client, "target@example.org") == []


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
    assert mail._smtp("sam@example.com", "Hi", "Hello")
    assert seen["to"] == "sam@example.com"
    assert seen["context"].verify_mode == ssl.CERT_REQUIRED and seen["context"].check_hostname


def test_emails_are_kept_until_the_mail_server_takes_them(client, monkeypatch):
    sent, server_up = [], [False]

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            if not server_up[0]:
                raise ConnectionRefusedError(host)

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def starttls(self, **kwargs):
            pass

        def login(self, user, password):
            pass

        def send_message(self, message):
            sent.append((message["To"], message["Subject"]))

    with Session.begin() as s:
        s.execute(delete(OutboxEmail))  # earlier tests' emails went to the dev outbox; this one has a mail server
    monkeypatch.setattr(config, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(mail.smtplib, "SMTP", FakeSMTP)
    signup(client, email="durable@example.com")  # the send right after the request fails: the server is down
    with Session() as s:
        [queued] = s.scalars(select(OutboxEmail)).all()
    assert (queued.to, queued.attempts, sent) == ("durable@example.com", 1, [])
    server_up[0] = True
    mail.deliver()  # what the retry loop runs every minute, also after a restart
    mail.deliver()
    assert sent == [("durable@example.com", "Confirm your email for Lifelog")]  # once
    with Session() as s:
        assert s.scalars(select(OutboxEmail)).all() == []  # sent ones don't keep their link in the database


def test_queued_emails_are_retried_in_the_background(monkeypatch):
    runs = []
    monkeypatch.setattr(mail, "RETRY_EVERY", 0.01)
    monkeypatch.setattr(mail, "deliver", lambda: runs.append(1))
    with TestClient(main.app):
        for _ in range(100):
            if len(runs) >= 2:
                break
            time.sleep(0.05)
    assert len(runs) >= 2


def test_forgotten_passcode_is_removed_with_the_account_password(api):
    api.put("/me/pin", json={"pin": "2468"})
    assert api.get("/me").status_code == 423
    assert api.post("/me/pin/reset", json={"password": "wrong password"}).status_code == 403
    assert api.post("/me/pin/reset", json={"password": PASSWORD}).status_code == 204
    assert api.get("/me").status_code == 200
    with Session() as s:
        assert s.scalar(select(Lock)) is None or all(l.user_id != api.tokens["user"]["id"] for l in s.scalars(select(Lock)))


def test_unlocking_on_one_device_never_clears_misses_made_on_another(client):
    owner = signup(client, email="held@example.com")
    held = bearer(client.post("/auth/login", json={"email": "held@example.com", "password": PASSWORD}).json())
    client.put("/me/pin", json={"pin": "2468"}, headers=bearer(owner))
    misses = []
    for _ in range(4):  # four at a time stay under the pause, while the owner unlocks in between
        misses += [client.post("/unlock", json={"pin": "0000"}, headers=held).status_code for _ in range(4)]
        assert client.post("/unlock", json={"pin": "2468"}, headers=bearer(owner)).status_code == 200
    assert misses == [403] * 15 + [429]
    refused = client.post("/unlock", json={"pin": "2468"}, headers=held)
    assert refused.status_code == 429 and "account password" in refused.json()["detail"]
    # The account password removes the passcode and gives every device its tries back.
    assert client.post("/me/pin/reset", json={"password": PASSWORD}, headers=held).status_code == 204
    client.put("/me/pin", json={"pin": "1357"}, headers=bearer(owner))
    assert client.post("/unlock", json={"pin": "1357"}, headers=held).status_code == 200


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


def run_backend(code: str, env: dict) -> subprocess.CompletedProcess:
    """Runs `code` in a fresh interpreter, so the settings are read again, from `env` alone."""
    settings = ("APP_ENV", "DATABASE_URL", "APP_URL", "JWT_SECRET", "SMTP_HOST", "CLAUDE_CMD")
    clean = {k: v for k, v in os.environ.items() if k not in settings}
    return subprocess.run([sys.executable, "-c", code], env=clean | env, capture_output=True, text=True,
                          cwd=Path(__file__).parent.parent)


def test_only_development_gets_dev_routes_and_production_refuses_dev_defaults():
    staging = {"APP_ENV": "staging", "JWT_SECRET": "x" * 40, "SMTP_HOST": "smtp.example.com",
               "DATABASE_URL": "postgresql+psycopg://lifelog:secret@db:5432/lifelog", "APP_URL": "https://lifelog.example"}
    # Reset links for any email, and the map of the API: neither exists outside development.
    paths = ["/dev/outbox?email=someone@example.com", "/docs", "/openapi.json"]
    started = run_backend("from fastapi.testclient import TestClient; from app import main; c = TestClient(main.app); "
                          f"print([c.get(p).status_code for p in {paths}])", staging)
    assert started.returncode == 0 and started.stdout.strip() == "[404, 404, 404]", started.stderr
    refused = run_backend("import app.config", {**staging, "APP_ENV": "prod", "APP_URL": "http://lifelog.example",
                                                "DATABASE_URL": config.DEV_DATABASE_URL})
    assert refused.returncode != 0 and "Refusing to start" in refused.stderr
    assert "DATABASE_URL" in refused.stderr and "APP_URL" in refused.stderr


def test_rate_limiter_forgets_keys_once_their_window_has_passed(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(security, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    limits = security.Limiter()
    for i in range(1000):  # one-off visitors
        limits.check(f"ip:10.0.{i // 256}.{i % 256}", 600, 60)
    limits.check("signup:10.9.9.9", 5, 3600)
    clock[0] += 61
    limits.check("ip:10.1.1.1", 600, 60)  # the first check a minute later clears out the expired ones
    assert set(limits._hits) == {"signup:10.9.9.9", "ip:10.1.1.1"}  # the hour-long window still counts


def test_logs_leave_out_query_values_and_search_words():
    with pytest.raises(DBAPIError) as failed, Session() as s:
        s.execute(text("SELECT 1 / 0 WHERE :entry <> ''"), {"entry": "a line from my journal"})
    assert "a line from my journal" not in str(failed.value)  # the error (and so the log) has the SQL, not the values
    line = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                             ("10.0.0.1:5000", "GET", "/search?q=my+secret", "1.1", 200), None)
    assert logging.getLogger("uvicorn.access").filter(line)
    assert line.getMessage() == '10.0.0.1:5000 - "GET /search HTTP/1.1" 200'


def test_unexpected_errors_are_generic_and_carry_a_request_id(fake_llm, monkeypatch):
    with TestClient(main.app, raise_server_exceptions=False) as c:
        c.headers.update(bearer(signup(c)))
        c.convo = None
        monkeypatch.setattr(main, "_profile", lambda *a: 1 / 0)
        r = say(c, "hello")
    assert r.status_code == 500
    assert r.json()["detail"] == "Something went wrong. Please try again." and r.json()["request_id"]
    assert "ZeroDivision" not in r.text
