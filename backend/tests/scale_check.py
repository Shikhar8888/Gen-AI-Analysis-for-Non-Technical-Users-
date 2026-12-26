"""Local-only parallel correctness and latency check. No external traffic or API keys."""
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from statistics import median
import pandas as pd
from services.overview import overview, Options

frame = pd.DataFrame({"Region": ["North","South","East","West"]*12500, "Sales": range(50000)})


def run(i):
    start=perf_counter()
    group = i%4
    answer=overview(frame,Options(value=frame.Region.iloc[group]))
    assert answer["stats"][0][1]==sum(range(group,len(frame),4))
    return perf_counter()-start


if __name__=="__main__":
    with ThreadPoolExecutor(max_workers=4) as pool:
        samples=sorted(pool.map(run,range(20)))
    print(f"20 filtered reports on 50,000 rows · 4 concurrent · median {median(samples):.3f}s · p95 {samples[18]:.3f}s")
