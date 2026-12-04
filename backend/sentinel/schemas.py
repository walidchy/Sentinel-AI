import re
from datetime import datetime, timezone
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Form(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


class Credentials(Form):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: str = Field(min_length=12, max_length=128)


class Register(Credentials):
    name: str = Field(min_length=1, max_length=80)
    workspace: str = Field(min_length=1, max_length=100)


class Recover(Credentials):
    recovery_code: str = Field(min_length=20, max_length=128)


class AppForm(Form):
    name: str = Field(min_length=1, max_length=100)
    framework: str = Field(min_length=1, max_length=50)
    environment: Literal["development", "testing", "staging", "production"] = (
        "production"
    )
    description: str = Field(default="", max_length=500)


class InputEvent(Form):
    event_id: str = Field(min_length=1, max_length=100)
    timestamp: datetime
    event_type: Literal[
        "http", "authentication", "error", "authorization", "input_warning"
    ]
    route: str = Field(default="/", max_length=512)
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] = "GET"
    status: int = Field(default=200, ge=100, le=599)
    duration_ms: float = Field(default=0, ge=0, le=600000)
    auth_result: Literal["success", "failure", "none"] = "none"
    source_id: str = Field(default="", max_length=128)

    @field_validator("timestamp")
    @classmethod
    def zoned(cls, value):
        if value.tzinfo is None:
            raise ValueError("Timestamp requires timezone.")
        return value.astimezone(timezone.utc)


class Batch(Form):
    events: list[InputEvent] = Field(min_length=1, max_length=200)


class RuleCondition(Form):
    feature: Literal[
        "failed_auth_count",
        "denied_count",
        "request_count",
        "server_error_ratio",
        "mean_duration_ms",
        "client_error_ratio",
        "max_route_share",
    ]
    threshold: float = Field(ge=0, le=600000)
    comparison: Literal["gte", "lte"] = "gte"


class RuleForm(RuleCondition):
    name: str = Field(min_length=1, max_length=100)
    conditions: list[RuleCondition] = Field(default_factory=list, max_length=4)
    match: Literal["all", "any"] = "all"
    notify: bool = True
    severity: Literal["low", "medium", "high", "critical"] = "high"
    window_seconds: Literal[60, 300, 900] = 300
    cooldown_minutes: int = Field(default=15, ge=0, le=1440)
    enabled: bool = True


class IncidentForm(Form):
    name: str = Field(min_length=1, max_length=150)
    description: str = Field(default="", max_length=1200)
    alerts: list[str] = Field(min_length=1, max_length=50)
    assignee: str = Field(default="", max_length=80)


class Review(Form):
    assignee: str | None = Field(default=None, max_length=40)
    status: Literal[
        "new", "acknowledged", "investigating", "resolved", "dismissed", "reopened"
    ]
    feedback: (
        Literal[
            "confirmed suspicious",
            "benign",
            "false positive",
            "needs investigation",
            "insufficient evidence",
        ]
        | None
    ) = None
    note: str = Field(default="", max_length=1200)


class IncidentUpdate(Form):
    status: Literal[
        "open",
        "triaged",
        "investigating",
        "contained",
        "resolved",
        "closed",
        "reopened",
    ]
    note: str = Field(min_length=1, max_length=1200)
    assignee: str | None = Field(default=None, max_length=40)


class DatasetForm(Form):
    parent_version: str | None = Field(default=None, max_length=40)
    name: str = Field(min_length=1, max_length=100)
    window_seconds: Literal[60, 300, 900] = 300


class Training(Form):
    dataset: str
    algorithm: Literal[
        "statistical",
        "isolation_forest",
        "random_forest",
        "decision_tree",
        "logistic_regression",
        "dbscan",
        "extra_trees",
        "validated_hybrid",
    ]
    features: list[str] | None = Field(default=None, max_length=32)
    params: dict[str, float | int | str] = Field(default_factory=dict, max_length=15)
    seed: int = Field(default=42, ge=0, le=2147483647)
    test_fraction: float = Field(default=0.25, ge=0.1, le=0.45)


class ReportForm(Form):
    name: str = Field(default="Security overview", min_length=1, max_length=120)
    days: int = Field(default=7, ge=1, le=366)
    app_id: str | None = None
    findings: str = Field(default="", max_length=1200)


def clean_route(value):
    # Preserve a small vocabulary of static route segments. Never retain arbitrary user identifiers.
    vocabulary = {
        "api",
        "v1",
        "v2",
        "auth",
        "login",
        "logout",
        "session",
        "dashboard",
        "orders",
        "users",
        "health",
        "tasks",
        "vehicles",
        "projects",
        "assets",
        "portfolio",
        "search",
        "admin",
        "profile",
        "products",
        "checkout",
        "reports",
        "account",
        "bookings",
    }
    parts = re.split(r"[?#]", value, maxsplit=1)[0].strip("/").split("/")
    return "/" + "/".join(p if p in vocabulary else "{id}" for p in parts[:8] if p)
