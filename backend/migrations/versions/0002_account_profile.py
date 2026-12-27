"""Add optional account profile metadata.

Downgrading irreversibly drops display names and account timestamps. On a
subsequent upgrade, pre-existing rows again have unknown timestamps.
"""

import sqlalchemy as sa
from alembic import op

revision = "0002_account_profile"
down_revision = "0001_identity"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add without defaults first so legacy rows retain unknown timestamps.
    op.add_column("account", sa.Column("display_name", sa.String(100), nullable=True))
    op.add_column("account", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("account", sa.Column("modified_at", sa.DateTime(timezone=True), nullable=True))
    # Subsequent inserts receive database timestamps, including CLI-created accounts.
    op.alter_column("account", "created_at", server_default=sa.func.now())
    op.alter_column("account", "modified_at", server_default=sa.func.now())


def downgrade() -> None:
    op.drop_column("account", "modified_at")
    op.drop_column("account", "created_at")
    op.drop_column("account", "display_name")
