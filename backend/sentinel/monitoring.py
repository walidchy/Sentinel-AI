from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from time import perf_counter

from fastapi import HTTPException
from sqlalchemy import select

from .operations import allows_notification
from . import artifacts, ml
from .db import Event, Record, fields, record
from .schemas import clean_route
from .security import digest

DEFAULTS = [
    ("Repeated authentication failures", "failed_auth_count", 8, "high"),
    ("Elevated server error ratio", "server_error_ratio", 0.35, "medium"),
    ("Slow application responses", "mean_duration_ms", 1800, "medium"),
    ("Authorization failures", "denied_count", 8, "high"),
    ("Unusual request volume", "request_count", 160, "medium"),
]


def default_rules(db, app):
    for name, feature, threshold, severity in DEFAULTS:
        record(
            db,
            app.workspace,
            "rules",
            name,
            {
                "feature": feature,
                "threshold": threshold,
                "severity": severity,
                "window_seconds": 300,
                "cooldown_minutes": 15,
                "enabled": True,
            },
            app.id,
        )


def normalized(app, item):
    stamp = item.timestamp.isoformat(timespec="microseconds")
    return dict(
        app_id=app.id,
        external_id=digest(item.event_id, app.id),
        timestamp=stamp,
        event_type=item.event_type,
        route=clean_route(item.route),
        method=item.method,
        status=item.status,
        duration_ms=item.duration_ms,
        auth_result=item.auth_result,
        source=digest(item.source_id, app.id)[:16] if item.source_id else "",
        severity="high"
        if item.status >= 500
        else "medium"
        if item.status >= 400
        else "info",
    )


def floor_time(stamp, seconds):
    return datetime.fromtimestamp(
        int(datetime.fromisoformat(stamp).timestamp()) // seconds * seconds,
        timezone.utc,
    )


def ingest(db, app, batch, detect=True):
    # Caller locks the application row before reading keys and duplicate IDs.
    current = datetime.now(timezone.utc)
    if any(
        not current - timedelta(days=366)
        <= e.timestamp
        <= current + timedelta(minutes=5)
        for e in batch
    ):
        raise HTTPException(422, "Timestamp outside the accepted ingestion range.")
    rows = [normalized(app, e) for e in batch]
    seen = set(
        db.scalars(
            select(Event.external_id).where(
                Event.app_id == app.id,
                Event.external_id.in_([r["external_id"] for r in rows]),
            )
        )
    )
    added = []
    for row in rows:
        if row["external_id"] not in seen:
            seen.add(row["external_id"])
            added.append(Event(**row))
    db.add_all(added)
    db.flush()
    if added:
        app.count += len(added)
        app.last_seen = max([app.last_seen or ""] + [e.timestamp for e in added])
        if detect:
            evaluate(db, app, [e.timestamp for e in added])
    return {"accepted": len(added), "duplicates": len(rows) - len(added)}


def drift_snapshot(model, artifact, window, prediction):
    """Summarize the latest 100 distinct scored windows. Replace updates to partial windows."""
    baseline = artifact["baseline"]
    outside = [
        feature
        for feature, low, high in zip(
            artifact["features"], baseline["p05"], baseline["p95"]
        )
        if not low <= window[feature] <= high
    ]
    recent = dict(model.data.get("recent_windows", {}))
    recent[window["window_start"]] = [
        len(outside) / len(artifact["features"]),
        int(prediction["flagged"]),
        outside,
    ]
    recent = dict(sorted(recent.items())[-100:])
    n = len(recent)
    outside_rate = sum(v[0] for v in recent.values()) / n
    flag_rate = sum(v[1] for v in recent.values()) / n
    reference = model.data["evaluation"].get("flagged_fraction")
    covered = [entry[2] for entry in recent.values() if len(entry) == 3]
    counts = Counter(feature for features in covered for feature in features)
    by_feature = {
        feature: count / len(covered) for feature, count in counts.most_common(8)
    }
    warnings = []
    if n >= 30 and outside_rate > 0.3:
        warnings.append("Feature distribution shift")
    if n >= 30 and reference is not None and abs(flag_rate - reference) > 0.15:
        warnings.append("Model flag-rate shift")
    return {
        "recent_windows": recent,
        "monitoring": {
            "sample_windows": n,
            "mean_outside_training_interval": outside_rate,
            "flag_rate": flag_rate,
            "evaluation_flag_rate": reference,
            "warnings": warnings,
            "feature_sample_windows": len(covered),
            "feature_shift_rates": by_feature,
        },
    }


def measure_conditions(rule, window):
    conditions = [rule, *rule.get("conditions", [])]
    observations = []
    for condition in conditions:
        value = window[condition["feature"]]
        threshold = condition["threshold"]
        comparison = condition.get("comparison", "gte")
        observations.append(
            {
                "feature": condition["feature"],
                "observed": value,
                "threshold": threshold,
                "comparison": comparison,
                "matched": value >= threshold
                if comparison == "gte"
                else value <= threshold,
            }
        )
    combine = any if rule.get("match") == "any" else all
    return combine(o["matched"] for o in observations), observations


def evaluate(db, app, stamps):
    rules = list(
        db.scalars(
            select(Record).where(Record.kind == "rules", Record.app_id == app.id)
        )
    )
    model = db.get(Record, app.active_model) if app.active_model else None
    by_size = defaultdict(list)
    for rule in rules:
        if rule.data["enabled"]:
            by_size[rule.data["window_seconds"]].append(rule)
    if model:
        by_size[model.data["window_seconds"]]
    for size, scoped_rules in by_size.items():
        for start in sorted({floor_time(s, size) for s in stamps}):
            end = start + timedelta(seconds=size)
            begin = start.isoformat(timespec="microseconds")
            events = list(
                db.scalars(
                    select(Event)
                    .where(
                        Event.app_id == app.id,
                        Event.timestamp >= begin,
                        Event.timestamp < end.isoformat(timespec="microseconds"),
                    )
                    .order_by(Event.timestamp)
                    .limit(10001)
                )
            )
            if not events:
                continue
            if len(events) > 10000:
                # A bounded saturation alert preserves awareness without scoring a truncated window.
                alert(
                    db,
                    app,
                    "Window exceeds analysis capacity",
                    "capacity",
                    begin,
                    {"events_sampled": 10000},
                    "high",
                    [e.id for e in events[:15]],
                    15,
                )
                continue
            row = ml.aggregate([fields(e) for e in events], size)[0]
            ids = [e.id for e in events[-20:]]
            matches = []
            for rule in scoped_rules:
                d = rule.data
                hit, evidence = measure_conditions(d, row)
                if hit:
                    matches.append(rule.id)
                    alert(
                        db,
                        app,
                        rule.name,
                        rule.id,
                        begin,
                        {
                            "method": "rule",
                            "feature": d["feature"],
                            "observed": evidence[0]["observed"],
                            "conditions": evidence,
                            "condition_match": d.get("match", "all"),
                            "threshold": d["threshold"],
                            "rule_id": rule.id,
                            "window_seconds": size,
                            "recommendation": "Review the related events and confirm whether this activity was expected.",
                        },
                        d["severity"],
                        ids,
                        d["cooldown_minutes"],
                        notify=d.get("notify", True),
                    )
            if model and model.data["window_seconds"] == size:
                t = perf_counter()
                artifact = artifacts.load(model.id, model.data["signature"])
                prediction = ml.predict(artifact, [row])[0]
                latency = (perf_counter() - t) * 1000
                previous = model.data.get("predictions", 0)
                model.data = {
                    **model.data,
                    **drift_snapshot(model, artifact, row, prediction),
                    "predictions": previous + 1,
                    "last_inference_ms": latency,
                    "flagged": model.data.get("flagged", 0)
                    + int(prediction["flagged"]),
                }
                if prediction["flagged"]:
                    alert(
                        db,
                        app,
                        "Unusual application behavior",
                        model.id,
                        begin,
                        {
                            **prediction,
                            "method": "model",
                            "model": model.id,
                            "matched_rules": matches,
                            "window_seconds": size,
                            "recommendation": "Compare the observed window with recent deployments and traffic changes.",
                        },
                        "high" if matches else "medium",
                        ids,
                        15,
                    )


def alert(
    db, app, name, detector, stamp, details, severity, ids, cooldown, notify=True
):
    earlier = (datetime.fromisoformat(stamp) - timedelta(minutes=cooldown)).isoformat(
        timespec="microseconds"
    )
    candidates = db.scalars(
        select(Record)
        .where(
            Record.kind == "alerts",
            Record.app_id == app.id,
            Record.name == name,
            Record.status.in_(["new", "acknowledged", "investigating", "reopened"]),
        )
        .order_by(Record.created.desc())
        .limit(256)
    )
    for item in candidates:
        if (
            item.data["detector"] == detector
            and earlier <= item.data["last_observed"] <= stamp
        ):
            item.data = {
                **item.data,
                **details,
                "last_observed": stamp,
                "events": list(dict.fromkeys(item.data["events"] + ids))[-50:],
            }
            return item
    score = {"low": 25, "medium": 50, "high": 75, "critical": 95}[severity]
    item = record(
        db,
        app.workspace,
        "alerts",
        name,
        {
            **details,
            "detector": detector,
            "severity": severity,
            "risk": score,
            "events": ids,
            "first_observed": stamp,
            "last_observed": stamp,
            "timeline": [],
        },
        app.id,
        "new",
    )
    if notify and allows_notification(db, app.workspace, severity):
        record(
            db,
            app.workspace,
            "notifications",
            name,
            {"alert": item.id, "severity": severity},
            app.id,
            "unread",
        )
    return item
