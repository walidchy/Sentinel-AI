"""Reproduce the isolated application benchmark in the private demonstration registry."""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
from time import perf_counter_ns

import numpy as np
from threadpoolctl import threadpool_limits

from sqlalchemy import select

from . import artifacts, ml
from .db import Application, Demo, Record, record
from .demo import NAMES, synthetic
from .resources import measure
from .studio import make_dataset

PROTOCOL = "application-independent-seeds-v2"
COHORTS = (
    ("fit", 117, 51000, 1),
    ("validation", 239, 30000, 3),
    ("evaluation", 431, 35000, 5),
)


def prepare():
    cohorts = defaultdict(dict)
    for partition, seed, total, month in COHORTS:
        start = datetime(2025, month, 1, tzinfo=timezone.utc)
        by_app = defaultdict(list)
        scenarios = {}
        for app, label, scenario, event in synthetic(total, seed, start, partition):
            by_app[app].append(
                {**event, "app_id": str(app), "label": label, "synthetic": True}
            )
            stamp = datetime.fromisoformat(event["timestamp"])
            bucket = stamp.replace(
                minute=stamp.minute // 5 * 5, second=0, microsecond=0
            )
            scenarios[app, bucket.isoformat()] = scenario
        for app, events in by_app.items():
            windows = ml.aggregate(events)
            for row in windows:
                scenario = scenarios[app, row["window_start"]]
                row.update(
                    scenario=scenario,
                    scenario_family="legitimate_spike"
                    if scenario == "spike"
                    else scenario,
                )
            cohorts[app][partition] = events, windows
    return cohorts


def run():
    with Demo() as db:
        apps = {
            a.name: a
            for a in db.scalars(
                select(Application).where(Application.workspace == "synthetic-demo")
            )
        }
        if any(
            m.data.get("protocol") == PROTOCOL
            for m in db.scalars(
                select(Record).where(
                    Record.kind == "datasets", Record.workspace == "synthetic-demo"
                )
            )
        ):
            print("Independent application experiments already registered.")
            return
        cohorts = prepare()
        for index, name in enumerate(NAMES):
            app = apps[name]
            data = cohorts[index]
            for events, rows in data.values():
                for r in [*events, *rows]:
                    r["app_id"] = app.id
            ds = make_dataset(
                db,
                app,
                "Independent synthetic application cohorts",
                [r for events, _ in data.values() for r in events],
                300,
                "Synthetic application benchmark",
            )
            source = [
                {
                    "role": role,
                    "seed": seed,
                    "events": len(data[role][0]),
                    "windows": len(data[role][1]),
                    "generator_month": month,
                    "sha256_event_ids": hashlib.sha256(
                        "\n".join(r["event_id"] for r in data[role][0]).encode()
                    ).hexdigest(),
                }
                for role, seed, _, month in COHORTS
            ]
            ds.data = {
                **ds.data,
                "protocol": PROTOCOL,
                "cohorts": source,
                "synthetic": True,
            }
            rules = [
                r.data
                for r in db.scalars(
                    select(Record).where(
                        Record.kind == "rules", Record.app_id == app.id
                    )
                )
                if r.data.get("enabled") and r.data["window_seconds"] == 300
            ]
            with measure() as usage:
                results = ml.validated_experiment(
                    *(data[role][1] for role, *_ in COHORTS),
                    ml.FEATURES,
                    rule_thresholds=rules,
                )

            def preference(name):
                op = results[name][1]["validation_operating_point"]
                return op["recall"], op["f1"], -op["false_positive_rate"]

            selected = max(results, key=preference)
            if app.active_model:
                db.get(Record, app.active_model).status = "archived"
            for algorithm, (artifact, metrics) in results.items():
                metrics.update(
                    {k: v for k, v in usage.items() if k != "training_seconds"}
                )
                metrics["resource_scope"] = (
                    "Process sampled every 25 ms during all five sibling experiments"
                )
                item = record(
                    db,
                    app.workspace,
                    "models",
                    algorithm.replace("_", " ").title() + " · cohort study",
                    {
                        "pipeline": "application",
                        "protocol": PROTOCOL,
                        "dataset_id": ds.id,
                        "dataset_name": ds.name,
                        "source": ds.data["source"],
                        "window_seconds": 300,
                        "algorithm": algorithm,
                        "evaluation": metrics,
                        "validation_selection": algorithm == selected,
                    },
                    app.id,
                    "active" if algorithm == selected else "evaluated",
                )
                item.data = {**item.data, **artifacts.save(item.id, artifact)}
                if algorithm == selected:
                    app.active_model = item.id
                print(
                    json.dumps(
                        {
                            "app": name,
                            "algorithm": algorithm,
                            "selected": algorithm == selected,
                            "artifact_bytes": item.data["artifact_bytes"],
                            **{
                                k: v
                                for k, v in metrics.items()
                                if k
                                not in (
                                    "pr_curve",
                                    "roc_curve",
                                    "threshold_analysis",
                                    "false_positive_examples",
                                    "false_negative_examples",
                                )
                            },
                        }
                    )
                )
        db.commit()


def score_deployed(artifact, rows):
    scores, flags, times = [], [], []
    with threadpool_limits(limits=1):
        ml.predict(artifact, rows[:1])
        for row in rows:
            start = perf_counter_ns()
            prediction = ml.predict(artifact, [row])[0]
            times.append((perf_counter_ns() - start) / 1_000_000)
            scores.append(prediction["score"])
            flags.append(prediction["flagged"])
    metrics = ml.evaluation_details(
        np.array([r["label"] != "normal" for r in rows]),
        np.asarray(scores),
        np.asarray(flags),
        rows,
        artifact["features"],
        "normal",
    )
    return {
        **metrics,
        "inference_p50_ms": float(np.median(times)),
        "inference_p95_ms": float(np.quantile(times, 0.95)),
        "evaluation_windows": len(rows),
    }


def compare_registered(only_missing=False):
    """Score the historical and selected signed artifacts on identical synthetic windows."""
    cohorts = None
    with Demo() as db:
        report = []
        for index, name in enumerate(NAMES):
            app = db.scalar(
                select(Application).where(
                    Application.workspace == "synthetic-demo", Application.name == name
                )
            )
            models = list(
                db.scalars(
                    select(Record).where(
                        Record.workspace == app.workspace,
                        Record.app_id == app.id,
                        Record.kind == "models",
                    )
                )
            )
            historical = next(
                m
                for m in models
                if not m.data.get("protocol")
                and m.data.get("algorithm") == "isolation_forest"
            )
            selected = next(
                m
                for m in models
                if m.data.get("protocol") == PROTOCOL
                and m.data.get("validation_selection")
            )
            if only_missing and selected.data.get("same_window_comparison"):
                continue
            if cohorts is None:
                cohorts = prepare()
            rows = [{**r, "app_id": app.id} for r in cohorts[index]["evaluation"][1]]
            outcomes = {}
            for role, model in {"previous": historical, "selected": selected}.items():
                artifact = artifacts.load(model.id, model.data["signature"])
                outcomes[role] = {
                    "model_id": model.id,
                    "algorithm": model.data["algorithm"],
                    **score_deployed(artifact, rows),
                }
            result = {
                "application": name,
                "source": "independent synthetic evaluation seed 431",
                "window_seconds": 300,
                **outcomes,
            }
            selected.data = {
                **selected.data,
                "same_window_comparison": {
                    **result,
                    **{
                        role: {
                            k: v
                            for k, v in m.items()
                            if k
                            not in (
                                "pr_curve",
                                "roc_curve",
                                "threshold_analysis",
                                "false_positive_examples",
                                "false_negative_examples",
                            )
                        }
                        for role, m in outcomes.items()
                    },
                },
            }
            report.append(result)
        db.commit()
        if only_missing:
            if report:
                print(
                    "Saved same-window comparisons for",
                    len(report),
                    "application sandboxes.",
                )
        else:
            print(json.dumps(report, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare", action="store_true")
    args = parser.parse_args()
    if args.compare:
        compare_registered()
    else:
        run()
        compare_registered(only_missing=True)
