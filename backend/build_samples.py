"""Export only the built-in synthetic reports for the static web client."""
import json
from pathlib import Path

from services.overview import Options, TEMPLATES, overview, sample


def reports(frame, dimension, metric):
    defaults = overview(frame, Options())["settings"]
    variants = []
    for measure in (metric, ""):
        groups = [dimension, ""] if measure else [dimension, "", metric]
        for category in groups:
            values = [None]
            if category:
                values.extend(frame[category].astype(str).unique().tolist())
            for value in values:
                for date in ("Month", ""):
                    for method in (("sum", "median", "count", "mean") if measure else ("count",)):
                        options = Options(metric=measure, category=category, value=value,
                                          date=date, method=method)
                        variants.append(overview(frame, options))
    return {"defaults": defaults, "reports": variants}


def export_samples(destination):
    destination.mkdir(parents=True, exist_ok=True)
    templates = []
    for index, (name, dimension, metric, _) in enumerate(TEMPLATES):
        templates.append(dict(name=name, dimension=dimension, metric=metric))
        frame = sample(index)
        data = reports(frame, dimension, metric)
        (destination / f"{index}.json").write_text(
            json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf-8")
        frame.to_csv(destination / f"{index}.csv", index=False)
        print(f"{name}: {len(data['reports'])} views")
    (destination / "templates.json").write_text(json.dumps(templates), encoding="utf-8")


if __name__ == "__main__":
    export_samples(Path(__file__).resolve().parents[1] / "frontend/public/samples")
