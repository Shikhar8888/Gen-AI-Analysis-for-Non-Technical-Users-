"""Compare ordered, non-persistent changes to a user's own dataset."""
import math
from typing import Literal

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, FiniteFloat
from sqlalchemy.orm import Session

from api.datasets import _verify_dataset_access
from auth.jwt_handler import get_current_user
from database.models import User
from database.session import get_db
from services.data_validator import load_dataframe
from services.forecaster import forecast

router = APIRouter()


class Mutation(BaseModel):
    column: str
    operation: Literal["increase_pct", "decrease_pct", "set_value", "multiply"]
    value: FiniteFloat


class WhatIfRequest(BaseModel):
    dataset_id: str
    mutations: list[Mutation] = Field(min_length=1, max_length=12)
    forecast_x: str | None = None
    forecast_y: str | None = None
    forecast_periods: int = Field(5, ge=1, le=20)
    aggregation: Literal["mean", "sum"] = "mean"


def statistics(series):
    valid = series.dropna().astype(float)
    if valid.empty or not np.isfinite(valid).all() or not math.isfinite(valid.sum()):
        raise HTTPException(400, f"Use finite numeric values for {series.name}.")
    return dict(mean=float(valid.mean()), total=float(valid.sum()), count=len(valid))


def scenario(frame, req):
    changed = frame.copy()
    original = {}
    final = {}
    steps = []
    for m in req.mutations:
        col = m.column
        if col not in frame or not pd.api.types.is_numeric_dtype(frame[col]) or pd.api.types.is_bool_dtype(frame[col]):
            raise HTTPException(400, f"Choose a numeric column instead of {col}.")
        if m.operation.endswith("_pct") and m.value < 0:
            raise HTTPException(400, "Enter a positive percentage and choose increase or decrease.")
        if req.forecast_x and req.forecast_x == col:
            raise HTTPException(400, "Choose a time column that the scenario leaves unchanged.")
        before = statistics(changed[col])
        original.setdefault(col, before)
        values = changed[col].astype(float)
        if m.operation == "set_value":
            changed[col] = values.where(values.isna(), m.value)
        else:
            factor = {"increase_pct": 1 + m.value/100, "decrease_pct": 1 - m.value/100,
                      "multiply": m.value}[m.operation]
            changed[col] = values * factor
        after = final[col] = statistics(changed[col])
        steps.append(dict(**m.model_dump(), before_mean=before["mean"], after_mean=after["mean"]))

    if (req.forecast_x is None) != (req.forecast_y is None):
        raise HTTPException(400, "Choose both forecast fields or leave both blank.")
    def describe(df, metrics):
        lines = [f"{col} averages {stats['mean']:,.6g} across {stats['count']:,} values."
                 for col, stats in metrics.items()]
        preview = df.head(10).replace([np.inf, -np.inf], np.nan)
        result = dict(insights=dict(summary=" ".join(lines), highlights=lines, row_count=len(df)),
                      row_count=len(df), metrics=metrics,
                      preview=preview.astype(object).where(preview.notna(), None).to_dict("records"))
        if req.forecast_y is not None:
            projection = forecast(df, req.forecast_x, req.forecast_y, req.forecast_periods,
                                  aggregation=req.aggregation)
            if "error" in projection:
                raise HTTPException(400, projection["error"])
            result["forecast"] = projection
        return result
    return dict(success=True, mutations_applied=steps, original=describe(frame, original),
                mutated=describe(changed, final))


@router.post("/what-if")
def what_if_analysis(req: WhatIfRequest, current_user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    ds = _verify_dataset_access(req.dataset_id, current_user.id, db)
    return scenario(load_dataframe(ds["filepath"]), req)
