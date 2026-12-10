"""Describe observed results without inferring time order or uncomputed statistics."""
from numbers import Real

import pandas as pd


def format_value(value):
    if pd.isna(value):
        return "no recorded value"
    if isinstance(value, Real) and not isinstance(value, bool):
        return f"{value:,}" if isinstance(value, int) else f"{value:,.8g}"
    return str(value)


def generate_insights(data, columns, *, row_count=None, operation=None, dimensions=()):
    total = len(data) if row_count is None else row_count
    highlights = []
    if not data:
        summary = "No rows matched this question."
    elif total > len(data):
        summary = f"The result contains {total:,} rows. The preview contains the first {len(data):,}."
    elif len(data) == 1:
        summary = " · ".join(f"{column}: {format_value(data[0][column])}" for column in columns)
    elif operation == "correlation":
        summary = "Pairwise Pearson correlations use rows with values for both measures."
        if len(columns) == 3:
            highlights.append(f"{columns[1]} and {columns[2]}: {format_value(data[0][columns[2]])}.")
    else:
        summary = f"The calculation returned {total:,} rows."
        frame = pd.DataFrame(data)
        for col in frame.select_dtypes(include="number").columns:
            if col in dimensions:
                continue
            values = frame[col].dropna()
            if values.empty:
                continue
            highlights.append(f"{col} ranges from {format_value(values.min())} to {format_value(values.max())} across {len(values):,} nonmissing results.")
    return {"summary": summary, "highlights": highlights[:4], "row_count": total}
