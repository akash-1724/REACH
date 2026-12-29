"""Add optional, minimal evidence to SOS conflict events."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005_sos_conflict_evidence"
down_revision = "0004_sos_metadata"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("case_event", sa.Column("conflict_evidence", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("case_event", "conflict_evidence")
