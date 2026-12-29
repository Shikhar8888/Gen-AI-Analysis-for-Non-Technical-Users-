"""Consume due in-app report schedules in small batches, including after a cold start."""
import logging
import time
from threading import Event
from datetime import datetime, timedelta
from database.session import SessionLocal
from database.models import ScheduledReport, Delivery, User
from api.queries import ask_query, QueryRequest

schedule_changed = Event()


def run_due():
    now = datetime.utcnow()
    next_scan = now + timedelta(hours=1)
    with SessionLocal() as db:
        candidates = db.query(ScheduledReport).filter_by(is_active=True, email=None).all()
        due = []
        for item in candidates:
            days = {"daily": 1, "weekly": 7, "monthly": 30}[item.frequency]
            deadline = item.last_run + timedelta(days=days) if item.last_run else now
            if deadline <= now:
                due.append((item.id, item.last_run))
            else:
                next_scan = min(next_scan, deadline)
    for key, previous in due[:5]:
        with SessionLocal() as db:
            if not db.query(ScheduledReport).filter_by(id=key, last_run=previous, is_active=True).update({"last_run": now}):
                db.rollback()
                continue
            db.commit()
            report = db.get(ScheduledReport, key)
            if not report:
                continue
            owner = report.user_id
            try:
                answer = ask_query(QueryRequest(dataset_id=report.dataset_id, query=report.query), db.get(User, owner), db)
                message = answer.get("narration") or answer.get("explanation") or "Review this question in Query."
            except Exception:
                db.rollback()
                message = "Could not refresh. Check the file and rerun your question."
            if db.query(ScheduledReport).filter_by(id=key, user_id=owner).first():
                db.merge(Delivery(schedule_id=key, user_id=owner, updated=now, message=message))
                db.commit()
    if len(due) > 5:
        return 60
    return max(1, (next_scan - datetime.utcnow()).total_seconds())


def loop(stop, *, adaptive=False):
    # Only a single embedded process can rely on the local notification.
    next_check = 0
    while not stop.wait(60):
        if adaptive and time.monotonic() < next_check and not schedule_changed.is_set():
            continue
        schedule_changed.clear()
        try:
            delay = run_due()
            next_check = time.monotonic() + delay
        except Exception:
            next_check = 0
            logging.getLogger(__name__).exception("Schedule processing failed")


if __name__ == "__main__":
    loop(Event())
