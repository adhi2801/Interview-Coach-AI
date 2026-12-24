# backend/tests/test_starter.py
# The landing page's free question: a guest is asked exactly the question the
# page shows, without an AI call or any of their allowance.

import json
import re
from pathlib import Path

from api import services
from engines.starter import STARTER_QUESTION

from tests.test_api import answer_payload, client, db_factory  # noqa: F401  (fixtures)
from tests.test_guest import guest

STARTER_JS = Path(__file__).resolve().parents[2] / "frontend/src/pages/landing/starter.js"
START = {"user_name": "Guest", "company": "google", "role": "Software Engineer", "starter": True}


def test_a_guest_gets_the_starter_question_without_an_ai_call(client, monkeypatch):  # noqa: F811
    def never(*args, **kwargs):
        raise AssertionError("the starter question must not reach the model or the allowance")

    headers, _ = guest(client)
    with monkeypatch.context() as m:
        m.setattr(services.difficulty_engine, "select_question", never)
        m.setattr(services, "check_and_charge_token_budget", never)
        res = client.post("/session/start", headers=headers, json=START)
    assert res.status_code == 200, res.text
    session = res.json()
    for key in ("question", "scenario", "constraints", "ask", "category", "sub_category"):
        assert session[key] == STARTER_QUESTION[key]
    # The server recorded it as asked, so the answer is graded against it.
    assert services.replay_system.asked_questions(session["session_id"]) == [STARTER_QUESTION["question"]]
    assert client.post("/answer/submit", headers=headers, json=answer_payload(session)).status_code == 200


def test_a_preview_is_not_used_up_by_the_starter(client):  # noqa: F811
    headers, _ = guest(client)
    session = client.post("/session/start", headers=headers, json={**START, "preview_id": "anything"}).json()
    assert session["question"] == STARTER_QUESTION["question"]


def test_the_page_shows_the_same_question():
    source = STARTER_JS.read_text(encoding="utf-8")
    shown = json.loads(re.search(r"STARTER = (\{.*?\n\});", source, re.S).group(1))
    assert shown == {key: STARTER_QUESTION[key] for key in ("question", "scenario", "constraints", "ask", "category")}
