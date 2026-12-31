"""
============================================================
Datasets API — Upload, validate, and inspect datasets
============================================================
Endpoints:
  POST /api/datasets/upload   → Upload and validate a file
  GET  /api/datasets/{id}/schema → Get extracted schema
  GET  /api/datasets/{id}/profile → Get data profile
============================================================
"""

import os
import json
from copy import deepcopy
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, UploadFile, File, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from auth.jwt_handler import get_current_user
from database.session import get_db
from database.models import User, DatasetRecord, DatasetFile
from core.config import settings
from utils.helpers import ensure_directory
from services.data_validator import (
    validate_file_format, load_dataframe, create_data_profile,
)
from services.schema_extractor import extract_schema, generate_schema_summary
from services.data_profiler import generate_full_profile

router = APIRouter()

from threading import Lock
from services.storage import persist, restore, discard

_restore_lock = Lock()


@lru_cache(maxsize=64)
def _schema(path, mtime_ns, size):
    # Keyed by file version: a request then parses a large file once instead of twice.
    return extract_schema(load_dataframe(path))


def _verify_dataset_access(dataset_id, user_id, db):
    """Look up the active, owned version before touching the disk cache."""
    record = db.query(DatasetRecord).filter_by(dataset_id=dataset_id, user_id=user_id, is_active=True).first()
    if not record:
        raise HTTPException(404, "Dataset not found.")
    path = Path(record.filepath)
    if not path.exists():
        with _restore_lock:
            if not path.exists():
                path.parent.mkdir(parents=True, exist_ok=True)
                temp = path.with_name(uuid4().hex + ".part")
                try:
                    temp.write_bytes(restore(db, record))
                    temp.replace(path)
                finally:
                    temp.unlink(missing_ok=True)
    stat = path.stat()
    schema = deepcopy(_schema(str(path), stat.st_mtime_ns, stat.st_size))
    return dict(filepath=str(path), filename=record.filename, user_id=user_id,
                schema=schema, schema_summary=record.schema_summary or generate_schema_summary(schema))


@router.post("/upload")
def upload_dataset(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Upload a CSV or Excel file.
    Validates format, creates data profile, extracts schema.
    """

    # ── Validate file format ──────────────────────────────
    if not validate_file_format(file.filename):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please upload CSV or Excel (.xlsx/.xls).",
        )

    # ── Save file to datasets/ directory ──────────────────
    upload_dir = ensure_directory(settings.UPLOAD_DIR)
    dataset_id = uuid4().hex
    safe_name = dataset_id + Path(file.filename).suffix.lower()
    filepath = os.path.join(upload_dir, safe_name)

    contents = file.file.read(settings.MAX_FILE_SIZE_MB * 1024 * 1024 + 1)
    # Check file size
    if len(contents) > settings.MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_FILE_SIZE_MB}MB limit")

    with open(filepath, "wb") as f:
        f.write(contents)

    # ── Load and process ──────────────────────────────────
    try:
        df = load_dataframe(filepath)
    except Exception as e:
        os.remove(filepath)
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")

    # ── Data profile and schema ───────────────────────────
    profile = create_data_profile(df)
    schema = extract_schema(df)
    schema_summary = generate_schema_summary(schema)
    rows, columns = df.shape
    del df  # free the frame (~4x file size) before the database write needs its own memory

    # ── Persist metadata to DB ────────────────────────────
    try:
        record = DatasetRecord(
            user_id        = current_user.id,
            dataset_id     = dataset_id,
            filename       = file.filename,
            filepath       = filepath,
            row_count      = rows,
            column_count   = columns,
            schema_summary = schema_summary,
        )
        db.add(record)
        db.flush()
        persist(db, record, contents)
        db.commit()
    except Exception:
        db.rollback()
        Path(filepath).unlink(missing_ok=True)
        raise HTTPException(503, "Could not save the dataset. Please try again.")


    return {
        "dataset_id":   dataset_id,
        "filename":     file.filename,
        "row_count":    rows,
        "column_count": columns,
        "profile":      profile,
        "schema":       schema,
        "message":      "Dataset uploaded and validated successfully",
    }


@router.get("/{dataset_id}/schema")
def get_schema(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the extracted schema for a dataset."""
    dataset = _verify_dataset_access(dataset_id, current_user.id, db)
    return dataset["schema"]


@router.get("/{dataset_id}/profile")
def get_profile(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the data validation profile for a dataset."""
    dataset = _verify_dataset_access(dataset_id, current_user.id, db)
    return create_data_profile(load_dataframe(dataset["filepath"]))


@router.get("/list")
def list_my_datasets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return all dataset records uploaded by the current user.
    Includes datasets from past sessions (stored in DB).
    """
    records = (
        db.query(DatasetRecord)
        .filter(
            DatasetRecord.user_id  == current_user.id,
            DatasetRecord.is_active == True,
        )
        .order_by(DatasetRecord.uploaded_at.desc())
        .all()
    )
    return [
        {
            "dataset_id":   r.dataset_id,
            "filename":     r.filename,
            "row_count":    r.row_count,
            "column_count": r.column_count,
            "uploaded_at":  str(r.uploaded_at) if r.uploaded_at else None,
            "in_memory":    True,  # Available on demand, including after a restart.
        }
        for r in records
    ]


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retire an owned dataset, disable its schedules and remove the current file.
    """
    # ── DB record ─────────────────────────────────────────
    record = (
        db.query(DatasetRecord)
        .filter(
            DatasetRecord.dataset_id == dataset_id,
            DatasetRecord.is_active == True,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Dataset not found")

    if record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorised to delete this dataset")

    # Soft-delete in DB
    record.is_active = False
    from database.models import ScheduledReport
    db.query(ScheduledReport).filter_by(dataset_id=dataset_id, user_id=current_user.id).update({"is_active": False})
    discard(db, record)
    db.commit()
    Path(record.filepath).unlink(missing_ok=True)

    return {"success": True, "dataset_id": dataset_id, "message": "Dataset deleted successfully"}


@router.get("/{dataset_id}/full-profile")
def get_full_profile(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get a rich data profile with stats, correlations, and top values."""
    dataset = _verify_dataset_access(dataset_id, current_user.id, db)

    from services.data_validator import load_dataframe as _load_df
    df = _load_df(dataset["filepath"])
    profile = generate_full_profile(df)
    return profile


# ── Export endpoint with proper Pydantic schema ───────────

class ExportRequest(BaseModel):
    """Validated request body for Excel export."""
    data: List[Dict[str, Any]]
    columns: List[str] = []
    filename: Optional[str] = "export.xlsx"


@router.post("/export-excel")
def export_excel(
    payload: ExportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export query result data as an Excel file."""
    from services.report_exporter import export_to_excel
    from fastapi.responses import Response

    xlsx_bytes = export_to_excel(payload.data, payload.columns)

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{payload.filename}"'},
    )
