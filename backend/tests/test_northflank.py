from unittest.mock import Mock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

import main
from services import worker


def test_liveness_does_not_depend_on_neon(monkeypatch):
    engine = Mock()
    engine.connect.side_effect = AssertionError("Unexpected connection")
    monkeypatch.setattr(main, "engine", engine)
    assert TestClient(main.app).get("/livez").json() == {"status": "ok"}


def test_health_reports_deployed_revision(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool,
                           connect_args={"check_same_thread": False})
    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)
    monkeypatch.setenv("NF_DEPLOYMENT_SHA", "abc123")
    assert TestClient(main.app).get("/health").json()["commit"] == "abc123"
    engine.dispose()


def test_idle_worker_skips_database_and_observes_new_schedule(monkeypatch):
    scans = []
    monkeypatch.setattr(worker, "run_due", lambda: scans.append(tick) or 3600)
    monkeypatch.setattr(worker, "schedule_changed", worker.Event())
    stop = Mock()
    tick = 0

    def wait(seconds):
        nonlocal tick
        tick += seconds
        if tick == 180:
            worker.schedule_changed.set()
        return tick > 3780

    stop.wait.side_effect = wait
    monkeypatch.setattr(worker, "time", Mock(monotonic=lambda: tick))
    worker.loop(stop, adaptive=True)
    assert scans == [60, 180, 3780]
