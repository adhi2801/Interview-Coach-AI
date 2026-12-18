"""add users.is_guest

Revision ID: a7e4c2d9b1f3
Revises: d5e8b2a7c9f1
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a7e4c2d9b1f3"
down_revision: Union[str, Sequence[str], None] = "d5e8b2a7c9f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("is_guest", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("users", "is_guest")
