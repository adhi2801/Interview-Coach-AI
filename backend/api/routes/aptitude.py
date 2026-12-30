# backend/api/routes/aptitude.py
# Aptitude tests (engines/aptitude.py makes the questions, aptitude_plan.py
# picks them). No AI is called. The key and the clock stay on the server: a
# test shows what was right only when it is over, practice after each answer.

from datetime import datetime, timedelta

import structlog
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from api.deps import account_key, limiter, require_user_id
from api.errors import APIError
from api.idempotency import once
from api.schemas import AptitudeAnswerRequest, AptitudeRequest
from database import db_session
from engines.aptitude import MISTAKES, SECTIONS
from engines.aptitude_plan import SECONDS_EACH, fingerprint, is_right, next_question, summary
from models import AptitudeTest
from timeutil import utcnow

logger = structlog.get_logger()
router = APIRouter(tags=["aptitude"])

GRACE = timedelta(seconds=5)  # an answer sent as the clock runs out still counts
REMEMBERED = 60  # earlier tests whose questions don't come back
SHOWN = ("section", "topic", "stem", "code", "table", "options")


def _ends_at(test: AptitudeTest) -> datetime | None:
    return test.created_at + timedelta(seconds=SECONDS_EACH * test.length) if test.mode == "test" else None


def _with_reason(asked: dict) -> dict:
    """An answered question with its key, the steps and what the wrong choice says."""
    slip = asked["mistakes"][asked["choice"]] if asked["choice"] is not None else None
    return {**{k: asked[k] for k in SHOWN if k in asked}, "level": asked["level"], "answer": asked["answer"], "steps": asked["steps"],
            "choice": asked["choice"], "sure": asked["sure"], "seconds": asked["seconds"], "right": is_right(asked), "mistake": MISTAKES.get(slip)}


def _state(test: AptitudeTest) -> dict:
    """What the page needs to carry on, also after a refresh."""
    ends = _ends_at(test)
    out = {"id": test.id, "mode": test.mode, "sections": test.sections, "length": test.length, "number": len(test.asked) + 1, "finished": bool(test.finished_at)}
    if test.finished_at:
        return {**out, "result": summary(test.asked), "review": [_with_reason(a) for a in test.asked]}
    return {**out, "seconds_left": max(0, round((ends - utcnow()).total_seconds())) if ends else None,
            "question": {k: test.current[k] for k in SHOWN if k in test.current}}


def _seen(db: Session, user_id: int) -> set[str]:
    rows = db.query(AptitudeTest.asked, AptitudeTest.current).filter(AptitudeTest.user_id == user_id).order_by(AptitudeTest.id.desc()).limit(REMEMBERED)
    return {fingerprint(q) for asked, current in rows for q in [*asked, *([current] if current else [])]}


def _finish(test: AptitudeTest) -> None:
    test.current, test.finished_at = None, utcnow()
    logger.info("aptitude_finished", mode=test.mode, asked=len(test.asked), right=sum(map(is_right, test.asked)))


def _close_if_over(test: AptitudeTest) -> bool:
    ends = _ends_at(test)
    if test.finished_at or not ends or utcnow() <= ends + GRACE:
        return False
    _finish(test)
    return True


def _mine(db: Session, test_id: int, user_id: int) -> AptitudeTest:
    # Locked, so two answers sent at once are taken one after the other.
    test = db.query(AptitudeTest).filter(AptitudeTest.id == test_id, AptitudeTest.user_id == user_id).with_for_update().first()
    if not test:
        raise APIError(404, "We don't have that test.")
    return test


@router.post("/aptitude")
@limiter.limit("10/minute")
@limiter.limit("60/hour", key_func=account_key)
def start(payload: AptitudeRequest, request: Request, user_id: int = Depends(require_user_id)):
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        with db_session() as db:
            sections = [s for s in SECTIONS if s in payload.sections]
            test = AptitudeTest(user_id=user_id, mode=payload.mode, sections=sections, length=payload.length, asked=[], created_at=utcnow(), shown_at=utcnow())
            seen = _seen(db, user_id)
            db.add(test)
            db.flush()  # assigns the id, which seeds the questions
            test.current = next_question([], sections, seen, seed=test.id * 1000)
            response = _state(test)
            attempt.save(db, response)
            db.commit()
            return response


@router.get("/aptitude")
def history(user_id: int = Depends(require_user_id)):
    with db_session() as db:
        tests = db.query(AptitudeTest).filter(AptitudeTest.user_id == user_id).order_by(AptitudeTest.id.desc()).limit(20).all()
        if any([_close_if_over(t) for t in tests]):
            db.commit()
        return {"tests": [{"id": t.id, "mode": t.mode, "sections": t.sections, "length": t.length, "answered": len(t.asked), "right": sum(map(is_right, t.asked)),
                           "finished": bool(t.finished_at), "at": t.created_at.isoformat()} for t in tests]}


@router.get("/aptitude/{test_id}")
def resume(test_id: int, user_id: int = Depends(require_user_id)):
    with db_session() as db:
        test = _mine(db, test_id, user_id)
        if _close_if_over(test):
            db.commit()
        return _state(test)


@router.post("/aptitude/{test_id}/answer")
@limiter.limit("60/minute", key_func=account_key)
def answer(test_id: int, payload: AptitudeAnswerRequest, request: Request, user_id: int = Depends(require_user_id)):
    """Takes one answer, or a skip, and gives the next question or the result."""
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        with db_session() as db:
            test = _mine(db, test_id, user_id)
            if not _close_if_over(test):
                if test.finished_at or payload.number != len(test.asked) + 1:
                    raise APIError(409, "That question has already been answered.")
                now = utcnow()
                asked = {**test.current, "choice": payload.choice, "sure": payload.sure and payload.choice is not None, "seconds": max(0, round((now - test.shown_at).total_seconds()))}
                seen = _seen(db, user_id)
                test.asked = [*test.asked, asked]
                if len(test.asked) >= test.length:
                    _finish(test)
                else:
                    test.current = next_question(test.asked, test.sections, seen, seed=test.id * 1000 + len(test.asked) * 40)
                    test.shown_at = now
            response = _state(test)
            if test.mode == "practice":
                response["last"] = _with_reason(test.asked[-1])
            attempt.save(db, response)
            db.commit()
            return response


@router.post("/aptitude/{test_id}/finish")
@limiter.limit("20/minute")
def finish(test_id: int, request: Request, user_id: int = Depends(require_user_id)):
    """Ends early. Only what was answered is counted."""
    with db_session() as db:
        test = _mine(db, test_id, user_id)
        if not test.finished_at:
            _finish(test)
            db.commit()
        return _state(test)
