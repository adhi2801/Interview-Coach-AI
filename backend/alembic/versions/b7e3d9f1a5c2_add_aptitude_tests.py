"""add aptitude tests

Each row is one test or practice set: what was asked, what was chosen, how long it took.

Revision ID: b7e3d9f1a5c2
Revises: a9d4c7b2e6f3
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b7e3d9f1a5c2"
down_revision: Union[str, Sequence[str], None] = "a9d4c7b2e6f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "aptitude_tests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mode", sa.String(), nullable=False),
        sa.Column("sections", sa.JSON(), nullable=False),
        sa.Column("length", sa.Integer(), nullable=False),
        sa.Column("asked", sa.JSON(), nullable=False),
        sa.Column("current", sa.JSON(none_as_null=True), nullable=True),
        sa.Column("shown_at", sa.DateTime(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_aptitude_tests_user_id", "aptitude_tests", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_aptitude_tests_user_id", table_name="aptitude_tests")
    op.drop_table("aptitude_tests")
