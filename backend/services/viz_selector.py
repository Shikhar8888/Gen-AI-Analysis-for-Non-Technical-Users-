"""Choose chart encodings that preserve the dimensions and measures in a result."""
import calendar
import json
import re

import numpy as np
import pandas as pd


def time_order(series):
    values = series.dropna()
    label = str(series.name).strip().casefold()
    months = {name.casefold(): i for names in (calendar.month_abbr, calendar.month_name)
              for i, name in enumerate(names) if name}
    if values.empty:
        return None
    text = values.astype(str).str.strip()
    if label == "month" and text.str.casefold().isin(months).all():
        return text.str.casefold().map(months)
    if label in {"year", "month", "day", "week", "quarter"}:
        nums = pd.to_numeric(values, errors="coerce")
        low, high = {"year": (1, 9999), "month": (1, 12), "day": (1, 31),
                     "week": (1, 53), "quarter": (1, 4)}[label]
        if nums.between(low, high).all() and (nums % 1 == 0).all():
            return nums
    if text.str.fullmatch(r"\d{4}Q[1-4]").all():
        return text
    if text.str.match(r"^\d{4}-\d{2}(?:$|-\d{2})").all() or label in {"date", "timestamp", "datetime"}:
        parsed = pd.to_datetime(text, format="mixed", utc=True, errors="coerce")
        if parsed.notna().all():
            return parsed
    return None


def large_result_chart(frame, dimensions, graph_type, operation):
    """Compute a bounded chart payload independently of the table preview."""
    fields = list(frame.columns)
    measures = [col for col in fields if col not in dimensions and pd.api.types.is_numeric_dtype(frame[col])
                and not pd.api.types.is_bool_dtype(frame[col])]
    auto = graph_type in (None, "auto")
    if len(dimensions) == 1 and 1 <= len(measures) <= 4 and len(frame) <= 3000 and (auto or graph_type == "line"):
        x = dimensions[0]
        order = time_order(frame[x])
        if order is not None and len(order) == len(frame) and order.is_unique:
            ordered = frame.loc[order.sort_values(kind="stable").index, [x, *measures]]
            return {"chart_type": "line", "x_axis": x, "series": measures, "y_axis": measures[0],
                    "reason": f"All {len(frame):,} periods in chronological order.",
                    "plot_data": json.loads(ordered.to_json(orient="records", date_format="iso"))}
    if operation != "rows" or fields != measures:
        return None
    if len(fields) == 1 and (auto or graph_type == "histogram"):
        x = fields[0]
        values = frame[x].dropna().to_numpy(dtype=float)
        values = values[np.isfinite(values)]
        if not len(values):
            return None
        counts, edges = np.histogram(values, bins=1 if values.min() == values.max() else 15)
        bins = [{"lower": float(edges[i]), "upper": float(edges[i + 1]), "count": int(count)}
                for i, count in enumerate(counts)]
        return {"chart_type": "histogram", "x_axis": x, "series": [], "y_axis": None, "bins": bins,
                "reason": f"Frequencies across all {len(values):,} valid values of {x}."}
    if len(fields) == 2 and (auto or graph_type == "scatter"):
        x, y = fields
        pairs = frame.replace([np.inf, -np.inf], np.nan).dropna()
        if pairs.empty:
            return None
        count = len(pairs)
        reason = f"All {count:,} complete pairs."
        if count > 20000:
            pairs = pairs.sample(n=20000, random_state=0)
            reason = f"Random sample of 20,000 of {count:,} complete pairs."
        return {"chart_type": "scatter", "x_axis": x, "y_axis": y, "series": [y], "reason": reason,
                "points": json.loads(pairs.to_json(orient="values", double_precision=15))}
    return None


def select_visualization(data, columns, row_count, graph_type=None, *, question="", recommendation=None,
                         dimensions=(), operation=None, percent_of_total=False, full_frame=None, truncated=False):
    def spec(kind, reason, x=None, ys=()):
        return {"chart_type": kind, "reason": reason, "x_axis": x, "y_axis": next(iter(ys), None),
                "series": list(ys), "row_count": row_count}

    table_requested = re.search(r"\b(as a table|tabular|in a table|table only)\b", question, re.I)
    auto = graph_type in (None, "auto") and not table_requested
    if len(columns) == 1 and (graph_type == "box" or auto and re.search(r"\b(box ?plot|outliers?)\b",question,re.I)):
        name = columns[0]
        frame = full_frame if full_frame is not None else pd.DataFrame(data)
        if len(frame)==row_count and name in frame and pd.api.types.is_numeric_dtype(frame[name]):
            clean = frame[name].replace([np.inf,-np.inf],np.nan).dropna().astype(float)
            if len(clean)>1:
                q1, median, q3 = clean.quantile([.25,.5,.75])
                spread = 1.5*(q3-q1)
                inside = clean[clean.between(q1-spread,q3+spread)]
                return dict(spec("box", "Whiskers span observations within 1.5 × IQR.", name),
                            stats=[float(inside.min()),float(q1),float(median),float(q3),float(inside.max())],
                            outside=len(clean)-len(inside))
    if row_count > len(data):
        if full_frame is not None and len(full_frame) == row_count and not (table_requested and graph_type in (None, "auto")):
            chart = large_result_chart(full_frame, dimensions, graph_type, operation)
            if chart is not None:
                return {**chart, "row_count": row_count}
        return spec("table", f"Showing the first {len(data):,} of {row_count:,} result rows.")
    table = spec("table", "Read the exact values in the result table.")
    if not data:
        return table
    frame = pd.DataFrame(data)
    temporal = {c: values for c in columns if (values := time_order(frame[c])) is not None}
    # Preserve missing groups in the chart without changing the exported data.
    labelled = False
    for key in dimensions:
        if key in frame and frame[key].isna().any():
            placeholder = "(Missing)"
            while frame[key].astype(str).eq(placeholder).any():
                placeholder += "*"
            frame[key] = frame[key].astype(object).where(frame[key].notna(), placeholder)
            temporal.pop(key, None)
            labelled = True
    metrics = [c for c in columns if c not in dimensions and c not in temporal and c != "index"
               and pd.api.types.is_numeric_dtype(frame[c]) and not pd.api.types.is_bool_dtype(frame[c])]
    labels = [c for c in columns if c not in metrics]
    is_share = bool(percent_of_total or re.search(r"\b(share|proportion|composition)\b", question, re.I))
    signed = percent_of_total and any(frame[m].dropna().lt(0).any() for m in metrics)
    if percent_of_total:
        metrics = metrics[-1:]
    options = {"table": table}
    chosen = "table"
    if len(data) == 1 and metrics and not labels:
        options["metric"] = spec("metric", "Calculated from the selected dataset.", ys=metrics)
        chosen = "metric"
    elif len(dimensions) == 2 and len(metrics) == 1 and set(labels) == set(dimensions):
        # Preserve the two grouping keys. Each plotted value comes from one computed row.
        x, split = dimensions
        if split in temporal and x not in temporal:
            x, split = split, x
        metric = metrics[0]
        if (graph_type=="heatmap" or auto and (frame[split].nunique()>6 or re.search(r"heat ?map",question,re.I))):
            if (frame[[x,split]].notna().all().all() and not frame.duplicated([x,split]).any()
                    and frame[metric].notna().any() and frame[split].nunique()<=40 and frame[x].nunique()<=40):
                wide = frame.pivot(index=x,columns=split,values=metric)
                wide.columns = [f"{split} = {k}" for k in wide.columns]
                if x not in wide.columns and wide.columns.is_unique:
                    points = json.loads(wide.reset_index().to_json(orient="records"))
                    return dict(spec("heatmap",f"{metric} by {x} and {split}.",x),plot_data=points,
                                extent=[float(frame[metric].min()),float(frame[metric].max())])
        if (frame[[x, split]].notna().all().all() and not frame.duplicated([x, split]).any()
                and frame[split].nunique() <= 6 and (x in temporal or frame[x].nunique() <= 40)):
            categories = list(frame[split].unique())
            series = [f"{split} = {value}" for value in categories]
            if len(set(series + [x])) == len(series) + 1:
                wide = frame.pivot(index=x, columns=split, values=metric).reindex(
                    index=frame[x].unique(), columns=categories)
                wide.columns = series
                plot = wide.reset_index()
                if x in temporal:
                    plot = plot.loc[time_order(plot[x]).sort_values(kind="stable").index]
                points = plot.astype(object).where(plot.notna(), None).to_dict("records")
                for kind in (["bar", "line"] if x in temporal and len(points)>1 else ["bar"]):
                    options[kind] = dict(spec(kind, f"{metric} by {x} and {split}.", x, series), plot_data=points)
                    chosen = kind
    elif len(labels) == 1 and metrics:
        x = labels[0]
        if (operation == "correlation" or (operation is None and list(frame[x].astype(str)) == metrics)) and len(metrics) >= 2:
            options["heatmap"] = spec("heatmap", "Each cell is a pairwise correlation coefficient.", x)
            chosen = "heatmap"
        elif frame[x].notna().all() and frame[x].is_unique and len(metrics) <= 4:
            if len(frame) <= 40:
                options["bar"] = spec("bar", f"Compare the returned measures by {x}.", x, metrics)
                chosen = "bar"
            if x in temporal and len(frame)>1:
                options["line"] = spec("line", f"The points follow {x} in chronological order.", x, metrics)
                options["line"]["axis_order"] = frame.loc[temporal[x].sort_values(kind="stable").index, x].tolist()
                chosen = "line"
            if (len(metrics)==1 and re.fullmatch(r"country(?:[ _]name)?",x,re.I)
                    and frame[metrics[0]].notna().all() and frame[x].astype(str).str.len().min()>=3):
                options["map"] = spec("map", "Country names matched locally.",x,metrics)
                if len(frame)>6 or re.search(r"\bmap\b",question,re.I):
                    chosen="map"
            targets = [k for k in metrics if re.search(r"target|goal|quota",k,re.I)]
            if len(targets)==1 and len(metrics)==2 and len(frame)<=20:
                actual=next(k for k in metrics if k not in targets)
                if frame[metrics].notna().all().all() and frame[metrics].ge(0).all().all():
                    options["bullet"]=spec("bullet","Bars show actuals. Markers show targets.",x,[actual,targets[0]])
                    chosen="bullet"
            values = frame[metrics[0]]
            if (len(metrics) == 1 and x not in temporal and 2 <= len(frame) <= 6 and not signed and not truncated
                    and values.notna().all() and values.ge(0).all() and values.sum() > 0
                    and (not percent_of_total or abs(values.sum() - 100) < 1e-6)):
                options["pie"] = spec("pie", f"Each slice shows one category’s share of {metrics[0]}.", x, metrics)
                if is_share:
                    chosen = "pie"
    elif len(data) > 1 and not labels and len(metrics) == 2:
        options["scatter"] = spec("scatter", "Each point represents a pair of measured values.", metrics[0], metrics[1:])
        chosen = "scatter"
    elif not labels and len(metrics) == 1:
        options["histogram"] = spec("histogram", f"Bins show the frequency of {metrics[0]}.", metrics[0])
        chosen = "histogram"

    for kind in ("bar","line","pie","map","bullet"):
        if kind in options:
            if labelled and "plot_data" not in options[kind]:
                options[kind]["plot_data"] = json.loads(frame.to_json(orient="records"))
            options[kind]["allow_pie"] = "pie" in options
            if signed:
                options[kind]["reason"] = "Signed contributions to the net total. Refunds or losses may reverse the order."
    if graph_type and graph_type != "auto":
        return options.get(graph_type, spec("table", f"A {graph_type} chart cannot represent this result faithfully."))
    if table_requested:
        return table
    ranked = re.search(r"\b(rank(?:ed|ing)?|top|bottom|highest first|lowest first)\b", question, re.I)
    if chosen == "line" and "bar" in options and ranked:
        chosen = "bar"
    requested = re.search(r"\b(bar|line|pie|scatter|heatmap|histogram)\s*(chart|plot|graph)\b", question, re.I)
    if requested and requested[1].lower() in options:
        chosen = requested[1].lower()
    elif recommendation in options and chosen == "table":
        chosen = recommendation
    return options[chosen]
