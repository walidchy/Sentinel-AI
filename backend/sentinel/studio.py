import csv
import io
import json
import os
import threading
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import psutil
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, ValidationError
from sqlalchemy import select

from . import artifacts, ml
from .db import Application, DatasetRows, Event, Main, Record, fields, now, record
from .schemas import DatasetForm, InputEvent, Training
from .security import context
from .monitoring import floor_time, ingest, normalized
from .live import notify

router = APIRouter(prefix="/api/v1")
executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="sentinel-training")
slot = threading.BoundedSemaphore(1)
MAX_EVENTS = max(200, min(100000, int(os.getenv("MAX_DATASET_EVENTS", "50000"))))


def scoped(c, kind, ident, lock=False):
    query = select(Record).where(
        Record.workspace == c.ws.id, Record.kind == kind, Record.id == ident
    )
    item = c.db.scalar(query.with_for_update() if lock else query)
    if item is None:
        raise HTTPException(404, "Record not found.")
    return item


def application(c, ident, lock=False):
    query = select(Application).where(
        Application.id == ident, Application.workspace == c.ws.id
    )
    app = c.db.scalar(query.with_for_update() if lock else query)
    if app is None:
        raise HTTPException(404, "Application not found.")
    return app


def make_dataset(db, app, name, events, width, source, duplicates=0):
    rows = ml.aggregate(events, width)
    if not rows:
        raise ValueError("No event windows available.")
    matrix = np.asarray([[r[k] for k in ml.FEATURES] for r in rows])
    desc = {
        key: {
            "min": float(col.min()),
            "mean": float(col.mean()),
            "max": float(col.max()),
            "missing": int(np.isnan(col).sum()),
        }
        for key, col in zip(ml.FEATURES, matrix.T)
    }
    eligible = np.flatnonzero(np.std(matrix, axis=0) > 0)
    correlations = {}
    if len(eligible) > 1:
        coefficients = np.corrcoef(matrix[:, eligible], rowvar=False)
        correlations = {
            f"{ml.FEATURES[a]} ? {ml.FEATURES[b]}": float(coefficients[i, j])
            for i, a in enumerate(eligible)
            for j, b in enumerate(eligible)
            if i < j
        }
    histograms = {}
    for feature, values in zip(ml.FEATURES, matrix.T):
        frequencies, edges = np.histogram(values, bins=min(12, len(rows)))
        histograms[feature] = [
            {"low": float(edges[i]), "high": float(edges[i + 1]), "count": int(n)}
            for i, n in enumerate(frequencies)
        ]
    db.scalar(select(Application.id).where(Application.id == app.id).with_for_update())
    previous = db.scalar(
        select(Record)
        .where(
            Record.workspace == app.workspace,
            Record.kind == "datasets",
            Record.app_id == app.id,
            Record.name == name,
        )
        .order_by(Record.created.desc())
        .limit(1)
    )
    counts = dict(Counter(r.get("label") or "unlabeled" for r in rows))
    item = record(
        db,
        app.workspace,
        "datasets",
        name,
        {
            "source": source,
            "pipeline": "application",
            "version": int(previous.data.get("version", 1)) + 1 if previous else 1,
            "previous_version_id": previous.id if previous else None,
            "histograms": histograms,
            "features": list(ml.FEATURES),
            "window_seconds": width,
            "windows": len(rows),
            "events": len(events),
            "duplicates": duplicates,
            "classes": counts,
            "summary": desc,
            "correlations": correlations,
            "training_eligible": len(rows) >= 4,
            "preview": rows[:8],
        },
        app.id,
        "ready",
    )
    db.add(DatasetRows(dataset=item.id, rows=rows))
    return item


@router.post("/applications/{ident}/datasets", status_code=201)
def snapshot(ident: str, form: DatasetForm, c=Depends(context)):
    c.require("owner", "analyst")
    app = application(c, ident)
    events = list(
        reversed(
            [
                fields(e)
                for e in c.db.scalars(
                    select(Event)
                    .where(Event.app_id == ident)
                    .order_by(Event.timestamp.desc())
                    .limit(MAX_EVENTS)
                )
            ]
        )
    )
    if len(events) == MAX_EVENTS:
        first = floor_time(events[0]["timestamp"], form.window_seconds)
        events = [
            e for e in events if floor_time(e["timestamp"], form.window_seconds) > first
        ]
    try:
        ds = make_dataset(
            c.db, app, form.name, events, form.window_seconds, "authorized application"
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    c.audit("Dataset snapshot created", ds.id)
    c.db.commit()
    return fields(ds)


class ImportForm(DatasetForm):
    format: str = Field(pattern="^(csv|json)$")
    content: str = Field(max_length=3_000_000)
    mapping: dict[str, str] = Field(default_factory=dict, max_length=20)


def parse_import(form, maximum=MAX_EVENTS):
    try:
        raw = (
            csv.DictReader(io.StringIO(form.content))
            if form.format == "csv"
            else json.loads(form.content)
        )
        if isinstance(raw, dict):
            raw = raw["events"]
        clean = []
        seen = set()
        duplicates = 0
        for index, row in enumerate(raw):
            if index >= maximum or not isinstance(row, dict):
                raise ValueError()
            row = {form.mapping.get(k, k): v for k, v in row.items()}
            label = row.pop("label", None)
            item = InputEvent.model_validate(row)
            if item.event_id in seen:
                duplicates += 1
                continue
            seen.add(item.event_id)
            if label:
                if not isinstance(label, str) or label not in {
                    "normal",
                    "authentication anomaly",
                    "resource abuse",
                    "authorization anomaly",
                    "other suspicious",
                }:
                    raise ValueError()
            clean.append((item, label))
        return clean, duplicates
    except (ValueError, TypeError, KeyError, csv.Error, ValidationError) as exc:
        raise HTTPException(
            422,
            "Invalid structured event file. Check mapping, timestamps, labels and limits.",
        ) from exc


@router.post("/applications/{ident}/datasets/import", status_code=201)
def import_data(ident: str, form: ImportForm, c=Depends(context)):
    c.require("owner", "analyst")
    app = application(c, ident)
    parsed, dups = parse_import(form)
    events = [
        {**normalized(app, item), "label": label or None} for item, label in parsed
    ]
    if not events:
        raise HTTPException(422, "Dataset is empty.")
    ds = make_dataset(
        c.db, app, form.name, events, form.window_seconds, "authorized import", dups
    )
    c.audit("Dataset imported", ds.id)
    c.db.commit()
    return fields(ds)


@router.post("/applications/{ident}/events/import", status_code=201)
def import_events(ident: str, form: ImportForm, c=Depends(context)):
    c.require("owner", "analyst")
    parsed, duplicates = parse_import(form, maximum=200)
    if not parsed:
        raise HTTPException(422, "Provide at least one structured event.")
    if any(label for _, label in parsed):
        raise HTTPException(422, "Labels are accepted only in dataset imports.")
    app = application(c, ident, True)
    if app.archived:
        raise HTTPException(409, "This application is archived.")
    counts = ingest(c.db, app, [event for event, _ in parsed])
    counts["duplicates"] += duplicates
    c.audit("Structured events imported", {"application": app.id, **counts})
    c.db.commit()
    if counts["accepted"]:
        notify(c.ws.id)
    return counts


def fit(db, dataset, form, progress=None):
    rows = db.get(DatasetRows, dataset.id).rows
    threads = max(1, min(4, int(os.getenv("ML_THREADS", "1"))))
    process = psutil.Process()
    rss = process.memory_info().rss
    options = {}
    if form.algorithm == "validated_hybrid":
        rules = db.scalars(
            select(Record).where(
                Record.app_id == dataset.app_id, Record.kind == "rules"
            )
        )
        options["rule_thresholds"] = [
            {"feature": rule.data["feature"], "threshold": rule.data["threshold"]}
            for rule in rules
            if rule.data.get("enabled")
            and not rule.data.get("conditions")
            and rule.data.get("comparison", "gte") == "gte"
            and rule.data["threshold"] > 0
            and rule.data["window_seconds"] == dataset.data["window_seconds"]
        ]
    if progress:
        progress("Fitting and evaluating")
    artifact, metrics = ml.train(
        rows,
        form.algorithm,
        features=form.features,
        params=form.params,
        test_fraction=form.test_fraction,
        seed=form.seed,
        threads=threads,
        **options,
    )
    if progress:
        progress("Saving signed model")
    metrics["rss_before_bytes"] = rss
    metrics["rss_after_bytes"] = process.memory_info().rss
    m = record(
        db,
        dataset.workspace,
        "models",
        form.algorithm.replace("_", " ").title(),
        {
            "algorithm": form.algorithm,
            "pipeline": "application",
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            "source": dataset.data["source"],
            "window_seconds": dataset.data["window_seconds"],
            "evaluation": metrics,
        },
        dataset.app_id,
        "evaluated",
    )
    m.data = {**m.data, **artifacts.save(m.id, artifact)}
    return m


def run_job(job_id):
    try:
        with Main() as db:
            job = db.get(Record, job_id)
            if job.status == "cancel requested":
                job.status = "cancelled"
                db.commit()
                return
            job.status = "running"
            db.commit()
            ds = db.get(Record, job.data["dataset"])
            try:

                def stage(name):
                    with Main() as tracking:
                        current = tracking.get(Record, job_id, with_for_update=True)
                        if current.status == "cancel requested":
                            raise InterruptedError("Training cancelled")
                        current.data = {**current.data, "stage": name}
                        tracking.commit()

                model = fit(db, ds, Training(**job.data), stage)
                db.refresh(job, with_for_update=True)
                if job.status == "cancel requested":
                    artifacts.location(model.id).unlink(missing_ok=True)
                    db.delete(model)
                    job.status = "cancelled"
                else:
                    job.status = "completed"
                    job.data = {**job.data, "model": model.id}
            except Exception as exc:
                db.rollback()
                job = db.get(Record, job_id)
                job.status = (
                    "cancelled" if isinstance(exc, InterruptedError) else "failed"
                )
                job.data = {
                    **job.data,
                    "error": str(exc)[:220]
                    if isinstance(exc, ValueError)
                    else "Training could not complete.",
                }
            record(
                db,
                job.workspace,
                "notifications",
                "Training " + job.status,
                {"job": job.id},
                job.app_id,
                "unread",
            )
            db.commit()
    finally:
        slot.release()


@router.post("/training", status_code=202)
def start(form: Training, c=Depends(context)):
    c.require("owner", "analyst")
    ds = scoped(c, "datasets", form.dataset)
    if ds.data.get("pipeline") != "application":
        raise HTTPException(422, "Select an application-event dataset.")
    if not slot.acquire(blocking=False):
        raise HTTPException(409, "Another training job is running.")
    try:
        job = record(
            c.db,
            c.ws.id,
            "jobs",
            form.algorithm.replace("_", " ").title(),
            form.model_dump(),
            ds.app_id,
            "queued",
        )
        c.audit("Training requested", job.id)
        c.db.commit()
        executor.submit(run_job, job.id)
    except Exception:
        slot.release()
        raise
    return fields(job)


@router.post("/jobs/{ident}/cancel")
def cancel(ident: str, c=Depends(context)):
    c.require("owner", "analyst")
    job = scoped(c, "jobs", ident, True)
    if job.status not in ("queued", "running"):
        raise HTTPException(409, "Job is already finished.")
    job.status = "cancel requested"
    c.db.commit()
    return fields(job)


def deployable_model(c, ident):
    model = scoped(c, "models", ident)
    if model.data.get("pipeline") != "application" or not model.data.get(
        "evaluation", {}
    ).get("deployable"):
        raise HTTPException(
            422, "Model is incompatible with application-event deployment."
        )
    app = application(c, model.app_id, True)
    c.db.refresh(model, with_for_update=True)
    if app.archived:
        raise HTTPException(409, "Application is archived.")
    try:
        artifacts.load(model.id, model.data["signature"])
    except (ValueError, OSError, KeyError):
        raise HTTPException(409, "Trusted artifact unavailable.") from None
    return model, app


@router.post("/models/{ident}/approve")
def approve(ident: str, c=Depends(context)):
    c.require("owner")
    model, _ = deployable_model(c, ident)
    if model.status == "evaluated":
        model.data = {**model.data, "approved_at": now(), "approved_by": c.user}
        model.status = "approved"
        c.audit("Model approved", ident)
        c.db.commit()
    return {"state": model.status}


@router.post("/models/{ident}/activate")
def activate(ident: str, c=Depends(context)):
    c.require("owner")
    model, app = deployable_model(c, ident)
    if model.status not in ("approved", "active", "archived"):
        raise HTTPException(409, "Approve the evaluated model before activation.")
    previous = app.active_model
    if previous == model.id:
        return {"active_model": ident, "previous": previous}
    if previous:
        old = c.db.get(Record, previous)
        if old and old.app_id == app.id and old.workspace == app.workspace:
            old.status = "archived"
    rollback = model.status == "archived"
    model.data = {**model.data, "last_activated_at": now()}
    app.active_model = model.id
    model.status = "active"
    c.audit(
        "Model rollback" if rollback else "Model activation",
        {"model": ident, "previous": previous},
    )
    c.db.commit()
    return {"active_model": ident, "previous": previous}


@router.delete("/datasets/{ident}")
def remove_dataset(ident: str, c=Depends(context)):
    c.require("owner")
    ds = scoped(c, "datasets", ident, True)
    if any(
        r.data.get("dataset_id") == ident
        or r.data.get("dataset") == ident
        or r.data.get("previous_version_id") == ident
        for r in c.db.scalars(
            select(Record).where(
                Record.workspace == c.ws.id,
                Record.kind.in_(["models", "jobs", "datasets"]),
            )
        )
    ):
        raise HTTPException(
            409, "An experiment or dataset version references this version."
        )
    c.audit("Dataset deleted", ident)
    c.db.delete(ds)
    c.db.commit()
    return {"ok": True}
