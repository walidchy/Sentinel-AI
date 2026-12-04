import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv
from sqlalchemy import (
    JSON,
    Boolean,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
SECRET = os.environ["SECRET_KEY"]
if len(SECRET) < 32 or SECRET.startswith("replace-with"):
    raise RuntimeError("Configure a random SECRET_KEY.")
MAIN_URL = os.environ["DATABASE_URL"]
DEMO_URL = os.environ.get("DEMO_DATABASE_URL", "")
if DEMO_URL and (
    DEMO_URL == MAIN_URL or "demo" not in DEMO_URL.rsplit("/", 1)[-1].lower()
):
    raise RuntimeError("Demo data requires a dedicated database named for the demo.")


def engine(url):
    args = {"pool_pre_ping": True}
    if url.startswith("sqlite"):
        args["connect_args"] = {"check_same_thread": False, "timeout": 15}
    else:
        args.update(pool_size=4, max_overflow=2)
    result = create_engine(url, **args)
    if url.startswith("sqlite"):

        @event.listens_for(result, "connect")
        def foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    return result


primary = engine(MAIN_URL)
demo_engine = engine(DEMO_URL) if DEMO_URL else None
Main = sessionmaker(primary, expire_on_commit=False)
Demo = sessionmaker(demo_engine, expire_on_commit=False)


def uid():
    return uuid4().hex


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


class Base(DeclarativeBase):
    pass


class Identity:
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=uid)
    created: Mapped[str] = mapped_column(String(40), default=now)


class User(Identity, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    password: Mapped[str] = mapped_column(String(256))
    recovery: Mapped[str] = mapped_column(String(128))


class Workspace(Identity, Base):
    __tablename__ = "workspaces"
    name: Mapped[str] = mapped_column(String(100))
    retention: Mapped[int] = mapped_column(default=90)


class Member(Identity, Base):
    __tablename__ = "members"
    workspace: Mapped[str] = mapped_column(ForeignKey("workspaces.id"), index=True)
    user: Mapped[str] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(20))
    __table_args__ = (UniqueConstraint("workspace", "user"),)


class Login(Identity, Base):
    __tablename__ = "user_sessions"
    user: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    expires: Mapped[str] = mapped_column(String(40))


class Application(Identity, Base):
    __tablename__ = "applications"
    workspace: Mapped[str] = mapped_column(ForeignKey("workspaces.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    framework: Mapped[str] = mapped_column(String(50))
    environment: Mapped[str] = mapped_column(String(20))
    description: Mapped[str] = mapped_column(String(500), default="")
    owner: Mapped[str] = mapped_column(String(40))
    key_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    count: Mapped[int] = mapped_column(Integer, default=0)
    last_seen: Mapped[str | None] = mapped_column(String(40))
    active_model: Mapped[str | None] = mapped_column(String(40))


class Event(Identity, Base):
    __tablename__ = "security_events"
    app_id: Mapped[str] = mapped_column(ForeignKey("applications.id"))
    external_id: Mapped[str] = mapped_column(String(64))
    timestamp: Mapped[str] = mapped_column(String(40))
    event_type: Mapped[str] = mapped_column(String(32))
    route: Mapped[str] = mapped_column(String(100))
    method: Mapped[str] = mapped_column(String(12))
    status: Mapped[int] = mapped_column(Integer)
    duration_ms: Mapped[float] = mapped_column()
    auth_result: Mapped[str] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(String(32))
    severity: Mapped[str] = mapped_column(String(16))
    __table_args__ = (
        UniqueConstraint("app_id", "external_id"),
        Index("ix_event_time", "app_id", "timestamp"),
    )


class Record(Identity, Base):
    """Typed workflow documents, always addressed by workspace and kind."""

    __tablename__ = "workflow_records"
    workspace: Mapped[str] = mapped_column(ForeignKey("workspaces.id"))
    app_id: Mapped[str | None] = mapped_column(ForeignKey("applications.id"))
    kind: Mapped[str] = mapped_column(String(32))
    name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(32), default="active")
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    __table_args__ = (Index("ix_records_scope", "workspace", "kind", "created"),)


class DatasetRows(Base):
    __tablename__ = "dataset_windows"
    dataset: Mapped[str] = mapped_column(
        ForeignKey("workflow_records.id", ondelete="CASCADE"), primary_key=True
    )
    rows: Mapped[list] = mapped_column(JSON)


def fields(item, exclude=()):
    return {
        col.name: getattr(item, col.name)
        for col in item.__table__.columns
        if col.name not in exclude
    }


def record(db, workspace, kind, name, data=None, app_id=None, status="active"):
    item = Record(
        workspace=workspace,
        app_id=app_id,
        kind=kind,
        name=name,
        status=status,
        data=data or {},
    )
    db.add(item)
    db.flush()
    return item
