# backend/api/idempotency.py
# Retry-safe requests. A client sends the same Idempotency-Key header with
# every retry of one action; the action happens once and every retry gets the
# first answer back. Requests without the header are not affected.
#
#   with once(request, user_id, payload) as attempt:
#       if attempt.replay:
#           return attempt.replay
#       ...slow work...
#       attempt.save(db, response)   # in the same transaction as the writes
#       db.commit()
#       return response
#
# Saving the answer in the transaction that moves the rating is what makes
# "once" true: after a crash either both are stored or neither is. A failed
# request stores nothing, so it can be retried with the same key. The decisions
# and sources are in docs/upgrade/BACKEND_RESEARCH.md.

from __future__ import annotations

import hashlib
import json
import re
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta

import structlog
from fastapi import Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from api.errors import APIError
from database import db_session
from models import IdempotencyKey
from timeutil import utcnow

logger = structlog.get_logger()

HEADER = "Idempotency-Key"
REPLAYED_HEADER = "Idempotent-Replayed"
# Long enough that keys cannot collide or be guessed; a UUID fits.
_VALID_KEY = re.compile(r"[A-Za-z0-9_-]{16,128}")
KEEP = timedelta(hours=24)
# After this a claim with no answer belongs to a process that died. Longer
# than the slowest request can take. If one is somehow still running, save()
# stops it from committing.
CLAIM_TIMEOUT = timedelta(minutes=5)
# A run's output can be megabytes. Past this it is not kept, and a retry of an
# action that writes nothing else simply runs again.
MAX_SAVED_CHARS = 64 * 1024


def _in_progress() -> APIError:
    return APIError(409, "This request is still being processed. Please wait a moment.",
                    code="request_in_progress", headers={"Retry-After": "2"})


class Attempt:
    """The first run of an action (replay is None), or a repeat of a finished one."""

    def __init__(self, user_id: int, key: str | None = None, claim: str | None = None,
                 replay: JSONResponse | None = None):
        self.user_id = user_id
        self.key = key
        self.claim = claim
        self.replay = replay

    def _mine(self, db: Session):
        return db.query(IdempotencyKey).filter(
            IdempotencyKey.user_id == self.user_id, IdempotencyKey.key == self.key,
            IdempotencyKey.claim == self.claim, IdempotencyKey.finished.is_(False),
        )

    def save(self, db: Session, response: dict) -> None:
        """Stores the answer in the caller's transaction; the caller commits.
        Raises, so nothing is committed, if a retry took this claim over."""
        if self.claim is None:
            return
        if not self._mine(db).update({"finished": True, "response": response}, synchronize_session=False):
            db.rollback()
            logger.warning("idempotency_claim_lost", user_id=self.user_id)
            raise _in_progress()

    def save_alone(self, response: dict) -> None:
        """save() for an action that writes nothing else to the database."""
        if self.claim is None or len(json.dumps(response)) > MAX_SAVED_CHARS:
            return
        with db_session() as db:
            self.save(db, response)
            db.commit()

    def release(self) -> None:
        """Frees the key if no answer was stored, so a retry can run."""
        if self.claim is None:
            return
        try:
            with db_session() as db:
                self._mine(db).delete(synchronize_session=False)
                db.commit()
        except Exception as e:  # the claim times out by itself
            logger.warning("idempotency_release_failed", error_type=type(e).__name__)


def _read_key(request: Request) -> str | None:
    raw = request.headers.get(HEADER)
    if raw is None:
        return None
    key = raw.strip()
    if len(key) >= 2 and key[0] == key[-1] == '"':  # the IETF draft's quoted form
        key = key[1:-1]
    if not _VALID_KEY.fullmatch(key):
        raise APIError(400, f"{HEADER} must be 16 to 128 letters, digits, '-' or '_' (a UUID works).",
                       code="idempotency_key_invalid")
    return key


def _fingerprint(request: Request, payload: BaseModel) -> str:
    body = json.dumps(payload.model_dump(mode="json"), sort_keys=True)
    return hashlib.sha256(f"{request.method} {request.url.path}\n{body}".encode()).hexdigest()


def _delete_expired() -> None:
    try:
        with db_session() as db:
            db.query(IdempotencyKey).filter(IdempotencyKey.created_at < utcnow() - KEEP).delete(synchronize_session=False)
            db.commit()
    except Exception as e:  # housekeeping; the next request tries again
        logger.warning("idempotency_cleanup_failed", error_type=type(e).__name__)


def _claim(user_id: int, key: str, fingerprint: str) -> Attempt:
    claim = uuid.uuid4().hex
    with db_session() as db:
        # The unique (user_id, key) decides between simultaneous requests.
        db.add(IdempotencyKey(user_id=user_id, key=key, fingerprint=fingerprint, claim=claim, claimed_at=utcnow()))
        try:
            db.commit()
            return Attempt(user_id, key, claim)
        except IntegrityError:
            db.rollback()

        row = db.query(IdempotencyKey).filter(IdempotencyKey.user_id == user_id, IdempotencyKey.key == key).first()
        if row is None:  # the first request failed and freed the key just now
            raise _in_progress()
        if row.fingerprint != fingerprint:
            raise APIError(422, f"This {HEADER} was already used for a different request. Use a new key.",
                           code="idempotency_key_reused")
        if row.finished:
            logger.info("idempotent_replay", user_id=user_id)
            return Attempt(user_id, replay=JSONResponse(row.response, headers={REPLAYED_HEADER: "true"}))
        if row.claimed_at > utcnow() - CLAIM_TIMEOUT:
            raise _in_progress()
        # Compare-and-swap on the old claim, so only one retry takes over.
        taken = db.query(IdempotencyKey).filter(
            IdempotencyKey.id == row.id, IdempotencyKey.claim == row.claim, IdempotencyKey.finished.is_(False),
        ).update({"claim": claim, "claimed_at": utcnow()}, synchronize_session=False)
        db.commit()
        if not taken:
            raise _in_progress()
        logger.warning("idempotency_claim_taken_over", user_id=user_id)
        return Attempt(user_id, key, claim)


@contextmanager
def once(request: Request, user_id: int, payload: BaseModel) -> Iterator[Attempt]:
    key = _read_key(request)
    if key is None:
        yield Attempt(user_id)
        return
    _delete_expired()
    attempt = _claim(user_id, key, _fingerprint(request, payload))
    try:
        yield attempt
    finally:
        attempt.release()  # does nothing once an answer is stored
