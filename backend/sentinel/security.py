import hashlib
import hmac
import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import Lock

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import (
    Demo,
    Login,
    Main,
    Member,
    SECRET,
    User,
    Workspace,
    demo_engine,
    now,
    record,
)

hasher = PasswordHasher(memory_cost=32768, time_cost=3, parallelism=1)
dummy_hash = hasher.hash(secrets.token_hex(32))
limits = OrderedDict()
guard = Lock()


def digest(value, domain="session"):
    return hmac.new(
        SECRET.encode(), (domain + "\0" + value).encode(), hashlib.sha256
    ).hexdigest()


def throttle(key, maximum, seconds=60):
    t = time.monotonic()
    with guard:
        while limits and next(iter(limits.values()))[0] <= t:
            limits.popitem(last=False)
        expiry, count = limits.get(key, (t + seconds, 0))
        if count >= maximum or (key not in limits and len(limits) >= 10000):
            raise HTTPException(429, "Rate limit reached. Try again later.")
        limits[key] = (expiry, count + 1)


def check_password(encoded, value):
    try:
        return hasher.verify(encoded, value)
    except (VerificationError, InvalidHashError):
        return False


def database(request: Request):
    demo = request.headers.get("x-sentinel-demo") == "1"
    if demo and request.method not in ("GET", "HEAD"):
        raise HTTPException(403, "Demo workspace is read-only.")
    if demo and demo_engine is None:
        raise HTTPException(503, "Demo has not been prepared.")
    with (Demo if demo else Main)() as db:
        yield db


@dataclass
class Context:
    db: Session
    ws: Workspace
    role: str
    user: str
    name: str
    demo: bool
    correlation: str = ""

    def require(self, *roles):
        if self.demo or self.role not in roles:
            raise HTTPException(403, "Your workspace role cannot perform this action.")

    def audit(self, action, target, request_id=""):
        return record(
            self.db,
            self.ws.id,
            "audit",
            action,
            {
                "actor": self.user,
                "target": target,
                "correlation": request_id or self.correlation,
            },
        )


def context(request: Request, db: Session = Depends(database)):
    if request.headers.get("x-sentinel-demo") == "1":
        ws = db.get(Workspace, "synthetic-demo")
        if not ws:
            raise HTTPException(503, "Demo has not been prepared.")
        return Context(db, ws, "viewer", "demo", "Guest analyst", True)
    session = db.scalar(
        select(Login).where(
            Login.digest == digest(request.cookies.get("sentinel_session", "")),
            Login.expires > now(),
        )
    )
    if not session:
        raise HTTPException(401, "Sign in to continue.")
    q = select(Member).where(Member.user == session.user)
    selected = request.headers.get("x-workspace-id")
    if selected:
        q = q.where(Member.workspace == selected)
    member = db.scalar(q.order_by(Member.created))
    if not member:
        raise HTTPException(403, "Workspace access denied.")
    return Context(
        db,
        db.get(Workspace, member.workspace),
        member.role,
        member.user,
        db.get(User, member.user).name,
        False,
        request.state.correlation_id,
    )


def issue_session(db, response: Response, user, secure):
    token = secrets.token_urlsafe(36)
    expires = (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(
        timespec="microseconds"
    )
    db.add(Login(user=user, digest=digest(token), expires=expires))
    response.set_cookie(
        "sentinel_session",
        token,
        max_age=43200,
        httponly=True,
        secure=secure,
        samesite="strict",
        path="/api",
    )
