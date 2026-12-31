"""Deterministic initial report, recomputed from the full filtered frame."""
import numpy as np
import re
import pandas as pd
from pydantic import BaseModel
from typing import Literal
from fastapi import HTTPException
from services.schema_extractor import classify_column_type, is_row_number

TEMPLATES = [
    ("Sales", "Product", "Revenue", ["Desk", "Lamp", "Chair", "Shelf"]),
    ("Research", "Cohort", "Response time", ["Control", "Group A", "Group B"]),
    ("Creators", "Format", "Views", ["Short", "Video", "Stream"]),
    ("People", "Department", "Hours", ["Design", "Sales", "Operations"]),
    ("Store", "Channel", "Orders", ["Web", "Retail", "App"]),
    ("Marketing", "Campaign", "Clicks", ["Email", "Search", "Social"]),
    ("Budget", "Category", "Spend", ["Transport", "Food", "Rent", "Leisure"]),
    ("Education", "Subject", "Score", ["Math", "Science", "English"]),
    ("Startup", "Plan", "Signups", ["Starter", "Plus", "Team"]),
]


def sample(index):
    if index not in range(len(TEMPLATES)):
        raise HTTPException(404, "Unknown example")
    _, dimension, metric, labels = TEMPLATES[index]
    return pd.DataFrame([{"Month": f"2025-{m:02}-01", dimension: label,
                          metric: (42 + (m * 7 + i * 11 + m * i) % 34 + m * 2) * (100 if not index else 1)}
                         for m in range(1, 13) for i, label in enumerate(labels)])


class Options(BaseModel):
    metric: str | None = None
    category: str | None = None
    value: str | None = None
    date: str | None = None
    method: Literal["sum", "mean", "median", "count"] | None = None


def overview(frame, opts):
    raw = frame.replace([float("inf"), float("-inf")], float("nan"))
    types = {c: classify_column_type(raw[c]) for c in raw}
    numbers = [c for c in raw if types[c] == "numeric" and raw[c].notna().any()]
    dates = [c for c in raw if types[c] == "datetime" and raw[c].notna().any()]
    categories = [c for c in raw if c not in dates and 1 <= raw[c].nunique() <= 100 and not (c in numbers and raw[c].nunique()==len(raw) and len(raw)>10)]
    categories.sort(key=lambda c: (c in numbers, raw[c].nunique() == 1))
    preferred = [c for c in numbers if re.search(r"revenue|sales|amount|profit|spend|total|^cnt$", c, re.I)]
    regular = [c for c in numbers if not re.search(r"id$|code|phone|zip|year|^(month|day|hour|minute|week|quarter)$", c, re.I)
               and not is_row_number(raw[c])]
    metric = opts.metric if opts.metric is not None else next(iter(preferred or regular), "")
    category = opts.category if opts.category is not None else next((c for c in categories if c != metric), "")
    date = opts.date if opts.date is not None else next(iter(dates), "")
    if (metric and metric not in numbers or category and category not in categories or date and date not in dates
            or category and category == metric):
        raise HTTPException(422, "These columns cannot be used together. Reset the report or choose matching columns.")
    method = (opts.method or ("mean" if re.search("rate|score|price|time|age|percent|%", metric, re.I) else "sum")) if metric else "count"
    values = sorted(raw[category].dropna().astype(str).unique().tolist()) if category else []
    if opts.value is not None and opts.value not in values:
        raise HTTPException(422, "Choose a value present in this file.")
    df = raw if opts.value is None else raw.loc[raw[category].astype("string") == opts.value]
    series = df[metric] if metric else pd.Series(1, index=df.index)
    label = f"{method.title()} of {metric}" if metric else "Rows"
    def aggregate(s):
        return s.sum(min_count=1) if method == "sum" else getattr(s, method)()
    def number(value):
        return None if pd.isna(value) else float(value)
    def readable(value, signed=False):
        n = float(value)
        text = f"{n:,.4f}".rstrip("0").rstrip(".")
        if n and abs(n) < .0001:
            return "< 0.0001" if n > 0 else "> -0.0001"
        return ("+" if signed and n>0 else "") + text
    cards, notes = [], []
    def panel(key, grouped, kind, reason):
        if grouped.empty:
            return
        data = [{"group": "(Missing)" if pd.isna(k) else str(k), "value": number(v)} for k,v in grouped.items()]
        cards.append(dict(query=f"{label} by {key}", data=data, visualization=dict(
            chart_type=kind if len(data)>1 else "bar", x_axis="group", y_axis="value", display_label=label, row_count=len(data), reason=reason)))
    if category:
        groups = aggregate(series.groupby(df[category], dropna=False)).sort_values(ascending=False)
        panel(category, groups.head(10), "bar", f"Showing {min(10,len(groups))} of {len(groups)} groups, highest first.")
        if len(groups.dropna()) > 1:
            leaders = groups.index[groups.eq(groups.iloc[0]).fillna(False)]
            names = ", ".join("(Missing)" if pd.isna(k) else str(k) for k in leaders[:4])
            if len(leaders)>4:
                names += f" and {len(leaders)-4} more"
            if len(leaders)>1:
                notes.append(f"{names} tie for the highest {label.lower()} at {readable(groups.iloc[0])} each.")
            else:
                notes.append(f"Highest {label.lower()} by {category} · {names} ({readable(groups.iloc[0])}).")
    if date:
        parsed = pd.to_datetime(df[date], errors="coerce", format="mixed", utc=True)
        grain = "%Y-%m" if parsed.dt.strftime("%Y-%m").nunique() > 1 else "%Y-%m-%d"
        trend = aggregate(series.groupby(parsed.dt.strftime(grain)))
        panel(date, trend.tail(120), "line", f"Latest {min(120,len(trend))} recorded periods · {parsed.isna().sum()} missing or invalid dates excluded.")
        if len(trend) >= 2 and trend.tail(2).notna().all():
            notes.append(f"{label} changed by {readable(float(trend.iloc[-1])-float(trend.iloc[-2]), True)} between {trend.index[-2]} and {trend.index[-1]}. Check that both periods are complete.")
    if metric and series.notna().any():
        low, high = series.quantile([.25, .75])
        count = int(((series < low-1.5*(high-low)) | (series > high+1.5*(high-low))).sum())
        if count:
            notes.append(f"Review {count} unusual {metric} values outside the 1.5 × IQR fences before drawing conclusions.")
        if len(cards) < 2:
            counts, edges = np.histogram(series.dropna().astype(float), bins=12)
            bins = [dict(lower=float(a), upper=float(b), count=int(n)) for a,b,n in zip(edges,edges[1:],counts)]
            cards.append(dict(query=f"{metric} distribution", data=[], visualization=dict(
                chart_type="histogram", x_axis=metric, bins=bins, reason="All non-missing values.")))
    missing = int(df.isna().sum().sum())
    dupes = int(df.duplicated().sum())
    if missing or dupes:
        notes.append(f"Inspect {missing:,} missing cells and {dupes:,} duplicate rows. No rows were removed automatically.")
    if not cards and len(df.columns):
        panel("column", df.count().head(10), "bar", "Non-empty cells per column, first ten columns.")
        cards[-1]["query"] = "Present values by column"
    return dict(metrics=numbers, categories=categories, dates=dates, values=values,
                settings=dict(metric=metric, category=category, date=date, method=method, value=opts.value),
                stats=[[label, number(aggregate(series))], ["Matching rows", len(df)], ["Missing cells", missing],
                       ["Duplicate rows", dupes]], cards=cards, notes=notes, total=len(raw),
                question=f"Show the {label.lower()}" + (f" by {category}" if category else "") +
                         (f" where {category} equals {opts.value}" if opts.value is not None else ""))
