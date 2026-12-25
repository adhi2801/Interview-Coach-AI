# backend/tests/test_idempotency.py
# Retry-safe requests (api/idempotency.py): a double click, a retry or a
# simultaneous duplicate never scores, charges or moves the rating twice.

import os
import threading
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

import database
import main
from api import idempotency, services
from code_executor import CodeRunnerUnavailable
from models import Base, CodingProblem, CodingSubmission, IdempotencyKey, InterviewSession, ScoringJob, User
from timeutil import utcnow

from tests.test_api import (  # noqa: F401  (fixtures)
    FAKE_SCORES, answer_payload, client, db_factory, fake_run, problem, signup, start_session, user_elo,
)

GRADE = {"tests_passed": 2, "tests_total": 2, "complexity_estimate": "O(1)",
         "cleanliness_score": 8, "naming_score": 9, "feedback": "Clean."}
START = {"user_name": "Ada", "company": "google", "role": "Software Engineer", "persona": "standard"}


def new_key():
    return {"Idempotency-Key": str(uuid.uuid4())}


def count(db_factory, model):
    db = db_factory()
    try:
        return db.query(model).count()
    finally:
        db.close()


def spent(user_id):
    return next((v for k, v in services._local_budget.items() if k.startswith(f"token_budget:{user_id}:")), 0)


@pytest.fixture
def grader(monkeypatch):
    """Counts how often the code runner and the AI reviewer are really used."""
    calls = {"run": 0, "grade": 0}

    def run(*a):
        calls["run"] += 1
        return fake_run(*a)

    def grade(*a):
        calls["grade"] += 1
        return dict(GRADE)
    monkeypatch.setattr(services.code_executor, "run_test_cases", run)
    monkeypatch.setattr(services.coding_engine, "grade_submission", grade)
    return calls


# ---------- replay ----------

def test_a_retried_coding_submit_is_graded_charged_and_rated_once(client, db_factory, problem, grader):
    headers, user_id = signup(client)
    headers |= new_key()
    body = {"problem_id": problem, "code": "print(3)"}

    first = client.post("/coding/submit", headers=headers, json=body)
    charged, elo = spent(user_id), user_elo(db_factory, user_id)
    again = client.post("/coding/submit", headers=headers, json=body)

    assert first.status_code == again.status_code == 200
    assert again.json() == first.json()
    assert "idempotent-replayed" not in first.headers and again.headers["idempotent-replayed"] == "true"
    assert grader == {"run": 1, "grade": 1}
    assert count(db_factory, CodingSubmission) == 1
    assert elo != 1200 and user_elo(db_factory, user_id) == elo
    assert charged > 0 and spent(user_id) == charged


def test_a_retried_answer_is_scored_once(client, db_factory, monkeypatch):
    headers, user_id = signup(client)
    session = start_session(client, headers)
    scored = []
    monkeypatch.setattr(services.scorer, "score", lambda question, answer, checks=None: scored.append(1) or dict(FAKE_SCORES))
    headers |= new_key()

    first = client.post("/answer/submit", headers=headers, json=answer_payload(session))
    charged, elo = spent(user_id), user_elo(db_factory, user_id)
    again = client.post("/answer/submit", headers=headers, json=answer_payload(session))

    assert again.json() == first.json() and again.status_code == 200
    assert len(scored) == 1 and count(db_factory, ScoringJob) == 1
    assert elo != 1200 and user_elo(db_factory, user_id) == elo
    assert spent(user_id) == charged


def test_a_retried_session_start_opens_one_session(client, db_factory):
    headers, user_id = signup(client)
    headers |= new_key()
    first = client.post("/session/start", headers=headers, json=START)
    charged = spent(user_id)
    again = client.post("/session/start", headers=headers, json=START)
    assert first.status_code == 200 and again.json() == first.json()
    assert count(db_factory, InterviewSession) == 1 and spent(user_id) == charged


def test_retried_hints_previews_and_runs_are_paid_for_once(client, problem, grader, monkeypatch):
    headers, user_id = signup(client)
    hints = []
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: hints.append(1) or {"hint": "Think."})
    for path, body in [("/coding/hint", {"problem": "p", "current_code": "c"}), ("/session/preview", START),
                       ("/coding/run", {"problem_id": problem, "code": "print(3)"})]:
        keyed = headers | new_key()
        first = client.post(path, headers=keyed, json=body)
        charged = spent(user_id)
        again = client.post(path, headers=keyed, json=body)
        assert first.status_code == 200 and again.json() == first.json(), path
        assert spent(user_id) == charged, path
    assert len(hints) == 1 and grader["run"] == 1


def test_without_the_header_every_request_runs_as_before(client, db_factory, problem, grader):
    headers, _ = signup(client)
    for _ in range(2):
        assert client.post("/coding/submit", headers=headers, json={"problem_id": problem, "code": "x"}).status_code == 200
    assert grader["run"] == 2 and count(db_factory, CodingSubmission) == 2
    assert count(db_factory, IdempotencyKey) == 0


# ---------- keys ----------

def test_a_key_reused_for_a_different_request_is_refused(client, db_factory, problem, grader):
    headers, _ = signup(client)
    headers |= new_key()
    assert client.post("/coding/submit", headers=headers, json={"problem_id": problem, "code": "a"}).status_code == 200
    other_body = client.post("/coding/submit", headers=headers, json={"problem_id": problem, "code": "b"})
    other_route = client.post("/coding/run", headers=headers, json={"problem_id": problem, "code": "a"})
    for res in (other_body, other_route):
        assert res.status_code == 422 and res.json()["code"] == "idempotency_key_reused"
        assert "new key" in res.json()["error"]
    assert grader["run"] == 1


def test_two_people_may_send_the_same_key(client, db_factory, problem, grader):
    key = new_key()
    ada, _ = signup(client)
    eve, _ = signup(client, email="eve@example.com", name="Eve")
    a = client.post("/coding/submit", headers=ada | key, json={"problem_id": problem, "code": "x"})
    b = client.post("/coding/submit", headers=eve | key, json={"problem_id": problem, "code": "x"})
    assert a.json()["submission_id"] != b.json()["submission_id"]


@pytest.mark.parametrize("bad", ["", "short", "has spaces in the middle", "x" * 129, "user@example.com-0001"])
def test_a_malformed_key_is_refused_before_any_work(client, problem, grader, bad):
    headers, _ = signup(client)
    res = client.post("/coding/submit", headers=headers | {"Idempotency-Key": bad}, json={"problem_id": problem, "code": "x"})
    assert res.status_code == 400 and res.json()["code"] == "idempotency_key_invalid"
    assert grader["run"] == 0


def test_the_quoted_form_of_the_draft_standard_is_the_same_key(client, problem, grader):
    headers, _ = signup(client)
    key = str(uuid.uuid4())
    for form in (key, f'"{key}"'):
        client.post("/coding/submit", headers=headers | {"Idempotency-Key": form}, json={"problem_id": problem, "code": "x"})
    assert grader["run"] == 1


def test_keys_are_forgotten_after_a_day_and_with_the_account(client, db_factory, problem, grader):
    headers, _ = signup(client)
    keyed = headers | new_key()
    body = {"problem_id": problem, "code": "x"}
    client.post("/coding/submit", headers=keyed, json=body)
    db = db_factory()
    db.query(IdempotencyKey).update({"created_at": utcnow() - timedelta(hours=25)})
    db.commit()
    db.close()
    client.post("/coding/submit", headers=keyed, json=body)
    assert grader["run"] == 2 and count(db_factory, IdempotencyKey) == 1

    assert client.delete("/user/me", headers=headers).status_code == 200
    assert count(db_factory, IdempotencyKey) == 0


# ---------- failures and crashes ----------

def test_a_failed_request_frees_its_key_and_refunds_the_allowance(client, db_factory, problem, grader, monkeypatch):
    headers, user_id = signup(client)
    headers |= new_key()
    body = {"problem_id": problem, "code": "x"}
    works = services.code_executor.run_test_cases

    def down(*a):
        raise CodeRunnerUnavailable("down")
    monkeypatch.setattr(services.code_executor, "run_test_cases", down)
    assert client.post("/coding/submit", headers=headers, json=body).status_code == 503
    assert spent(user_id) == 0 and user_elo(db_factory, user_id) == 1200

    monkeypatch.setattr(services.code_executor, "run_test_cases", works)
    assert client.post("/coding/submit", headers=headers, json=body).status_code == 200
    assert count(db_factory, CodingSubmission) == 1


def test_a_failed_session_start_leaves_no_session_behind(client, db_factory, monkeypatch):
    headers, user_id = signup(client)

    def broken(**kw):
        raise RuntimeError("no question")
    monkeypatch.setattr(services.difficulty_engine, "select_question", broken)
    quiet = TestClient(main.app, raise_server_exceptions=False)
    assert quiet.post("/session/start", headers=headers | new_key(), json=START).status_code == 500
    assert count(db_factory, InterviewSession) == 0 and spent(user_id) == 0


def test_a_dead_requests_claim_is_taken_over_and_it_can_no_longer_commit(client, db_factory, problem, grader, monkeypatch):
    """The first request stalls past the claim timeout; its retry takes over
    and finishes. When the first wakes up, its writes are rolled back."""
    headers, user_id = signup(client)
    headers |= new_key()
    body = {"problem_id": problem, "code": "x"}
    retried = []

    def stall(*a):
        if not retried:
            retried.append(None)
            db = db_factory()
            db.query(IdempotencyKey).update({"claimed_at": utcnow() - idempotency.CLAIM_TIMEOUT - timedelta(seconds=1)})
            db.commit()
            db.close()
            retried[0] = client.post("/coding/submit", headers=headers, json=body)
        return fake_run(*a)
    monkeypatch.setattr(services.code_executor, "run_test_cases", stall)

    late = client.post("/coding/submit", headers=headers, json=body)
    assert retried[0].status_code == 200
    assert late.status_code == 409 and late.json()["code"] == "request_in_progress"
    assert count(db_factory, CodingSubmission) == 1
    assert user_elo(db_factory, user_id) == retried[0].json()["new_elo"]
    assert client.post("/coding/submit", headers=headers, json=body).json() == retried[0].json()


def test_an_answer_scored_after_it_was_reported_timed_out_does_not_move_the_rating(client, db_factory, monkeypatch):
    headers, user_id = signup(client)
    session = start_session(client, headers)
    seen = {}

    def slow(question, answer, checks=None):
        db = db_factory()
        job = db.query(ScoringJob).one()
        job.created_at = utcnow() - timedelta(minutes=10)
        db.commit()
        seen["job"] = job.id
        db.close()
        seen["status"] = client.get(f"/answer/status/{seen['job']}", headers=headers).json()
        return dict(FAKE_SCORES)
    monkeypatch.setattr(services.scorer, "score", slow)

    client.post("/answer/submit", headers=headers, json=answer_payload(session))
    assert seen["status"]["error"] == "Scoring timed out"
    assert client.get(f"/answer/status/{seen['job']}", headers=headers).json()["status"] == "failed"
    assert user_elo(db_factory, user_id) == 1200


# ---------- simultaneous duplicates ----------

@pytest.fixture
def threaded_db(db_factory, tmp_path):
    """A database where each thread has its own connection. SQLite by default;
    set TEST_POSTGRES_URL to an empty, disposable database to use Postgres."""
    url = os.getenv("TEST_POSTGRES_URL") or f"sqlite:///{tmp_path / 'test.db'}"
    engine = create_engine(url, connect_args={} if url.startswith("postgresql") else {"timeout": 20})
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    database.SessionLocal.configure(bind=engine)
    yield database.SessionLocal
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_eight_simultaneous_duplicates_are_graded_once(threaded_db, grader, monkeypatch):
    api = TestClient(main.app)
    headers, user_id = signup(api)
    db = threaded_db()
    p = CodingProblem(slug="s", title="t", description="d", difficulty=4)
    db.add(p)
    db.commit()
    body = {"problem_id": p.id, "code": "x"}
    db.close()

    headers |= new_key()
    others_answered = threading.Event()
    results, lock, ready = [], threading.Lock(), threading.Barrier(8)

    def run_slowly(*a):
        grader["run"] += 1
        assert others_answered.wait(20), "a duplicate waited instead of being answered"
        return [r for r in fake_run("x", "python", [{"input": "", "expected_output": ""}])]
    monkeypatch.setattr(services.code_executor, "run_test_cases", run_slowly)

    def send():
        ready.wait()
        res = api.post("/coding/submit", headers=headers, json=body)
        with lock:
            results.append(res)
            if len(results) == 7:
                others_answered.set()

    threads = [threading.Thread(target=send) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)

    assert sorted(r.status_code for r in results) == [200] + [409] * 7
    for r in results:
        if r.status_code == 409:
            assert r.json()["code"] == "request_in_progress" and r.headers["retry-after"] == "2"
    assert grader == {"run": 1, "grade": 1}
    db = threaded_db()
    assert db.query(CodingSubmission).count() == 1
    [winner] = [r for r in results if r.status_code == 200]
    assert db.query(User).filter(User.id == user_id).one().elo_rating == winner.json()["new_elo"]
    db.close()
    assert api.post("/coding/submit", headers=headers, json=body).json() == winner.json()
