from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import select

from .db import Event, Record, fields
from .monitoring import floor_time
from .schemas import Form
from .security import context
from .studio import application, make_dataset, scoped

router = APIRouter(prefix="/api/v1")


class ReviewedDataset(Form):
    name: str = Field(min_length=1, max_length=100)
    feedback_ids: list[str] = Field(min_length=1, max_length=200)


@router.get("/feedback")
def feedback(c=Depends(context)):
    if c.role not in {"owner", "analyst"} or c.demo:
        raise HTTPException(403, "Analyst access required.")
    q = (
        select(Record)
        .where(Record.workspace == c.ws.id, Record.kind == "feedback")
        .order_by(Record.created.desc())
        .limit(200)
    )
    return [fields(r) for r in c.db.scalars(q)]


@router.post("/applications/{ident}/datasets/approved-feedback", status_code=201)
def approved(ident: str, form: ReviewedDataset, c=Depends(context)):
    c.require("owner")
    app = application(c, ident)
    windows = {}
    for item_id in dict.fromkeys(form.feedback_ids):
        item = scoped(c, "feedback", item_id)
        alert = scoped(c, "alerts", item.data["alert"])
        if alert.app_id != app.id or item.name not in (
            "confirmed suspicious",
            "benign",
            "false positive",
        ):
            raise HTTPException(422, "Select reviewed evidence for this application.")
        stamp = floor_time(alert.data["first_observed"], 300)
        label = "other suspicious" if item.name == "confirmed suspicious" else "normal"
        if stamp in windows and windows[stamp] != label:
            raise HTTPException(422, "Conflicting reviews for one evidence window.")
        windows[stamp] = label
    rows = []
    for start, label in windows.items():
        end = start + timedelta(minutes=5)
        q = (
            select(Event)
            .where(
                Event.app_id == app.id,
                Event.timestamp >= start.isoformat(timespec="microseconds"),
                Event.timestamp < end.isoformat(timespec="microseconds"),
            )
            .limit(2001)
        )
        events = list(c.db.scalars(q))
        if not events or len(events) > 2000:
            raise HTTPException(
                422,
                "A selected evidence window has expired or exceeds the analysis limit.",
            )
        rows.extend({**fields(e), "label": label} for e in events)
        if len(rows) > 50000:
            raise HTTPException(413, "Select fewer evidence windows.")
    ds = make_dataset(
        c.db, app, form.name, rows, 300, "owner-approved analyst feedback"
    )
    c.audit(
        "Reviewed feedback approved for training",
        {"dataset": ds.id, "feedback_ids": form.feedback_ids},
    )
    c.db.commit()
    return fields(ds)
