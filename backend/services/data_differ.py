"""Compare row multiplicities on shared columns and summarize numeric changes."""
import math
import numpy as np
import pandas as pd


def _row_ids(df1, df2, columns):
    """One id per distinct row on shared columns, across both tables; all missing values are equal."""
    ids = np.zeros(len(df1) + len(df2), dtype=np.int64)
    for column in columns:  # one column at a time keeps memory near one column, not two whole tables
        codes, uniques = pd.factorize(pd.concat([df1[column], df2[column]], ignore_index=True))
        ids = pd.factorize(ids * (len(uniques) + 1) + codes + 1)[0]  # missing → 0; re-compact so it never overflows
    return ids[:len(df1)], ids[len(df1):]


def _distinct_rows(frame, mine, theirs):
    """Rows of frame beyond the number of equal rows in the other table, in file order."""
    size = max(mine.max(initial=-1), theirs.max(initial=-1)) + 1
    seen = pd.Series(mine).groupby(mine).cumcount().to_numpy()
    rows = np.flatnonzero(seen >= np.bincount(theirs, minlength=size)[mine])
    return len(rows), frame.iloc[rows[:20]]


def compare_datasets(df1, df2):
    cols1, cols2 = set(df1), set(df2)
    shared = sorted(cols1 & cols2)
    if shared:
        ids1, ids2 = _row_ids(df1, df2, shared)
        added, new = _distinct_rows(df2, ids2, ids1)
        removed, old = _distinct_rows(df1, ids1, ids2)
    else:
        (added, new), (removed, old) = (len(df2), df2.head(20)), (len(df1), df1.head(20))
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
