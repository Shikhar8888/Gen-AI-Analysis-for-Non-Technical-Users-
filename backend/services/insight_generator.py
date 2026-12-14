"""Describe observed results without inferring time order or uncomputed statistics."""
from numbers import Integral, Real

import pandas as pd


def format_value(value):
    if pd.isna(value):
        return "no recorded value"
    if isinstance(value, Real) and not isinstance(value, bool):
        return f"{value:,}" if isinstance(value, Integral) else f"{value:,.8g}"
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
            value = data[0][columns[2]]
            summary = (f"Pearson correlation between {columns[1]} and {columns[2]} is {format_value(value)}."
                       if value is not None else "The Pearson correlation is undefined for these observations.")
            highlights.append(summary)
    else:
        summary = f"The calculation returned {total:,} rows."
        frame = pd.DataFrame(data)
        numeric = [c for c in frame.select_dtypes(include="number").columns if c not in dimensions]
        if len(dimensions) == 1 and numeric:
            key = dimensions[0]
            measure = numeric[-1]
            values = frame[measure].dropna()
            if not values.empty and (len(numeric) == 1 or measure.endswith(" (% of total)")):
                maximum = values.max()
                leaders = frame.loc[frame[measure] == maximum, key]
                if len(leaders) == 1:
                    label = format_value(leaders.iloc[0])
                    if measure.endswith(" (% of total)"):
                        summary = f"{key} {label} has the largest share at {maximum:.2f}% of the total."
                    else:
                        summary = f"The highest {measure} in these results is {format_value(maximum)} for {key} {label}."
        for col in numeric:
            values = frame[col].dropna()
            if values.empty:
                continue
            highlights.append(f"{col} ranges from {format_value(values.min())} to {format_value(values.max())} across {len(values):,} nonmissing results.")
    return {"summary": summary, "highlights": highlights[:4], "row_count": total}
