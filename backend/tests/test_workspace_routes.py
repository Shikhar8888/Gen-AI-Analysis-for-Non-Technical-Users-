"""Run real FastAPI routes with local users, deterministic data and no external calls."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from api import datasets, queries
from auth.jwt_handler import get_current_user
from database.models import User
from database.session import Base, get_db
from main import app

SALES = b"Month,Sales,City\n2025-04-01,80,West\n2025-01-01,20,East\n2025-02-01,,West\n2025-03-01,30,East\n2025-03-01,30,East\n"


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine)
    monkeypatch.setattr(datasets.settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.delenv("S3_BUCKET", raising=False)
    monkeypatch.setattr(queries.llm_engine, "is_stub", True)
    with factory() as db:
        db.add_all(User(id=i, username=f"member{i}", email=f"member{i}@gmail.com", hashed_password="none")
                   for i in (1, 2))
        db.commit()
    def session():
        with factory() as db:
            yield db
    who = [1]
    monkeypatch.setitem(app.dependency_overrides, get_db, session)
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: User(id=who[0]))
    client = TestClient(app, base_url="http://testserver/api/")
    def upload(content):
        response = client.post("datasets/upload", files={"file": ("sales.csv", content)})
        assert response.is_success, response.text
        return response.json()["dataset_id"]
    yield client, who, upload
    client.close()
    engine.dispose()


def test_forecast_route(workspace):
    c, who, upload = workspace
    req = dict(dataset_id=upload(SALES), x_column="Month", y_column="Sales", periods=2, aggregation="sum")
    response = c.post("queries/forecast", json=req).json()
    assert response["success"]
    assert [row["y"] for row in response["historical"]] == [20, 60, 80]
    assert [(r["x"],r["y"]) for r in response["forecast"]] == [("2025-05-01",100),("2025-06-01",120)]
    assert response["excluded"] == 1 and response["combined"] == 1
    assert response["r_squared"] == pytest.approx(1)
    avg = c.post("queries/forecast", json=dict(req, method="moving_average")).json()
    assert [r["y"] for r in avg["forecast"]] == pytest.approx([160/3, (60+80+160/3)/3])
    assert avg["confidence"] is None
    for changes in [dict(periods=0), dict(periods=999), dict(method="bogus")]:
        assert c.post("queries/forecast", json=dict(req, **changes)).status_code == 422
    who[0] = 2
    assert c.post("queries/forecast", json=req).status_code == 404


@pytest.mark.parametrize("values,trend,expected",[
    ([-10,-10,-10], "stable",-10), ([-10,-15,-20], "falling",-25),
    ([-2,-1,0],"rising",1), ([.001,.002,.003],"rising",.004)])
def test_file_order(workspace,values,trend,expected):
    c, _, upload = workspace
    key = upload(("Sales,Name\n"+"".join(f"{v},A\n" for v in values)).encode())
    r = c.post("queries/forecast", json=dict(dataset_id=key,x_column="",y_column="Sales")).json()
    assert r["trend"] == trend and r["forecast"][0]["y"] == pytest.approx(expected)


def test_scenario_preserves_source_and_nulls(workspace):
    c, who, upload = workspace
    key = upload(SALES)
    step = dict(column="Sales", operation="increase_pct", value=25)
    req = dict(dataset_id=key, mutations=[step, dict(step,operation="multiply",value=2)],
               forecast_x="Month",forecast_y="Sales",aggregation="sum")
    r = c.post("scenario/what-if", json=req).json()
    assert r["original"]["metrics"]["Sales"]["total"] == 160
    assert r["mutated"]["metrics"]["Sales"] == dict(mean=100,count=4,total=400)
    assert r["mutated"]["forecast"]["forecast"][0]["y"] == 250
    assert r["mutated"]["preview"][2]["Sales"] is None
    zero = c.post("scenario/what-if", json=dict(req,mutations=[dict(step,operation="set_value",value=0)])).json()
    assert zero["original"]["metrics"]["Sales"]["total"] == 160
    assert zero["mutated"]["metrics"]["Sales"] == dict(mean=0,count=4,total=0)
    for bad in [[],[dict(step,column="City")],[dict(step,operation="fake")],[dict(step,value=-5)]]:
        assert c.post("scenario/what-if", json=dict(req, mutations=bad)).status_code in (400,422)
    who[0]=2
    assert c.post("scenario/what-if",json=req).status_code == 404


def test_compare_profile_clean_and_export(workspace):
    c, _, upload = workspace
    before = upload(SALES)
    after = upload(SALES.rsplit(b"2025-03-01,",1)[0]+b"2025-05-01,,North\n")
    report = c.post("compare",json=dict(dataset_id_1=before,dataset_id_2=after)).json()
    assert report["summary"]["rows_added"] == report["summary"]["rows_removed"] == 1
    assert report["sample_added"][0]["Sales"] is None
    assert report["stat_deltas"][0]["after_sum"] == 130
    for route in ("schema","profile","full-profile"):
        assert c.get(f"datasets/{before}/{route}").is_success
    assert c.post("queries/clean",json=dict(dataset_id=before,instruction="remove duplicate rows")).json()["success"]
    assert c.get(f"datasets/{before}/schema").json()["total_rows"] == 4
    export = c.post("datasets/export-excel",json=dict(data=[dict(Sales=130)],columns=["Sales"]))
    assert export.content.startswith(b"PK")


def test_alerts_saved_queries_history(workspace):
    c, who, upload = workspace
    key = upload(SALES)
    alert = dict(dataset_id=key,column_name="Sales",condition="gte",threshold=30)
    assert c.post("alerts",json=dict(alert,column_name="City")).status_code==400
    ident = c.post("alerts",json=alert).json()["id"]
    assert c.post("alerts/check/"+key).json()["triggered"][0]["count"]==3
    notices = c.get("alerts/notifications").json()
    assert notices["unread_count"]==1
    assert c.post("alerts/notifications/read-all").is_success
    assert c.get("alerts/notifications").json()["unread_count"]==0
    assert c.delete(f"alerts/{ident}").is_success
    question="Total sales"
    assert c.post("saved-queries",json=dict(name="Review",dataset_id=key,natural_query=question)).is_success
    saved=c.get("saved-queries").json()[0]
    assert saved["natural_query"] == question
    assert c.delete("saved-queries/"+str(saved["id"])).is_success
    assert c.post("queries/ask",json=dict(dataset_id=key,query=question)).is_success
    assert c.get("queries/history").json()
    who[0]=2
    assert c.post("chat",json=dict(dataset_id=key,message=question,session_id="test")).status_code == 404
    assert c.get("queries/history").json()==[]
