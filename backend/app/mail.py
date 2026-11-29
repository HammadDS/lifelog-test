"""Outgoing email. Each one is written to the outbox table first, then sent over SMTP and deleted; a failed send stays
queued for the next run. Without SMTP (local dev) the outbox table is the inbox, so dev links still work."""

import logging
import smtplib
import ssl
from email.message import EmailMessage

from sqlalchemy import select

from app import config
from app.db import OutboxEmail, Session

log = logging.getLogger("uvicorn.error")

MAX_ATTEMPTS = 12
RETRY_EVERY = 60  # seconds between delivery runs (main.lifespan); a request's own email goes out right after it


def send(s, to: str, subject: str, body: str) -> None:
    """Queues an email in the caller's transaction, so it exists exactly when the change that called for it does."""
    s.add(OutboxEmail(to=to, subject=subject, body=body))
    if not config.SMTP_HOST:
        log.info("email to outbox: %s", subject)  # never log the body: it carries single-use links


def deliver() -> None:
    """Sends queued emails, least-tried first, so one bad address can't hold up the rest. Stops at the first failure
    (the server is probably down) and leaves the rest for the next run. SKIP LOCKED keeps two runs, or two backend
    processes, from sending the same email."""
    if not config.SMTP_HOST:
        return
    while True:
        with Session.begin() as s:
            row = s.scalar(select(OutboxEmail).where(OutboxEmail.attempts < MAX_ATTEMPTS)
                           .order_by(OutboxEmail.attempts, OutboxEmail.id).limit(1).with_for_update(skip_locked=True))
            if row is None:
                return
            row.attempts += 1
            if not _smtp(row.to, row.subject, row.body):
                if row.attempts == MAX_ATTEMPTS:
                    log.error("email given up after %d attempts: %s (outbox id %d)", row.attempts, row.subject, row.id)
                return
            s.delete(row)  # sent: its single-use link doesn't stay in the database


def _smtp(to: str, subject: str, body: str) -> bool:
    """True once the mail server has taken it."""
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = config.EMAIL_FROM, to, subject
    message.set_content(body)
    try:
        with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())  # without a context, the certificate goes unchecked
            if config.SMTP_USER:
                smtp.login(config.SMTP_USER, config.SMTP_PASSWORD)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        log.exception("email failed: %s", subject)
        return False
    return True


def verify_email(s, to: str, token: str) -> None:
    """Goes to an address nobody has proved is theirs yet, so nothing the signer-up wrote (their name) goes in it."""
    send(s, to, "Confirm your email for Lifelog",
         "Hi there,\n\nConfirm your email so you can always get back into your journal:\n"
         f"{config.APP_URL}/verify?token={token}\n\nThe link works for 2 days. If you didn't sign up, ignore this.\n")


def reset_password(s, to: str, token: str) -> None:
    send(s, to, "Reset your Lifelog password",
         f"Someone asked to reset the password for this email.\n\nChoose a new one here (works for 30 minutes, once):\n"
         f"{config.APP_URL}/reset?token={token}\n\nIf it wasn't you, ignore this; your password stays the same.\n")


def password_changed(s, to: str) -> None:
    send(s, to, "Your Lifelog password was changed",
         "Your password was just changed and other devices were signed out.\n\n"
         f"If this wasn't you, reset it now: {config.APP_URL}/forgot\n")
