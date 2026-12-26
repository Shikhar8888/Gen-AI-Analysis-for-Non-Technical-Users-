"""Opt-in identity and subscriptions. No credentials or paid plans are on by default."""
import os
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from auth.jwt_handler import get_current_user
from auth.router import email_matches, issue_tokens
from database.models import Identity, User, Membership
from database.session import get_db

router = APIRouter()


def prices():
    return {tier: os.getenv("STRIPE_" + tier.upper() + "_PRICE") for tier in ("pro", "business")}


def enabled():
    return bool(all(prices().values()) and os.getenv("STRIPE_SECRET_KEY") and
                os.getenv("STRIPE_WEBHOOK_SECRET") and os.getenv("APP_URL", "").startswith("https://"))


@router.get("/options")
def options():
    return {"google": os.getenv("GOOGLE_CLIENT_ID"), "billing": enabled()}


class Credential(BaseModel):
    credential: str = Field(max_length=8192)


@router.post("/google")
def login(body: Credential, db: Session = Depends(get_db)):
    from google.oauth2.id_token import verify_oauth2_token
    from google.auth.transport.requests import Request as GoogleRequest
    audience = os.getenv("GOOGLE_CLIENT_ID")
    if not audience:
        raise HTTPException(404)
    try:
        claims = verify_oauth2_token(body.credential, GoogleRequest(), audience)
    except Exception:
        raise HTTPException(401, "Google could not confirm this identity.") from None
    email = claims.get("email", "").lower()
    if not claims.get("email_verified") or not email.endswith("@gmail.com"):
        raise HTTPException(403, "Choose a verified Gmail account.")
    identity = db.get(Identity, claims["sub"])
    if identity:
        return issue_tokens(db.get(User, identity.user_id))
    if email_matches(db, email).first():
        raise HTTPException(409, "This address has a password account. Sign in with your password.")
    import bcrypt
    user = User(username="member_" + secrets.token_hex(6), email=email,
                hashed_password=bcrypt.hashpw(secrets.token_bytes(32), bcrypt.gensalt()).decode())
    try:
        db.add(user)
        db.flush()
        db.add(Identity(subject=claims["sub"], user_id=user.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Please try signing in again.")
    return issue_tokens(user)


def gateway():
    if not enabled():
        raise HTTPException(404)
    import stripe
    stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
    return stripe


@router.get("/membership")
def membership(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.get(Membership, user.id)
    return {"tier": item.tier if item else "free", "billing": enabled(), "customer": bool(item)}


@router.post("/checkout/{tier}")
def checkout(tier: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stripe = gateway()
    landing = os.environ["APP_URL"].rstrip("/") + "/workspace"
    member = db.get(Membership, user.id)
    if tier == "portal" and member:
        return {"url": stripe.billing_portal.Session.create(customer=member.customer, return_url=landing).url}
    if tier not in prices() or member and member.tier != "free":
        raise HTTPException(409, "Manage an existing subscription in your billing portal.")
    if not member:
        customer = stripe.Customer.create(metadata={"user": str(user.id)}, idempotency_key=f"aether-customer-{user.id}")
        member = Membership(user_id=user.id, customer=customer.id)
        db.add(member)
        db.commit()
    session = stripe.checkout.Session.create(mode="subscription", customer=member.customer,
        line_items=[dict(price=prices()[tier], quantity=1)], success_url=landing, cancel_url=landing)
    return {"url": session.url}


@router.post("/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    stripe = gateway()
    try:
        event = stripe.Webhook.construct_event(await request.body(), request.headers.get("stripe-signature", ""),
                                               os.environ["STRIPE_WEBHOOK_SECRET"])
    except Exception:
        raise HTTPException(400, "Invalid notification.") from None
    if event["type"] in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
        sub = event["data"]["object"]
        member = db.query(Membership).filter_by(customer=sub["customer"]).with_for_update().first()
        if member and event["created"] >= member.changed:
            latest = stripe.Subscription.retrieve(sub["id"])
            price = latest["items"]["data"][0]["price"]["id"]
            member.tier = next((t for t, p in prices().items() if price == p and latest["status"] in ("active", "trialing")), "free")
            member.changed = event["created"]
            db.commit()
    return {"ok": True}
