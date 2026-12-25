# backend/api/routes/drills.py
# Five-minute drills on one topic (engines/drill.py). Practice: the rating,
# averages and the topic map don't change.

from datetime import timedelta

import structlog
from fastapi import APIRouter, Depends, Request

from api import services
from api.deps import account_key, limiter, require_user_id
from api.errors import APIError
from api.idempotency import once
from api.quota import charged_ai_call
from api.schemas import DrillAnswerRequest, DrillRequest
from content_filter import sanitize_for_storage
from database import db_session
from engines.adaptive_difficulty import difficulty_for
from llm import LLMRefused
from models import Drill, Topic, User
from timeutil import utcnow

logger = structlog.get_logger()
router = APIRouter(tags=["drills"])

KEPT_OPEN = timedelta(days=1)  # an unanswered drill is handed back this long, so a refresh doesn't write another
REMEMBERED = 20


def _met(drill: Drill) -> int:
    return sum(c["met"] == "yes" for c in drill.result["checks"])


def _for_candidate(drill: Drill, before: list[Drill]) -> dict:
    """The drill without what a good answer says."""
    return {
        "id": drill.id, "topic": drill.topic, "situation": drill.content["situation"], "ask": drill.content["ask"],
        "before": [{"met": _met(d), "of": len(d.result["checks"]), "at": d.answered_at.isoformat()} for d in before[-5:]],
    }


@router.post("/drills")
@limiter.limit("10/minute")
@limiter.limit("40/hour", key_func=account_key)
def start_drill(payload: DrillRequest, request: Request, user_id: int = Depends(require_user_id)):
    """A drill on the topic: the one still open, or a new one unlike those before."""
    name = payload.topic.strip().lower().replace(" ", "_")
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        with db_session() as db:
            topic = db.query(Topic).filter(Topic.name == name).first()
            user = db.query(User).filter(User.id == user_id).first()
            if not topic or not user:
                raise APIError(404, "We don't have that topic.")
            about, elo = topic.description or "", user.elo_rating
            past = db.query(Drill).filter(Drill.user_id == user_id, Drill.topic == name).order_by(Drill.id.desc()).limit(REMEMBERED).all()[::-1]
            answered = [d for d in past if d.answered_at]
            if past and not past[-1].answered_at and past[-1].created_at > utcnow() - KEPT_OPEN:
                response = _for_candidate(past[-1], answered)
                attempt.save(db, response)
                db.commit()
                return response
            earlier = [d.content for d in past]

        # The slow part, with no transaction open.
        with charged_ai_call(user_id, name):
            content = services.drill_coach.write(name, about, difficulty_for(elo), earlier)
        with db_session() as db:
            drill = Drill(user_id=user_id, topic=name, content=content)
            db.add(drill)
            db.flush()  # assigns the id
            answered = db.query(Drill).filter(Drill.user_id == user_id, Drill.topic == name, Drill.answered_at.isnot(None)).order_by(Drill.id).all()
            response = _for_candidate(drill, answered)
            attempt.save(db, response)
            db.commit()
        return response


@router.post("/drills/{drill_id}/answer")
@limiter.limit("10/minute")
@limiter.limit("60/hour", key_func=account_key)
def answer_drill(drill_id: int, payload: DrillAnswerRequest, request: Request, user_id: int = Depends(require_user_id)):
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        with db_session() as db:
            drill = db.query(Drill).filter(Drill.id == drill_id, Drill.user_id == user_id).first()
            if not drill:
                raise APIError(404, "Drill not found")
            if drill.answered_at:
                raise APIError(409, "You've already answered this drill.")
            content = drill.content

        answer = sanitize_for_storage(payload.answer)
        try:
            with charged_ai_call(user_id, answer):
                result = services.drill_coach.grade(content, answer)
        except LLMRefused as e:
            raise APIError(422, "This answer couldn't be checked. Answer the question in your own words and send it again.") from e

        response = {**result, "strong_answer": content["strong_answer"]}
        with db_session() as db:
            # Only the first of two answers sent at once is kept.
            kept = db.query(Drill).filter(Drill.id == drill_id, Drill.user_id == user_id, Drill.answered_at.is_(None)).update(
                {"answer": answer, "result": result, "answered_at": utcnow()}, synchronize_session=False)
            if not kept:
                db.rollback()
                raise APIError(409, "You've already answered this drill.")
            attempt.save(db, response)
            db.commit()
        logger.info("drill_answered", met=sum(c["met"] == "yes" for c in result["checks"]), of=len(result["checks"]))
        return response
