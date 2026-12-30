# backend/tests/test_question_stock.py
# Questions kept for the next person: only checked ones, only where they fit,
# and never one like those a person has had.

import pytest
from api import services
from engines import question_plan, question_stock
from engines.question_plan import Plan
from models import QuestionStock

from tests.test_api import FAKE_SCORES, answer_payload, client, db_factory, signup, start_session  # noqa: F401  (fixtures)
from tests.test_question_writer import FINE, GOOD, VAGUE, Model, words

PLAN = Plan("databases", "failure", 5)
WHO = {"company": "google", "persona": "standard", "role": "Backend Engineer", "encode": words}
ONE = {**GOOD, "trouble": "failure", "difficulty": 5}
OTHER = {**ONE, "scenario": "Trams log 9 door faults an hour since Monday.", "ask": "Roll back first or read logs?", "trouble": "growth"}


def test_a_kept_question_goes_to_the_next_person_it_fits(db_factory):  # noqa: F811
    assert question_stock.take(PLAN, asked=[], **WHO) is None
    assert question_stock.keep(ONE, PLAN, **WHO)
    assert not question_stock.keep(ONE, PLAN, **WHO)  # there is one like it
    assert question_stock.take(Plan("databases", "growth", 4), asked=[], **WHO) == {**ONE, "difficulty": 4}
    for other in ({"company": "meta"}, {"persona": "hostile"}, {"role": "ML Engineer"}, {"topic": "caching"}):
        assert question_stock.take(PLAN, asked=[], **{**WHO, **other}) is None
    assert question_stock.take(Plan("security", "failure", 5), asked=[], **WHO) is None
    assert question_stock.take(Plan("databases", "failure", 9), asked=[], **WHO) is None


def test_nobody_gets_one_like_those_they_had(db_factory):  # noqa: F811
    question_stock.keep(ONE, PLAN, **WHO)
    question_stock.keep(OTHER, PLAN, **WHO)
    assert question_stock.take(PLAN, asked=[], **WHO)["ask"] == ONE["ask"]  # the planned trouble
    assert question_stock.take(PLAN, asked=[ONE], **WHO)["ask"] == OTHER["ask"]
    assert question_stock.take(PLAN, asked=[ONE, OTHER], **WHO) is None


def test_a_broken_stock_only_costs_the_wait():
    def broken(texts):
        raise OSError("no embedding model")
    assert question_stock.take(PLAN, asked=[ONE], **{**WHO, "encode": broken}) is None


@pytest.fixture
def engine(db_factory, monkeypatch):  # noqa: F811
    from engines.adaptive_difficulty import AdaptiveDifficultyEngine
    engine = AdaptiveDifficultyEngine()
    monkeypatch.setattr(engine, "_encode", words)
    engine.writer._encode, engine.writer._at_once = words, 1
    return engine


def test_what_is_written_ahead_is_what_is_asked(engine, monkeypatch):
    model = Model(monkeypatch, [GOOD], [FINE])
    who = {"elo": 1300, "company": "google", "role": "Backend Engineer", "persona": "standard"}
    asked = [{"question": "Q", "category": "security", "trouble": "limit"}]
    engine.write_ahead(asked=asked, **who)
    assert len(model.requests) == 2
    assert engine.select_question(asked=asked, **who)["ask"] == GOOD["ask"]
    engine.write_ahead(asked=asked, **who)  # one is ready
    assert len(model.requests) == 2


def test_any_skill_that_is_equally_due_will_do_if_it_is_ready(engine, monkeypatch):
    model = Model(monkeypatch, [])
    who = {"elo": 1300, "company": "google", "role": "Backend Engineer", "persona": "standard"}
    question_stock.keep({**ONE, "category": "databases"}, PLAN, **WHO)
    assert engine.select_question(asked=[], **who)["ask"] == ONE["ask"] and model.requests == []
    # Databases have been met, so something else is due and has to be written.
    model.written.append({**GOOD, "scenario": "Lifts stop between floors 3 and 4.", "ask": "Who do you tell?"})
    assert engine.select_question(asked=[{**OTHER, "category": "databases"}], **who)["ask"] == "Who do you tell?"


def test_only_checked_questions_are_kept(engine, db_factory, monkeypatch):  # noqa: F811
    who = {"elo": 1300, "company": "google", "role": "Backend Engineer", "persona": "standard", "asked": []}
    Model(monkeypatch, [VAGUE, VAGUE])
    engine.select_question(**who)
    Model(monkeypatch, [GOOD], [RuntimeError("reviewer is away")])
    engine.select_question(**who)
    with db_factory() as db:
        assert db.query(QuestionStock).count() == 0


def test_a_follow_up_is_about_one_persons_answer_and_never_kept(engine, db_factory, monkeypatch):  # noqa: F811
    Model(monkeypatch, [GOOD], [FINE])
    engine.select_followup_question("Design it.", "One Redis.", 1300, "google", "Backend", "databases", asked=[])
    with db_factory() as db:
        assert db.query(QuestionStock).count() == 0


def test_the_next_question_is_prepared_while_someone_answers(client, monkeypatch):  # noqa: F811
    from api.routes import interview
    ready = []
    monkeypatch.setattr(interview._ahead, "submit", lambda work: work())
    monkeypatch.setattr(services.difficulty_engine, "write_ahead", lambda **kw: ready.append(kw))
    headers, _ = signup(client)
    session = start_session(client, headers)
    assert len(ready) == 1 and ready[0]["asked"][-1]["question"] == session["question"]
    monkeypatch.setattr(services.scorer, "score", lambda question, answer, checks=None: dict(FAKE_SCORES))
    client.post("/answer/submit", headers=headers, json=answer_payload(session))
    assert len(ready) == 2

    def boom(**kw):
        raise RuntimeError("no model")
    monkeypatch.setattr(services.difficulty_engine, "write_ahead", boom)
    assert start_session(client, headers)["question"]


def test_the_file_goes_in_once_and_the_emptiest_shelves_come_first(db_factory, monkeypatch, tmp_path):  # noqa: F811
    import json

    from scripts import question_stock as script
    row = {"company": "google", "persona": "standard", "family": "general", "skill": "databases", "level": "mid-level", "topic": "", "question": {**ONE, "question": "Q"}}
    monkeypatch.setattr(script, "FILE", tmp_path / "stock.json")
    script.FILE.write_text(json.dumps([row]), encoding="utf8")
    script.load()
    script.load()
    with db_factory() as db:
        assert db.query(QuestionStock).count() == 1
    first = script.emptiest([row], 40)
    assert all((c, question_plan.family_of(r), p.skill) != ("google", "general", "databases") for c, r, p in first)
    assert {p.level for _, _, p in first} == {"mid-level"}
    assert len(first) == 40
