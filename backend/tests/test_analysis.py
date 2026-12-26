import pandas as pd
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from api.queries import CleanRequest, clean_dataset
from database.models import User
from database.session import Base
from llm.llm_engine import llm_engine
from services import context_manager
from services.query_executor import execute_query
from services.query_validator import validate_query
from services.schema_extractor import extract_schema, generate_schema_summary


@pytest.fixture
def sales():
    return pd.DataFrame({"City": ["West", "West", "East", "South"], "Sales (USD)": [9, 3, 4, 7]})


@pytest.mark.parametrize(("question", "expected"), [
    ("How many rows are there?", [{"value": 4}]),
    ("How many unique cities?", [{"value": 3}]),
    ("Bottom 2 cities by total sales (USD)", [{"City": "East", "Sales (USD)": 4}, {"City": "South", "Sales (USD)": 7}]),
    ("Top 1 row by sales (USD)", [{"City": "West", "Sales (USD)": 9}]),
    ("Median sales (USD)", [{"value": 5.5}]),
    ("Total sales (USD)", [{"value": 23}]),
])
def test_fallback_answers(sales, question, expected):
    summary = generate_schema_summary(extract_schema(sales))
    code = llm_engine._stub_generate(question, summary)["code"]
    assert validate_query(code, list(sales.columns))["is_valid"]
    assert execute_query(sales, code)["data"] == expected


def test_series_preview_keeps_total():
    df = pd.DataFrame({"cost": range(650)})
    result = execute_query(df, "df['cost']")
    assert result["row_count"] == 650
    assert len(result["data"]) == 500


def test_cleaning_preserves_rows_and_refuses_unknown_instruction(tmp_path, monkeypatch):
    from api import datasets
    path = tmp_path / "sales.csv"
    pd.DataFrame({"sales": [*range(15), 14]}).to_csv(path, index=False)
    schema = extract_schema(pd.read_csv(path))
    monkeypatch.setattr("api.queries._get_user_dataset", lambda *_: {
        "user_id": 1, "filepath": str(path), "schema": schema, "schema_summary": generate_schema_summary(schema)
    })
    monkeypatch.setattr(llm_engine, "is_stub", True)
    user = User(id=1)
    result = clean_dataset(CleanRequest(dataset_id="test", instruction="remove duplicate rows", persist=False), user, None)
    assert result["success"] and result["after_rows"] == 15
    before = path.read_bytes()
    result = clean_dataset(CleanRequest(dataset_id="test", instruction="custom transformation"), user, None)
    assert not result["success"] and path.read_bytes() == before


def test_context_survives_new_session_without_mixing_scopes():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for n in range(9):
            context_manager.add_to_context("session", str(n), "", "", 1, "first", db)
        context_manager.add_to_context("session", "other dataset", "", "", 1, "second", db)
        context_manager.add_to_context("session", "other account", "", "", 2, "first", db)
    with Session(engine) as db:
        history = context_manager.get_context("session", "first", db, user_id=1)
        assert [turn["query"] for turn in history] == list(map(str, range(3, 9)))
    engine.dispose()
