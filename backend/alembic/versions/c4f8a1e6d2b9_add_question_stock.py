"""add question stock

Interview questions that passed every check, kept for the next person they fit.

Revision ID: c4f8a1e6d2b9
Revises: b7e3d9f1a5c2
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c4f8a1e6d2b9"
down_revision: Union[str, Sequence[str], None] = "b7e3d9f1a5c2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "question_stock",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("company", sa.String(), nullable=False),
        sa.Column("persona", sa.String(), nullable=False),
        sa.Column("family", sa.String(), nullable=False),
        sa.Column("skill", sa.String(), nullable=False),
        sa.Column("level", sa.String(), nullable=False),
        sa.Column("topic", sa.String(), nullable=False),
        sa.Column("question", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_question_stock_fits", "question_stock", ["company", "persona", "family", "skill", "level", "topic"])


def downgrade() -> None:
    op.drop_index("ix_question_stock_fits", table_name="question_stock")
    op.drop_table("question_stock")
