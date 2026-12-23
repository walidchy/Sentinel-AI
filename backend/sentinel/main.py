import asyncio
import csv
import io
import os
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from reportlab.pdfgen.canvas import Canvas
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Integer, func, or_, select, text
from sqlalchemy.exc import OperationalError

from . import operations, live
from . import artifacts, auth, feedback, ml, studio, workspaces
from .db import Application, Demo, Event, Main, Record, demo_engine, fields, now, record
from .monitoring import default_rules, ingest
from .schemas import (
    AppForm,
    Batch,
    InputEvent,
    IncidentForm,
    IncidentUpdate,
    ReportForm,
    Review,
    RuleForm,
)
from .security import context, digest, throttle

PREFIX = "/api/v1"
PAGE_KINDS = {
    "alerts",
    "incidents",
    "rules",
    "datasets",
    "models",
    "reports",
    "notifications",
    "jobs",
    "audit",
}


@asynccontextmanager
async def lifespan(_):
    with Main() as db:
        jobs = db.scalars(
            select(Record).where(
                Record.kind == "jobs",
                Record.status.in_(["queued", "running", "cancel requested"]),
            )
        )
        for job in jobs:
            job.status = "interrupted"
        for model in db.scalars(
            select(Record).where(Record.kind == "models", Record.status == "active")
        ):
            artifacts.load(model.id, model.data["signature"])
        db.commit()
    if demo_engine is not None:
        with Demo() as db:
            for model in db.scalars(
                select(Record).where(Record.kind == "models", Record.status == "active")
            ):
                artifacts.load(model.id, model.data["signature"])
    stop = asyncio.Event()
    worker = asyncio.create_task(operations.scheduler(stop))
    try:
        yield
    finally:
        stop.set()
        await worker


app = FastAPI(
    title="Sentinel AI",
    docs_url=PREFIX + "/docs",
    openapi_url=PREFIX + "/openapi.json",
    redoc_url=None,
    lifespan=lifespan,
)
app.include_router(operations.router)
app.include_router(live.router)
app.include_router(auth.router)
app.include_router(studio.router)
app.include_router(feedback.router)
app.include_router(workspaces.router)


body_slots = asyncio.Semaphore(8)


async def read_body(request, limit):
    if request.headers.get("content-encoding", "identity").lower() != "identity":
        return JSONResponse(
            {"detail": "Compressed request bodies are unsupported."}, 415
        )
    raw = bytearray()
    try:
        async with asyncio.timeout(12):
            async for chunk in request.stream():
                if len(raw) + len(chunk) > limit:
                    return JSONResponse(
                        {"detail": "Request exceeds the size limit."}, 413
                    )
                raw.extend(chunk)
    except TimeoutError:
        return JSONResponse({"detail": "Request body timed out."}, 408)
    request._body = bytes(raw)
    return None


@app.middleware("http")
async def protect(request, call_next):
    request_id = secrets.token_hex(12)
    origin = request.headers.get("origin")
    expected = os.getenv(
        "FRONTEND_ORIGIN", "http://127.0.0.1:" + os.getenv("FRONTEND_PORT", "5173")
    )
    request.state.correlation_id = request_id
    response = None
    if (
        request.method not in {"GET", "HEAD", "OPTIONS"}
        and origin
        and origin != expected
    ):
        response = JSONResponse({"detail": "Request origin denied."}, 403)
    elif request.method in {"POST", "PUT", "PATCH"}:
        limit = 4_000_000 if request.url.path.endswith("/datasets/import") else 262144
        if body_slots.locked():
            response = JSONResponse(
                {"detail": "Too many active requests. Try again later."}, 503
            )
        else:
            async with body_slots:
                response = await read_body(request, limit)
                if response is None:
                    response = await call_next(request)
    if response is None:
        response = await call_next(request)
    response.headers.update(
        {
            "X-Request-ID": request_id,
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "same-origin",
            "Cache-Control": "no-store",
        }
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_, exc):
    return JSONResponse(
        {
            "detail": "Check the submitted fields.",
            "fields": [
                {"field": ".".join(map(str, e["loc"])), "type": e["type"]}
                for e in exc.errors()
            ],
        },
        422,
    )


@app.exception_handler(OperationalError)
async def database_unavailable(_, exc):
    return JSONResponse({"detail": "Database unavailable."}, 503)


@app.get(PREFIX + "/health")
def health():
    try:
        with Main() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(503, "Database unavailable.") from None
    return {"status": "ok"}


def app_public(a):
    if a.archived:
        health = "archived"
    elif not a.last_seen:
        health = "waiting for telemetry"
    elif datetime.fromisoformat(a.last_seen) < datetime.now(timezone.utc) - timedelta(
        hours=1
    ):
        health = "telemetry stale"
    else:
        health = "receiving telemetry"
    return {
        **fields(a, ("key_hash",)),
        "credential_active": bool(a.key_hash),
        "health": health,
    }


@app.get(PREFIX + "/applications")
def applications(c=Depends(context)):
    return [
        app_public(a)
        for a in c.db.scalars(
            select(Application)
            .where(Application.workspace == c.ws.id)
            .order_by(Application.created.desc())
        )
    ]


@app.post(PREFIX + "/applications", status_code=201)
def add_application(form: AppForm, c=Depends(context)):
    c.require("owner", "developer")
    key = "sntl_" + secrets.token_urlsafe(32)
    a = Application(
        workspace=c.ws.id,
        owner=c.user,
        key_hash=digest(key, "integration"),
        **form.model_dump(),
    )
    c.db.add(a)
    c.db.flush()
    default_rules(c.db, a)
    c.audit("Application registered", a.id)
    c.db.commit()
    return {**app_public(a), "credential": key}


@app.put(PREFIX + "/applications/{ident}")
def edit_application(ident: str, form: AppForm, c=Depends(context)):
    c.require("owner", "developer")
    a = studio.application(c, ident, True)
    for key, value in form.model_dump().items():
        setattr(a, key, value)
    c.audit("Application updated", ident)
    c.db.commit()
    return app_public(a)


@app.post(PREFIX + "/applications/{ident}/credentials/{operation}")
def manage_application(ident: str, operation: str, c=Depends(context)):
    c.require("owner")
    a = studio.application(c, ident, True)
    result = {}
    if operation == "rotate" and not a.archived:
        key = "sntl_" + secrets.token_urlsafe(32)
        a.key_hash = digest(key, "integration")
        result["credential"] = key
    elif operation == "restore" and a.archived:
        a.archived = False
    elif operation in ("revoke", "archive"):
        a.key_hash = None
        a.archived = a.archived or operation == "archive"
    else:
        raise HTTPException(409, "Application operation unavailable.")
    c.audit("Application " + operation, ident)
    c.db.commit()
    return {**app_public(a), **result}


@app.post(PREFIX + "/ingest/events")
def incoming(
    form: Batch | InputEvent,
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
):
    throttle(("ingest-host", request.client.host if request.client else "local"), 400)
    if (
        not authorization
        or not authorization.startswith("Bearer sntl_")
        or len(authorization) > 120
    ):
        raise HTTPException(401, "Invalid ingestion credential.")
    key = digest(authorization[7:], "integration")
    with Main() as db:
        a = db.scalar(
            select(Application)
            .where(Application.key_hash == key, Application.archived.is_(False))
            .with_for_update()
        )
        if not a:
            raise HTTPException(401, "Invalid ingestion credential.")
        throttle(("ingest-app", a.id), 120)
        result = ingest(db, a, form.events if isinstance(form, Batch) else [form])
        db.commit()
        if result["accepted"]:
            live.notify(a.workspace)
        return result


def event_query(c, app_id=None, days=7):
    if app_id:
        studio.application(c, app_id)
    q = (
        select(Event)
        .join(Application, Application.id == Event.app_id)
        .where(Application.workspace == c.ws.id)
    )
    if days is not None:
        q = q.where(Event.timestamp >= since(days))
    return q.where(Event.app_id == app_id) if app_id else q


def since(days):
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(
        timespec="microseconds"
    )


def filters(query, q, status, severity, source, event_type, min_duration):
    if q:
        query = query.where(Event.route.contains(q, autoescape=True))
    for col, value in [
        (Event.status, status),
        (Event.severity, severity),
        (Event.source, source),
        (Event.event_type, event_type),
    ]:
        if value is not None:
            query = query.where(col == value)
    return (
        query.where(Event.duration_ms >= min_duration)
        if min_duration is not None
        else query
    )


class EventFilters(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    app_id: str | None = Field(None, max_length=40)
    days: int = Field(7, ge=1, le=366)
    q: str = Field("", max_length=100)
    status: int | None = Field(None, ge=100, le=599)
    severity: str | None = Field(None, max_length=20)
    source: str | None = Field(None, max_length=32)
    event_type: str | None = Field(None, max_length=32)
    method: (
        Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] | None
    ) = None
    auth_result: Literal["success", "failure", "none"] | None = None
    min_duration: float | None = Field(None, ge=0, le=600000)
    start: AwareDatetime | None = None
    end: AwareDatetime | None = None
    page: int = Field(1, ge=1, le=10000)


def matching_events(c, params):
    query = filters(
        event_query(c, params.app_id, None if params.start else params.days),
        params.q,
        params.status,
        params.severity,
        params.source,
        params.event_type,
        params.min_duration,
    )
    if params.method:
        query = query.where(Event.method == params.method)
    if params.auth_result:
        query = query.where(Event.auth_result == params.auth_result)
    if params.start and params.end and params.start > params.end:
        raise HTTPException(422, "Start time must precede end time.")
    if params.start:
        query = query.where(
            Event.timestamp
            >= params.start.astimezone(timezone.utc).isoformat(timespec="microseconds")
        )
    if params.end:
        query = query.where(
            Event.timestamp
            <= params.end.astimezone(timezone.utc).isoformat(timespec="microseconds")
        )
    return query


class SavedView(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    filters: EventFilters

    @model_validator(mode="after")
    def valid_interval(self):
        if (
            self.filters.start
            and self.filters.end
            and self.filters.start > self.filters.end
        ):
            raise ValueError("Start time must precede end time.")
        return self


def saved_views(c):
    return select(Record).where(
        Record.workspace == c.ws.id,
        Record.kind == "event_view",
        Record.status == c.user,
    )


@app.get(PREFIX + "/event-views")
def event_views(c=Depends(context)):
    return [
        {"id": r.id, "name": r.name, "filters": r.data["filters"]}
        for r in c.db.scalars(saved_views(c).order_by(Record.name).limit(20))
    ]


@app.put(PREFIX + "/event-views")
def save_view(form: SavedView, c=Depends(context)):
    c.require("owner", "analyst", "developer", "viewer")
    c.db.refresh(c.ws, with_for_update=True)
    if form.filters.app_id:
        studio.application(c, form.filters.app_id)
    rows = list(c.db.scalars(saved_views(c).limit(21)))
    existing = next(
        (r for r in rows if r.name.casefold() == form.name.casefold()), None
    )
    data = {
        "filters": form.filters.model_dump(
            mode="json", exclude={"page"}, exclude_none=True
        )
    }
    if existing:
        existing.data = data
    else:
        if len(rows) >= 20:
            raise HTTPException(409, "Save up to 20 event views per workspace.")
        existing = record(c.db, c.ws.id, "event_view", form.name, data, status=c.user)
    c.db.commit()
    return {"id": existing.id, "name": existing.name, **data}


@app.delete(PREFIX + "/event-views/{ident}")
def delete_view(ident: str, c=Depends(context)):
    c.require("owner", "analyst", "developer", "viewer")
    c.db.refresh(c.ws, with_for_update=True)
    item = c.db.scalar(saved_views(c).where(Record.id == ident))
    if not item:
        raise HTTPException(404, "Saved view not found.")
    c.db.delete(item)
    c.db.commit()
    return {"ok": True}


@app.get(PREFIX + "/search")
def search_records(q: str = Query(min_length=2, max_length=80), c=Depends(context)):
    term = q.strip()
    if len(term) < 2:
        return []
    matches = [
        {"id": a.id, "title": a.name, "page": "applications"}
        for a in c.db.scalars(
            select(Application)
            .where(
                Application.workspace == c.ws.id,
                or_(
                    Application.name.icontains(term, autoescape=True),
                    Application.id == term,
                ),
            )
            .order_by(Application.created.desc())
            .limit(4)
        )
    ]
    for r in c.db.scalars(
        select(Record)
        .where(
            Record.workspace == c.ws.id,
            Record.kind.in_(
                ("alerts", "incidents", "rules", "datasets", "models", "reports")
            ),
            or_(Record.name.icontains(term, autoescape=True), Record.id == term),
        )
        .order_by(Record.created.desc())
        .limit(8)
    ):
        matches.append({"id": r.id, "title": r.name, "page": r.kind})
    return matches


@app.get(PREFIX + "/events")
def events(params: Annotated[EventFilters, Query()], c=Depends(context)):
    query = matching_events(c, params)
    page = params.page
    chunk = list(
        c.db.scalars(
            query.order_by(Event.timestamp.desc(), Event.id.desc())
            .offset((page - 1) * 50)
            .limit(51)
        )
    )
    return {
        "items": [fields(e, ("external_id",)) for e in chunk[:50]],
        "more": len(chunk) > 50,
    }


def failures(source):
    """Responses with an error status and sign-ins that were refused."""
    return func.sum(
        ((source.c.status >= 400) | (source.c.auth_result == "failure")).cast(Integer)
    )


@app.get(PREFIX + "/events/histogram")
def event_histogram(params: Annotated[EventFilters, Query()], c=Depends(context)):
    """Counts of the events that a search finds: hourly up to a week, then daily."""
    sub = matching_events(c, params).subquery()
    until = params.end or datetime.now(timezone.utc)
    start = params.start or until - timedelta(days=params.days)
    hourly = until - start <= timedelta(days=7, minutes=1)
    moment = func.substr(sub.c.timestamp, 1, 13 if hourly else 10).label("moment")
    rows = c.db.execute(
        select(moment, func.count(), failures(sub))
        .group_by("moment")
        .order_by("moment")
    )
    return {
        "unit": "hour" if hourly else "day",
        "items": [
            {"time": when, "count": count, "failed": bad or 0}
            for when, count, bad in rows
        ],
    }


def visible_event(c, ident):
    e = c.db.scalar(
        select(Event)
        .join(Application)
        .where(Application.workspace == c.ws.id, Event.id == ident)
    )
    if not e:
        raise HTTPException(404, "Event not found.")
    return e


@app.get(PREFIX + "/events/{ident}")
def event(ident: str, c=Depends(context)):
    return fields(visible_event(c, ident), ("external_id",))


@app.get(PREFIX + "/events/{ident}/timeline")
def event_timeline(ident: str, c=Depends(context)):
    anchor = visible_event(c, ident)
    stamp = datetime.fromisoformat(anchor.timestamp)
    lower = (stamp - timedelta(minutes=5)).isoformat(timespec="microseconds")
    upper = (stamp + timedelta(minutes=5)).isoformat(timespec="microseconds")
    base = select(Event).where(
        Event.app_id == anchor.app_id,
        Event.id != anchor.id,
        Event.timestamp >= lower,
        Event.timestamp <= upper,
    )
    if anchor.source:
        base = base.where(Event.source == anchor.source)
    before = list(
        c.db.scalars(
            base.where(Event.timestamp < anchor.timestamp)
            .order_by(Event.timestamp.desc(), Event.id.desc())
            .limit(10)
        )
    )
    after = list(
        c.db.scalars(
            base.where(Event.timestamp >= anchor.timestamp)
            .order_by(Event.timestamp, Event.id)
            .limit(10)
        )
    )
    return {
        "source_scoped": bool(anchor.source),
        "items": [
            fields(item, ("external_id",))
            for item in [*reversed(before), anchor, *after]
        ],
    }


def sheet(rows):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    for row in rows:
        writer.writerow(
            [
                "'" + v
                if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@"))
                else v
                for v in row
            ]
        )
    return buffer.getvalue()


@app.get(PREFIX + "/exports/events.csv")
def export_events(params: Annotated[EventFilters, Query()], c=Depends(context)):
    c.require("owner", "analyst")
    cols = [
        "id",
        "timestamp",
        "app_id",
        "event_type",
        "route",
        "status",
        "duration_ms",
        "severity",
    ]
    items = c.db.scalars(
        matching_events(c, params)
        .order_by(Event.timestamp.desc(), Event.id.desc())
        .limit(10000)
    )
    body = sheet([cols] + [[getattr(item, col) for col in cols] for item in items])
    c.audit("Events exported", {"application": params.app_id, "days": params.days})
    c.db.commit()
    return Response(
        body,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sentinel-events.csv"'},
    )


def summaries(c, app_id, days):
    sub = event_query(c, app_id, days).subquery()
    stats = c.db.execute(
        select(
            func.count(),
            func.sum((sub.c.auth_result == "failure").cast(Integer)),
            func.sum((sub.c.status >= 500).cast(Integer)),
            func.avg(sub.c.duration_ms),
        )
    ).one()
    bucket = func.substr(sub.c.timestamp, 1, 13 if days == 1 else 10).label(
        "utc_bucket"
    )
    grouped = c.db.execute(
        select(bucket, func.count()).group_by("utc_bucket").order_by("utc_bucket")
    )
    criteria = [Record.workspace == c.ws.id, Record.created >= since(days)]
    if app_id:
        criteria.append(Record.app_id == app_id)
    severity = Record.data["severity"].as_string()
    severities = c.db.execute(
        select(severity, func.count())
        .where(*criteria, Record.kind == "alerts")
        .group_by(severity)
    ).all()
    states = dict(
        c.db.execute(
            select(Record.status, func.count())
            .where(*criteria, Record.kind == "incidents")
            .group_by(Record.status)
        ).all()
    )

    def recent(kind):
        return [
            {**fields(r), "severity": r.data.get("severity")}
            for r in c.db.scalars(
                select(Record)
                .where(*criteria, Record.kind == kind)
                .order_by(Record.created.desc())
                .limit(8)
            )
        ]

    return {
        "events": stats[0],
        "failures": stats[1] or 0,
        "error_rate": (stats[2] or 0) / max(1, stats[0]),
        "mean_duration_ms": stats[3] or 0,
        "alerts": sum(count for _, count in severities),
        "incidents": sum(
            count
            for state, count in states.items()
            if state not in ("resolved", "closed")
        ),
        "resolved_incidents": states.get("resolved", 0) + states.get("closed", 0),
        "volume": [{"time": moment, "count": count} for moment, count in grouped],
        "severity": [{"name": name, "count": count} for name, count in severities],
        "recent_alerts": recent("alerts"),
        "recent_incidents": recent("incidents"),
    }


def activity(c, app_id, days):
    """Hourly, per-route and per-application counts behind the overview charts."""
    sub = event_query(c, app_id, days).subquery()
    failed = failures(sub)
    hour = func.substr(sub.c.timestamp, 1, 13).label("utc_hour")
    hours = c.db.execute(
        select(hour, func.count(), failed).group_by("utc_hour").order_by("utc_hour")
    )
    routes = c.db.execute(
        select(sub.c.route, func.count(), failed, func.avg(sub.c.duration_ms))
        .group_by(sub.c.route)
        .order_by(failed.desc(), func.count().desc(), sub.c.route)
        .limit(6)
    )
    day = func.substr(sub.c.timestamp, 1, 10).label("utc_day")
    by_app = c.db.execute(
        select(sub.c.app_id, day, func.count())
        .group_by(sub.c.app_id, "utc_day")
        .order_by(sub.c.app_id, "utc_day")
    )
    criteria = [
        Record.workspace == c.ws.id,
        Record.kind == "alerts",
        Record.created >= since(days),
    ]
    if app_id:
        criteria.append(Record.app_id == app_id)
    flagged = c.db.scalars(
        select(Record).where(*criteria).order_by(Record.created.desc()).limit(200)
    )
    return {
        # A month of hours is the longest range that the console draws.
        "hours": [
            {"time": moment, "count": count, "failed": bad or 0}
            for moment, count, bad in hours
        ]
        if days <= 31
        else [],
        "routes": [
            {"route": route, "count": count, "failed": bad or 0, "mean_ms": mean or 0}
            for route, count, bad, mean in routes
        ],
        "app_volume": [
            {"app_id": owner, "time": moment, "count": count}
            for owner, moment, count in by_app
        ],
        "flagged": [
            {
                "id": item.id,
                "name": item.name,
                "severity": item.data.get("severity"),
                "observed": item.data.get("first_observed") or item.created,
            }
            for item in flagged
        ],
    }


@app.get(PREFIX + "/overview")
def overview(
    app_id: str | None = None, days: int = Query(7, ge=1, le=366), c=Depends(context)
):
    apps = applications(c)
    return {
        **summaries(c, app_id, days),
        **activity(c, app_id, days),
        "applications": sum(not a["archived"] for a in apps),
        "apps": apps,
        "recent": [
            fields(e, ("external_id",))
            for e in c.db.scalars(
                event_query(c, app_id, days).order_by(Event.timestamp.desc()).limit(8)
            )
        ],
    }


@app.get(PREFIX + "/sources")
def sources(c=Depends(context)):
    sub = event_query(c, days=30).subquery()
    q = (
        select(
            sub.c.source,
            func.count(),
            func.min(sub.c.timestamp),
            func.max(sub.c.timestamp),
        )
        .where(sub.c.source != "")
        .group_by(sub.c.source)
        .order_by(func.count().desc())
        .limit(100)
    )
    return [
        {"source": source, "events": count, "first_seen": first, "last_seen": last}
        for source, count, first, last in c.db.execute(q)
    ]


@app.get(PREFIX + "/features")
def features(c=Depends(context)):
    return {"features": ml.FEATURES}


@app.get(PREFIX + "/records/{kind}")
def records(
    kind: str,
    limit: int = Query(100, ge=1, le=250),
    offset: int = Query(0, ge=0, le=100000),
    compact: bool = False,
    c=Depends(context),
):
    if kind not in PAGE_KINDS:
        raise HTTPException(404, "Unknown record type.")
    if kind == "audit" and c.role != "owner" and not c.demo:
        raise HTTPException(403, "Workspace owner access required.")
    rows = c.db.scalars(
        select(Record)
        .where(Record.workspace == c.ws.id, Record.kind == kind)
        .order_by(Record.created.desc())
        .offset(offset)
        .limit(limit)
    )
    return [record_payload(item, compact) for item in rows]


_MODEL_COMPARISON_FIELDS = {
    "binary_precision",
    "binary_recall",
    "binary_f1",
    "false_positive_rate",
    "false_negative_rate",
    "pr_auc_average_precision",
    "f1_macro",
    "features",
    "feature_recipe",
    "hyperparameters",
    "training_seconds",
    "inference_ms_per_window",
    "inference_ms_per_flow",
    "evaluation_split",
    "evaluation_method",
}


def record_payload(item, compact=False):
    data = {k: v for k, v in item.data.items() if k != "signature"}
    if compact and item.kind == "models":
        keep = {
            "algorithm",
            "pipeline",
            "dataset_id",
            "dataset_name",
            "artifact_bytes",
            "validation_selection",
        }
        measurements = data.get("evaluation", {})
        data = {k: v for k, v in data.items() if k in keep}
        data["evaluation"] = {
            k: v for k, v in measurements.items() if k in _MODEL_COMPARISON_FIELDS
        }
    elif compact and item.kind == "datasets":
        data = {
            k: v
            for k, v in data.items()
            if k
            in {
                "pipeline",
                "version",
                "source",
                "windows",
                "events",
                "window_seconds",
                "previous_version_id",
            }
        }
    return fields(item) | {"data": data}


@app.get(PREFIX + "/records/{kind}/{ident}")
def record_detail(kind: str, ident: str, c=Depends(context)):
    if kind not in PAGE_KINDS:
        raise HTTPException(404, "Unknown record type.")
    if kind == "audit" and c.role != "owner" and not c.demo:
        raise HTTPException(403, "Workspace owner access required.")
    item = studio.scoped(c, kind, ident)
    response = record_payload(item)
    if kind == "incidents":
        response["data"].update(
            operations.incident_summary(
                operations.linked_alerts(c, item.data.get("alerts", []))
            )
        )
    return response


@app.post(PREFIX + "/applications/{ident}/rules", status_code=201)
def new_rule(ident: str, form: RuleForm, c=Depends(context)):
    c.require("owner", "analyst")
    a = studio.application(c, ident)
    rule = record(
        c.db, c.ws.id, "rules", form.name, form.model_dump(exclude={"name"}), a.id
    )
    c.audit("Rule created", rule.id)
    c.db.commit()
    return fields(rule)


@app.put(PREFIX + "/rules/{ident}")
def update_rule(ident: str, form: RuleForm, c=Depends(context)):
    c.require("owner", "analyst")
    rule = studio.scoped(c, "rules", ident, True)
    rule.name, rule.data = form.name, form.model_dump(exclude={"name"})
    c.audit("Rule updated", ident)
    c.db.commit()
    return fields(rule)


def timeline(item, c, status, note):
    return (
        item.data.get("timeline", [])
        + [{"at": now(), "actor": c.name, "status": status, "note": note}]
    )[-200:]


@app.patch(PREFIX + "/alerts/{ident}")
def review_alert(ident: str, form: Review, c=Depends(context)):
    c.require("owner", "analyst")
    item = studio.scoped(c, "alerts", ident, True)
    if form.assignee is not None:
        name = operations.validate_assignee(c, form.assignee)
        item.data = {**item.data, "assignee": form.assignee, "assignee_name": name}
    item.status = form.status
    item.data = {**item.data, "timeline": timeline(item, c, form.status, form.note)}
    if form.feedback:
        record(
            c.db,
            c.ws.id,
            "feedback",
            form.feedback,
            {"alert": item.id, "reviewer": c.user, "note": form.note},
            item.app_id,
            "reviewed",
        )
        item.data = {**item.data, "feedback": form.feedback}
    c.audit("Alert reviewed", ident)
    c.db.commit()
    return fields(item)


@app.post(PREFIX + "/incidents", status_code=201)
def new_incident(form: IncidentForm, c=Depends(context)):
    c.require("owner", "analyst")
    assignee_name = operations.validate_assignee(c, form.assignee)
    related = [
        studio.scoped(c, "alerts", ident) for ident in dict.fromkeys(form.alerts)
    ]
    data = {
        "alerts": [r.id for r in related],
        "description": form.description,
        "assignee": form.assignee,
        "assignee_name": assignee_name,
        "severity": max(related, key=lambda r: r.data["risk"]).data["severity"],
        "timeline": [
            {"at": now(), "actor": c.name, "status": "open", "note": form.description}
        ],
    }
    item = record(
        c.db, c.ws.id, "incidents", form.name, data, related[0].app_id, "open"
    )
    c.audit("Incident created", item.id)
    c.db.commit()
    return fields(item)


@app.patch(PREFIX + "/incidents/{ident}")
def update_incident(ident: str, form: IncidentUpdate, c=Depends(context)):
    c.require("owner", "analyst")
    item = studio.scoped(c, "incidents", ident, True)
    allowed = {
        "open": {"triaged", "investigating", "resolved"},
        "triaged": {"investigating", "resolved"},
        "investigating": {"contained", "resolved"},
        "contained": {"investigating", "resolved"},
        "resolved": {"closed", "reopened"},
        "closed": {"reopened"},
        "reopened": {"triaged", "investigating", "resolved"},
    }
    if form.status != item.status and form.status not in allowed[item.status]:
        raise HTTPException(409, "Invalid incident status transition.")
    item.status = form.status
    data = {**item.data, "timeline": timeline(item, c, form.status, form.note)}
    if form.assignee is not None:
        assignee_name = operations.validate_assignee(c, form.assignee)
        data.update(assignee=form.assignee, assignee_name=assignee_name)
    if form.status in ("resolved", "closed"):
        data["resolution"] = form.note
    item.data = data
    c.audit("Incident updated", ident)
    c.db.commit()
    return fields(item)


@app.post(PREFIX + "/reports", status_code=201)
def new_report(form: ReportForm, c=Depends(context)):
    c.require("owner", "analyst")
    stats = summaries(c, form.app_id, form.days)
    r = record(
        c.db,
        c.ws.id,
        "reports",
        form.name,
        {
            "days": form.days,
            "start": since(form.days),
            "end": now(),
            "findings": form.findings,
            "metrics": stats,
        },
        form.app_id,
        "ready",
    )
    c.audit("Report generated", r.id)
    c.db.commit()
    return fields(r)


@app.get(PREFIX + "/reports/{ident}/{format}")
def export_report(
    ident: str, format: str, lang: Literal["en", "fr"] = "en", c=Depends(context)
):
    r = studio.scoped(c, "reports", ident)
    c.require("owner", "analyst")
    stats = r.data["metrics"]

    def label(en, fr):
        return fr if lang == "fr" else en

    rows = [
        (label("Report", "Rapport"), r.name),
        (label("From", "Du"), r.data["start"]),
        (label("To", "Au"), r.data["end"]),
        (label("Events", "Événements"), stats["events"]),
        (label("Alerts", "Alertes"), stats["alerts"]),
        (label("Open incidents", "Incidents ouverts"), stats["incidents"]),
        (
            label("Authentication failures", "Échecs d’authentification"),
            stats["failures"],
        ),
        (label("Findings", "Conclusions"), r.data["findings"]),
    ]
    if format == "csv":
        payload = sheet(rows)
    elif format == "pdf":
        import textwrap

        stream = io.BytesIO()
        pdf = Canvas(stream)
        pdf.setTitle(
            label("Sentinel AI Security Report", "Rapport de sécurité Sentinel AI")
        )
        pdf.setFont("Helvetica-Bold", 20)
        pdf.drawString(
            48,
            780,
            label("Sentinel AI | Security report", "Sentinel AI | Rapport de sécurité"),
        )
        pdf.setFont("Helvetica", 11)
        y = 745
        for title, value in rows:
            for line in textwrap.wrap(title + " — " + str(value), 96):
                if y < 48:
                    pdf.showPage()
                    pdf.setFont("Helvetica", 11)
                    y = 782
                pdf.drawString(48, y, line)
                y -= 18
        pdf.save()
        payload = stream.getvalue()
    else:
        raise HTTPException(404, "Unknown export format.")
    c.audit("Report exported", ident)
    c.db.commit()
    return Response(
        payload,
        media_type={"csv": "text/csv", "pdf": "application/pdf"}[format],
        headers={
            "Content-Disposition": f'attachment; filename="sentinel-report.{format}"'
        },
    )


@app.post(PREFIX + "/notifications/{ident}/read")
def read_notification(ident: str, c=Depends(context)):
    c.require("owner", "analyst", "developer", "viewer")
    r = studio.scoped(c, "notifications", ident, True)
    r.status = "read"
    c.db.commit()
    return fields(r)


@app.post(PREFIX + "/retention")
def retention(
    days: int = Query(90, ge=1, le=366), purge: bool = False, c=Depends(context)
):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    c.ws.retention = days
    counts = (
        operations.purge_expired(c.db, c.ws, 2000) if purge else {"events_removed": 0}
    )
    c.audit("Retention updated", {"days": days, **counts})
    c.db.commit()
    return {"days": days, **counts}
