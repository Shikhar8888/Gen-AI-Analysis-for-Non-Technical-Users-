"""Regression coverage for verified sign-in, using a temporary DB and test outbox."""
import time

import bcrypt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth import verification
from auth.jwt_handler import create_access_token, create_refresh_token
from auth.router import router
from database.models import EmailChallenge, User
from database.session import Base, get_db

ACCOUNT = {"username": "Alex Reed", "email": "alex@example.com", "password": "my long passphrase"}


@pytest.fixture
def setup(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    outbox = {}
    monkeypatch.setattr(verification, "send_code", lambda email, code: outbox.update({email: code}))
    app = FastAPI()
    app.include_router(router)

    def test_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    with TestClient(app) as client:
        yield client, sessions, outbox
    engine.dispose()


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_verified_registration_and_login(setup):
    client, sessions, mail = setup
    response = client.post("/register", json=ACCOUNT)
    assert response.status_code == 202
    challenge = response.json()
    assert set(challenge) == {"challenge_id", "email"}
    with sessions() as db:
        assert db.query(User).count() == 0
    assert client.get("/me").status_code == 401
    credentials = {"username": ACCOUNT["username"], "password": ACCOUNT["password"]}
    assert client.post("/login", json=credentials).status_code == 401
    assert client.post("/register", json=ACCOUNT).status_code == 429

    proof = {"challenge_id": challenge["challenge_id"], "code": mail[ACCOUNT["email"]]}
    tokens = client.post("/verify", json=proof).json()
    assert client.get("/me", headers=bearer(tokens["access_token"])).json()["username"] == ACCOUNT["username"]
    assert client.post("/verify", json=proof).status_code == 400
    assert client.get("/me", headers=bearer(tokens["refresh_token"])).status_code == 401
    assert client.post("/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 200
    assert client.post("/refresh", json={"refresh_token": tokens["access_token"]}).status_code == 401
    assert client.post("/register", json=ACCOUNT).status_code == 409

    for identifier in [ACCOUNT["username"], ACCOUNT["email"].upper()]:
        credentials["username"] = identifier
        assert "access_token" in client.post("/login", json=credentials).json()
        assert client.post("/login", json={**credentials, "password": "wrong"}).status_code == 401


def test_expiry_attempt_limit_and_resend(setup):
    client, sessions, mail = setup
    first = client.post("/register", json=ACCOUNT).json()["challenge_id"]
    code = mail[ACCOUNT["email"]]
    wrong = "00000001" if code == "00000000" else "00000000"
    for _ in range(verification.MAX_ATTEMPTS):
        assert client.post("/verify", json={"challenge_id": first, "code": wrong}).status_code == 400
    assert client.post("/verify", json={"challenge_id": first, "code": code}).status_code == 400
    with sessions.begin() as db:
        db.query(EmailChallenge).update({"issued_at": int(time.time()) - 61})
    second = client.post("/register", json=ACCOUNT).json()["challenge_id"]
    assert first != second
    assert client.post("/verify", json={"challenge_id": first, "code": code}).status_code == 400
    with sessions.begin() as db:
        db.query(EmailChallenge).update({"issued_at": int(time.time()) - 601})
    assert client.post("/verify", json={"challenge_id": second, "code": mail[ACCOUNT["email"]]}).status_code == 400


def test_legacy_account_requires_existing_password_and_mailbox(setup):
    client, sessions, mail = setup
    with sessions.begin() as db:
        user = User(username="Legacy", email="Legacy@example.com",
                    hashed_password=bcrypt.hashpw(b"oldpass", bcrypt.gensalt()).decode())
        db.add(user)
        db.flush()
        user_id = user.id
    claims = {"sub": "Legacy"}
    old_access = create_access_token(claims)
    old_refresh = create_refresh_token(claims)
    assert client.get("/me", headers=bearer(old_access)).status_code == 401
    assert client.post("/refresh", json={"refresh_token": old_refresh}).status_code == 401
    assert client.post("/login", json={"username": "Legacy", "password": "gibberish"}).status_code == 401
    assert not mail
    challenge = client.post("/login", json={"username": "Legacy", "password": "oldpass"}).json()
    assert "access_token" not in challenge
    tokens = client.post("/verify", json={"challenge_id": challenge["challenge_id"],
                                          "code": mail["legacy@example.com"]}).json()
    assert client.get("/me", headers=bearer(tokens["access_token"])).json()["id"] == user_id
    assert client.get("/me", headers=bearer(old_access)).status_code == 401


def test_invalid_details_and_unavailable_mail(setup, monkeypatch):
    client, sessions, _ = setup
    for changes in [{"email": "gibberish"}, {"username": "!"}, {"password": "short"}]:
        assert client.post("/register", json={**ACCOUNT, **changes}).status_code == 422

    def offline(email, code):
        raise OSError("test mail relay unavailable")

    monkeypatch.setattr(verification, "send_code", offline)
    assert client.post("/register", json=ACCOUNT).status_code == 503
    with sessions() as db:
        assert db.query(User).count() == db.query(EmailChallenge).count() == 0
