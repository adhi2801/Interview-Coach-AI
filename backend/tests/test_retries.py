# backend/tests/test_retries.py
# Trying a question again comes after the feedback has said what was missing.
# It is practice: shown, compared and kept, but only the first try counts.

import pytest

from api import services
from tests.test_api import FAKE_SCORES, answer_payload, client, db_factory, signup, start_session  # noqa: F401


@pytest.fixture
def interview(client, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    generated = []

    def another(**kw):
        generated.append(1)
        return {"question": f"Question {len(generated) + 1}?", "category": "General"}
    for name in ("select_question", "select_followup_question"):
        monkeypatch.setattr(services.difficulty_engine, name, another)

    def answer(question, score):
        monkeypatch.setattr(services.scorer, "score", lambda question, answer, checks=None:
                            {**FAKE_SCORES, **{k: float(score) for k in FAKE_SCORES if k.startswith("score_")}})
        job = client.post("/answer/submit", headers=headers, json=answer_payload(session, question=question, answer=f"worth {score}")).json()
        result = client.get(f"/answer/status/{job['job_id']}", headers=headers).json()
        assert result["status"] == "done", result
        return result
    answer.get = lambda path: client.get(path, headers=headers).json()
    answer.first, answer.session, answer.generated = session["question"], session["session_id"], generated
    return answer


def test_another_try_is_practice(interview):
    first = interview(interview.first, 4)
    again = interview(interview.first, 9)
    assert (first["attempt"], again["attempt"]) == (1, 2)
    assert again["overall_score"] == 9.0  # still graded
    assert again["new_elo"] == first["new_elo"]
    [session] = interview.get("/user/sessions")["sessions"]
    assert (session["question_count"], session["score"], session["elo_after"]) == (1, 4.0, first["new_elo"])
    radar = interview.get("/user/skill-radar")
    assert radar["sample_size"] == 1 and {d["value"] for d in radar["radar"]} == {4.0}


def test_another_try_keeps_the_next_question_and_asks_no_ai_for_one(interview):
    first = interview(interview.first, 4)
    again = interview(interview.first, 9)
    assert again["next_question"] == first["next_question"] == "Question 2?"
    assert len(interview.generated) == 1


def test_the_replay_files_every_try_under_its_own_question(interview):
    second = interview(interview.first, 4)["next_question"]
    services.replay_system.log_event(interview.session, "coaching_feedback", {"suggestion": "said during the second try"})
    interview(interview.first, 9)
    interview(second, 6)
    one, two = interview.get(f"/replay/{interview.session}")["questions"][:2]
    assert (one["answer"], [t["answer"] for t in one["retries"]]) == ("worth 4", ["worth 9"])
    assert one["scores"]["score_technical"] == 4.0 and one["retries"][0]["scores"]["score_technical"] == 9.0
    assert len(one["coaching_moments"]) == 1
    assert (two["answer"], two["retries"], two["coaching_moments"]) == ("worth 6", [], [])


def test_no_question_is_written_after_the_last_one(interview):
    question = interview.first
    for _ in range(4):
        question = interview(question, 6)["next_question"]
    assert interview(question, 6)["next_question"] == ""
    assert len(interview.generated) == 4
    assert len(interview.get(f"/replay/{interview.session}")["questions"]) == 5
    assert interview(question, 8)["next_question"] == ""
