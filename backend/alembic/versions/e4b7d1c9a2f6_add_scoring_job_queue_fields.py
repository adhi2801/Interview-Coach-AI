"""add scoring job queue fields

What a job needs to be picked up again after its process died: the request,
who holds it, until when, and how often it was tried.

Revision ID: e4b7d1c9a2f6
Revises: d8e3a5b9f7c2
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e4b7d1c9a2f6"
down_revision: Union[str, Sequence[str], None] = "d8e3a5b9f7c2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("scoring_jobs", sa.Column("payload", sa.JSON(none_as_null=True), nullable=True))
    op.add_column("scoring_jobs", sa.Column("attempts", sa.Integer(), server_default="0", nullable=False))
    op.add_column("scoring_jobs", sa.Column("claim", sa.String(length=32), nullable=True))
    op.add_column("scoring_jobs", sa.Column("lease_until", sa.DateTime(), nullable=True))
    op.create_index("ix_scoring_jobs_status_created_at", "scoring_jobs", ["status", "created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_scoring_jobs_status_created_at", table_name="scoring_jobs")
    op.drop_column("scoring_jobs", "lease_until")
    op.drop_column("scoring_jobs", "claim")
    op.drop_column("scoring_jobs", "attempts")
    op.drop_column("scoring_jobs", "payload")
