"""Compare row multiplicities on shared columns and summarize numeric changes."""
from collections import Counter
import math
import pandas as pd


def _distinct_rows(frame, other, columns):
    if not columns:
        return len(frame), frame.head(20)
    def keys(table):
        for row in table[columns].itertuples(index=False, name=None):
            yield tuple(None if pd.isna(v) else v for v in row)
    remaining = Counter(keys(other))
    count, sample = 0, []
    for i, row in enumerate(keys(frame)):
        if remaining[row]:
            remaining[row] -= 1
        else:
            count += 1
            if len(sample) < 20:
                sample.append(i)
    return count, frame.iloc[sample]


def compare_datasets(df1, df2):
    cols1, cols2 = set(df1), set(df2)
    shared = sorted(cols1 & cols2)
    added, new = _distinct_rows(df2, df1, shared)
    removed, old = _distinct_rows(df1, df2, shared)
    stats = []
    for col in shared:
        a, b = df1[col], df2[col]
        if not all(pd.api.types.is_numeric_dtype(s) and s.notna().any()
                   and not pd.api.types.is_bool_dtype(s) for s in (a, b)):
            continue
        before, after = float(a.mean()), float(b.mean())
        delta = after - before
        pct = delta / abs(before) * 100 if before else None
        if not all(map(math.isfinite, [before, after, delta, a.sum(), b.sum()])):
            continue
        stats.append(dict(column=col, before_mean=before, after_mean=after,
                          before_sum=float(a.sum()), after_sum=float(b.sum()), delta=delta,
                          delta_pct=round(pct, 2) if pct is not None and math.isfinite(pct) else None))
    def preview(df):
        return df.astype(object).where(df.notna(), None).to_dict("records")
    return dict(columns_added=sorted(cols2 - cols1), columns_removed=sorted(cols1 - cols2),
                sample_added=preview(new), sample_removed=preview(old), stat_deltas=stats,
                summary=dict(before_rows=len(df1), after_rows=len(df2), rows_added=added,
                             rows_removed=removed, columns_added=len(cols2 - cols1),
                             columns_removed=len(cols1 - cols2), common_columns=len(shared),
                             stat_changes=sum(item["delta"] != 0 for item in stats)))
