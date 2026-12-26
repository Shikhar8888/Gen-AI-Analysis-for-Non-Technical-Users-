"""
============================================================
Data Validator — Validates uploaded datasets
============================================================
Checks file format, detects missing values, duplicates,
invalid types, and generates a data profile summary.
============================================================
"""

import pandas as pd
from typing import Dict, Any


def validate_file_format(filename: str) -> bool:
    """Check that uploaded file is CSV or Excel."""
    allowed = (".csv", ".xlsx", ".xls")
    return any(filename.lower().endswith(ext) for ext in allowed)


from collections import OrderedDict
from threading import RLock
from pathlib import Path

_frames = OrderedDict()
_frame_lock = RLock()
_CACHE_BYTES = 24 * 1024**2


def load_dataframe(filepath: str) -> pd.DataFrame:
    """Bound the shared cache by resident data size. Callers always get private frames."""
    path = Path(filepath)
    stat = path.stat()
    key = (str(path.resolve()), stat.st_mtime_ns, stat.st_size)
    with _frame_lock:
        if key in _frames:
            _frames.move_to_end(key)
            return _frames[key][0].copy()
    frame = _read(str(filepath))
    frame.columns = frame.columns.map(str)
    if frame.columns.has_duplicates:
        raise ValueError("Please give every column a unique heading.")
    size = int(frame.memory_usage(deep=True).sum())
    if size <= _CACHE_BYTES:
        with _frame_lock:
            _frames[key] = (frame.copy(), size)
            while len(_frames) > 24 or sum(v[1] for v in _frames.values()) > _CACHE_BYTES:
                _frames.popitem(last=False)
    return frame


def _read(filepath):
    """
    Load a CSV or Excel file into a Pandas DataFrame.
    Raises ValueError if the file format is unsupported.
    """
    if filepath.endswith(".csv"):
        return pd.read_csv(filepath)
    elif filepath.endswith((".xlsx", ".xls")):
        if filepath.endswith(".xlsx"):
            from zipfile import ZipFile
            with ZipFile(filepath) as book:
                if sum(i.file_size for i in book.infolist()) > 96 * 1024**2:
                    raise ValueError("Expanded workbook exceeds 96 MB. Export a smaller CSV.")
        return pd.read_excel(filepath)
    else:
        raise ValueError(f"Unsupported file format: {filepath}")


def detect_missing_values(df: pd.DataFrame) -> Dict[str, int]:
    """Return a dict of column → count of missing values."""
    return df.isnull().sum().to_dict()


def detect_duplicates(df: pd.DataFrame) -> int:
    """Return the number of duplicate rows."""
    return int(df.duplicated().sum())


def detect_invalid_types(df: pd.DataFrame) -> Dict[str, str]:
    """
    Return a dict of column → detected dtype.
    Flags columns that have mixed types by checking if
    conversion to numeric fails on seemingly numeric columns.
    """
    type_report = {}
    for col in df.columns:
        dtype = str(df[col].dtype)
        if dtype == "object":
            # Try to see if it can be numeric
            numeric_check = pd.to_numeric(df[col], errors="coerce")
            non_null_original = df[col].dropna().shape[0]
            non_null_numeric = numeric_check.dropna().shape[0]
            if non_null_original > 0 and non_null_numeric / non_null_original > 0.8:
                type_report[col] = "mixed (likely numeric with errors)"
            else:
                type_report[col] = "string/categorical"
        else:
            type_report[col] = dtype
    return type_report


def create_data_profile(df: pd.DataFrame) -> Dict[str, Any]:
    """
    Generate a comprehensive data profile including shape,
    missing values, duplicates, and basic statistics.
    """
    profile = {
        "rows": int(df.shape[0]),
        "columns": int(df.shape[1]),
        "column_names": list(df.columns),
        "missing_values": detect_missing_values(df),
        "duplicate_rows": detect_duplicates(df),
        "type_report": detect_invalid_types(df),
        "numeric_summary": {},
    }

    # Add basic statistics for numeric columns
    numeric_cols = df.select_dtypes(include=["number"]).columns.tolist()
    if numeric_cols:
        desc = df[numeric_cols].describe().to_dict()
        profile["numeric_summary"] = {
            col: {k: round(v, 2) for k, v in stats.items()}
            for col, stats in desc.items()
        }

    return profile
