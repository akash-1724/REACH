"""Create account, session, and identity audit storage."""

import sqlalchemy as sa
from alembic import op

revision = "0001_identity"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("username", sa.String(64), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.CheckConstraint("username ~ '^[a-z0-9._-]{3,64}$'", name="account_canonical_username"),
        sa.CheckConstraint(
            "role IN ('affected_individual', 'authorised_caregiver', 'rescue_team', "
            "'volunteer', 'shelter_manager', 'disaster_coordinator', 'administrator')",
            name="account_role",
        ),
        sa.CheckConstraint("version >= 1", name="account_version"),
    )
    bootstrap = op.create_table(
        "bootstrap_state",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.CheckConstraint("id = 1", name="bootstrap_singleton"),
    )
    op.bulk_insert(bootstrap, [{"id": 1, "completed": False}])
    op.create_table(
        "browser_session",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("account.id"), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_index("session_active_account", "browser_session", ["account_id"], postgresql_where=sa.text("revoked_at IS NULL"))
    op.create_table(
        "throttle_counter",
        sa.Column("scope", sa.String(8), primary_key=True),
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("window_start", sa.DateTime(timezone=True), primary_key=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.CheckConstraint("scope IN ('username', 'source')", name="throttle_scope"),
        sa.CheckConstraint("attempts > 0", name="throttle_attempts"),
    )
    op.create_index("throttle_window_start", "throttle_counter", ["window_start"])
    op.create_table(
        "identity_audit_event",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("outcome", sa.String(24), nullable=False),
        sa.Column("actor_id", sa.Uuid()),
        sa.Column("target_id", sa.Uuid()),
        sa.Column("account_version", sa.Integer()),
    )
    op.create_index("identity_audit_occurred_at", "identity_audit_event", ["occurred_at"])


def downgrade() -> None:
    for table in ("identity_audit_event", "throttle_counter", "browser_session", "bootstrap_state", "account"):
        op.drop_table(table)
