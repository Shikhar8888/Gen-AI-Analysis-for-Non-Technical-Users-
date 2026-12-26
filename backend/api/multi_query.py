"""
============================================================
Multi-Query API — JOIN queries across two datasets
============================================================
Endpoint:
  POST /api/multi-query/ask

Pipeline:
  Load DF1 + DF2 → merge on join_col → run full query
  pipeline (same as /api/queries/ask) on merged result

  Also provides:
  GET /api/multi-query/preview-join  → merged preview (no query)
============================================================
"""

import json
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
from sqlalchemy.orm import Session

import pandas as pd

from auth.jwt_handler import get_current_user
from database.session import get_db
from database.models import User
from services.data_validator import load_dataframe
from services.schema_extractor import extract_schema, generate_schema_summary
from api.queries import analyze_frame, QueryRequest
from api.datasets import _verify_dataset_access


def owned(db, user, *ids):
    return {key: _verify_dataset_access(key, user.id, db) for key in ids}

router = APIRouter()


# ── Request schemas ────────────────────────────────────────

class JoinQueryRequest(BaseModel):
    dataset_id_1: str
    dataset_id_2: str
    join_on:      str               # column name present in BOTH datasets
    join_how:     Optional[str] = "inner"   # inner | left | right | outer
    query:        str = Field(min_length=1,max_length=2500)
    graph_type:   Optional[str]   = "auto"
    session_id:   Optional[str]   = None
    z_threshold:  Optional[float] = 3.0
    iqr_multiplier: Optional[float] = 1.5


class JoinPreviewRequest(BaseModel):
    dataset_id_1: str
    dataset_id_2: str
    join_on:      str
    join_how:     Optional[str] = "inner"


# ── Helpers ────────────────────────────────────────────────

def _verify_dataset(datasets, dataset_id: str, user_id: int) -> dict:
    """Verify a dataset exists and belongs to the user."""
    if dataset_id not in datasets:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    ds = datasets[dataset_id]
    if ds.get("user_id") != user_id:
        raise HTTPException(status_code=403, detail=f"Not authorised to access dataset '{dataset_id}'")
    return ds


def _load_and_merge(datasets, id1: str, id2: str, join_on: str, how: str, user_id: int) -> pd.DataFrame:
    """Load two datasets (with ownership check) and merge them on the specified column."""
    ds1 = _verify_dataset(datasets, id1, user_id)
    ds2 = _verify_dataset(datasets, id2, user_id)

    df1 = load_dataframe(ds1["filepath"])
    df2 = load_dataframe(ds2["filepath"])

    if join_on not in df1.columns:
        raise HTTPException(
            status_code=400,
            detail=f"Column '{join_on}' not found in dataset '{id1}'. "
                   f"Available: {', '.join(df1.columns.tolist())}",
        )
    if join_on not in df2.columns:
        raise HTTPException(
            status_code=400,
            detail=f"Column '{join_on}' not found in dataset '{id2}'. "
                   f"Available: {', '.join(df2.columns.tolist())}",
        )

    # Suffix overlapping columns (except the join key) to avoid ambiguity
    if how not in {"inner", "left", "right", "outer"}:
        raise HTTPException(422, "Choose an inner, left, right or outer join.")
    counts = df1[join_on].value_counts(dropna=False).to_frame("left").join(
        df2[join_on].value_counts(dropna=False).to_frame("right"), how=how).fillna(1)
    if (counts.left * counts.right).sum() > 500_000:
        raise HTTPException(413, "This join would exceed 500,000 rows. Use a more specific key.")
    merged = pd.merge(df1, df2, on=join_on, how=how, suffixes=("_1", "_2"))
    return merged


# ── Endpoints ──────────────────────────────────────────────

@router.post("/ask")
def multi_query_ask(
    req: JoinQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Run a natural-language query on the JOINED result of two datasets.

    Steps:
    1. Load both datasets
    2. Merge on join_on column
    3. Build a combined schema summary
    4. Run the full query pipeline on the merged DataFrame
    """
    datasets = owned(db, current_user, req.dataset_id_1, req.dataset_id_2)

    # ── 1+2. Load & merge (with ownership check) ─────────
    merged_df = _load_and_merge(
        datasets, req.dataset_id_1, req.dataset_id_2,
        req.join_on, req.join_how, current_user.id,
    )

    schema = extract_schema(merged_df)
    key = json.dumps([req.dataset_id_1,req.dataset_id_2,req.join_on,req.join_how])
    version = [datasets[k]["filepath"] for k in (req.dataset_id_1,req.dataset_id_2)]
    dataset = dict(schema=schema, schema_summary=generate_schema_summary(schema), filepath=key+json.dumps(version))
    answer = analyze_frame(QueryRequest(dataset_id=key, **req.model_dump()), current_user, db, dataset, merged_df)
    answer["join_info"] = dict(dataset_1=req.dataset_id_1, dataset_2=req.dataset_id_2,
                               join_on=req.join_on, join_how=req.join_how,
                               merged_rows=len(merged_df), merged_cols=len(merged_df.columns))
    return answer


@router.post("/preview-join")
def preview_join(
    req: JoinPreviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Preview the first 10 rows of the merged DataFrame before running a query.
    Also returns which columns came from each dataset.
    """
    datasets    = owned(db, current_user, req.dataset_id_1, req.dataset_id_2)
    merged_df   = _load_and_merge(datasets, req.dataset_id_1, req.dataset_id_2,
                                  req.join_on, req.join_how, current_user.id)

    cols_ds1    = load_dataframe(datasets[req.dataset_id_1]["filepath"]).columns.tolist()
    cols_ds2    = load_dataframe(datasets[req.dataset_id_2]["filepath"]).columns.tolist()

    preview_data = json.loads(merged_df.head(10).to_json(orient="records", date_format="iso"))

    return {
        "merged_rows":   len(merged_df),
        "merged_cols":   len(merged_df.columns),
        "join_on":       req.join_on,
        "join_how":      req.join_how,
        "columns":       merged_df.columns.tolist(),
        "columns_from_ds1": cols_ds1,
        "columns_from_ds2": cols_ds2,
        "preview":       preview_data,
    }


@router.get("/common-columns")
def common_columns(
    dataset_id_1: str,
    dataset_id_2: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return columns that exist in BOTH datasets — these are valid join keys.
    """
    datasets = owned(db, current_user, dataset_id_1, dataset_id_2)
    _verify_dataset(datasets, dataset_id_1, current_user.id)
    _verify_dataset(datasets, dataset_id_2, current_user.id)

    df1_cols = set(load_dataframe(datasets[dataset_id_1]["filepath"]).columns)
    df2_cols = set(load_dataframe(datasets[dataset_id_2]["filepath"]).columns)
    common   = sorted(df1_cols & df2_cols)

    return {
        "common_columns":  common,
        "dataset_1_cols":  sorted(df1_cols),
        "dataset_2_cols":  sorted(df2_cols),
    }
