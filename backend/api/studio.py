"""Personal dashboard sync, demo data, private team copies and revocable public reports."""
import json
import secrets
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth.jwt_handler import get_current_user
from database.session import get_db
from database.models import Workspace, Publication, User, Delivery
from api.datasets import _verify_dataset_access
from services.data_validator import load_dataframe
from services.overview import Options, overview, sample, TEMPLATES

router = APIRouter()


@router.get("/templates")
def templates():
    return [dict(name=t[0], dimension=t[1], metric=t[2]) for t in TEMPLATES]


@router.get("/samples/{index}")
def download(index: int):
    return Response(sample(index).to_csv(index=False), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="aether-{index}.csv"'})


@router.post("/samples/{index}")
def example(index: int, options: Options):
    return overview(sample(index), options)


@router.post("/overview/{key}")
def inspect(key: str, options: Options, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    source = _verify_dataset_access(key, user.id, db)
    return overview(load_dataframe(source["filepath"]), options)


class Board(BaseModel):
    revision: int = Field(ge=0)
    panels: list[dict] = Field(max_length=60)
    layouts: dict


def encode(data, limit):
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    if len(raw.encode()) > limit:
        raise HTTPException(413, "Report too large. Remove a panel or use a smaller aggregate.")
    return raw


@router.get("/board")
def read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(Workspace, user.id)
    if not row:
        return {"revision": 0, "panels": [], "layouts": {}}
    return dict(revision=row.revision, **json.loads(row.payload))


@router.put("/board")
def save(board: Board, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    payload = encode(board.model_dump(exclude={"revision"}), 2_000_000)
    conflict = HTTPException(409, "Edited on another device. Reload before saving.")
    if not board.revision:
        db.add(Workspace(user_id=user.id, revision=1, payload=payload))
    elif not db.query(Workspace).filter_by(user_id=user.id, revision=board.revision).update(
            dict(revision=board.revision + 1, payload=payload)):
        raise conflict
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict
    return {"revision": board.revision + 1}


class Point(BaseModel):
    group: str = Field(max_length=250)
    value: float | None


class Chart(BaseModel):
    title: str = Field(max_length=200)
    kind: str = Field(pattern="^(bar|line|pie)$")
    points: list[Point] = Field(min_length=1, max_length=120)


class Share(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    charts: list[Chart] = Field(min_length=1, max_length=10)
    viewer: str = Field(default="", max_length=50)


@router.post("/shares")
def publish(req: Share, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    viewer = db.query(User).filter_by(username=req.viewer).first() if req.viewer else None
    if req.viewer and (not viewer or viewer.id == user.id):
        raise HTTPException(422, "Specify another registered username.")
    now = datetime.utcnow()
    db.query(Publication).filter(Publication.user_id == user.id, Publication.expires <= now).delete()
    if db.query(Publication).filter_by(user_id=user.id).count() >= 20:
        raise HTTPException(409, "Revoke a snapshot before sharing another.")
    token = secrets.token_urlsafe(32)
    db.add(Publication(user_id=user.id, token=token, title=req.title,
                       viewer=viewer.id if viewer else None, expires=now + timedelta(days=7),
                       payload=encode([c.model_dump() for c in req.charts], 100_000)))
    db.commit()
    return {"token": token}


@router.get("/shares")
def list_shares(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    active = db.query(Publication).filter(Publication.expires > datetime.utcnow())
    return dict(sent=[dict(token=r.token, title=r.title, private=bool(r.viewer), expires=r.expires)
                      for r in active.filter_by(user_id=user.id)],
                received=[dict(title=r.title, charts=json.loads(r.payload), sender=db.get(User, r.user_id).username)
                          for r in active.filter_by(viewer=user.id)])


@router.delete("/shares/{token}")
def revoke(token: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Publication).filter_by(token=token, user_id=user.id).delete()
    db.commit()
    return {"ok": True}


@router.get("/public/{token}")
def public(token: str, response: Response, db: Session = Depends(get_db)):
    row = db.query(Publication).filter_by(token=token, viewer=None).filter(Publication.expires > datetime.utcnow()).first()
    if not row:
        raise HTTPException(404, "This snapshot is private, expired or revoked.")
    response.headers["Cache-Control"] = "no-store"
    return dict(title=row.title, charts=json.loads(row.payload), expires=row.expires)


@router.get("/inbox")
def inbox(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [dict(id=r.schedule_id, message=r.message, updated=r.updated)
            for r in db.query(Delivery).filter_by(user_id=user.id)]
