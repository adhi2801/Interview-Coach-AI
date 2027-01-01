# backend/engines/replay_system.py
# REPLACES the local-disk version. Same class name, same 5 public methods,
# same return shapes — every existing caller in main.py keeps working
# unchanged. Only the storage backend changed: Postgres instead of
# ./replays/session_*.json, which does not survive a Railway restart/redeploy.

from timeutil import utcnow
from database import SessionLocal, db_session
from models import InterviewSession, ReplayManifest


class ReplaySystem:
    def __init__(self):
        pass  # no directory to create anymore — nothing to set up at construction time

    def start_recording(self, session_id: int, user_name: str, company: str, role: str) -> dict:
        db = SessionLocal()
        try:
            existing = db.query(ReplayManifest).filter(ReplayManifest.session_id == session_id).first()
            if existing:
                # Same session started twice (e.g. a retry) — reset rather than duplicate-key error.
                existing.user_name = user_name
                existing.company = company
                existing.role = role
                existing.started_at = utcnow()
                existing.ended_at = None
                existing.events = []
            else:
                db.add(ReplayManifest(
                    session_id=session_id,
                    user_name=user_name,
                    company=company,
                    role=role,
                    started_at=utcnow(),
                    ended_at=None,
                    events=[],
                ))
            db.commit()
            return {"status": "recording started", "session_id": session_id}
        finally:
            db.close()

    def log_event(self, session_id: int, event_type: str, data: dict) -> dict:
        db = SessionLocal()
        try:
            # Row lock: this is read-append-write on one JSON column, and the
            # coaching socket and the scoring job log to the same session
            # concurrently. Without the lock, one write silently dropped the
            # other's event (e.g. an answer's scores vanishing from its replay).
            manifest = db.query(ReplayManifest).filter(
                ReplayManifest.session_id == session_id
            ).with_for_update().first()
            if not manifest:
                return {"error": "session not found"}

            # Reassign (not .append()) so SQLAlchemy detects the JSON column changed —
            # in-place mutation of a JSON column's Python list is invisible to the ORM otherwise.
            events = list(manifest.events or [])
            events.append({
                "type": event_type,
                "timestamp": utcnow().isoformat(),
                "data": data,
            })
            manifest.events = events
            db.commit()
            return {"status": "event logged"}
        finally:
            db.close()

    def asked_questions(self, session_id: int) -> list[str]:
        """Every question the SERVER asked in this session, oldest first."""
        return [q["question"] for q in self.asked(session_id)]

    def asked(self, session_id: int) -> list[dict]:
        """The same questions with everything that was kept about them: the code
        they are about, what a good answer says, whether they were follow-ups."""
        db = SessionLocal()
        try:
            manifest = db.query(ReplayManifest).filter(ReplayManifest.session_id == session_id).first()
            asked = []
            for event in (manifest.events or []) if manifest else []:
                if event.get("type") == "question_asked":
                    data = event.get("data") or {}
                    text = data.get("question") or data.get("text")
                    if text:
                        asked.append({**data, "question": text})
            return asked
        finally:
            db.close()

    def clarified(self, session_id: int, question: str) -> list[dict]:
        """What the candidate asked about this question, and what they were told."""
        with db_session() as db:
            row = db.query(ReplayManifest.events).filter(ReplayManifest.session_id == session_id).first()
        return [e["data"] for e in (row[0] or [] if row else []) if e.get("type") == "clarified" and e["data"]["question"] == question]

    def asked_before(self, user_id: int, sessions: int = 12) -> list[dict]:
        """What this person was asked in their latest sessions, oldest first,
        so nobody gets the same question twice."""
        with db_session() as db:
            manifests = db.query(ReplayManifest.events).join(
                InterviewSession, InterviewSession.id == ReplayManifest.session_id
            ).filter(InterviewSession.user_id == user_id).order_by(ReplayManifest.session_id.desc()).limit(sessions).all()
        return [event["data"] for (events,) in reversed(manifests) for event in events or []
                if event.get("type") == "question_asked" and event.get("data")]

    def end_recording(self, session_id: int) -> dict:
        db = SessionLocal()
        try:
            manifest = db.query(ReplayManifest).filter(ReplayManifest.session_id == session_id).first()
            if not manifest:
                return {"error": "session not found"}

            manifest.ended_at = utcnow()
            db.commit()
            return {"status": "recording ended"}
        finally:
            db.close()

    def get_replay(self, session_id: int) -> dict:
        db = SessionLocal()
        try:
            manifest = db.query(ReplayManifest).filter(ReplayManifest.session_id == session_id).first()
            if not manifest:
                return {"error": "replay not found"}

            questions = []
            current_q = None

            for event in (manifest.events or []):
                if event["type"] == "question_asked":
                    if current_q:
                        questions.append(current_q)
                    # Same backward-compat handling as the old file-based version:
                    # older events used {"text": "..."}, newer ones use the structured
                    # {"question": "...", "category": "...", ...} shape.
                    q_data = event["data"]
                    question_text = q_data.get("question") or q_data.get("text") or ""
                    current_q = {
                        "question": question_text,
                        "category": q_data.get("category"),
                        "sub_category": q_data.get("sub_category"),
                        "scenario": q_data.get("scenario") or "",
                        "ask": q_data.get("ask") or "",
                        "code": q_data.get("code"),
                        "asked_at": event["timestamp"],
                        "scores": None,
                        "answer": None,
                        "gaps": [],
                        "coaching_moments": [],
                        "retries": [],
                        "clarified": [],
                    }
                elif event["type"] == "answer_submitted" and current_q:
                    current_q["answer"] = event["data"]["text"]
                elif event["type"] == "scores_calculated" and current_q:
                    current_q["scores"] = event["data"]
                elif event["type"] == "gaps_identified" and current_q:
                    current_q["gaps"] = event["data"]
                elif event["type"] == "clarified" and current_q:
                    data = event["data"]
                    about = next((q for q in [current_q, *reversed(questions)] if q["question"] == data["question"]), None)
                    if about:
                        about["clarified"].append({"asked": data["asked"], "reply": data["reply"]})
                elif event["type"] == "answer_retried" and current_q:
                    data = event["data"]
                    tried = next((q for q in [current_q, *reversed(questions)] if q["question"] == data["question"]), None)
                    if tried:
                        tried["retries"].append({k: data[k] for k in ("answer", "scores", "gaps")})
                        if tried is not current_q and not current_q["answer"]:
                            # What the coach said since then was about this try,
                            # not about the next question, which nobody had opened.
                            tried["coaching_moments"] += current_q["coaching_moments"]
                            current_q["coaching_moments"] = []
                elif event["type"] == "coaching_feedback" and current_q:
                    current_q["coaching_moments"].append(event["data"])

            if current_q:
                questions.append(current_q)

            return {
                "session_id": manifest.session_id,
                "user_name": manifest.user_name,
                "company": manifest.company,
                "role": manifest.role,
                "started_at": manifest.started_at.isoformat() if manifest.started_at else None,
                "ended_at": manifest.ended_at.isoformat() if manifest.ended_at else None,
                "total_questions": len(questions),
                "questions": questions,
            }
        finally:
            db.close()

    def list_replays(self, session_ids: list | None = None) -> list:
        """session_ids scopes the query to those sessions; None lists all."""
        db = SessionLocal()
        try:
            query = db.query(ReplayManifest)
            if session_ids is not None:
                if not session_ids:
                    return []
                query = query.filter(ReplayManifest.session_id.in_(session_ids))
            manifests = query.all()
            replays = []
            for m in manifests:
                question_count = len([e for e in (m.events or []) if e["type"] == "question_asked"])
                replays.append({
                    "session_id": m.session_id,
                    "company": m.company,
                    "role": m.role,
                    "started_at": m.started_at.isoformat() if m.started_at else None,
                    "total_questions": question_count,
                })
            return replays
        finally:
            db.close()