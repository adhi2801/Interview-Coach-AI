# backend/scoring_queue.py
# Keeps a submitted answer from being lost. The job's row holds everything
# needed to score it, so if the process scoring it dies (a deploy, a crash),
# another picks it up. PostgreSQL is the queue: no extra service to run.
#
# Whoever works on a job holds a short lease on it and keeps renewing it. A
# lease that runs out means its worker is gone. Each claim has its own id, and
# only the current claim may write the result, so a worker that was merely
# slow can never score or rate the same answer a second time.

from __future__ import annotations

import threading
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta

import structlog
from sqlalchemy import and_, or_

from api import services
from database import db_session
from models import ScoringJob
from timeutil import utcnow

logger = structlog.get_logger()

LEASE = timedelta(seconds=45)
RENEW_EVERY_S = 15
MAX_ATTEMPTS = 2  # each one pays the AI again
GIVE_UP_AFTER = timedelta(minutes=3)  # nobody waits longer than this for a score
SWEEP_EVERY_S = 10
# A new job is started by the request that made it; only then is it anyone's.
START_GRACE = timedelta(seconds=15)


@dataclass(frozen=True)
class Work:
    claim: str
    user_id: int
    request: dict


def new_job(session_id: int, *, user_id: int, request: dict, charged: int) -> ScoringJob:
    return ScoringJob(session_id=session_id, status="processing",
                      payload={"user_id": user_id, "request": request, "charged": charged})


def _free(now):
    return or_(ScoringJob.lease_until < now, ScoringJob.lease_until.is_(None))


def claim(job_id: int) -> Work | None:
    """Takes the job, or None if it is finished, taken or out of attempts.
    One conditional UPDATE, so of two workers only one can win."""
    now, claim_id = utcnow(), uuid.uuid4().hex
    with db_session() as db:
        won = db.query(ScoringJob).filter(
            ScoringJob.id == job_id, ScoringJob.status == "processing", ScoringJob.payload.isnot(None),
            ScoringJob.attempts < MAX_ATTEMPTS, _free(now),
        ).update({"claim": claim_id, "lease_until": now + LEASE, "attempts": ScoringJob.attempts + 1},
                 synchronize_session=False)
        db.commit()
        if not won:
            return None
        payload = db.query(ScoringJob.payload).filter(ScoringJob.id == job_id).scalar()
    return Work(claim_id, payload["user_id"], payload["request"])


@contextmanager
def renewing(job_id: int, claim_id: str) -> Iterator[None]:
    """Keeps the lease alive for the block."""
    done = threading.Event()

    def renew():
        while not done.wait(RENEW_EVERY_S):
            try:
                with db_session() as db:
                    db.query(ScoringJob).filter(ScoringJob.id == job_id, ScoringJob.claim == claim_id).update(
                        {"lease_until": utcnow() + LEASE}, synchronize_session=False)
                    db.commit()
            except Exception as e:  # the next renewal is still inside the lease
                logger.warning("scoring_lease_not_renewed", job_id=job_id, error_type=type(e).__name__)

    threading.Thread(target=renew, name=f"scoring-lease-{job_id}", daemon=True).start()
    try:
        yield
    finally:
        done.set()


def fail(job_id: int, reason: str, *, retryable: bool = True, refund: bool = True,
         claim_id: str | None = None) -> bool:
    """Ends the job without a score and gives the allowance back, once. With
    `claim_id`, only if that claim still holds the job."""
    with db_session() as db:
        still_open = db.query(ScoringJob).filter(ScoringJob.id == job_id, ScoringJob.status == "processing")
        if claim_id:
            still_open = still_open.filter(ScoringJob.claim == claim_id)
        job = still_open.first()
        payload = job.payload if job else None
        ended = still_open.update(
            {"status": "failed", "result": {"error": reason, "retryable": retryable}, "payload": None,
             "lease_until": None}, synchronize_session=False)
        db.commit()
    if ended and payload and refund:
        services.refund_token_budget(payload["user_id"], payload["charged"])
    return bool(ended)


def sweep(start: Callable[[int], object]) -> None:
    """One look at the unfinished jobs: starts the abandoned ones, and ends
    those that have waited too long or used up their attempts."""
    now = utcnow()
    with db_session() as db:
        too_old = ScoringJob.created_at < now - GIVE_UP_AFTER
        unfinished = db.query(ScoringJob.id).filter(ScoringJob.status == "processing")
        late = [i for (i,) in unfinished.filter(too_old)]
        abandoned = unfinished.filter(~too_old, ScoringJob.payload.isnot(None), or_(
            ScoringJob.lease_until < now,
            and_(ScoringJob.lease_until.is_(None), ScoringJob.created_at < now - START_GRACE)))
        spent = [i for (i,) in abandoned.filter(ScoringJob.attempts >= MAX_ATTEMPTS)]
        waiting = [i for (i,) in abandoned.filter(ScoringJob.attempts < MAX_ATTEMPTS)]
    for job_id in late:
        if fail(job_id, "Scoring timed out"):
            logger.warning("scoring_job_timed_out", job_id=job_id)
    for job_id in spent:
        if fail(job_id, "Scoring failed"):
            logger.warning("scoring_job_out_of_attempts", job_id=job_id)
    for job_id in waiting:
        logger.info("scoring_job_picked_up", job_id=job_id)
        start(job_id)


class Sweeper:
    """Sweeps in the background for as long as the app runs."""

    def __init__(self, run: Callable[[int], None]):
        self._run = run
        self._stop = threading.Event()
        self._pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="scoring-pickup")

    def start(self) -> None:
        threading.Thread(target=self._loop, name="scoring-sweeper", daemon=True).start()

    def stop(self) -> None:
        self._stop.set()
        self._pool.shutdown(wait=False, cancel_futures=True)

    def _loop(self) -> None:
        while not self._stop.wait(SWEEP_EVERY_S):
            try:
                sweep(lambda job_id: self._pool.submit(self._run, job_id))
            except Exception as e:  # the database is away; the next sweep tries again
                logger.warning("scoring_sweep_failed", error_type=type(e).__name__)
