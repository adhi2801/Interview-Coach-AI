"""add drills

Five-minute practice on one topic: the question, the answer and what was met.

Revision ID: a9d4c7b2e6f3
Revises: f6c2a8e4d1b7
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9d4c7b2e6f3"
down_revision: Union[str, Sequence[str], None] = "f6c2a8e4d1b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "drills",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("topic", sa.String(), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=True),
        sa.Column("result", sa.JSON(none_as_null=True), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("answered_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_drills_user_id_topic", "drills", ["user_id", "topic"])


def downgrade() -> None:
    op.drop_index("ix_drills_user_id_topic", table_name="drills")
    op.drop_table("drills")
