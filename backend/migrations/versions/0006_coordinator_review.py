"""Add scoped coordination projections and action receipts."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006_coordinator_review"
down_revision = "0005_sos_conflict_evidence"
branch_labels = None
depends_on = None


def key(name, table=None, **kwargs):
    args = (sa.ForeignKey(table),) if table else ()
    return sa.Column(name, sa.Uuid(), *args, **kwargs)


def timestamp(name, **kwargs):
    return sa.Column(name, sa.DateTime(timezone=True), **kwargs)


def upgrade() -> None:
    op.create_table(
        "review_scope",
        key("scope_id", "record_scope.id", primary_key=True),
        key("version", nullable=False),
        sa.Column("policy", JSONB()),
        timestamp("last_sweep"),
    )
    op.create_table(
        "review_event",
        key("action_id", primary_key=True),
        sa.Column("sequence", sa.BigInteger(), sa.Identity(), unique=True),
        key("scope_id", "record_scope.id", nullable=False),
        key("actor_id", "account.id"),
        sa.Column("kind", sa.String(32), nullable=False),
        timestamp("at", nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        key("case_id", "incident.id"),
        key("other_id", "incident.id"),
        sa.Column("details", JSONB(), nullable=False),
        sa.Column("command", JSONB()),
    )
    op.create_index("review_event_scope_sequence", "review_event", ["scope_id", "sequence"])
    op.create_table(
        "source_review",
        key("report_id", "source_report.id", primary_key=True),
        key("latest_id", "review_event.action_id", nullable=False),
        key("confirmed_id", "review_event.action_id"),
    )
    op.create_table(
        "review_pair",
        key("low_id", "incident.id", primary_key=True),
        key("high_id", "incident.id", primary_key=True),
        key("scope_id", "record_scope.id", nullable=False),
        key("latest_id", "review_event.action_id", nullable=False),
        sa.CheckConstraint("low_id < high_id", name="review_pair_canonical"),
    )
    op.create_index("review_pair_scope", "review_pair", ["scope_id"])
    op.create_table(
        "case_membership",
        key("member_id", "incident.id", primary_key=True),
        key("anchor_id", "incident.id", nullable=False),
        key("scope_id", "record_scope.id", nullable=False),
        key("link_id", "review_event.action_id", nullable=False),
        sa.CheckConstraint("member_id <> anchor_id", name="case_membership_not_self"),
    )
    op.create_index("case_membership_scope_anchor", "case_membership", ["scope_id", "anchor_id"])
    op.create_table(
        "case_priority",
        key("case_id", "incident.id", primary_key=True),
        key("scope_id", "record_scope.id", nullable=False),
        sa.Column("urgency", sa.String(100)),
        sa.Column("standalone_urgency", sa.String(100)),
        sa.Column("override_position", sa.Integer()),
        key("override_id", "review_event.action_id"),
        sa.CheckConstraint("override_position >= 1", name="case_priority_positive_position"),
    )
    op.create_index("case_priority_scope", "case_priority", ["scope_id"])
    op.create_table(
        "followup_cycle",
        key("case_id", "incident.id", primary_key=True),
        key("scope_id", "record_scope.id", nullable=False),
        key("cycle_id", unique=True, nullable=False),
        timestamp("followed_up_at"),
        timestamp("due_at"),
        timestamp("escalate_at"),
        key("alert_id", unique=True),
        key("alert_anchor_id", "incident.id"),
        timestamp("detected_at"),
        timestamp("alert_due_at"),
        timestamp("alert_escalate_at"),
        timestamp("acknowledged_at"),
        timestamp("escalated_at"),
        sa.CheckConstraint("alert_anchor_id IS NULL OR alert_id IS NOT NULL",
                           name="followup_cycle_active_requires_alert"),
    )
    op.create_index("followup_cycle_due", "followup_cycle", ["scope_id", "due_at"],
                    postgresql_where=sa.text("due_at IS NOT NULL"))
    op.create_index("followup_cycle_active_alert", "followup_cycle", ["scope_id", "alert_anchor_id"],
                    unique=True, postgresql_where=sa.text("alert_anchor_id IS NOT NULL"))


def downgrade() -> None:
    for table in ("followup_cycle", "case_priority", "case_membership", "review_pair", "source_review",
                  "review_event", "review_scope"):
        op.drop_table(table)
