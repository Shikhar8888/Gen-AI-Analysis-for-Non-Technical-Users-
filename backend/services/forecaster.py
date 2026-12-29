"""Time-aware regression and recursive three-observation forecasts."""
import numpy as np
import pandas as pd


def _axis(index, periods):
    """Return positions in forecast steps and time labels, retaining gaps in history."""
    future = np.arange(1, periods + 1)
    if isinstance(index, pd.DatetimeIndex):
        months = (index.year * 12 + index.month).to_numpy(dtype=float)
        if (np.diff(months) > 0).all() and (index.is_month_end.all() or
                (index.day == index[0].day).all()) and (index.time == index[0].time()).all():
            step = max(1, int(np.median(np.diff(months))))
            offset = pd.offsets.MonthEnd if index.is_month_end.all() else None
            dates = [index[-1] + (offset(i * step) if offset else pd.DateOffset(months=i * step))
                     for i in range(1, periods + 1)]
            positions = (months - months[0]) / step
            unit = f"{step} month" + ("s" if step > 1 else "")
        else:
            seconds = (index - index[0]).total_seconds().to_numpy()
            step = float(np.median(np.diff(seconds)))
            positions = seconds / step
            delta = pd.Timedelta(seconds=step)
            dates = [index[-1] + int(i) * delta for i in future]
            unit = "1 day" if step == 86400 else str(delta).replace(" 00:00:00", "")
        def label(t):
            return t.date().isoformat() if t == t.normalize() else t.isoformat()
        return positions, [label(t) for t in index], [label(t) for t in dates], unit

    x = index.to_numpy(dtype=float)
    step = float(np.median(np.diff(x)))
    if step <= 0:
        raise ValueError("Time values are too close together.")
    return ((x - x[0]) / step, [f"{v:.15g}" for v in x],
            [f"{v:.15g}" for v in x[-1] + future * step], f"{step:g} units")


def forecast(data, x_column, y_column, periods=5, method="linear", aggregation="mean"):
    df = data if isinstance(data, pd.DataFrame) else pd.DataFrame(data)
    if not 1 <= periods <= 20 or method not in ("linear", "moving_average") or aggregation not in ("sum", "mean"):
        return {"error": "Choose a supported model and between 1 and 20 periods."}
    if y_column not in df or (x_column and x_column not in df) or y_column == x_column:
        return {"error": "Choose separate time and measurement columns from your file."}
    if pd.api.types.is_datetime64_any_dtype(df[y_column]) or pd.api.types.is_bool_dtype(df[y_column]):
        return {"error": "Choose a numeric measurement."}
    y = pd.to_numeric(df[y_column], errors="coerce").replace([np.inf, -np.inf], np.nan)
    if not x_column:
        x = pd.Series(np.arange(1, len(df) + 1), index=df.index)
    else:
        source = df[x_column]
        if pd.api.types.is_datetime64_any_dtype(source):
            x = pd.to_datetime(source, utc=True)
        else:
            x = pd.to_numeric(source, errors="coerce")
            if x.notna().sum() != source.notna().sum():
                x = pd.to_datetime(source.astype(str), format="mixed", utc=True, errors="coerce")
                if (x.isna() & source.notna() & y.notna()).any():
                    return {"error": "Use a date or numeric time column, or choose file order."}
            else:
                x = x.replace([np.inf, -np.inf], np.nan)
    pairs = pd.DataFrame({"time": x, "value": y}).dropna()
    series = pairs.groupby("time", sort=True)["value"].agg(aggregation)
    if len(series) < 3:
        return {"error": "At least three distinct periods with numeric values are required."}
    try:
        positions, labels, dates, step = _axis(series.index, periods)
    except (OverflowError, ValueError, ZeroDivisionError):
        return {"error": "Cannot extend this time range. Check the time column and horizon."}
    values = series.to_numpy(dtype=float)
    if not np.isfinite(values).all() or not np.isfinite(positions).all():
        return {"error": "The data exceeds the supported numeric range."}
    result = dict(method=method, aggregation=aggregation, observations=len(values),
                  excluded=len(df) - len(pairs), combined=len(pairs) - len(series),
                  step=step, irregular=not bool(np.allclose(np.diff(positions), 1)))
    if method == "linear":
        centered = positions - positions.mean()
        slope = float(centered @ (values - values.mean()) / (centered @ centered))
        intercept = float(values.mean() - slope * positions.mean())
        predicted = intercept + slope * (positions[-1] + np.arange(1, periods + 1))
        residual = values - (slope * positions + intercept)
        variance = float(np.sum((values - values.mean()) ** 2))
        fit = max(0.0, 1 - float(residual @ residual) / variance) if variance else None
        result.update(slope=slope, intercept=intercept, confidence=fit, r_squared=fit)
        change = slope
        description = "A straight line fitted to the recorded periods"
    else:
        trailing = list(values[-3:])
        predicted = []
        for _ in range(periods):
            predicted.append(float(np.mean(trailing)))
            trailing = trailing[1:] + [predicted[-1]]
        result.update(window=3, confidence=None)
        change = (float(np.mean(values[-3:])) - float(np.mean(values[:3]))) if len(values) >= 6 else values[-1] - values[0]
        description = "A rolling average of the last three values, including earlier projections"
    if not np.isfinite(predicted).all() or not np.isfinite(change):
        return {"error": "Rescale the measurement before forecasting."}
    threshold = np.mean(np.abs(values)) * .01
    result["trend"] = "rising" if change > threshold else "falling" if change < -threshold else "stable"
    result["historical"] = [{"x": label, "y": float(value), "position": float(position)}
                            for label, value, position in zip(labels[-180:], values[-180:], positions[-180:])]
    result["forecast"] = [{"x": label, "y": float(f"{value:.12g}"), "position": float(positions[-1]+i)}
                          for i, (label, value) in enumerate(zip(dates, predicted), 1)]
    result["summary"] = f"{description} projects {predicted[0]:,.6g} for {dates[0]}."
    return result
