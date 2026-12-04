"""Workspace operations and bounded scheduled cleanup."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from io import BytesIO
from textwrap import wrap
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import Field
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy import delete, func, select

from .db import (
    Application,
    Event,
    Main,
    Member,
    Record,
    User,
    Workspace,
    fields,
    now,
    record,
)
from .schemas import Form
from .security import context

router = APIRouter(prefix="/api/v1")
LEVELS = ("low", "medium", "high", "critical")


class Preferences(Form):
    minimum_severity: Literal["low", "medium", "high", "critical"] = "high"
    quiet_start_utc: int = Field(0, ge=0, le=23)
    quiet_end_utc: int = Field(0, ge=0, le=23)
    scheduled_retention: bool = False


def setting(db, workspace):
    return db.scalar(
        select(Record).where(
            Record.workspace == workspace, Record.kind == "operations_preferences"
        )
    )


def allows_notification(db, workspace, severity, hour=None):
    item = setting(db, workspace)
    prefs = Preferences(**(item.data if item else {}))
    hour = datetime.now(timezone.utc).hour if hour is None else hour
    start, end = prefs.quiet_start_utc, prefs.quiet_end_utc
    quiet = start <= hour < end if start <= end else hour >= start or hour < end
    return not quiet and LEVELS.index(severity) >= LEVELS.index(prefs.minimum_severity)


@router.get("/operations/preferences")
def preferences(c=Depends(context)):
    item = setting(c.db, c.ws.id)
    return Preferences(**(item.data if item else {}))


def store_policy(c, item, values):
    if item:
        item.data = values
    else:
        record(c.db, c.ws.id, "operations_preferences", "Workspace operations", values)


@router.put("/operations/preferences")
def save_preferences(form: Preferences, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    item = setting(c.db, c.ws.id)
    store_policy(c, item, form.model_dump())
    c.audit("Operations preferences updated", form.model_dump())
    c.db.commit()
    return form


class NotificationPreferences(Form):
    minimum_severity: Literal["low", "medium", "high", "critical"]
    quiet_start_utc: int = Field(ge=0, le=23)
    quiet_end_utc: int = Field(ge=0, le=23)


@router.patch("/operations/preferences")
def update_notifications(form: NotificationPreferences, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    item = setting(c.db, c.ws.id)
    values = Preferences(**(item.data if item else {})).model_dump()
    values.update(form.model_dump())
    store_policy(c, item, values)
    c.audit("Notification preferences updated", form.model_dump())
    c.db.commit()
    return values


class RetentionPolicy(Form):
    days: int = Field(ge=1, le=366)
    scheduled: bool


@router.put("/operations/retention")
def configure_retention(form: RetentionPolicy, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    c.ws.retention = form.days
    item = setting(c.db, c.ws.id)
    values = Preferences(**(item.data if item else {})).model_dump()
    values["scheduled_retention"] = form.scheduled
    store_policy(c, item, values)
    c.audit("Retention policy saved", form.model_dump())
    c.db.commit()
    return form


def expiry(days):
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(
        timespec="microseconds"
    )


def purge_expired(db, workspace, per_application):
    cutoff = expiry(workspace.retention)
    removed = 0
    for app in db.scalars(
        select(Application)
        .where(Application.workspace == workspace.id)
        .order_by(Application.id)
        .with_for_update()
    ):
        ids = (
            select(Event.id)
            .where(Event.app_id == app.id, Event.timestamp < cutoff)
            .order_by(Event.timestamp)
            .limit(per_application)
        )
        count = db.execute(
            delete(Event)
            .where(Event.id.in_(ids))
            .execution_options(synchronize_session=False)
        ).rowcount
        app.count = max(0, app.count - count)
        removed += count
    return {"events_removed": removed, "cutoff": cutoff}


@router.get("/operations/retention")
def retention_status(days: int = Query(90, ge=1, le=366), c=Depends(context)):
    c.require("owner")
    cutoff = expiry(days)
    count = c.db.scalar(
        select(func.count())
        .select_from(Event)
        .join(Application)
        .where(Application.workspace == c.ws.id, Event.timestamp < cutoff)
    )
    last = c.db.scalar(
        select(Record)
        .where(
            Record.kind == "audit",
            Record.workspace == c.ws.id,
            Record.name == "Scheduled retention cleanup",
        )
        .order_by(Record.created.desc())
        .limit(1)
    )
    return {
        "expired_events": count,
        "cutoff": cutoff,
        "last_scheduled_cleanup": last.created if last else None,
        "last_scheduled_removed": last.data.get("events_removed") if last else None,
    }


def cleanup():
    with Main() as db:
        workspaces = db.scalars(
            select(Record.workspace).where(Record.kind == "operations_preferences")
        ).all()
        db.rollback()
        for workspace in workspaces:
            ws = db.scalar(
                select(Workspace).where(Workspace.id == workspace).with_for_update()
            )
            prefs = setting(db, workspace)
            if ws and prefs and prefs.data.get("scheduled_retention"):
                counts = purge_expired(db, ws, 500)
                if counts["events_removed"]:
                    record(
                        db,
                        workspace,
                        "audit",
                        "Scheduled retention cleanup",
                        {"actor": "scheduler", **counts},
                    )
            db.commit()


async def scheduler(stop):
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
        except TimeoutError:
            try:
                await asyncio.to_thread(cleanup)
            except Exception:
                logging.getLogger(__name__).error("Scheduled retention pass failed")


class Bulk(Form):
    ids: list[str] = Field(min_length=1, max_length=100)


@router.post("/alerts/acknowledge")
def acknowledge(form: Bulk, c=Depends(context)):
    c.require("owner", "analyst")
    ids = sorted(set(form.ids))
    items = list(
        c.db.scalars(
            select(Record)
            .where(
                Record.workspace == c.ws.id, Record.kind == "alerts", Record.id.in_(ids)
            )
            .order_by(Record.id)
            .with_for_update()
        )
    )
    if len(items) != len(ids):
        raise HTTPException(404, "Alert not found.")
    changed = 0
    for item in items:
        if item.status in {"new", "reopened"}:
            item.status = "acknowledged"
            item.data = {
                **item.data,
                "timeline": (
                    item.data.get("timeline", [])
                    + [
                        {
                            "at": now(),
                            "actor": c.name,
                            "status": "acknowledged",
                            "note": "Bulk acknowledgment",
                        }
                    ]
                )[-200:],
            }
            changed += 1
    c.audit("Alerts acknowledged", {"ids": ids, "changed": changed})
    c.db.commit()
    return {"acknowledged": changed}


@router.get("/analysts")
def analysts(c=Depends(context)):
    c.require("owner", "analyst")
    return [
        {"id": u.id, "name": u.name}
        for u in c.db.scalars(
            select(User)
            .join(Member)
            .where(Member.workspace == c.ws.id, Member.role.in_(["owner", "analyst"]))
            .order_by(User.name)
        )
    ]


def validate_assignee(c, ident):
    if not ident:
        return ""
    name = c.db.scalar(
        select(User.name)
        .join(Member)
        .where(
            Member.user == ident,
            Member.workspace == c.ws.id,
            Member.role.in_(["owner", "analyst"]),
        )
    )
    if name is None:
        raise HTTPException(422, "Choose an analyst from this workspace.")
    return name


def incident_summary(alerts):
    return {
        "affected_applications": sorted({r.app_id for r in alerts if r.app_id}),
        "first_observed": min(
            (r.data.get("first_observed") or r.created for r in alerts), default=None
        ),
        "last_observed": max(
            (r.data.get("last_observed") or r.created for r in alerts), default=None
        ),
    }


def linked_alerts(c, ids):
    return list(
        c.db.scalars(
            select(Record)
            .where(
                Record.workspace == c.ws.id, Record.kind == "alerts", Record.id.in_(ids)
            )
            .order_by(Record.created)
        )
    )


def incident_record(c, ident, *, lock=False):
    query = select(Record).where(
        Record.workspace == c.ws.id, Record.kind == "incidents", Record.id == ident
    )
    item = c.db.scalar(query.with_for_update() if lock else query)
    if not item:
        raise HTTPException(404, "Incident not found.")
    return item


class EvidenceSelection(Form):
    alerts: list[str] = Field(default_factory=list, max_length=20)
    preserve: bool = False


@router.post("/incidents/{ident}/evidence")
def attach_evidence(ident: str, form: EvidenceSelection, c=Depends(context)):
    c.require("owner", "analyst")
    incident = incident_record(c, ident, lock=True)
    current = incident.data.get("alerts", [])
    ids = list(dict.fromkeys([*current, *form.alerts]))
    if not ids or len(ids) > 50:
        raise HTTPException(422, "An incident can link up to 50 alerts.")
    alerts = linked_alerts(c, ids)
    if len(alerts) != len(ids):
        raise HTTPException(404, "Alert not found.")
    evidence = list(incident.data.get("preserved_events", []))
    if form.preserve:
        selected = set(form.alerts or ids)
        event_ids = {
            event_id
            for alert in alerts
            if alert.id in selected
            for event_id in alert.data.get("events", [])
        }
        event_ids -= {row["id"] for row in evidence}
        candidates = c.db.scalars(
            select(Event)
            .join(Application)
            .where(Application.workspace == c.ws.id, Event.id.in_(event_ids))
            .order_by(Event.timestamp.desc(), Event.id)
            .limit(61 - len(evidence))
        )
        found = [fields(e, ("external_id", "source")) for e in candidates]
        if len(evidence) + len(found) > 60:
            raise HTTPException(
                409, "Select fewer alerts. An incident can preserve 60 events."
            )
        evidence.extend(found)
    highest = max(alerts, key=lambda alert: alert.data["risk"])
    notes = list(incident.data.get("timeline", []))
    notes.append(
        {
            "at": now(),
            "actor": c.name,
            "status": incident.status,
            "action": "Evidence updated",
            "note": "",
        }
    )
    incident.data = {
        **incident.data,
        "alerts": ids,
        "severity": highest.data["severity"],
        "preserved_events": evidence,
        "timeline": notes[-200:],
    }
    c.audit(
        "Incident evidence updated",
        {
            "incident": ident,
            "alerts_added": len(ids) - len(current),
            "preserved_events": len(evidence),
        },
    )
    c.db.commit()
    return fields(incident)


@router.delete("/incidents/{ident}/evidence")
def release_evidence(ident: str, c=Depends(context)):
    c.require("owner")
    incident = incident_record(c, ident, lock=True)
    evidence = incident.data.get("preserved_events", [])
    incident.data = {**incident.data, "preserved_events": []}
    c.audit("Incident evidence released", {"incident": ident, "count": len(evidence)})
    c.db.commit()
    return {"released": len(evidence)}


@router.get("/incidents/{ident}/pdf")
def incident_pdf(ident: str, lang: Literal["en", "fr"] = "en", c=Depends(context)):
    c.require("owner", "analyst")
    incident = incident_record(c, ident)

    def label(en, fr):
        return fr if lang == "fr" else en

    buffer = BytesIO()
    pdf = Canvas(buffer)
    pdf.setTitle(
        label("Sentinel AI incident investigation", "Investigation Sentinel AI")
    )
    y = 790

    def line(text):
        nonlocal y
        for part in wrap(str(text), 88) or [""]:
            if y < 55:
                pdf.showPage()
                y = 790
            pdf.drawString(48, y, part)
            y -= 16

    line(label("Sentinel AI | Incident investigation", "Sentinel AI | Investigation"))
    line(incident.name)
    line(f"Reference {ident} | {incident.status} | {incident.data.get('severity', '')}")
    line(incident.data.get("description", ""))
    if incident.data.get("resolution"):
        line(label("Resolution", "Résolution"))
        line(incident.data["resolution"])

    line(label("Related alerts and evidence", "Alertes et preuves associées"))
    alerts = c.db.scalars(
        select(Record)
        .where(
            Record.workspace == c.ws.id,
            Record.kind == "alerts",
            Record.id.in_(incident.data.get("alerts", [])),
        )
        .order_by(Record.created)
    )
    for alert in alerts:
        line(
            f"{alert.name} | {alert.id} | first observed {alert.data.get('first_observed', alert.created)}"
        )
        line(alert.data.get("explanation") or alert.data.get("recommendation", ""))
        for evidence in alert.data.get("events", []):
            line("Event " + evidence)
    line(label("Preserved evidence", "Preuves conservées"))
    for evidence in incident.data.get("preserved_events", []):
        line(
            f"{evidence['timestamp']} | {evidence['method']} {evidence['route']} | HTTP {evidence['status']}"
        )
    line(label("Investigation timeline", "Chronologie de l’investigation"))
    for step in incident.data.get("timeline", []):
        line(f"{step['at']} | {step['actor']} | {step['status']}")
        line(step.get("note") or step.get("action", ""))
    pdf.save()
    c.audit("Incident evidence exported", ident)
    c.db.commit()
    return Response(
        buffer.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="sentinel-incident.pdf"'},
    )
