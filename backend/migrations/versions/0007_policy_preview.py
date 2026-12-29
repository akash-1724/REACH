"""One pending policy preview fingerprint per coordinator and scope."""
from alembic import op
import sqlalchemy as sa

revision = "0007_policy_preview"
down_revision = "0006_coordinator_review"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "policy_preview",
        sa.Column("scope_id", sa.Uuid(), sa.ForeignKey("record_scope.id"), primary_key=True),
        sa.Column("actor_id", sa.Uuid(), sa.ForeignKey("account.id"), primary_key=True),
        sa.Column("fingerprint", sa.String(64), nullable=False),
    )


def downgrade():
    op.drop_table("policy_preview")
