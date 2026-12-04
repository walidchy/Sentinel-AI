"""Initial local workspace schema."""

from alembic import op
import sqlalchemy as sa

revision = "0001_core"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    def identity():
        return [
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("created", sa.String(40), nullable=False),
        ]

    def col(name, size):
        return sa.Column(name, sa.String(size), nullable=False)

    def fk(name, table, nullable=False):
        return sa.Column(
            name, sa.String(40), sa.ForeignKey(table + ".id"), nullable=nullable
        )

    op.create_table(
        "users",
        *identity(),
        col("email", 254),
        col("name", 80),
        col("password", 256),
        col("recovery", 128),
        sa.UniqueConstraint("email"),
    )
    op.create_table(
        "workspaces",
        *identity(),
        col("name", 100),
        sa.Column("retention", sa.Integer, nullable=False),
    )
    op.create_table(
        "members",
        *identity(),
        fk("workspace", "workspaces"),
        fk("user", "users"),
        col("role", 20),
        sa.UniqueConstraint("workspace", "user"),
    )
    op.create_index("ix_members_workspace", "members", ["workspace"])
    op.create_table(
        "user_sessions",
        *identity(),
        fk("user", "users"),
        col("digest", 64),
        col("expires", 40),
        sa.UniqueConstraint("digest"),
    )
    op.create_index("ix_user_sessions_user", "user_sessions", ["user"])
    op.create_table(
        "applications",
        *identity(),
        fk("workspace", "workspaces"),
        col("name", 100),
        col("framework", 50),
        col("environment", 20),
        col("description", 500),
        col("owner", 40),
        sa.Column("key_hash", sa.String(64), unique=True),
        sa.Column("archived", sa.Boolean, nullable=False),
        sa.Column("count", sa.Integer, nullable=False),
        sa.Column("last_seen", sa.String(40)),
        sa.Column("active_model", sa.String(40)),
    )
    op.create_index("ix_applications_workspace", "applications", ["workspace"])
    op.create_table(
        "security_events",
        *identity(),
        fk("app_id", "applications"),
        col("external_id", 64),
        col("timestamp", 40),
        col("event_type", 32),
        col("route", 100),
        col("method", 12),
        sa.Column("status", sa.Integer, nullable=False),
        sa.Column("duration_ms", sa.Float, nullable=False),
        col("auth_result", 16),
        col("source", 32),
        col("severity", 16),
        sa.UniqueConstraint("app_id", "external_id"),
    )
    op.create_index("ix_event_time", "security_events", ["app_id", "timestamp"])
    op.create_table(
        "workflow_records",
        *identity(),
        fk("workspace", "workspaces"),
        fk("app_id", "applications", True),
        col("kind", 32),
        col("name", 160),
        col("status", 32),
        sa.Column("data", sa.JSON, nullable=False),
    )
    op.create_index(
        "ix_records_scope", "workflow_records", ["workspace", "kind", "created"]
    )
    op.create_table(
        "dataset_windows",
        sa.Column(
            "dataset",
            sa.String(40),
            sa.ForeignKey("workflow_records.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("rows", sa.JSON, nullable=False),
    )


def downgrade():
    raise RuntimeError("Use an explicitly reviewed restore procedure.")
