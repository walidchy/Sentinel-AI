import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from pydantic import Field
from sqlalchemy.exc import IntegrityError

from .db import Login, Member, User, Workspace, now
from .schemas import Credentials, Form, Recover, Register
from .security import (
    check_password,
    context,
    database,
    digest,
    dummy_hash,
    hasher,
    issue_session,
    throttle,
)

router = APIRouter(prefix="/api/v1")


def protect(request):
    throttle(("auth", request.client.host if request.client else "local"), 25, 60)


@router.post("/auth/register", status_code=201)
def register(
    form: Register, request: Request, response: Response, db=Depends(database)
):
    protect(request)
    recovery = secrets.token_urlsafe(30)
    user = User(
        name=form.name,
        email=form.email.casefold(),
        password=hasher.hash(form.password),
        recovery=digest(recovery, "recovery"),
    )
    ws = Workspace(name=form.workspace)
    db.add_all([user, ws])
    try:
        db.flush()
        db.add(Member(workspace=ws.id, user=user.id, role="owner"))
        issue_session(db, response, user.id, os.getenv("SECURE_COOKIES") == "1")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Account could not be created.") from None
    return {"workspace": ws.id, "recovery_code": recovery}


@router.post("/auth/login")
def login(
    form: Credentials, request: Request, response: Response, db=Depends(database)
):
    protect(request)
    user = db.scalar(
        select(User).where(User.email == form.email.casefold()).with_for_update()
    )
    if (
        not check_password(user.password if user else dummy_hash, form.password)
        or not user
    ):
        raise HTTPException(401, "Email or password is incorrect.")
    issue_session(db, response, user.id, os.getenv("SECURE_COOKIES") == "1")
    db.commit()
    return {"ok": True}


@router.post("/auth/recover")
def recover(form: Recover, request: Request, db=Depends(database)):
    protect(request)
    user = db.scalar(
        select(User)
        .where(
            User.email == form.email.casefold(),
            User.recovery == digest(form.recovery_code, "recovery"),
        )
        .with_for_update()
    )
    if not user:
        raise HTTPException(400, "Recovery details could not be verified.")
    code = secrets.token_urlsafe(30)
    user.password, user.recovery = hasher.hash(form.password), digest(code, "recovery")
    db.execute(delete(Login).where(Login.user == user.id))
    db.commit()
    return {"recovery_code": code}


@router.post("/auth/logout")
def logout(request: Request, response: Response, db=Depends(database)):
    db.execute(
        delete(Login).where(
            Login.digest == digest(request.cookies.get("sentinel_session", ""))
        )
    )
    db.commit()
    response.delete_cookie("sentinel_session", path="/api")
    return {"ok": True}


@router.get("/me")
def me(c=Depends(context)):
    return {
        "name": c.name,
        "user_id": c.user,
        "workspace": c.ws.name,
        "workspace_id": c.ws.id,
        "role": c.role,
        "demo": c.demo,
        "retention": c.ws.retention,
    }


@router.get("/sessions")
def sessions(request: Request, c=Depends(context)):
    return [
        {
            "id": s.id,
            "created": s.created,
            "expires": s.expires,
            "current": s.digest == digest(request.cookies.get("sentinel_session", "")),
        }
        for s in c.db.scalars(
            select(Login).where(Login.user == c.user, Login.expires > now())
        )
    ]


@router.delete("/sessions/{sid}")
def revoke(sid: str, c=Depends(context)):
    c.db.execute(delete(Login).where(Login.id == sid, Login.user == c.user))
    c.db.commit()
    return {"ok": True}


@router.post("/sessions/revoke-others")
def revoke_others(request: Request, c=Depends(context)):
    c.require("owner", "analyst", "developer", "viewer")
    current = digest(request.cookies.get("sentinel_session", ""))
    c.db.refresh(c.db.get(User, c.user), with_for_update=True)
    count = c.db.execute(
        delete(Login).where(Login.user == c.user, Login.digest != current)
    ).rowcount
    c.audit("Other sessions revoked", {"count": count})
    c.db.commit()
    return {"revoked": count}


class PasswordChange(Form):
    current: str = Field(min_length=12, max_length=128)
    password: str = Field(min_length=12, max_length=128)


@router.put("/profile/password")
def update_password(
    form: PasswordChange, request: Request, response: Response, c=Depends(context)
):
    c.require("owner", "developer", "analyst", "viewer")
    protect(request)
    user = c.db.scalar(select(User).where(User.id == c.user).with_for_update())
    if not check_password(user.password, form.current):
        raise HTTPException(401, "Current password is incorrect.")
    code = secrets.token_urlsafe(30)
    user.password = hasher.hash(form.password)
    user.recovery = digest(code, "recovery")
    c.db.execute(delete(Login).where(Login.user == user.id))
    issue_session(c.db, response, user.id, os.getenv("SECURE_COOKIES") == "1")
    c.audit("Password changed", user.id)
    c.db.commit()
    return {"recovery_code": code}
