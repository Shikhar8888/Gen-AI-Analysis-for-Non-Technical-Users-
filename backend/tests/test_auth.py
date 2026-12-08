"""Regression coverage for Gmail registration and password sign-in."""

import bcrypt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth.router import router
from database.models import User
from database.session import Base, get_db

ACCOUNT = {"username": "Alex Reed", "email": "Alex.Reed@GMAIL.COM", "password": "my long passphrase"}


@pytest.fixture
def setup(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    app = FastAPI()
    app.include_router(router)

    def test_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    with TestClient(app) as client:
        yield client, sessions
    engine.dispose()


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_signup_and_password_login(setup):
    client, _ = setup
    response = client.post("/register", json=ACCOUNT)
    assert response.status_code == 201
    tokens = response.json()
    assert client.get("/me", headers=bearer(tokens["access_token"])).json()["email"] == ACCOUNT["email"].lower()
    assert client.get("/me", headers=bearer(tokens["refresh_token"])).status_code == 401
    assert client.post("/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 200
    assert client.post("/register", json=ACCOUNT).status_code == 409
    for identifier in [ACCOUNT["username"], ACCOUNT["email"]]:
        assert client.post("/login", json={"username": identifier, "password": ACCOUNT["password"]}).status_code == 200
        assert client.post("/login", json={"username": identifier, "password": "wrong"}).status_code == 401
    assert client.post("/login", json={"username": "unknown", "password": ACCOUNT["password"]}).status_code == 401


@pytest.mark.parametrize("email", [
    "not-an-email", "sample@yahoo.com", "sample@gmail.com.example.org", "short@gmail.com",
    ".sample@gmail.com", "sample.@gmail.com", "sam..ple@gmail.com", "sample_name@gmail.com",
    "a" * 31 + "@gmail.com",
])
def test_invalid_gmail(setup, email):
    client, _ = setup
    assert client.post("/register", json={**ACCOUNT, "email": email}).status_code == 422


def test_legacy_account_keeps_access(setup):
    client, sessions = setup
    with sessions.begin() as db:
        db.add(User(username="Legacy", email="old@example.com",
                    hashed_password=bcrypt.hashpw(b"oldpass", bcrypt.gensalt()).decode()))
    assert client.post("/login", json={"username": "Legacy", "password": "oldpass"}).status_code == 200
