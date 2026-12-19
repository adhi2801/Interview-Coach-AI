# backend/tests/test_ai_budget.py
# The app-wide daily AI budget: real per-call pricing, a hard stop at the cap,
# no fail-open when Redis is down, and a clear message for the user on both
# the submit path and a scoring job already queued.

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import ai_budget
from ai_budget import AIBudgetExceeded, BudgetedClient, SpendLedger, call_cost_usd

from tests.test_api import answer_payload, client, db_factory, signup, start_session  # noqa: F401  (fixtures)


def usage(i=0, o=0, cw=0, cr=0):
    return SimpleNamespace(input_tokens=i, output_tokens=o, cache_creation_input_tokens=cw, cache_read_input_tokens=cr)


class FakeMessages:
    def __init__(self, u):
        self.calls = 0
        self.u = u

    def create(self, **kwargs):
        self.calls += 1
        return SimpleNamespace(usage=self.u, content=[])


def metered(u, ledger=None):
    inner = SimpleNamespace(messages=FakeMessages(u))
    return BudgetedClient(inner, ledger or SpendLedger(None)), inner.messages


def test_cost_uses_real_token_counts_and_cache_rates():
    # Sonnet 4.6 at $3 / $15 per million: 1M in + 1M out = $18.
    assert call_cost_usd("claude-sonnet-4-6", usage(i=1_000_000, o=1_000_000)) == pytest.approx(18.0)
    # Cache write 1.25x input, cache read 0.1x input.
    assert call_cost_usd("claude-sonnet-4-6", usage(cw=1_000_000)) == pytest.approx(3.75)
    assert call_cost_usd("claude-sonnet-4-6", usage(cr=1_000_000)) == pytest.approx(0.3)


def test_unknown_model_is_priced_as_the_most_expensive():
    worst = call_cost_usd("claude-opus-5-5", usage(i=1000, o=1000))
    assert call_cost_usd("some-future-model", usage(i=1000, o=1000)) >= worst


def test_calls_stop_once_the_cap_is_reached(monkeypatch):
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0.05")
    api, inner = metered(usage(i=10_000, o=1_000))  # $0.045 on Sonnet 4.6
    api.messages.create(model="claude-sonnet-4-6")
    api.messages.create(model="claude-sonnet-4-6")  # starts under the cap, ends over it
    with pytest.raises(AIBudgetExceeded):
        api.messages.create(model="claude-sonnet-4-6")
    assert inner.calls == 2  # the refused call never reached the API


def test_budget_resets_the_next_day(monkeypatch):
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0.01")
    day = [datetime(2026, 12, 18, tzinfo=timezone.utc)]
    ledger = SpendLedger(None, now=lambda: day[0])
    api, _ = metered(usage(i=100_000), ledger)
    api.messages.create(model="claude-sonnet-4-6")
    with pytest.raises(AIBudgetExceeded):
        api.messages.create(model="claude-sonnet-4-6")
    day[0] = datetime(2026, 12, 19, tzinfo=timezone.utc)
    api.messages.create(model="claude-sonnet-4-6")


def test_redis_failure_falls_back_to_a_local_counter_not_to_no_limit(monkeypatch):
    class BrokenRedis:
        def get(self, key):
            raise ConnectionError("down")

        def pipeline(self):
            raise ConnectionError("down")

    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0.01")
    api, _ = metered(usage(i=100_000), SpendLedger(BrokenRedis()))
    api.messages.create(model="claude-sonnet-4-6")
    with pytest.raises(AIBudgetExceeded):
        api.messages.create(model="claude-sonnet-4-6")


def test_scorer_does_not_retry_when_the_budget_is_spent(monkeypatch):
    from engines.scoring import MultiDimensionalScorer

    scorer = MultiDimensionalScorer()
    calls = []

    def refuse(**kwargs):
        calls.append(1)
        raise AIBudgetExceeded()

    monkeypatch.setattr(scorer.client.messages, "create", refuse)
    monkeypatch.setattr("engines.scoring.time.sleep", lambda s: pytest.fail("must not wait to retry"))
    with pytest.raises(AIBudgetExceeded):
        scorer.score("q", "a")
    assert len(calls) == 1


def test_submit_is_refused_up_front_when_the_budget_is_spent(client, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    session = start_session(client, headers)
    monkeypatch.setattr("api.routes.interview.budget_left", lambda: False)
    res = client.post("/answer/submit", headers=headers, json=answer_payload(session))
    assert res.status_code == 503
    assert "daily AI budget" in res.json()["error"]


def test_a_queued_job_that_hits_the_cap_says_so_and_is_not_retryable(client, monkeypatch):  # noqa: F811
    from api import services

    headers, _ = signup(client)
    session = start_session(client, headers)

    def spent(**kwargs):
        raise AIBudgetExceeded()

    monkeypatch.setattr(services.scorer, "score", spent)
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    status = client.get(f"/answer/status/{job_id}", headers=headers).json()
    assert status["status"] == "failed"
    assert status["retryable"] is False
    assert status["error"] == AIBudgetExceeded.user_message


def test_ordinary_failures_stay_retryable(client, monkeypatch):  # noqa: F811
    from api import services

    headers, _ = signup(client)
    session = start_session(client, headers)

    def broken(**kwargs):
        raise RuntimeError("model hiccup")

    monkeypatch.setattr(services.scorer, "score", broken)
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    status = client.get(f"/answer/status/{job_id}", headers=headers).json()
    assert status["status"] == "failed" and status["retryable"] is True


def test_make_client_is_metered():
    import llm

    assert isinstance(llm.make_client(), ai_budget.BudgetedClient)


def test_a_refused_answer_says_how_to_fix_it_and_is_not_auto_retried(client, monkeypatch):  # noqa: F811
    from api import services
    from engines.scoring import ScoringRefused

    headers, _ = signup(client)
    session = start_session(client, headers)

    def refused(**kwargs):
        raise ScoringRefused("stop_reason=refusal")

    monkeypatch.setattr(services.scorer, "score", refused)
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    status = client.get(f"/answer/status/{job_id}", headers=headers).json()
    assert status["status"] == "failed" and status["retryable"] is False
    assert status["error"] == ScoringRefused.user_message
