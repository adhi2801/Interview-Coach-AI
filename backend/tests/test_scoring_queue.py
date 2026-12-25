# backend/tests/test_scoring_queue.py
# A submitted answer outlives the process that was scoring it, and is still
# scored, rated and charged once.

from datetime import timedelta

import pytest
import scoring_queue
from api import services
from api.routes import interview
from models import Answer, ScoringJob
from timeutil import utcnow

from tests.test_api import (  # noqa: F401  (fixtures)
    FAKE_SCORES, answer_payload, client, db_factory, signup, start_session, user_elo,
)


@pytest.fixture
def queued(client, db_factory, monkeypatch):  # noqa: F811
    """An answer that was accepted, whose process died before scoring began."""
    headers, user_id = signup(client)
    session = start_session(client, headers)
    with monkeypatch.context() as m:
        m.setattr(interview, "run_scoring_job", lambda job_id: None)
        job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    return headers, user_id, job_id


def change(db_factory, job_id, **values):  # noqa: F811
    with db_factory() as db:
        db.query(ScoringJob).filter(ScoringJob.id == job_id).update(values)
        db.commit()


def get(db_factory, job_id):  # noqa: F811
    with db_factory() as db:
        return db.get(ScoringJob, job_id)


def answers(db_factory):  # noqa: F811
    with db_factory() as db:
        return db.query(Answer).count()


def picked_up():
    ids = []
    scoring_queue.sweep(ids.append)
    return ids


def test_an_abandoned_answer_is_picked_up_and_scored(client, db_factory, queued):  # noqa: F811
    headers, user_id, job_id = queued
    assert picked_up() == []  # its own request is about to start it
    change(db_factory, job_id, created_at=utcnow() - timedelta(seconds=30))
    scoring_queue.sweep(interview.run_scoring_job)
    assert client.get(f"/answer/status/{job_id}", headers=headers).json()["status"] == "done"
    assert answers(db_factory) == 1 and user_elo(db_factory, user_id) != 1200
    job = get(db_factory, job_id)
    assert job.payload is None and job.lease_until is None  # the answer is not kept twice
    assert picked_up() == []


def test_only_one_worker_gets_a_job(db_factory, queued):  # noqa: F811
    *_, job_id = queued
    assert scoring_queue.claim(job_id)
    assert scoring_queue.claim(job_id) is None
    change(db_factory, job_id, created_at=utcnow() - timedelta(seconds=30))
    assert picked_up() == []  # its lease is still running


def test_a_worker_that_lost_its_job_cannot_score_it_again(db_factory, queued, monkeypatch):  # noqa: F811
    _, user_id, job_id = queued
    slow = scoring_queue.claim(job_id)

    def taken_over_meanwhile(question, answer, checks=None):
        monkeypatch.setattr(services.scorer, "score", lambda question, answer, checks=None: dict(FAKE_SCORES))
        change(db_factory, job_id, lease_until=utcnow() - timedelta(seconds=1))
        assert picked_up() == [job_id]
        interview.run_scoring_job(job_id)
        return dict(FAKE_SCORES)
    monkeypatch.setattr(services.scorer, "score", taken_over_meanwhile)
    interview.process_answer_scoring(job_id, interview.SubmitAnswerRequest(**slow.request), user_id, slow.claim)
    assert answers(db_factory) == 1
    once = user_elo(db_factory, user_id)
    assert not scoring_queue.fail(job_id, "too late", claim_id=slow.claim)
    assert get(db_factory, job_id).status == "done" and user_elo(db_factory, user_id) == once


def test_two_dead_workers_end_the_job_and_give_the_allowance_back(client, db_factory, queued):  # noqa: F811
    headers, _, job_id = queued
    assert sum(services._local_budget.values()) > 0
    before = sum(services._local_budget.values())
    charged = get(db_factory, job_id).payload["charged"]
    for _ in range(scoring_queue.MAX_ATTEMPTS):
        assert scoring_queue.claim(job_id)
        change(db_factory, job_id, lease_until=utcnow() - timedelta(seconds=1))
    assert picked_up() == []
    assert client.get(f"/answer/status/{job_id}", headers=headers).json() == {
        "status": "failed", "error": "Scoring failed", "retryable": True}
    assert sum(services._local_budget.values()) == before - charged
    assert not scoring_queue.fail(job_id, "again")  # so the refund happens once


def test_a_job_nobody_waits_for_any_more_is_ended(db_factory, queued):  # noqa: F811
    *_, job_id = queued
    change(db_factory, job_id, created_at=utcnow() - timedelta(minutes=4))
    assert picked_up() == []
    assert get(db_factory, job_id).result["error"] == "Scoring timed out"


def test_the_lease_is_renewed_while_the_work_goes_on(db_factory, queued, monkeypatch):  # noqa: F811
    import time
    *_, job_id = queued
    monkeypatch.setattr(scoring_queue, "RENEW_EVERY_S", 0.02)
    work = scoring_queue.claim(job_id)
    change(db_factory, job_id, lease_until=utcnow() - timedelta(seconds=1))
    with scoring_queue.renewing(job_id, work.claim):
        deadline = time.monotonic() + 3
        while get(db_factory, job_id).lease_until < utcnow() and time.monotonic() < deadline:
            time.sleep(0.02)
    assert get(db_factory, job_id).lease_until > utcnow()
