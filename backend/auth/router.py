"""Password authentication for Aether accounts."""
import re

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth.jwt_handler import create_access_token, create_refresh_token, decode_refresh_token, get_current_user
from database.models import User
from database.session import get_db

router = APIRouter()


class RegisterRequest(BaseModel):
    username: str
    email: str = Field(max_length=100)
    password: str = Field(min_length=12, max_length=72)

    @field_validator("email")
    @classmethod
    def validate_gmail(cls, value):
        address = value.strip().lower()
        local, _, domain = address.partition("@")
        if (domain != "gmail.com" or not 6 <= len(local) <= 30
                or not re.fullmatch(r"[a-z0-9]+(?:\.[a-z0-9]+)*", local, re.ASCII)):
            raise ValueError("Use a Gmail address with 6–30 letters, numbers or single periods before @gmail.com.")
        return address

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
    claims = {"sub": user.username}
    return TokenResponse(access_token=create_access_token(claims), refresh_token=create_refresh_token(claims))


def email_matches(db: Session, email: str):
    return db.query(User).filter(func.lower(User.email) == email.lower())


@router.post("/register", response_model=TokenResponse, status_code=201)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    email = str(req.email).lower()
    if db.query(User).filter_by(username=req.username).first() or email_matches(db, email).first():
        raise HTTPException(409, "That username or email is already registered. Try signing in.")
    hashed = bcrypt.hashpw(req.password.encode(), bcrypt.gensalt()).decode()
    user = User(email=email, username=req.username, hashed_password=hashed)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That username or email is already registered. Try signing in.")
    return issue_tokens(user)


@router.post("/login", response_model=TokenResponse)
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
    return issue_tokens(user)


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(req: RefreshRequest, db: Session = Depends(get_db)):
    username = decode_refresh_token(req.refresh_token)
    user = db.query(User).filter_by(username=username).first() if username else None
    if user is None:
        raise HTTPException(401, "Your session expired. Please sign in again.")
    return issue_tokens(user)


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
