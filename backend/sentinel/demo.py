"""Generate fictional traffic and persist evaluated models in the isolated demo database."""

import argparse
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from random import Random
from time import perf_counter

from . import artifacts, ml
from .db import Application, Demo, Event, Record, Workspace, demo_engine, record
from .monitoring import DEFAULTS, default_rules, evaluate, normalized
from .schemas import InputEvent, Training
from .studio import fit, make_dataset

NAMES = ("LifeOS Sandbox", "AutoSphere Sandbox", "Portfolio Sandbox")


def synthetic(total=51000, seed=42, start=None, cohort=None):
    rng = Random(seed)
    start = start or datetime(2025, 6, 1, tzinfo=timezone.utc)
    routes = (
        "/dashboard",
        "/tasks",
        "/vehicles",
        "/portfolio",
        "/api/v1/search",
        "/api/v1/orders",
    )
    remaining = total
    window = 0
    while remaining:
        hour = (window // 12) % 24
        app = window % 3
        mode = rng.choices(
            ["ordinary", "spike", "slow", "errors", "auth", "volume", "denied"],
            [74, 8, 4, 4, 4, 3, 3],
        )[0]
        start_window = start + timedelta(minutes=(15 if cohort else 5) * window)
        if cohort:
            ordinary = [
                "ordinary",
                "spike",
                "slow",
                "errors",
                "maintenance",
                "password_reset",
                "auth",
                "volume",
                "denied",
            ]
            mode = rng.choices(ordinary, [56, 9, 4, 4, 4, 4, 7, 6, 6])[0]
            # A new mixture of volume and authorization activity is reserved for evaluation.
            if cohort == "evaluation" and rng.random() < 0.025:
                mode = "mixed_access"
            hour = start_window.hour
        modes = {
            "mixed_access": "authorization anomaly",
            "auth": "authentication anomaly",
            "volume": "resource abuse",
            "denied": "authorization anomaly",
        }
        mean = (
            65
            if mode in ("spike", "volume")
            else 20 + 9 * math.sin((hour - 5) * math.pi / 12)
        )
        if cohort:
            mean *= (1, 1.25, 0.75)[app] * (0.8 if start_window.weekday() >= 5 else 1)
            if mode == "maintenance":
                mean *= 0.65
            elif mode == "mixed_access":
                mean *= 1.8
        count = min(remaining, max(4, int(rng.lognormvariate(math.log(mean), 0.42))))
        label = modes.get(mode, "normal")
        failure_chance = (
            rng.uniform(0.22, 0.63) if mode == "auth" else rng.uniform(0.02, 0.20)
        )
        auth_chance = (
            rng.uniform(0.3, 0.78) if mode == "auth" else rng.uniform(0.06, 0.33)
        )
        deny_chance = (
            rng.uniform(0.12, 0.42) if mode == "denied" else rng.uniform(0.004, 0.08)
        )
        if cohort:
            if mode == "password_reset":
                auth_chance, failure_chance = (
                    rng.uniform(0.23, 0.5),
                    rng.uniform(0.12, 0.42),
                )
            if mode == "mixed_access":
                deny_chance = rng.uniform(0.09, 0.28)
        for index in range(count):
            auth = rng.random() < auth_chance
            denied = not auth and rng.random() < deny_chance
            failure = auth and rng.random() < failure_chance
            server_error = not (auth or denied) and rng.random() < (
                0.24 if mode in ("errors", "maintenance") else 0.025
            )
            duration = rng.lognormvariate(
                6.75 if mode in ("slow", "maintenance") else 4.9 + 0.10 * app, 0.65
            )
            route = (
                routes[app]
                if mode == "volume" and rng.random() < 0.63
                else rng.choice(routes)
            )
            yield (
                app,
                label,
                mode,
                {
                    "event_id": f"synthetic-{seed}-{window}-{index}",
                    "timestamp": (
                        start_window
                        + timedelta(seconds=(index + rng.random()) / count * 299)
                    ).isoformat(),
                    "event_type": "authentication"
                    if auth
                    else "authorization"
                    if denied
                    else "error"
                    if server_error
                    else "http",
                    "route": "/auth/login" if auth else route,
                    "method": "POST" if auth or rng.random() < 0.16 else "GET",
                    "status": 401
                    if failure
                    else 403
                    if denied
                    else 503
                    if server_error
                    else 200,
                    "duration_ms": round(duration, 2),
                    "auth_result": "failure"
                    if failure
                    else "success"
                    if auth
                    else "none",
                    "source_id": "fictional-"
                    + str(
                        rng.randint(1, 150) if mode != "auth" else rng.randint(1, 20)
                    ),
                },
            )
        remaining -= count
        window += 1


def seed_demo(total=51000):
    if demo_engine is None:
        raise RuntimeError("Configure a separate demonstration database.")
    with Demo() as db:
        if db.get(Workspace, "synthetic-demo"):
            print("Demo already prepared. Existing models reused.")
            return
        started = perf_counter()
        db.add(Workspace(id="synthetic-demo", name="Sentinel Demo"))
        db.flush()
        apps = []
        for name, framework in zip(NAMES, ("Laravel", "Laravel", "FastAPI")):
            a = Application(
                name=name,
                framework=framework,
                environment="staging",
                description="Fictional application · synthetic evidence",
                workspace="synthetic-demo",
                owner="demo",
            )
            db.add(a)
            db.flush()
            default_rules(db, a)
            apps.append(a)
        generated = list(synthetic(total))
        end = datetime.now(timezone.utc).replace(second=0, microsecond=0)
        end = end.replace(minute=end.minute // 5 * 5)
        last_row = datetime.fromisoformat(generated[-1][3]["timestamp"])
        last_window = last_row.replace(
            minute=last_row.minute // 5 * 5, second=0, microsecond=0
        )
        offset = end - last_window - timedelta(minutes=5)
        start = datetime.fromisoformat(generated[0][3]["timestamp"]) + offset
        by_app = {a.id: [] for a in apps}
        stamps = {a.id: [] for a in apps}
        scenarios = {}
        for index, label, scenario, raw in generated:
            raw["timestamp"] = (
                datetime.fromisoformat(raw["timestamp"]) + offset
            ).isoformat()
            a = apps[index]
            row = normalized(a, InputEvent.model_validate(raw))
            db.add(Event(**row))
            by_app[a.id].append({**row, "label": label})
            stamps[a.id].append(row["timestamp"])
            scenarios[
                (
                    a.id,
                    row["timestamp"][:14]
                    + str(int(row["timestamp"][14:16]) // 5 * 5).zfill(2),
                )
            ] = scenario
        db.flush()
        metrics = {}
        for index, a in enumerate(apps):
            rows = by_app[a.id]
            a.count = len(rows)
            a.last_seen = stamps[a.id][-1]
            ds = make_dataset(
                db, a, a.name + " · event windows", rows, 300, "synthetic demonstration"
            )
            algorithms = (
                (
                    "statistical",
                    "isolation_forest",
                    "logistic_regression",
                    "random_forest",
                    "decision_tree",
                )
                if index == 0
                else ("isolation_forest",)
            )
            for algorithm in algorithms:
                m = fit(db, ds, Training(dataset=ds.id, algorithm=algorithm))
                ev = m.data["evaluation"]
                cutoff = datetime.fromisoformat(ev["evaluation_cutoff"])
                test_rows = [
                    r
                    for r in ml.aggregate(rows, 300)
                    if datetime.fromisoformat(r["window_start"]) >= cutoff
                ]
                truth = [r["label"] != "normal" for r in test_rows]
                rule_flags = [
                    any(
                        r[feature] >= threshold for _, feature, threshold, _ in DEFAULTS
                    )
                    for r in test_rows
                ]
                ev["deterministic_rules"] = ml._rates(truth, rule_flags, rule_flags)
                predictions = ml.predict(
                    artifacts.load(m.id, m.data["signature"]), test_rows
                )
                spike_windows = [
                    i
                    for i, r in enumerate(test_rows)
                    if scenarios.get((a.id, r["window_start"][:16])) == "spike"
                ]
                ev["legitimate_spikes"] = {
                    "windows": len(spike_windows),
                    "flagged": sum(predictions[i]["flagged"] for i in spike_windows),
                }
                m.data = {**m.data, "evaluation": ev}
                if algorithm == "isolation_forest":
                    a.active_model = m.id
                    m.status = "active"
                metrics[f"{a.name}/{algorithm}"] = {
                    **ev,
                    "artifact_bytes": m.data["artifact_bytes"],
                }
            # Evaluate only held-out windows so the seeded alert evidence is independent of fitting.
            cutoff = m.data["evaluation"]["evaluation_cutoff"]
            test_stamps = [
                stamp
                for stamp in stamps[a.id]
                if datetime.fromisoformat(stamp) >= datetime.fromisoformat(cutoff)
            ]
            evaluate(db, a, test_stamps)
        for a in apps:
            related = list(
                db.query(Record)
                .filter_by(workspace=a.workspace, kind="alerts", app_id=a.id)
                .limit(3)
            )
            if related:
                finding = "Review the simulated window against the application's historical request patterns."
                record(
                    db,
                    a.workspace,
                    "incidents",
                    f"Activity review · {a.name}",
                    {
                        "alerts": [r.id for r in related],
                        "severity": related[0].data["severity"],
                        "description": finding,
                        "assignee": "Demo analyst",
                        "timeline": [
                            {
                                "at": related[-1].created,
                                "actor": "Demo analyst",
                                "status": "open",
                                "note": finding,
                            }
                        ],
                        "synthetic": True,
                    },
                    a.id,
                    "open",
                )
        stats = {
            "events": total,
            "alerts": db.query(Record)
            .filter_by(workspace="synthetic-demo", kind="alerts")
            .count(),
            "failures": sum(
                row["auth_result"] == "failure"
                for rows in by_app.values()
                for row in rows
            ),
            "incidents": db.query(Record)
            .filter_by(workspace="synthetic-demo", kind="incidents")
            .count(),
        }
        record(
            db,
            "synthetic-demo",
            "reports",
            "Synthetic activity overview",
            {
                "days": 7,
                "start": start.isoformat(),
                "end": datetime.now(timezone.utc).isoformat(),
                "findings": "Fictional event data and reviewed detector behavior.",
                "metrics": stats,
            },
            status="ready",
        )
        db.commit()
        print(
            json.dumps(
                {
                    "dataset": "synthetic application events",
                    "events": total,
                    "elapsed_seconds": perf_counter() - started,
                    "metrics": metrics,
                },
                default=str,
            )
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--events", type=int, default=51000)
    parser.add_argument("--export", type=Path)
    args = parser.parse_args()
    if not 1000 <= args.events <= 100000:
        parser.error("--events must be within [1000, 100000]")
    if args.export:
        with args.export.open("x", encoding="utf-8") as out:
            for app, label, scenario, row in synthetic(args.events):
                out.write(
                    json.dumps(
                        {
                            **row,
                            "label": label,
                            "application": NAMES[app],
                            "scenario": scenario,
                            "synthetic": True,
                        }
                    )
                    + "\n"
                )
    else:
        seed_demo(args.events)
