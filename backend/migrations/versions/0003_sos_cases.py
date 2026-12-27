"""Add SOS case persistence.

Downgrade permanently destroys all SOS cases, reports, receipts, needs,
history and scope relationships. Use only on disposable synthetic databases.
"""
import sqlalchemy as sa
from alembic import op

revision = "0003_sos_cases"
down_revision = "0002_account_profile"
branch_labels = None
depends_on = None


def upgrade() -> None:
    uuid = sa.Uuid()
    ts = sa.DateTime(timezone=True)
    op.create_table("record_scope", sa.Column("id", uuid, primary_key=True), sa.Column("name", sa.String(100), nullable=False, unique=True))
    op.create_table("household", sa.Column("id", uuid, primary_key=True), sa.Column("scope_id", uuid, sa.ForeignKey("record_scope.id"), nullable=False), sa.Column("label", sa.String(100)))
    op.create_index("ix_household_scope_id", "household", ["scope_id"])
    op.create_table("household_member", sa.Column("household_id", uuid, sa.ForeignKey("household.id"), primary_key=True), sa.Column("user_id", uuid, sa.ForeignKey("account.id"), primary_key=True))
    op.create_table("coordinator_scope", sa.Column("scope_id", uuid, sa.ForeignKey("record_scope.id"), primary_key=True), sa.Column("user_id", uuid, sa.ForeignKey("account.id"), primary_key=True))
    op.create_table("incident", sa.Column("id", uuid, primary_key=True), sa.Column("scope_id", uuid, sa.ForeignKey("record_scope.id"), nullable=False), sa.Column("case_version", sa.Integer, nullable=False, server_default=sa.text("1")), sa.Column("delivery_status", sa.String(32), nullable=False, server_default="received"), sa.Column("team_acceptance_status", sa.String(32), nullable=False, server_default="not_assigned"), sa.Column("rescue_progress_status", sa.String(32), nullable=False, server_default="not_started"), sa.CheckConstraint("case_version >= 1", name="incident_case_version"))
    op.create_index("ix_incident_scope_id", "incident", ["scope_id"])
    op.create_table("source_report", sa.Column("id", uuid, primary_key=True), sa.Column("household_id", uuid, sa.ForeignKey("household.id"), nullable=False), sa.Column("incident_id", uuid, sa.ForeignKey("incident.id"), nullable=False), sa.Column("reporter_id", uuid, sa.ForeignKey("account.id"), nullable=False))
    op.create_index("ix_source_report_household_id", "source_report", ["household_id"])
    op.create_index("ix_source_report_incident_id", "source_report", ["incident_id"])
    op.create_table("source_report_revision", sa.Column("id", uuid, primary_key=True), sa.Column("report_id", uuid, sa.ForeignKey("source_report.id"), nullable=False), sa.Column("report_version", sa.Integer, nullable=False), sa.Column("actor_id", uuid, sa.ForeignKey("account.id"), nullable=False), sa.Column("channel", sa.String(32), nullable=False), sa.Column("is_synthetic", sa.Boolean, nullable=False, server_default=sa.text("false")), sa.Column("created_at", ts, nullable=False), sa.Column("received_at", ts, nullable=False, server_default=sa.func.now()), sa.Column("distress_description", sa.Text, nullable=False), sa.Column("latitude", sa.Float, nullable=False), sa.Column("longitude", sa.Float, nullable=False), sa.Column("location_label", sa.String(200)), sa.Column("household_label", sa.String(100)), sa.Column("contact", sa.String(200)), sa.Column("people_count", sa.Integer, nullable=False), sa.UniqueConstraint("report_id", "report_version", name="source_report_revision_version"), sa.CheckConstraint("report_version >= 1", name="source_report_revision_positive_version"), sa.CheckConstraint("people_count > 0", name="source_report_revision_people_count"))
    op.create_table("intake_message", sa.Column("id", uuid, primary_key=True), sa.Column("report_id", uuid, sa.ForeignKey("source_report.id"), nullable=False), sa.Column("report_version", sa.Integer, nullable=False), sa.Column("actor_id", uuid, sa.ForeignKey("account.id"), nullable=False), sa.Column("normalized_envelope", sa.JSON, nullable=False), sa.Column("case_id", uuid, sa.ForeignKey("incident.id"), nullable=False), sa.Column("accepted_case_version", sa.Integer, nullable=False), sa.Column("received_at", ts, nullable=False, server_default=sa.func.now()), sa.UniqueConstraint("report_id", "report_version", name="intake_message_report_version"), sa.ForeignKeyConstraint(["report_id", "report_version"], ["source_report_revision.report_id", "source_report_revision.report_version"], name="intake_message_revision_fk"), sa.CheckConstraint("report_version >= 1 AND accepted_case_version >= 1", name="intake_message_positive_versions"))
    op.create_table("need_snapshot", sa.Column("id", uuid, primary_key=True), sa.Column("revision_id", uuid, sa.ForeignKey("source_report_revision.id"), nullable=False), sa.Column("category", sa.String(64), nullable=False), sa.Column("confirmation", sa.String(32), nullable=False, server_default="reporter_confirmed"), sa.UniqueConstraint("revision_id", "category", "confirmation", name="need_snapshot_unique"))
    op.create_index("ix_need_snapshot_revision_id", "need_snapshot", ["revision_id"])
    op.create_table("case_event", sa.Column("id", uuid, primary_key=True), sa.Column("incident_id", uuid, sa.ForeignKey("incident.id"), nullable=False), sa.Column("actor_id", uuid, sa.ForeignKey("account.id"), nullable=False), sa.Column("event_type", sa.String(32), nullable=False), sa.Column("reason", sa.String(100)), sa.Column("report_version", sa.Integer), sa.Column("case_version", sa.Integer, nullable=False), sa.Column("occurred_at", ts, nullable=False, server_default=sa.func.now()))
    op.create_index("case_event_incident_time", "case_event", ["incident_id", "occurred_at", "id"])


def downgrade() -> None:
    for table in ("case_event", "need_snapshot", "intake_message", "source_report_revision", "source_report", "incident", "coordinator_scope", "household_member", "household", "record_scope"):
        op.drop_table(table)
