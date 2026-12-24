"""add revoked_tokens for per-device logout

Logging out on one device now revokes that one token (by its jti) instead of
only dropping the cookie, so a copied token stops working too. Rows are
deleted once the token would have expired anyway.

Revision ID: e9a3c5d7f1b2
Revises: a7e4c2d9b1f3
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e9a3c5d7f1b2"
down_revision: Union[str, Sequence[str], None] = "a7e4c2d9b1f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "revoked_tokens",
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("jti"),
    )
    op.create_index(op.f("ix_revoked_tokens_expires_at"), "revoked_tokens", ["expires_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_revoked_tokens_expires_at"), table_name="revoked_tokens")
    op.drop_table("revoked_tokens")
