"""Describe observed results without inferring time order or uncomputed statistics."""
from numbers import Integral, Real

import pandas as pd


def format_value(value):
    if pd.isna(value):
        return "no recorded value"
    if isinstance(value, Real) and not isinstance(value, bool):
        return f"{value:,}" if isinstance(value, Integral) else f"{value:,.8g}"
    return str(value)


def describe_calculation(audit):
    """Build the explanation from executed operations, never a proposed display."""
    method = audit["method"]
    parts = [f'{audit["matched"]:,} of {audit["rows"]:,} rows matched.']
    if method == "correlation":
        parts.append("Pearson coefficients use complete pairs. A constant series has no defined correlation.")
    elif method == "rows":
        parts.append("Each result row is a matching observation.")
    elif audit["measures"]:
        parts.append("Calculated " + ", ".join(f'{m["statistic"]} of {m["column"]}' for m in audit["measures"]) + ".")
    else:
        names = audit.get("fields", [])
        names = [col for col in names if col not in audit["groups"]]
        if method == "count":
            parts.append("Counted non-missing values of "+", ".join(names)+"." if names else "Counted every matching row.")
        elif names:
            parts.append("Calculated the "+method+" of "+", ".join(names)+".")
    if audit["groups"]:
        grain = audit["grain"]
        parts.append("Grouped by " + ", ".join(audit["groups"]) + (f" ({grain})" if grain!="none" else "") + ".")
    if audit["percent"]:
        parts.append("Percentages use the total across all matching groups before ranking.")
    if audit["sort"]:
        order = "descending" if audit["descending"] else "ascending"
        parts.append(f'Sorted by {audit["sort"]} in {order} order.')
    if audit["limit"] and audit["limit"] < audit["before_limit"]:
        parts.append(f'Kept {audit["limit"]:,} of {audit["before_limit"]:,} results.')
    return " ".join(parts)


def chart_summary(chart):
    kind = chart.get("chart_type")
    if kind == "box":
        lo, q1, median, q3, hi = chart["stats"]
        return (f'{chart["x_axis"]} has a median of {format_value(median)}. The middle half lies between '
                f'{format_value(q1)} and {format_value(q3)}. {chart["outside"]:,} observations fall outside the 1.5 × IQR fences.')
    if kind == "histogram" and chart.get("bins"):
        bins = chart["bins"]
        count = sum(b["count"] for b in bins)
        return f'The histogram includes {count:,} non-missing observations of {chart["x_axis"]} across {len(bins)} bins.'
    if kind == "scatter" and chart.get("points"):
        return f'{chart["x_axis"]} and {chart["y_axis"]} are shown as paired observations. ' + chart["reason"]
    return None


def generate_insights(data, columns, *, row_count=None, operation=None, dimensions=(), audit=None, chart=None):
    total = len(data) if row_count is None else row_count
    highlights = []
    audit = audit or {}
    chart = chart or {}
    detail = chart_summary(chart)
    if detail:
        summary = detail
    elif not data:
        summary = "No rows matched this question."
    elif audit.get("matched") == 0 and operation not in ("count", "nunique", "aggregate"):
        summary = "No rows matched this question. There is no measured value to report."
    elif total > len(data):
        summary = f"The result contains {total:,} rows. The preview contains the first {len(data):,}."
    elif len(data) == 1:
        prefix = {"mean":"Mean", "median":"Median", "min":"Minimum", "max":"Maximum",
                  "sum":"Total", "nunique":"Distinct count", "count":"Count"}.get(operation, "")
        summary = " · ".join(f"{column}: {format_value(data[0][column])}" for column in columns)
        if prefix and operation!="count":
            summary = prefix + " " + summary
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
        if len(dimensions)==2 and len(numeric)==1 and not frame[numeric[0]].dropna().empty:
            metric = numeric[0]
            low = bool(audit.get("sort") == metric and not audit.get("descending") and audit.get("limit"))
            extreme = frame[metric].min() if low else frame[metric].max()
            matches = frame.loc[frame[metric] == extreme]
            label = "lowest" if low else "highest"
            if len(matches) == 1:
                point = matches.iloc[0]
                keys = ", ".join(f"{k} {format_value(point[k])}" for k in dimensions)
                summary = f"The {label} {metric} in these results is {format_value(extreme)} for {keys}."
            else:
                summary = f"{len(matches)} groups tie for the {label} {metric} at {format_value(extreme)}."
        elif len(dimensions) == 1 and numeric:
            key = dimensions[0]
            measure = numeric[-1]
            values = frame[measure].dropna()
            if not values.empty and (len(numeric) == 1 or measure.endswith(" (% of total)")):
                low = bool(audit.get("sort") and audit["sort"] not in dimensions
                           and not audit.get("descending"))
                extreme = values.min() if low else values.max()
                leaders = frame.loc[frame[measure] == extreme, key]
                direction = "lowest" if low else "highest"
                units = {"mean":"average ", "median":"median ", "sum":"total ", "nunique":"distinct count of ",
                         "min":"minimum ", "max":"maximum "}.get(operation,"")
                formatted = f"{extreme:.2f}%" if measure.endswith(" (% of total)") else format_value(extreme)
                def name(v):
                    return "(Missing)" if pd.isna(v) else format_value(v)
                if len(leaders) == 1:
                    label = name(leaders.iloc[0])
                    if measure.endswith(" (% of total)"):
                        summary = f"{key} {label} has the {direction} percentage in these results at {formatted} of the total."
                    else:
                        summary = f"The {direction} {units}{measure} in these results is {formatted} for {key} {label}."
                else:
                    labels = ", ".join(name(v) for v in leaders.iloc[:4])
                    suffix = f" and {len(leaders)-4} more" if len(leaders)>4 else ""
                    summary = f"{key} groups {labels}{suffix} tie at the {'minimum' if low else 'maximum'} {measure} of {formatted}."
            elif chart.get("chart_type")=="bullet":
                actual,target = chart["series"]
                met = int((frame[actual] >= frame[target]).sum())
                summary = f"{met} of {len(frame)} groups met or exceeded {target} for {actual}."
        for col in numeric:
            values = frame[col].dropna()
            if values.empty:
                continue
            highlights.append(f"{col} ranges from {format_value(values.min())} to {format_value(values.max())} across {len(values):,} nonmissing results.")
    return {"summary": summary, "highlights": highlights[:4], "row_count": total}
