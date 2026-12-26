"""
============================================================
Compare API — Side-by-side dataset comparison
============================================================
Endpoints:
  POST /api/compare → Compare two datasets and return diff
============================================================
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth.jwt_handler import get_current_user
from database.session import get_db
from database.models import User
from services.data_validator import load_dataframe
from services.data_differ import compare_datasets
from api.datasets import _verify_dataset_access
from database.session import get_db
from sqlalchemy.orm import Session

router = APIRouter()


class CompareRequest(BaseModel):
    dataset_id_1: str   # "before" dataset
    dataset_id_2: str   # "after" dataset


@router.post("")
def compare(
    req: CompareRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Compare two datasets and return a structured diff report."""

    ds1 = _verify_dataset_access(req.dataset_id_1, current_user.id, db)
    ds2 = _verify_dataset_access(req.dataset_id_2, current_user.id, db)

    # Load DataFrames
    df1 = load_dataframe(ds1["filepath"])
    df2 = load_dataframe(ds2["filepath"])

    # Run comparison
    result = compare_datasets(df1, df2)

    return {
        "success": True,
        "dataset_1": {"id": req.dataset_id_1, "filename": ds1["filename"], "rows": len(df1)},
        "dataset_2": {"id": req.dataset_id_2, "filename": ds2["filename"], "rows": len(df2)},
        **result,
    }
