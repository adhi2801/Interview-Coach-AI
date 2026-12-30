# backend/tests/test_migrations.py
# Two migrations with the same parent leave no single newest one, and then the
# server can't start. CI also runs them all on PostgreSQL; this is the quick check.

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

BACKEND = Path(__file__).resolve().parent.parent


def test_the_migrations_form_one_chain():
    config = Config()
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1
