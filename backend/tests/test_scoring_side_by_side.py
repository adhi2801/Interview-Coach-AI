# backend/tests/test_scoring_side_by_side.py
# After the score, the remaining AI calls run together instead of in a queue,
# and the waiting page can see how far the job is.

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from api import services
from api.routes import interview

from tests.test_api import FAKE_QUESTION, answer_payload, client, db_factory, signup, start_session  # noqa: F401

SCORE_KEYS = ("score_technical", "score_communication", "score_problem_solving", "score_cultural_fit", "score_confidence")


def give_score(monkeypatch, value):
    monkeypatch.setattr(services.scorer, "score",
                        lambda question, answer, checks=None: {**dict.fromkeys(SCORE_KEYS, value), "overall_summary": "ok"})


def submit(client, headers, session):  # noqa: F811
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    return client.get(f"/answer/status/{job_id}", headers=headers).json()


@pytest.mark.parametrize("score, chooser", [(8, "select_followup_question"), (6, "select_question")])
def test_the_three_calls_overlap(client, monkeypatch, score, chooser):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    give_score(monkeypatch, score)
    # Passes only if all three are in progress at the same moment.
    together = threading.Barrier(3, timeout=5)

    def meet(result):
        def call(**kwargs):
            together.wait()
            return result
        return call
    monkeypatch.setattr(services.gap_engine, "extract_gaps", meet(([], False)))
    monkeypatch.setattr(services.gap_engine, "identify_topics_addressed", meet((["caching"], False)))
    monkeypatch.setattr(services.difficulty_engine, chooser, meet(dict(FAKE_QUESTION)))
    assert submit(client, headers, session)["status"] == "done"


def test_a_weak_answer_is_followed_by_its_first_gap(client, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    give_score(monkeypatch, 3)
    asked = {}
    monkeypatch.setattr(services.gap_engine, "extract_gaps", lambda **kw: ([{"gap": "hash_maps"}], False))
    monkeypatch.setattr(services.difficulty_engine, "select_question", lambda **kw: asked.update(kw) or dict(FAKE_QUESTION))
    assert submit(client, headers, session)["status"] == "done"
    assert asked["failed_topic"] == "hash_maps"


def test_a_failure_beside_the_others_fails_the_job(client, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    give_score(monkeypatch, 8)

    def boom(**kwargs):
        raise RuntimeError("no question")
    monkeypatch.setattr(services.difficulty_engine, "select_followup_question", boom)
    assert submit(client, headers, session) == {"status": "failed", "error": "Scoring failed", "retryable": True}


@pytest.mark.parametrize("score, chooser", [(8, "select_followup_question"), (3, "select_question")])
def test_the_review_is_shown_while_the_next_question_is_written(client, monkeypatch, score, chooser):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    give_score(monkeypatch, score)
    monkeypatch.setattr(services.gap_engine, "extract_gaps", lambda **kw: ([{"gap": "hash_maps"}], False))
    seen = {}

    def slow_writer(**kwargs):
        # Returns only once the page has been given the whole review.
        for _ in range(100):
            seen.update(client.get(f"/answer/status/{seen['job_id']}", headers=headers).json())
            if seen.get("stage") == "reviewed":
                break
            time.sleep(0.05)
        return dict(FAKE_QUESTION)
    monkeypatch.setattr(services.difficulty_engine, chooser, slow_writer)
    real = interview.run_scoring_job
    monkeypatch.setattr(interview, "run_scoring_job", lambda job_id: (seen.update(job_id=job_id), real(job_id)))
    done = submit(client, headers, session)
    assert seen["stage"] == "reviewed" and seen["status"] == "processing"
    assert "next_question" not in seen and "new_elo" not in seen
    assert done["status"] == "done"
    for known in ("scores", "gaps", "gap_analysis_unavailable", "peer_comparison", "attempt", "overall_score"):
        assert seen[known] == done[known], known


def test_slow_marks_hold_up_neither_the_review_nor_themselves(client, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    give_score(monkeypatch, 8)
    monkeypatch.setattr(interview, "MARKS_WAIT_S", 0.05)
    mark = {"start": 0, "end": 3, "kind": "good"}
    shown, pool = [], ThreadPoolExecutor(1)
    unmarked, marked = threading.Event(), threading.Event()

    def report(db, job_id, claim, stage, **so_far):
        if stage == "reviewed":
            shown.append(so_far["scores"].get("marks"))
            (marked if "marks" in so_far["scores"] else unmarked).set()
    monkeypatch.setattr(interview, "_report_stage", report)
    monkeypatch.setattr(services.marker, "start", lambda *a: pool.submit(lambda: unmarked.wait(5) and [mark]))
    monkeypatch.setattr(services.difficulty_engine, "select_followup_question", lambda **kw: marked.wait(5) and dict(FAKE_QUESTION))
    assert submit(client, headers, session)["scores"]["marks"] == [mark]
    assert shown == [None, [mark]]


def test_the_page_can_see_that_the_score_is_in(client, db_factory, monkeypatch):  # noqa: F811
    from models import ScoringJob
    headers, _ = signup(client)
    session = start_session(client, headers)
    seen = []

    def look(**kwargs):
        with db_factory() as db:
            job = db.query(ScoringJob).order_by(ScoringJob.id.desc()).first()
            seen.append((job.status, job.result))
        return [], False
    monkeypatch.setattr(services.gap_engine, "extract_gaps", look)
    assert "stage" not in submit(client, headers, session)
    assert [(status, r["stage"], r["overall_score"]) for status, r in seen] == [("processing", "scored", 8.0)]

    with db_factory() as db:
        job = ScoringJob(session_id=session["session_id"], status="processing", result={"stage": "scored", "overall_score": 5.2, "summary": "Clear, but thin."})
        db.add(job)
        db.commit()
        job_id = job.id
    assert client.get(f"/answer/status/{job_id}", headers=headers).json() == {
        "status": "processing", "stage": "scored", "overall_score": 5.2, "summary": "Clear, but thin."}
