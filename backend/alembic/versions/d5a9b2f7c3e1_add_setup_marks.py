"""add setup marks

What the last start already put in this database (start.py), so that the next
start doesn't do it again.

Revision ID: d5a9b2f7c3e1
Revises: c4f8a1e6d2b9
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d5a9b2f7c3e1"
down_revision: Union[str, Sequence[str], None] = "c4f8a1e6d2b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "setup_marks",
        sa.Column("name", sa.String(length=32), primary_key=True),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("setup_marks")
