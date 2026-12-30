# backend/accounts.py
# Removing a user and everything they own, in one place: account deletion and
# the expiry of unclaimed guest accounts both use it.
from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from models import Answer, AptitudeTest, CodingSubmission, Drill, IdempotencyKey, InterviewSession, ReplayManifest, ScoringJob, User
from timeutil import utcnow

GUEST_TTL = timedelta(days=7)


def delete_user_everything(db: Session, user_id: int) -> int:
    """Deletes the user's rows, children first (no reliance on database
    cascades, which SQLite does not enforce by default). Does not commit.
    Returns how many interview sessions went with it."""
    session_ids = [s.id for s in db.query(InterviewSession.id).filter(InterviewSession.user_id == user_id)]
    if session_ids:
        db.query(Answer).filter(Answer.session_id.in_(session_ids)).delete(synchronize_session=False)
        db.query(ReplayManifest).filter(ReplayManifest.session_id.in_(session_ids)).delete(synchronize_session=False)
        db.query(ScoringJob).filter(ScoringJob.session_id.in_(session_ids)).delete(synchronize_session=False)
    db.query(IdempotencyKey).filter(IdempotencyKey.user_id == user_id).delete(synchronize_session=False)
    db.query(Drill).filter(Drill.user_id == user_id).delete(synchronize_session=False)
    db.query(AptitudeTest).filter(AptitudeTest.user_id == user_id).delete(synchronize_session=False)
    db.query(CodingSubmission).filter(CodingSubmission.user_id == user_id).delete(synchronize_session=False)
    db.query(InterviewSession).filter(InterviewSession.user_id == user_id).delete(synchronize_session=False)
    db.query(User).filter(User.id == user_id).delete(synchronize_session=False)
    return len(session_ids)


def purge_expired_guests(db: Session, limit: int = 50) -> int:
    """Deletes up to `limit` guest accounts older than GUEST_TTL. Commits.
    Called whenever a guest account is created, so the work is bounded and
    needs no scheduler."""
    cutoff = utcnow() - GUEST_TTL
    ids = [u.id for u in db.query(User.id).filter(User.is_guest.is_(True), User.created_at < cutoff).limit(limit)]
    for uid in ids:
        delete_user_everything(db, uid)
    if ids:
        db.commit()
    return len(ids)
