"""Choose chart encodings that preserve the dimensions and measures in a result."""
import calendar
import re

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


def select_visualization(data, columns, row_count, graph_type=None, *, question="", recommendation=None,
                         dimensions=(), operation=None, percent_of_total=False):
    def spec(kind, reason, x=None, ys=()):
        return {"chart_type": kind, "reason": reason, "x_axis": x, "y_axis": next(iter(ys), None),
                "series": list(ys), "row_count": row_count}

    if row_count > len(data):
        return spec("table", f"Showing the first {len(data):,} of {row_count:,} result rows.")
    table = spec("table", "Read the exact values in the result table.")
    if not data:
        return table
    frame = pd.DataFrame(data)
    temporal = {c: values for c in columns if (values := time_order(frame[c])) is not None}
    metrics = [c for c in columns if c not in dimensions and c not in temporal and c != "index"
               and pd.api.types.is_numeric_dtype(frame[c]) and not pd.api.types.is_bool_dtype(frame[c])]
    labels = [c for c in columns if c not in metrics]
    is_share = bool(percent_of_total or re.search(r"\b(share|proportion|composition)\b", question, re.I))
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
                for kind in (["bar", "line"] if x in temporal else ["bar"]):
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
            if x in temporal:
                options["line"] = spec("line", f"The points follow {x} in chronological order.", x, metrics)
                options["line"]["axis_order"] = frame.loc[temporal[x].sort_values(kind="stable").index, x].tolist()
                chosen = "line"
            values = frame[metrics[0]]
            if (len(metrics) == 1 and x not in temporal and 2 <= len(frame) <= 6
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

    if graph_type and graph_type != "auto":
        return options.get(graph_type, spec("table", f"A {graph_type} chart cannot represent this result faithfully."))
    if re.search(r"\b(as a table|tabular|in a table|table only)\b", question, re.I):
        return table
    if recommendation in options and recommendation != "table" and (recommendation != "pie" or is_share):
        chosen = recommendation
    return options[chosen]
