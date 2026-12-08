"""Single-use email challenges shared by registration and first-time verification."""

import hashlib
import hmac
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage

from fastapi import HTTPException
from sqlalchemy import delete, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.config import settings
from database.models import EmailChallenge

LIFETIME_SECONDS = 600
RESEND_SECONDS = 60
MAX_ATTEMPTS = 5


def send_code(email: str, code: str):
    sender = settings.SMTP_FROM_EMAIL or settings.SMTP_USER
    if not settings.SMTP_HOST or not sender:
        raise OSError("Verification mail is not configured")

    message = EmailMessage()
    message["Subject"] = "Your Aether email verification code"
    message["From"] = sender
    message["To"] = email
    message.set_content(
        f"Enter {code} in Aether to verify your email. This code expires in 10 minutes.\n"
        "If you did not request this code, you can ignore this email."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
        if settings.SMTP_USE_TLS:
            server.starttls(context=ssl.create_default_context())
        if settings.SMTP_USER:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(message)


def digest(challenge_id: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{challenge_id}:{code}".encode(), hashlib.sha256).hexdigest()


def start_challenge(db: Session, email: str, username: str, *, hashed_password=None, user_id=None):
    now = int(time.time())
    db.execute(delete(EmailChallenge).where(EmailChallenge.issued_at <= now - LIFETIME_SECONDS))
    db.execute(delete(EmailChallenge).where(
        EmailChallenge.email == email, EmailChallenge.issued_at <= now - RESEND_SECONDS
    ))
    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(100_000_000):08d}"
    db.add(EmailChallenge(
        email=email, challenge_id=challenge_id, code_digest=digest(challenge_id, code),
        username=username, hashed_password=hashed_password, user_id=user_id, issued_at=now,
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(429, "Please wait a minute before requesting another code.")

    try:
        send_code(email, code)
    except (OSError, smtplib.SMTPException, ValueError, UnicodeError):
        db.execute(delete(EmailChallenge).where(EmailChallenge.challenge_id == challenge_id))
        db.commit()
        raise HTTPException(503, "We could not send your code. Please try again later.")
    return {"challenge_id": challenge_id, "email": email}


def consume_challenge(db: Session, challenge_id: str, code: str) -> EmailChallenge:
    # Reserve an attempt atomically. The caller creates/verifies the user and
    # consumes this row in the same transaction, including on SQLite.
    result = db.execute(update(EmailChallenge).where(
        EmailChallenge.challenge_id == challenge_id,
        EmailChallenge.issued_at > int(time.time()) - LIFETIME_SECONDS,
        EmailChallenge.attempts < MAX_ATTEMPTS,
    ).values(attempts=EmailChallenge.attempts + 1))
    invalid = HTTPException(400, "This code is incorrect or expired. Check your email or request a new code.")
    if result.rowcount != 1:
        db.rollback()
        raise invalid
    challenge = db.query(EmailChallenge).filter_by(challenge_id=challenge_id).one()
    if not hmac.compare_digest(challenge.code_digest, digest(challenge_id, code)):
        db.commit()
        raise invalid
    db.delete(challenge)
    return challenge
