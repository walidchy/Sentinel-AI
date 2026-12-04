"""Workspace operations and bounded scheduled cleanup."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from io import BytesIO
from textwrap import wrap
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import Field
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy import delete, select

from .db import Application, Event, Main, Member, Record, User, Workspace, now, record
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


@router.put("/operations/preferences")
def save_preferences(form: Preferences, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    item = setting(c.db, c.ws.id)
    if item:
        item.data = form.model_dump()
    else:
        record(
            c.db,
            c.ws.id,
            "operations_preferences",
            "Workspace operations",
            form.model_dump(),
        )
    c.audit("Operations preferences updated", form.model_dump())
    c.db.commit()
    return form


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
                cutoff = (
                    datetime.now(timezone.utc) - timedelta(days=ws.retention)
                ).isoformat(timespec="microseconds")
                removed = 0
                for app in db.scalars(
                    select(Application)
                    .where(Application.workspace == workspace)
                    .order_by(Application.id)
                    .with_for_update()
                ):
                    ids = (
                        select(Event.id)
                        .where(Event.app_id == app.id, Event.timestamp < cutoff)
                        .order_by(Event.timestamp)
                        .limit(500)
                    )
                    count = db.execute(
                        delete(Event)
                        .where(Event.id.in_(ids))
                        .execution_options(synchronize_session=False)
                    ).rowcount
                    app.count = max(0, app.count - count)
                    removed += count
                if removed:
                    record(
                        db,
                        workspace,
                        "audit",
                        "Scheduled retention cleanup",
                        {
                            "actor": "scheduler",
                            "events_removed": removed,
                            "cutoff": cutoff,
                        },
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
    if ident and not c.db.scalar(
        select(Member.id).where(
            Member.user == ident,
            Member.workspace == c.ws.id,
            Member.role.in_(["owner", "analyst"]),
        )
    ):
        raise HTTPException(422, "Choose an analyst from this workspace.")


@router.get("/incidents/{ident}/pdf")
def incident_pdf(ident: str, c=Depends(context)):
    c.require("owner", "analyst")
    incident = c.db.scalar(
        select(Record).where(
            Record.workspace == c.ws.id, Record.kind == "incidents", Record.id == ident
        )
    )
    if not incident:
        raise HTTPException(404, "Incident not found.")
    buffer = BytesIO()
    pdf = Canvas(buffer)
    pdf.setTitle("Sentinel AI incident investigation")
    y = 790

    def line(text):
        nonlocal y
        for part in wrap(str(text), 88) or [""]:
            if y < 55:
                pdf.showPage()
                y = 790
            pdf.drawString(48, y, part)
            y -= 16

    line("Sentinel AI | Incident investigation")
    line(incident.name)
    line(f"Reference {ident} | {incident.status} | {incident.data.get('severity', '')}")
    line(incident.data.get("description", ""))
    line("Related alerts and evidence")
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
    line("Investigation timeline")
    for step in incident.data.get("timeline", []):
        line(f"{step['at']} | {step['actor']} | {step['status']}")
        line(step.get("note", ""))
    pdf.save()
    c.audit("Incident evidence exported", ident)
    c.db.commit()
    return Response(
        buffer.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="sentinel-incident.pdf"'},
    )
