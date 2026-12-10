"""Select compatible chart axes from computed results and explain the choice."""
import re
import pandas as pd


def select_visualization(data, columns, row_count, graph_type=None, *, question="", recommendation=None):
    table = (None, None, "The table preserves the result values and column labels.")
    candidates = {"table": table}
    df = pd.DataFrame(data)
    numeric = [c for c in columns if c in df and pd.api.types.is_numeric_dtype(df[c])
               and not pd.api.types.is_bool_dtype(df[c]) and df[c].notna().any()]
    labels = [c for c in columns if c in df and c not in numeric and df[c].notna().any()]
    dates = []
    for c in numeric + labels:
        values = df[c].dropna().astype(str)
        if c.lower() in {"year", "month", "quarter", "date", "week", "day", "timestamp"} or (
                c in labels and values.str.match(r"^\d{4}(?:-\d{2}|Q[1-4])").all()):
            dates.append(c)
    metrics = [c for c in numeric if c not in dates and c.lower() != "index"]
    chosen = "table"
    if len(data) > 1 and metrics:
        axis = next(iter(dates or labels), None)
        measure = metrics[0]
        if axis is not None:
            unique_labels = df[axis].notna().all() and df[axis].is_unique
            if unique_labels:
                candidates["bar"] = (axis, measure, f"Bars compare {measure} across {axis} values.")
                chosen = "bar" if len(metrics) == 1 and len(data) <= 40 else "table"
                if dates:
                    candidates["line"] = (axis, measure, f"A line shows how {measure} changes over {axis}.")
                    chosen = "line" if len(metrics) == 1 else "table"
                if (not dates and len(metrics) == 1 and 2 <= len(data) <= 6 and row_count == len(data)
                        and df[measure].notna().all() and df[measure].ge(0).all() and df[measure].sum() > 0):
                    candidates["pie"] = (axis, measure, f"Each slice is a share of total {measure}.")
                    if re.search(r"\b(share|proportion|composition|breakdown of the total)\b", question, re.I):
                        chosen = "pie"
        if len(metrics) >= 2:
            candidates["scatter"] = (*metrics[:2], f"Points show the relationship between {metrics[0]} and {metrics[1]}.")
            if axis is None and len(metrics) == 2:
                chosen = "scatter"
        if len(metrics) == 1:
            candidates["histogram"] = (measure, None, f"Bins show the distribution of {measure}.")
            if axis is None:
                chosen = "histogram"
        if len(labels) == 1 and len(metrics) >= 2 and list(df[labels[0]].astype(str)) == metrics:
            candidates["heatmap"] = (labels[0], None, "Each cell compares a pair of variables.")
            chosen = "heatmap"
    if len(data) == 1:
        candidates["table"] = (None, None, "The calculation returned one row. Read its exact value here.")
    if graph_type and graph_type != "auto":
        if graph_type not in candidates:
            return {"chart_type": "table", "x_axis": None, "y_axis": None,
                    "reason": f"This result does not have suitable axes for a {graph_type} chart. Showing the values instead."}
        chosen = graph_type
    elif recommendation == "pie" and re.search(r"\b(rank|top|bottom|median|average|mean)\b", question, re.I):
        chosen = "bar" if "bar" in candidates else "table"
    elif recommendation in candidates:
        chosen = recommendation
    x, y, reason = candidates[chosen]
    return {"chart_type": chosen, "x_axis": x, "y_axis": y, "reason": reason}
