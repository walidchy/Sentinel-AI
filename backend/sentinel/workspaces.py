from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import select
from typing import Literal

from .db import Member, User, Workspace
from .schemas import Form
from .security import context

router = APIRouter(prefix="/api/v1")


class Name(Form):
    name: str = Field(min_length=1, max_length=100)


class Membership(Form):
    email: str = Field(max_length=254)
    role: Literal["analyst", "developer", "viewer"]


@router.get("/workspaces")
def workspaces(c=Depends(context)):
    if c.demo:
        return [{"id": c.ws.id, "name": c.ws.name, "role": c.role}]
    statement = (
        select(Workspace, Member)
        .join(Member)
        .where(Member.user == c.user)
        .order_by(Member.created)
    )
    return [
        {"id": w.id, "name": w.name, "role": m.role} for w, m in c.db.execute(statement)
    ]


@router.post("/workspaces", status_code=201)
def new_workspace(form: Name, c=Depends(context)):
    c.require("owner", "developer", "analyst", "viewer")
    ws = Workspace(name=form.name)
    c.db.add(ws)
    c.db.flush()
    c.db.add(Member(workspace=ws.id, user=c.user, role="owner"))
    c.db.commit()
    return {"id": ws.id, "name": ws.name, "role": "owner"}


@router.put("/workspaces/current")
def rename_workspace(form: Name, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    c.ws.name = form.name
    c.audit("Workspace renamed", c.ws.id)
    c.db.commit()
    return {"id": c.ws.id, "name": c.ws.name, "role": c.role}


@router.get("/members")
def members(c=Depends(context)):
    if c.role != "owner" or c.demo:
        raise HTTPException(403, "Workspace owner access required.")
    query = select(Member, User).join(User).where(Member.workspace == c.ws.id)
    return [
        {"id": m.id, "name": u.name, "email": u.email, "role": m.role}
        for m, u in c.db.execute(query)
    ]


@router.put("/members")
def set_member(form: Membership, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    user = c.db.scalar(select(User).where(User.email == form.email.casefold()))
    if not user:
        raise HTTPException(404, "No registered user with that email.")
    old = c.db.scalar(
        select(Member).where(Member.workspace == c.ws.id, Member.user == user.id)
    )
    if old and old.role == "owner":
        raise HTTPException(409, "Workspace owner membership is fixed.")
    if old:
        old.role = form.role
    else:
        c.db.add(Member(workspace=c.ws.id, user=user.id, role=form.role))
    c.audit("Workspace role set", {"user": user.id, "role": form.role})
    c.db.commit()
    return {"ok": True}


@router.delete("/members/{ident}")
def remove_member(ident: str, c=Depends(context)):
    c.require("owner")
    c.db.refresh(c.ws, with_for_update=True)
    member = c.db.scalar(
        select(Member).where(
            Member.id == ident, Member.workspace == c.ws.id, Member.role != "owner"
        )
    )
    if not member:
        raise HTTPException(404, "Editable membership unavailable.")
    c.audit("Workspace member removed", member.user)
    c.db.delete(member)
    c.db.commit()
    return {"ok": True}


@router.put("/profile")
def update_profile(form: Name, c=Depends(context)):
    c.require("owner", "analyst", "developer", "viewer")
    if len(form.name) > 80:
        raise HTTPException(422, "Name must be 80 characters or fewer.")
    user = c.db.get(User, c.user)
    user.name = form.name
    c.db.commit()
    return {"name": user.name}
