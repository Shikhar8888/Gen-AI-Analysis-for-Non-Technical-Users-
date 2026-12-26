import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from api import studio, datasets, reports, queries
from auth.jwt_handler import get_current_user
from database.session import Base, get_db
from database.models import User
from services.overview import overview, sample, Options
from services.analysis_plan import AnalysisPlan, run_plan


@pytest.fixture
def app(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread":False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine)
    monkeypatch.setattr(datasets.settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.delenv("S3_BUCKET", raising=False)
    monkeypatch.setattr(queries.llm_engine, "is_stub", True)
    from services import worker
    monkeypatch.setattr(worker, "SessionLocal", factory)
    def session():
        with factory() as conn:
            yield conn
    me = [1]
    with factory() as db:
        for i in (1,2):
            db.add(User(id=i, username=f"member{i}", email=f"member{i}@gmail.com", hashed_password="none"))
        db.commit()
    api=FastAPI()
    api.dependency_overrides[get_db]=session
    api.dependency_overrides[get_current_user]=lambda: User(id=me[0])
    from api import multi_query
    api.include_router(multi_query.router,prefix="/multi")
    for mod in (studio,datasets,reports,queries):
        api.include_router(mod.router)
    with TestClient(api) as client:
        yield client,me
    engine.dispose()


@pytest.mark.parametrize("index", range(9))
def test_samples(index):
    frame=sample(index)
    data=overview(frame,Options())
    assert len(data["cards"])==2
    assert len(data["cards"][1]["data"])==12
    assert data["stats"][1][1]==len(frame)


def test_audit_and_totals():
    frame = pd.DataFrame({"Product":["A","A","B","B"],"Amount":[3,None,9,7]})
    report=overview(frame,Options(value="A"))
    assert [i[1] for i in report["stats"]]==[3,2,1,0]
    plan=AnalysisPlan(operation="mean",columns=["Amount"],filters=[dict(column="Product",comparison="eq",value="A")],explanation="average")
    result=run_plan(frame,plan,include_frame=True)
    assert result["audit"]["matched"]==2
    assert result["audit"]["missing"]["Amount"]==1
    assert result["data"]==[{"Amount":3}]


@pytest.mark.parametrize("session", ["chat_synthetic","session_synthetic"])
def test_new_question_does_not_inherit_chair_filter(app,monkeypatch,session):
    client,_=app
    data=b"Region,Product,Revenue\nEast,Chair,80\nWest,Chair,20\nWest,Lamp,300\n"
    dataset=client.post("/upload",files={"file":("audit.csv",data)}).json()["dataset_id"]
    seen=[]
    def planner(client,model,query,columns,context):
        seen.append(context)
        # Simulate a model carrying the Chair filter forward whenever history is supplied.
        conditions=[dict(column="Product",comparison="eq",value="Chair")] if context else []
        return AnalysisPlan(operation="sum",columns=["Revenue"],group_by=["Region"],filters=conditions,
                            percent_of_total="percentage" in query,explanation=query),"fixture"
    monkeypatch.setattr(queries.llm_engine,"is_stub",False)
    monkeypatch.setattr(queries.llm_engine,"model_name","fixture",raising=False)
    monkeypatch.setattr(queries,"request_plan",planner)
    monkeypatch.delenv("REDIS_URL",raising=False)
    def ask(question):
        return client.post("/ask",json=dict(session_id=session,dataset_id=dataset,query=question)).json()
    first=ask("What is the total Revenue for each Region?")
    second=ask("Now do the same for Product equal to Chair only.")
    third=ask("What percentage of total Revenue does each Region contribute?")
    assert [r["calculation"]["matched"] for r in (first,second,third)]==[3,2,3]
    assert seen[0] is None and first["query"] in seen[1] and seen[2] is None
    assert "West" in third["narration"] and "80.00%" in third["narration"]


def test_restore_schedule_and_ownership(app,tmp_path):
    client,me=app
    upload=client.post("/upload",files={"file":("sales.csv",b"City,Sales\nWest,2\nEast,6\nWest,4\n")})
    key=upload.json()["dataset_id"]
    path=next(tmp_path.glob("*.csv"))
    path.unlink()
    me[0]=2
    assert client.post("/overview/"+key,json={}).status_code==404 and not path.exists()
    me[0]=1
    assert client.post("/overview/"+key,json={}).json()["stats"][0][1]==12 and path.exists()
    assert client.post("/schedule",json={"dataset_id":key,"query":"Total sales"}).is_success
    from services.worker import run_due
    run_due()
    assert len(client.get("/inbox").json())==1
    assert "Could not" not in client.get("/inbox").json()[0]["message"]
    assert client.delete("/"+key).is_success
    assert client.get("/"+key+"/profile").status_code==404


def test_sync_and_snapshot(app):
    c,me=app
    payload={"panels":[{"id":"one"}],"layouts":{},"revision":0}
    assert c.put("/board",json=payload).json()=={"revision":1}
    assert c.put("/board",json=payload).status_code==409
    data={"charts":[dict(title="Sales",kind="bar",points=[dict(group="West",value=4)])],"title":"March"}
    private=c.post("/shares",json=dict(**data,viewer="member2")).json()["token"]
    public=c.post("/shares",json=data).json()["token"]
    me[0]=2
    assert not c.get("/board").json()["panels"]
    assert c.get("/shares").json()["received"][0]["title"]=="March"
    assert c.get("/public/"+private).status_code==404
    c.delete("/shares/"+public)
    assert c.get("/public/"+public).json()["charts"]==data["charts"]
    me[0]=1
    c.delete("/shares/"+public)
    assert c.get("/public/"+public).status_code==404


def test_join_uses_shared_pipeline(app):
    c,_=app
    ids=[c.post("/upload",files={"file":("demo.csv",text)}).json()["dataset_id"]
         for text in (b"City,Sales\nEast,3\nWest,4\n",b"City,Region\nEast,ABC\nWest,DEF\n")]
    response=c.post("/multi/ask",json=dict(dataset_id_1=ids[0],dataset_id_2=ids[1],
                                           join_on="City",query="Total sales")).json()
    assert response["join_info"]["merged_rows"]==2
    assert response["result"]["data"]==[{"value":7}]


def test_special_charts():
    from services.viz_selector import select_visualization as choose
    points=[{"x":i} for i in [1,2,3,4,100]]
    box=choose(points,["x"],5,question="box plot")
    assert box["outside"]==1 and box["stats"]==[1,2,3,4,4]
    rows=[dict(city="A",sales=10,target=12),dict(city="B",sales=11,target=9)]
    assert choose(rows,list(rows[0]),2)["chart_type"]=="bullet"
    cells=[dict(day=d,hour=h,total=d*h) for h in range(12) for d in (1,2)]
    heat=choose(cells,list(cells[0]),24,dimensions=["day","hour"])
    assert heat["extent"]==[0,22]
    assert heat["plot_data"][1]["hour = 11"]==22


def test_single_point_and_summary():
    frame=sample(0)
    assert "87,800" in overview(frame,Options())["notes"][0]
    subset=overview(frame,Options(value="Chair"))
    assert subset["cards"][0]["visualization"]["chart_type"]=="bar"
    assert subset["cards"][0]["data"]==[{"group":"Chair","value":87800}]
