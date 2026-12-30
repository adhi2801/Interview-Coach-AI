"""add answers.attempt

Tries after the first are practice and don't move the rating. Older answers
to a repeated question are numbered by when they were given.

Revision ID: a3d8b5e1c7f4
Revises: f6c2a8e4d1b7
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a3d8b5e1c7f4"
down_revision: Union[str, Sequence[str], None] = "f6c2a8e4d1b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("answers", sa.Column("attempt", sa.Integer(), nullable=False, server_default="1"))
    op.execute("""
        UPDATE answers SET attempt = numbered.n FROM (
            SELECT id, row_number() OVER (PARTITION BY session_id, md5(question_text) ORDER BY id) AS n FROM answers
        ) AS numbered WHERE numbered.id = answers.id AND numbered.n > 1
    """)


def downgrade() -> None:
    op.drop_column("answers", "attempt")
