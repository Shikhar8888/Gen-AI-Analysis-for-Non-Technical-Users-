"""Password authentication and mailbox verification."""
import re

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth.jwt_handler import create_access_token, create_refresh_token, decode_refresh_token, get_current_user
from auth.verification import consume_challenge, start_challenge
from database.models import User, VerifiedMailbox
from database.session import get_db

router = APIRouter()


class RegisterRequest(BaseModel):
    username: str
    email: EmailStr = Field(max_length=100)
    password: str = Field(min_length=12, max_length=72)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value):
        value = value.strip()
        if not re.fullmatch(r"[a-zA-Z0-9_ ]{3,30}", value):
            raise ValueError("Use 3–30 letters, numbers, spaces or underscores for your username.")
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value):
        if not value.strip() or len(value.encode()) > 72:
            raise ValueError("Choose a password with visible characters and at most 72 UTF-8 bytes.")
        return value


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=4096)


class VerificationRequest(BaseModel):
    challenge_id: str = Field(min_length=1, max_length=64)
    code: str = Field(pattern=r"^[0-9]{8}$")


class ChallengeResponse(BaseModel):
    challenge_id: str
    email: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class UserResponse(BaseModel):
    id: int
    username: str
    email: str


def issue_tokens(user: User) -> TokenResponse:
    claims = {"sub": user.username, "mailbox_verified": True}
    return TokenResponse(access_token=create_access_token(claims), refresh_token=create_refresh_token(claims))


def email_matches(db: Session, email: str):
    return db.query(User).filter(func.lower(User.email) == email.lower())


@router.post("/register", response_model=ChallengeResponse, status_code=202)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    email = str(req.email).lower()
    if db.query(User).filter_by(username=req.username).first() or email_matches(db, email).first():
        raise HTTPException(409, "That username or email is already registered. Try signing in.")
    hashed = bcrypt.hashpw(req.password.encode(), bcrypt.gensalt()).decode()
    return start_challenge(db, email, req.username, hashed_password=hashed)


@router.post("/login", response_model=TokenResponse | ChallengeResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    identifier = req.username.strip()
    if "@" in identifier:
        # Legacy addresses can differ only in case. Use the username in that case.
        matches = email_matches(db, identifier).limit(2).all()
        user = matches[0] if len(matches) == 1 else None
    else:
        user = db.query(User).filter_by(username=identifier).first()
    password = req.password.encode()
    if not user or len(password) > 72 or not bcrypt.checkpw(password, user.hashed_password.encode()):
        raise HTTPException(401, "The email, username or password is incorrect.")
    if db.get(VerifiedMailbox, user.id) is None:
        return start_challenge(db, user.email.lower(), user.username, user_id=user.id)
    return issue_tokens(user)


@router.post("/verify", response_model=TokenResponse)
def verify(req: VerificationRequest, db: Session = Depends(get_db)):
    pending = consume_challenge(db, req.challenge_id, req.code)
    if pending.user_id is None:
        user = User(username=pending.username, email=pending.email, hashed_password=pending.hashed_password)
        db.add(user)
    else:
        user = db.get(User, pending.user_id)
        if user is None or user.email.lower() != pending.email:
            raise HTTPException(409, "Your account details changed. Please sign in again.")
    try:
        db.flush()
        db.add(VerifiedMailbox(user_id=user.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That account already exists. Please sign in.")
    return issue_tokens(user)


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(req: RefreshRequest, db: Session = Depends(get_db)):
    username = decode_refresh_token(req.refresh_token)
    user = db.query(User).filter_by(username=username).first() if username else None
    if user is None or db.get(VerifiedMailbox, user.id) is None:
        raise HTTPException(401, "Your session expired. Please sign in again.")
    return issue_tokens(user)


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
