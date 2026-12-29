"""Add nullable structured metadata to accepted SOS revisions."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004_sos_metadata"
down_revision = "0003_sos_cases"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("source_report_revision", sa.Column("reported_metadata", JSONB(), nullable=True))


def downgrade() -> None:
    # Removing the projection drops v2 metadata from revisions.
    op.drop_column("source_report_revision", "reported_metadata")
