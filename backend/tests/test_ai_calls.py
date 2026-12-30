# backend/tests/test_ai_calls.py
# The per-call record (ai_calls.py) and the admin report built from it.

from datetime import timedelta
from types import SimpleNamespace

import pytest

import ai_calls
import circuit_breaker
import llm
from ai_budget import BudgetedClient, SpendLedger
from api import services
from models import AICall
from timeutil import utcnow

from tests.test_api import client, db_factory, signup  # noqa: F401  (fixtures)
from tests.test_llm import MODEL, FakeMessages, fake_client, overloaded, reply, sleeps, usage  # noqa: F401


def rows(db_factory):  # noqa: F811
    db = db_factory()
    try:
        return db.query(AICall).order_by(AICall.id).all()
    finally:
        db.close()


def add(db_factory, *calls):  # noqa: F811
    db = db_factory()
    for call in calls:
        db.add(AICall(**{
            "feature": "scoring", "model": MODEL, "outcome": "ok", "attempts": 1, "latency_ms": 100, "input_tokens": 10,
            "output_tokens": 5, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0, "cost_micro_usd": 1000,
            **call}))
    db.commit()
    db.close()


def test_a_call_is_recorded_with_its_request_id_and_never_its_text(client, db_factory, monkeypatch):  # noqa: F811
    fake = BudgetedClient(SimpleNamespace(messages=FakeMessages(reply('{"hint": "SECRET-REPLY"}', u=usage(i=1000, o=100, cr=50)))),
                          SpendLedger(None))
    monkeypatch.setattr(services.coding_engine, "client", fake)
    headers, _ = signup(client)
    res = client.post("/coding/hint", headers=headers | {"X-Request-ID": "trace-me-1"},
                      json={"problem": "SECRET-PROBLEM", "current_code": "SECRET-CODE"})
    assert res.status_code == 200

    [row] = rows(db_factory)
    assert (row.feature, row.outcome, row.request_id, row.attempts) == ("coding_hint", "ok", "trace-me-1", 1)
    assert (row.input_tokens, row.output_tokens, row.cache_read_input_tokens) == (1000, 100, 50)
    assert row.model == llm.CLAUDE_MODEL and row.cost_micro_usd > 0 and row.latency_ms >= 0
    assert "SECRET" not in repr({c.name: getattr(row, c.name) for c in AICall.__table__.columns})


def test_failures_and_refusals_are_recorded_too(db_factory, sleeps):  # noqa: F811
    failing, _ = fake_client(*[overloaded()] * 5)
    for _ in range(3):
        with pytest.raises(Exception, match=r"^m$|circuit"):
            llm.complete(failing, feature="t", messages=[], max_tokens=1)
    assert [(r.outcome, r.error_type, r.attempts) for r in rows(db_factory)] == [
        ("error", "OverloadedError", 3), ("circuit_open", "CircuitOpen", 3), ("circuit_open", "CircuitOpen", 1)]
    [day] = ai_calls.summarize(1)
    assert (day["calls"], day["errors"], day["refused_before_sending"]) == (2, 2, 1)


def test_a_reply_survives_a_failed_record(monkeypatch):
    def broken():
        raise RuntimeError("database down")
    monkeypatch.setattr(ai_calls, "db_session", broken)
    working, _ = fake_client(reply("fine"))
    assert llm.complete(working, feature="t", messages=[], max_tokens=1).text == "fine"


def test_the_summary_is_per_day_and_purpose(db_factory):  # noqa: F811
    yesterday = utcnow() - timedelta(days=1)
    add(db_factory,
        *[{"latency_ms": ms} for ms in range(1, 21)],
        {"feature": "marking", "outcome": "truncated", "cost_micro_usd": 500},
        {"feature": "marking", "outcome": "abandoned"},
        {"feature": "marking", "outcome": "budget_exceeded", "latency_ms": 0, "cost_micro_usd": 0},
        {"created_at": yesterday}, {"created_at": utcnow() - timedelta(days=5)})
    marking, scoring, before = ai_calls.summarize(2)
    assert (scoring["purpose"], scoring["calls"], scoring["error_rate"]) == ("scoring", 20, 0)
    assert (scoring["p50_latency_ms"], scoring["p95_latency_ms"]) == (10, 19)
    assert scoring["cost_usd"] == 0.02
    assert (marking["calls"], marking["errors"], marking["error_rate"], marking["refused_before_sending"]) == (2, 1, 0.5, 1)
    assert marking["p50_latency_ms"] == 100 and marking["cost_usd"] == 0.0015
    assert before["day"] == yesterday.date().isoformat()


def test_old_rows_are_deleted(db_factory):  # noqa: F811
    add(db_factory, {}, {"created_at": utcnow() - timedelta(days=ai_calls.KEEP_DAYS + 1)})
    assert ai_calls.delete_old() == 1 and len(rows(db_factory)) == 1


# ---------- who may read it ----------

@pytest.mark.parametrize("setting", [None, "", " , ", "abc", "*", "0", "{id}0", "ada@example.com"])
def test_nobody_is_an_admin_unless_their_id_is_listed(client, monkeypatch, setting):  # noqa: F811
    headers, user_id = signup(client)
    monkeypatch.delenv("ADMIN_USER_IDS", raising=False)
    if setting is not None:
        monkeypatch.setenv("ADMIN_USER_IDS", setting.format(id=user_id))
    assert client.get("/admin/ai-usage", headers=headers).status_code == 403
    assert client.get("/admin/ai-usage").status_code == 401


def test_a_listed_admin_reads_usage_budget_and_circuits(client, db_factory, monkeypatch):  # noqa: F811
    headers, user_id = signup(client)
    monkeypatch.setenv("ADMIN_USER_IDS", f"999, {user_id}")
    add(db_factory, {})
    circuit_breaker.redis._opened_at = circuit_breaker.redis.clock()
    body = client.get("/admin/ai-usage?days=1", headers=headers).json()
    assert body["circuits"] == {"ai": "closed", "code_runner": "closed", "speech": "closed", "redis": "open"}
    assert body["usage"][0]["purpose"] == "scoring" and body["usage"][0]["cost_usd"] == 0.001
    assert {"spent_today_usd", "daily_budget_usd", "days"} <= set(body)
    assert client.get("/admin/ai-usage?days=400", headers=headers).status_code == 422
