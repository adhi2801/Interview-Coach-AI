"""add sessions.repo

The candidate's own repository, for an interview about their code.

Revision ID: f6c2a8e4d1b7
Revises: e4b7d1c9a2f6
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f6c2a8e4d1b7"
down_revision: Union[str, Sequence[str], None] = "e4b7d1c9a2f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("sessions", sa.Column("repo", sa.JSON(none_as_null=True), nullable=True))


def downgrade() -> None:
    op.drop_column("sessions", "repo")
