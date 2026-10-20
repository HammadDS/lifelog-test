"""Outgoing email. SMTP when configured; otherwise written to the outbox table so dev links still work."""

import logging
import smtplib
import ssl
from email.message import EmailMessage

from app import config
from app.db import OutboxEmail, Session

log = logging.getLogger("uvicorn.error")


def send(to: str, subject: str, body: str) -> None:
    """Called from background tasks, so a slow or failing mail server never blocks a request."""
    if not config.SMTP_HOST:
        with Session.begin() as s:
            s.add(OutboxEmail(to=to, subject=subject, body=body))
        log.info("email to outbox: %s", subject)  # never log the body: it carries single-use links
        return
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


def verify_email(to: str, name: str, token: str) -> None:
    send(to, "Confirm your email for Lifelog",
         f"Hi {name or 'there'},\n\nConfirm your email so you can always get back into your journal:\n"
         f"{config.APP_URL}/verify?token={token}\n\nThe link works for 2 days. If you didn't sign up, ignore this.\n")


def reset_password(to: str, token: str) -> None:
    send(to, "Reset your Lifelog password",
         f"Someone asked to reset the password for this email.\n\nChoose a new one here (works for 30 minutes, once):\n"
         f"{config.APP_URL}/reset?token={token}\n\nIf it wasn't you, ignore this; your password stays the same.\n")


def password_changed(to: str) -> None:
    send(to, "Your Lifelog password was changed",
         "Your password was just changed and other devices were signed out.\n\n"
         f"If this wasn't you, reset it now: {config.APP_URL}/forgot\n")
