"""Starts the server in the Docker image:

    python start.py

First it brings the database up to date: the migrations, the topics, the coding
problems and the question stock. A small free server wakes up many times a day
and that work takes it a minute, so what was done is marked in the database and
skipped until one of the files behind it changes. Only light imports here, for
the same reason."""
import hashlib
import os
import subprocess
import sys
from pathlib import Path

import psycopg

HERE = Path(__file__).resolve().parent
STEPS = (("alembic", "upgrade", "head"), ("scripts.seed_topics",), ("scripts.seed_verified_problems", "all"), ("scripts.question_stock",))
# Everything the steps read.
SOURCES = ("alembic/versions/*.py", "data/*.json", "scripts/seed_*.py", "scripts/question_stock.py", "models.py", "start.py")


def fingerprint(root: Path = HERE) -> str:
    seen = hashlib.sha256()
    for path in sorted({p for pattern in SOURCES for p in root.glob(pattern)}):
        seen.update(path.relative_to(root).as_posix().encode() + b"\0" + hashlib.sha256(path.read_bytes()).digest())
    return seen.hexdigest()


def connect():
    url = os.environ["DATABASE_URL"].replace("postgres://", "postgresql://", 1)
    return psycopg.connect(url, connect_timeout=15)


def prepared(now: str) -> bool:
    try:
        with connect() as db:
            row = db.execute("SELECT fingerprint FROM setup_marks WHERE name = 'database'").fetchone()
    except psycopg.Error as e:  # a new database, or one that is away: the steps will say so
        print("setup mark not read:", type(e).__name__, flush=True)
        return False
    return row is not None and row[0] == now


def prepare(now: str) -> None:
    for step in STEPS:
        subprocess.run([sys.executable, "-m", *step], cwd=HERE, check=True)  # noqa: S603 - the steps above
    with connect() as db:
        db.execute("INSERT INTO setup_marks (name, fingerprint) VALUES ('database', %s)"
                   " ON CONFLICT (name) DO UPDATE SET fingerprint = EXCLUDED.fingerprint", (now,))


def main() -> None:
    now = fingerprint()
    if prepared(now):
        print("database: up to date", flush=True)
    else:
        prepare(now)
    # --proxy-headers and --forwarded-allow-ips: the host ends TLS at a proxy, so
    # without these every request appears to come from the proxy's address.
    # --ws-max-size: one coaching recording is at most 5 MiB (the default is 16).
    os.execv(sys.executable, [sys.executable, "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", os.getenv("PORT", "8000"),  # noqa: S104, S606
                              "--proxy-headers", "--forwarded-allow-ips=*", "--ws-max-size", "6291456"])


if __name__ == "__main__":
    main()
