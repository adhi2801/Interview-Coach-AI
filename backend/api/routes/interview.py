# backend/api/routes/interview.py
# The interview track: starting sessions, submitting answers, the background
# scoring pipeline, and rating feedback.

import json as json_module
import uuid
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from contextvars import copy_context
from functools import partial

import anthropic
import structlog
from fastapi import APIRouter, BackgroundTasks, Depends, Request

import circuit_breaker
import scoring_queue
from ai_budget import AIBudgetExceeded, budget_left
from api import services
from api.deps import account_key, limiter, require_user_id
from api.errors import APIError
from api.idempotency import Attempt, once
from api.quota import charge_ai_call, charged_ai_call
from api.schemas import (
    ClarifyRequest,
    FeedbackRatingRequest,
    PushbackRequest,
    RepoRequest,
    StartSessionRequest,
    SubmitAnswerRequest,
)
from content_filter import contains_profanity, sanitize_for_storage
from database import db_session
from engines.adaptive_difficulty import difficulty_for
from engines.clarifier import MAX_ASKED, with_agreed
from engines.own_code import OFFERED, with_code
from engines.question_writer import for_candidate
from engines.scoring import ScoringRefused
from engines.starter import STARTER_QUESTION
from models import Answer, InterviewSession, ScoringJob, User
from timeutil import utcnow

logger = structlog.get_logger()
router = APIRouter(tags=["interview"])


@router.post("/repo/look")
@limiter.limit("10/minute")
@limiter.limit("30/hour", key_func=account_key)
def look_at_repo(payload: RepoRequest, request: Request, user_id: int = Depends(require_user_id)):
    """What an interview about this repository would be about. No AI call."""
    return services.repo_reader.read(payload.repo).summary()


def _read_repo(payload: StartSessionRequest) -> dict | None:
    if not payload.repo or payload.starter:
        return None
    return services.repo_reader.read(payload.repo).saved()


def _first_question(payload: StartSessionRequest, user_id: int, elo: float, repo: dict | None) -> dict:
    if repo:
        return services.own_code.ask(repo, difficulty=difficulty_for(elo), company=payload.company, role=payload.role,
                                     persona=payload.persona)
    return services.difficulty_engine.select_question(
        elo=elo, company=payload.company, role=payload.role, persona=payload.persona,
        asked=services.replay_system.asked_before(user_id))


# Two at a time: enough for a few people at once, and never in the way of scoring.
_ahead = ThreadPoolExecutor(max_workers=2, thread_name_prefix="write-ahead")


def _prepare_next(user_id: int, elo: float, company: str, role: str, persona: str) -> None:
    """Has the next question ready before it is needed. Nothing depends on it."""
    def work():
        try:
            services.difficulty_engine.write_ahead(
                elo=elo, company=company, role=role, persona=persona, asked=services.replay_system.asked_before(user_id))
        except Exception as e:
            logger.warning("question_not_written_ahead", error_type=type(e).__name__)
    _ahead.submit(work)


def _code_sent(repo: dict | None) -> list[str]:
    """The repository text that goes to the model, for the daily allowance."""
    return [piece["text"] for piece in repo["pieces"][:OFFERED]] if repo else []


@router.post("/session/preview")
@limiter.limit("15/minute")
@limiter.limit("60/hour", key_func=account_key)
def preview_session(payload: StartSessionRequest, request: Request, user_id: int = Depends(require_user_id)):
    """
    User-initiated only — the frontend calls this from a 'Preview Opening
    Line' button, never automatically on every dropdown change, since this
    is a real paid/non-deterministic Claude call under the hood.
    Caches the result under a short-lived token so /session/start can
    reuse the EXACT SAME question instead of generating a different one
    if the user goes on to actually launch.
    """
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        repo = _read_repo(payload)
        with charged_ai_call(user_id, payload.company, payload.role, *_code_sent(repo)):
            response = _preview(payload, user_id, repo)
        attempt.save_alone(response)
        return response


def _preview(payload: StartSessionRequest, user_id: int, repo: dict | None) -> dict:
    real_elo = payload.elo
    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            real_elo = user.elo_rating

    question_data = _first_question(payload, user_id, real_elo, repo)
    preview_id = str(uuid.uuid4())
    if services.redis_client:
        # Keyed by user too, so one user can't redeem another user's
        # preview_id (and the question/company it was generated for).
        try:
            services.redis_client.setex(f"preview:{user_id}:{preview_id}", 600, json_module.dumps(question_data))
        except Exception as e:  # the session then starts with a freshly written question
            logger.warning("preview_not_cached", error_type=type(e).__name__)
    return {"preview_id": preview_id, **for_candidate(question_data)}


def _take_preview(user_id: int, preview_id: str | None, repo: dict | None) -> dict | None:
    """The previewed question, once; None if there is none, Redis is down, or
    it was about another repository (or none) than this interview."""
    if not preview_id or not services.redis_client:
        return None
    key = f"preview:{user_id}:{preview_id}"
    try:
        cached = services.redis_client.get(key)
        if cached:
            services.redis_client.delete(key)  # single use
    except Exception as e:
        logger.warning("preview_not_read", error_type=type(e).__name__)
        return None
    question = json_module.loads(cached) if cached else None
    about = ((question or {}).get("code") or {}).get("repo")
    return question if about == (f"{repo['owner']}/{repo['name']}" if repo else None) else None


@router.post("/landing/pushback")
@limiter.limit("10/minute")
@limiter.limit("30/hour", key_func=account_key)
def landing_pushback(payload: PushbackRequest, request: Request, user_id: int = Depends(require_user_id)):
    """The landing page's interviewer answers what a visitor typed. Needs a
    guest account, so the daily allowance and the caps on new guests hold."""
    earlier = [(turn.said, turn.back) for turn in payload.earlier]
    with charged_ai_call(user_id, payload.answer, *(text for turn in earlier for text in turn)):
        return services.pushback.reply(payload.company, payload.answer, earlier)


@router.post("/session/start")
@limiter.limit("10/minute")
@limiter.limit("30/hour", key_func=account_key)
def start_session(payload: StartSessionRequest, request: Request, user_id: int = Depends(require_user_id)):
    logger.info("session_start_requested", company=payload.company, role=payload.role, user_id=user_id)
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        if payload.starter:  # written by hand: no AI call, nothing charged
            return _start_session(payload, user_id, attempt, None)
        repo = _read_repo(payload)
        with charged_ai_call(user_id, payload.company, payload.role, *_code_sent(repo)):
            return _start_session(payload, user_id, attempt, repo)


def _start_session(payload: StartSessionRequest, user_id: int, attempt: Attempt, repo: dict | None) -> dict:
    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            # Token outlived its account (e.g. account deleted in another tab).
            raise APIError(401, "Account not found. Please log in again.")
        real_elo = user.elo_rating
    difficulty = difficulty_for(real_elo)

    # The slow AI work comes before the first write, so a failure here leaves
    # no empty session behind and no database connection is held meanwhile.
    question_data = STARTER_QUESTION if payload.starter else (
        _take_preview(user_id, payload.preview_id, repo) or _first_question(payload, user_id, real_elo, repo)
    )
    response = {
        "question": question_data["question"],
        "persona": payload.persona,
        "scenario": question_data.get("scenario", ""),
        "constraints": question_data.get("constraints", []),
        "ask": question_data.get("ask", ""),
        "category": question_data.get("category", "General"),
        "sub_category": question_data.get("sub_category", ""),
        "code": question_data.get("code"),
        "difficulty": difficulty,
        "company_profile": services.company_engine.get_profile(payload.company)
    }

    with db_session() as db:
        session_record = InterviewSession(
            user_id=user_id,
            company_target=payload.company,
            role=payload.role,
            persona=payload.persona,
            difficulty_level=difficulty,
            repo=repo,
        )
        db.add(session_record)
        db.flush()  # assigns the id
        response["session_id"] = session_record.id
        attempt.save(db, response)
        db.commit()

    services.replay_system.start_recording(
        session_id=response["session_id"],
        user_name=payload.user_name,
        company=payload.company,
        role=payload.role
    )
    services.replay_system.log_event(response["session_id"], "question_asked", question_data)
    if not repo and not payload.starter:
        _prepare_next(user_id, real_elo, payload.company, payload.role, payload.persona)
    return response


@router.post("/question/clarify")
@limiter.limit("20/minute")
@limiter.limit("60/hour", key_func=account_key)
def clarify(payload: ClarifyRequest, request: Request, user_id: int = Depends(require_user_id)):
    """Ask the interviewer something before answering. What they say holds: the
    grader is told too."""
    with db_session() as db:
        session = db.query(InterviewSession).filter(
            InterviewSession.id == payload.session_id, InterviewSession.user_id == user_id).first()
        if not session:
            raise APIError(404, "Session not found")
        if session.ended_at:
            raise APIError(409, "This session has already ended")
        persona = session.persona
    question = next((q for q in services.replay_system.asked(payload.session_id) if q["question"] == payload.question), None)
    if not question:
        raise APIError(404, "That question wasn't asked in this session")
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        earlier = services.replay_system.clarified(payload.session_id, payload.question)
        if len(earlier) >= MAX_ASKED:
            raise APIError(409, "The interviewer has answered enough. Work with what you have.")
        asked = sanitize_for_storage(payload.asked)
        with charged_ai_call(user_id, asked, payload.question):
            reply = services.clarifier.reply(question, asked, earlier, persona or "standard")
        services.replay_system.log_event(payload.session_id, "clarified", {"question": payload.question, "asked": asked, "reply": reply})
        response = {"reply": reply, "left": MAX_ASKED - len(earlier) - 1}
        attempt.save_alone(response)
        return response


def _report_stage(db, job_id: int, claim: str, stage: str, **so_far) -> None:
    """Tells the waiting page how far the job is, and what is already known. Only while this claim is still working on it."""
    db.query(ScoringJob).filter(
        ScoringJob.id == job_id, ScoringJob.status == "processing", ScoringJob.claim == claim,
    ).update(
        {"result": {"stage": stage, **so_far}}, synchronize_session=False)
    db.commit()


# What a waiting page is told before the job is done.
SO_FAR = ("stage", "overall_score", "summary", "scores", "gaps", "gap_analysis_unavailable", "peer_comparison", "attempt")

MARKS_WAIT_S = 1.5  # the review waits this long for the marks on the answer, then is shown without them

# Below this score the next question goes back to what the answer was missing.
FOLLOW_GAP_BELOW = 5


QUESTIONS_PER_SESSION = 5  # TOTAL_NODES in frontend/src/pages/interview/constants.js


def _tries(db, session_id: int, question: str) -> int:
    return db.query(Answer).filter(Answer.session_id == session_id, Answer.question_text == question).count()


def _already_set(asked: list[dict], question: str) -> dict | None:
    """What comes next without asking the AI: nothing after the last question,
    and on another try the question that was set the first time."""
    order = list(dict.fromkeys(q["question"] for q in asked))
    place = order.index(question) + 1 if question in order else 0
    if place >= QUESTIONS_PER_SESSION:
        return {"question": ""}
    if place and place < len(order):
        return next(q for q in asked if q["question"] == order[place])
    return None


def _next_question(payload: SubmitAnswerRequest, question: str, answer: str, overall: float, company: str,
                   elo: float, gaps: list | None = None, repo: dict | None = None, asked: list[dict] | None = None,
                   code: dict | None = None, before: list[dict] | None = None) -> dict:
    # One follow-up, then on to something else: a strong candidate would
    # otherwise spend the whole interview on their first question.
    was_follow_up = any(q["question"] == question and q.get("follow_up") for q in asked or [])
    if repo:
        return services.own_code.ask(
            repo, difficulty=difficulty_for(elo), company=company, role=payload.role, persona=payload.persona,
            asked=[q["code"] for q in asked or [] if q.get("code")],
            previous={"question": question, "answer": answer, "overall": overall, "code": code,
                      "follow_up": was_follow_up})
    if overall >= 7 and not was_follow_up:
        return services.difficulty_engine.select_followup_question(
            previous_question=question,
            previous_answer=answer,
            elo=elo,
            company=company,
            role=payload.role,
            previous_category=payload.category,
            persona=payload.persona,
            asked=before,
        )
    return services.difficulty_engine.select_question(
        elo=elo,
        company=company,
        role=payload.role,
        failed_topic=gaps[0].get("gap") if (overall < FOLLOW_GAP_BELOW and gaps) else None,
        persona=payload.persona,
        asked=before,
    )


def run_scoring_job(job_id: int) -> None:
    """Scores one queued answer, unless someone else already has it."""
    work = scoring_queue.claim(job_id)
    if work:
        with scoring_queue.renewing(job_id, work.claim):
            process_answer_scoring(job_id, SubmitAnswerRequest(**work.request), work.user_id, work.claim)


def process_answer_scoring(job_id: int, payload: SubmitAnswerRequest, user_id: int, claim: str):
    """
    Runs in the background. Does all the heavy work — Claude scoring,
    gap detection, peer comparison, ELO update — without blocking
    the original HTTP request.

    Two phases, on purpose:
      1. Every slow external call (scoring, gap analysis, topic tagging,
         next-question selection) runs first, with NO database transaction
         open — these take many seconds and must not hold row locks.
      2. Every write (user ELO, session snapshot, the Answer row, the job
         result) then happens in ONE transaction. Previously these were
         five separate commits, so a crash midway could leave a user's ELO
         changed with no Answer saved and the job marked failed — and a
         retry would then apply the ELO change a second time.

    The user's ELO is re-read under SELECT ... FOR UPDATE in phase 2, so a
    coding submission that finishes while this answer is being scored is
    built upon instead of silently overwritten with a stale value.
    """
    fail = partial(scoring_queue.fail, job_id, claim_id=claim)
    with db_session() as db:
        try:
            # Ownership was already verified in /answer/submit; re-checked here
            # only because the session could be deleted in the meantime.
            session_record = db.query(InterviewSession).filter(
                InterviewSession.id == payload.session_id,
                InterviewSession.user_id == user_id,
            ).first()
            user = db.query(User).filter(User.id == user_id).first()
            if not session_record or not user:
                fail("Session no longer exists")
                return
            # Server-side values only. payload.elo / payload.difficulty are
            # client-supplied and must never feed the ELO formula or peer stats.
            start_elo = user.elo_rating
            real_difficulty = session_record.difficulty_level or payload.difficulty
            default_company = session_record.company_target or "google"
            repo = session_record.repo
            answered = [text for (text,) in db.query(Answer.question_text).filter(Answer.session_id == payload.session_id)]
            db.rollback()  # release the read snapshot before the slow phase

            # Grade against a question the server actually asked in this session,
            # never arbitrary client text (which could be swapped for an easier
            # one). Any asked question is accepted, so "Retry this node" grades
            # the question being retried; otherwise the latest one is used. The
            # client text is only a fallback if the replay recorded nothing.
            asked = services.replay_system.asked(payload.session_id)
            matching = [q for q in asked if q["question"] == payload.question] or asked
            found = matching[-1] if matching else {"question": payload.question}
            question, code = found["question"], found.get("code")
            # Whoever judges the answer sees the code it is about.
            full_question = with_agreed(with_code(question, code), services.replay_system.clarified(payload.session_id, question))

            # ---- Phase 1: slow external calls, no transaction held ----
            has_profanity = contains_profanity(payload.answer)
            clean_answer = sanitize_for_storage(payload.answer) if has_profanity else payload.answer

            scores = services.scorer.score(question=full_question, answer=clean_answer, checks=found.get("checks"))
            if has_profanity:
                scores["overall_summary"] = (
                    "Your answer contained inappropriate language and could not be evaluated. "
                    "Please provide a professional response to receive accurate feedback. " + scores.get("overall_summary", "")
                )

            # Runs beside the analysis below; a profane answer is not quoted back.
            pending_marks = None if has_profanity else services.marker.start(full_question, clean_answer, scores)

            overall = round((
                scores["score_technical"] + scores["score_communication"] +
                scores["score_problem_solving"] + scores["score_cultural_fit"] +
                scores["score_confidence"]
            ) / 5, 1)

            # The next question can take ten seconds more; the score needn't wait for it.
            _report_stage(db, job_id, claim, "scored", overall_score=overall, summary=scores.get("overall_summary", ""))

            # Used only to pick the next question's difficulty; the persisted
            # value is recomputed below from the locked, current ELO.
            already_set = _already_set(asked, question) if question in answered or len(asked) >= QUESTIONS_PER_SESSION else None
            next_question = (lambda **_: already_set) if already_set else partial(
                _next_question, payload, question, clean_answer, overall, payload.company or default_company,
                services.difficulty_engine.update_elo(
                    current_elo=start_elo, question_difficulty=real_difficulty, score=overall),
                repo=repo, asked=asked, code=code,
                before=None if repo else services.replay_system.asked_before(user_id),
            )
            # The person is waiting: calls that don't need each other's reply
            # run side by side. Only a weak answer's next question has to wait,
            # because it goes back to the first gap found (not on their own code,
            # where it moves to another part of the repository).
            with ThreadPoolExecutor(max_workers=2, thread_name_prefix="after-scoring") as pool:
                def beside(call, **kwargs):
                    return pool.submit(copy_context().run, partial(call, **kwargs))

                topics_job = beside(services.gap_engine.identify_topics_addressed, question=full_question, answer=clean_answer)
                next_job = beside(next_question) if repo or already_set or overall >= FOLLOW_GAP_BELOW else None
                gaps, gap_analysis_failed = services.gap_engine.extract_gaps(
                    question=full_question, answer=clean_answer,
                    technical_score=scores["score_technical"], company=payload.company
                )
                next_job = next_job or beside(next_question, gaps=gaps)
                peer = services.peer_engine.get_percentile(your_score=overall, difficulty=real_difficulty)
                # All there is to read about this answer, while the next question is
                # being written. Slow marks are added to it when they come.
                review = partial(_report_stage, db, job_id, claim, "reviewed", overall_score=overall,
                                 summary=scores.get("overall_summary", ""), gaps=gaps,
                                 gap_analysis_unavailable=gap_analysis_failed, peer_comparison=peer,
                                 attempt=answered.count(question) + 1)
                if pending_marks and not wait([pending_marks], timeout=MARKS_WAIT_S).done:
                    review(scores=dict(scores))
                    wait([pending_marks, next_job], return_when=FIRST_COMPLETED)
                if not pending_marks or pending_marks.done():
                    scores["marks"] = services.marker.collect(pending_marks)
                    review(scores=dict(scores))
                next_question_data = next_job.result()
                if "marks" not in scores:
                    scores["marks"] = services.marker.collect(pending_marks)
                topics_addressed, _topics_analysis_failed = topics_job.result()

            # ---- Phase 2: every write in one transaction ----
            user = db.query(User).filter(User.id == user_id).with_for_update().first()
            session_record = db.query(InterviewSession).filter(InterviewSession.id == payload.session_id).first()
            job = db.query(ScoringJob).filter(ScoringJob.id == job_id).with_for_update().first()
            if not user or not session_record or not job:
                db.rollback()
                fail("Session no longer exists")
                return
            if job.status != "processing" or job.claim != claim:
                # Reported to the person as timed out, so they may have sent the
                # answer again, or taken over by another worker: finishing now
                # would move the rating twice.
                db.rollback()
                logger.warning("scoring_job_finished_too_late", job_id=job_id)
                return

            # Another try comes after the feedback has said what was missing, so
            # it is practice. Counted here, under the lock on the user.
            attempt = _tries(db, payload.session_id, question) + 1
            new_elo = user.elo_rating
            if attempt == 1:
                new_elo = services.difficulty_engine.update_elo(
                    current_elo=user.elo_rating, question_difficulty=real_difficulty, score=overall
                )
                user.elo_rating = new_elo
                # Per-session snapshot powers the Rating History chart.
                session_record.elo_after = new_elo

            answer_record = Answer(
                session_id=payload.session_id, question_text=question, answer_text=clean_answer, attempt=attempt,
                score_technical=scores["score_technical"], score_communication=scores["score_communication"],
                score_problem_solving=scores["score_problem_solving"], score_cultural_fit=scores["score_cultural_fit"],
                score_confidence=scores["score_confidence"], gaps_identified=gaps,
                topics_covered=topics_addressed
            )
            db.add(answer_record)
            db.flush()  # assigns answer_record.id without committing

            job.status = "done"
            job.payload = job.lease_until = None
            job.result = {
                "scores": scores, "overall_score": overall, "gaps": gaps,
                "peer_comparison": peer, "new_elo": new_elo, "attempt": attempt,
                "gap_analysis_unavailable": gap_analysis_failed,
                "next_question": next_question_data["question"],
                "next_scenario": next_question_data.get("scenario", ""),
                "next_constraints": next_question_data.get("constraints", []),
                "next_ask": next_question_data.get("ask", ""),
                "next_category": next_question_data.get("category", "General"),
                "next_sub_category": next_question_data.get("sub_category", ""),
                "next_follows_up": bool(next_question_data.get("follow_up")),
                "next_code": next_question_data.get("code"),
                "answer_id": answer_record.id
            }
            db.commit()
            logger.info("scoring_job_completed", job_id=job_id, session_id=payload.session_id,
                        elo_before=start_elo, elo_after=new_elo)

            # Replay logging after the commit: the replay is a derived view, and
            # a failure writing it must not roll back the user's real result.
            try:
                if attempt > 1:
                    services.replay_system.log_event(payload.session_id, "answer_retried", {
                        "question": question, "answer": clean_answer, "scores": scores, "gaps": gaps})
                else:
                    services.replay_system.log_event(payload.session_id, "answer_submitted", {"text": clean_answer})
                    services.replay_system.log_event(payload.session_id, "scores_calculated", scores)
                    services.replay_system.log_event(payload.session_id, "gaps_identified", gaps)
                if next_question_data["question"] and not already_set:
                    services.replay_system.log_event(payload.session_id, "question_asked", next_question_data)
                    if not repo and len(asked) + 1 < QUESTIONS_PER_SESSION:
                        _prepare_next(user_id, new_elo, payload.company or default_company, payload.role, payload.persona)
            except Exception as e:
                logger.error("replay_logging_failed", session_id=payload.session_id, error=str(e))

        except AIBudgetExceeded:
            db.rollback()
            logger.warning("scoring_job_budget_exceeded", job_id=job_id)
            fail(AIBudgetExceeded.user_message, retryable=False)
        except ScoringRefused:
            db.rollback()
            logger.warning("scoring_job_refused", job_id=job_id)
            fail(ScoringRefused.user_message, retryable=False, refund=False)  # the model did read it
        except (circuit_breaker.CircuitOpen, anthropic.APIError) as e:
            db.rollback()
            logger.warning("scoring_job_ai_unavailable", job_id=job_id, error_type=type(e).__name__)
            fail(circuit_breaker.ai.user_message)
        except Exception as e:
            db.rollback()
            logger.error("scoring_job_failed", job_id=job_id, error=str(e), error_type=type(e).__name__)
            fail("Scoring failed")


@router.post("/answer/submit")
@limiter.limit("20/minute")
@limiter.limit("120/hour", key_func=account_key)
def submit_answer(payload: SubmitAnswerRequest, background_tasks: BackgroundTasks, request: Request, user_id: int = Depends(require_user_id)):
    with once(request, user_id, payload) as attempt:
        if attempt.replay:
            return attempt.replay
        response = _queue_answer(payload, user_id, attempt)
    background_tasks.add_task(run_scoring_job, response["job_id"])
    return response


def _queue_answer(payload: SubmitAnswerRequest, user_id: int, attempt: Attempt) -> dict:
    with db_session() as db:
        # Ownership check. Without it, any logged-in user could submit an
        # answer against someone else's session_id — and the scoring job
        # would then rewrite THAT user's ELO.
        session_record = db.query(InterviewSession).filter(
            InterviewSession.id == payload.session_id,
            InterviewSession.user_id == user_id,
        ).first()
        if not session_record:
            raise APIError(404, "Session not found")
        if session_record.ended_at:
            raise APIError(409, "This session has already ended")

        # The app-wide AI budget, or an AI outage: say so now, not after the
        # answer was charged and queued.
        if not budget_left():
            raise AIBudgetExceeded()
        circuit_breaker.ai.check()
        # Token budget check — separate from the request-count limiter above.
        # This catches the case where someone stays under 20 requests/minute
        # but pastes something huge into every single one.
        charged = charge_ai_call(user_id, payload.answer, payload.question, base=0)

        job = scoring_queue.new_job(payload.session_id, user_id=user_id, request=payload.model_dump(), charged=charged)
        db.add(job)
        db.flush()  # assigns the id
        response = {"job_id": job.id, "status": "processing"}
        attempt.save(db, response)
        db.commit()

    logger.info("answer_submitted", session_id=payload.session_id, job_id=response["job_id"], user_id=user_id)
    return response


@router.get("/answer/status/{job_id}")
def get_scoring_status(job_id: int, user_id: int = Depends(require_user_id)):
    with db_session() as db:
        row = db.query(ScoringJob, InterviewSession).join(
            InterviewSession, ScoringJob.session_id == InterviewSession.id
        ).filter(ScoringJob.id == job_id, InterviewSession.user_id == user_id).first()
        if not row:
            raise APIError(404, "Scoring job not found")  # same response whether it exists or isn't yours
        job, _ = row

        if job.status == "done":
            return {"status": "done", **job.result}

        # The sweeper ends late jobs too; this is for a poll that gets there first.
        if job.status == "processing" and job.created_at and utcnow() - job.created_at > scoring_queue.GIVE_UP_AFTER:
            if scoring_queue.fail(job_id, "Scoring timed out"):
                logger.warning("scoring_job_timed_out", job_id=job_id)
            db.rollback()
            db.refresh(job)
            if job.status == "done":
                return {"status": "done", **job.result}

        response = {"status": job.status}
        if job.status == "processing" and job.result:
            response.update({k: job.result.get(k) for k in SO_FAR if k in job.result})
        if job.status == "failed":
            response["error"] = (job.result or {}).get("error", "Scoring failed")
            response["retryable"] = (job.result or {}).get("retryable", True)
        return response


@router.post("/feedback/rate")
def rate_feedback(payload: FeedbackRatingRequest, user_id: int = Depends(require_user_id)):
    with db_session() as db:
        answer = db.query(Answer).filter(Answer.id == payload.answer_id).first()
        if not answer:
            return {"status": "ok"}  # silent no-op, don't reveal existence

        session_record = db.query(InterviewSession).filter(
            InterviewSession.id == answer.session_id
        ).first()
        if not user_id or not session_record or session_record.user_id != user_id:
            return {"status": "ok"}  # silent no-op — not your answer to rate

        answer.feedback_helpful = 1 if payload.helpful else 0
        db.commit()
        logger.info("feedback_rated", answer_id=payload.answer_id, helpful=payload.helpful)
        return {"status": "ok"}
