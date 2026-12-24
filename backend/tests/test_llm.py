# backend/tests/test_llm.py
#
# The LLM layer (backend/llm/): retries only for transient failures, typed
# non-retried failures, structured and prompt-only JSON, prompt caching,
# per-feature metering and logging, and streaming. Every client here is a
# fake that returns canned responses or raises real SDK exception classes:
# no network, no API key, never a billed call.

import json
from types import SimpleNamespace

import anthropic
import httpx2
import pytest
from structlog.testing import capture_logs

import ai_budget
import llm
import llm.retry
from ai_budget import AIBudgetExceeded, BudgetedClient, SpendLedger, call_cost_usd

MODEL = "claude-sonnet-4-6"
MESSAGES = [{"role": "user", "content": "hi"}]
_REQUEST = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")


# ---------- fakes ----------

def usage(i=0, o=0, cw=0, cr=0):
    return SimpleNamespace(input_tokens=i, output_tokens=o, cache_creation_input_tokens=cw, cache_read_input_tokens=cr)


def reply(text="ok", stop_reason="end_turn", u=None, category=None):
    details = SimpleNamespace(type="refusal", category=category, explanation="") if stop_reason == "refusal" else None
    return SimpleNamespace(content=[SimpleNamespace(type="text", text=text)], stop_reason=stop_reason,
                           stop_details=details, usage=u or usage(i=100, o=10))


def status_error(cls, status, error_type, headers=None, error_code=None):
    error = {"type": error_type, "message": "m"}
    if error_code:
        error["details"] = {"error_code": error_code}
    response = httpx2.Response(status, request=_REQUEST, headers=headers or {})
    return cls("m", response=response, body={"type": "error", "error": error})


def rate_limited(headers=None):
    return status_error(anthropic.RateLimitError, 429, "rate_limit_error", headers)


def overloaded():
    return status_error(anthropic.OverloadedError, 529, "overloaded_error")


class FakeMessages:
    """Plays a script: each create() takes the next item, raising it if it
    is an exception, else returning it."""

    def __init__(self, *script):
        self.script = list(script)
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        item = self.script.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item


def fake_client(*script, ledger=None):
    """A BudgetedClient around a scripted fake, on its own fresh ledger."""
    inner = SimpleNamespace(messages=FakeMessages(*script))
    return BudgetedClient(inner, ledger or SpendLedger(None)), inner.messages


@pytest.fixture
def sleeps(monkeypatch):
    """Records each backoff wait instead of sleeping."""
    waited = []
    monkeypatch.setattr(llm.retry, "sleep", waited.append)
    return waited


def llm_events(logs):
    return [e for e in logs if e["event"] == "llm_call"]


# ---------- retries ----------

@pytest.mark.parametrize("error", [
    rate_limited(),
    overloaded(),
    status_error(anthropic.InternalServerError, 500, "api_error"),
    status_error(anthropic.ServiceUnavailableError, 503, "api_error"),
    anthropic.APIConnectionError(request=_REQUEST),
    anthropic.APITimeoutError(request=_REQUEST),
    # An error event mid-stream arrives on an HTTP 200; its type decides.
    status_error(anthropic.APIStatusError, 200, "overloaded_error"),
], ids=["429", "529", "500", "503", "connection", "timeout", "stream-error-event"])
def test_transient_failures_are_retried_with_backoff(error, sleeps):
    client, fake = fake_client(error, reply("fine"))
    result = llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert result.text == "fine" and result.attempts == 2
    assert len(fake.calls) == 2 and len(sleeps) == 1


def test_retries_stop_at_the_attempt_budget_and_raise_the_sdk_error(sleeps):
    client, fake = fake_client(overloaded(), overloaded(), overloaded(), reply())
    with pytest.raises(anthropic.OverloadedError):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert len(fake.calls) == llm.DEFAULT_RETRY.max_attempts == 3
    assert len(sleeps) == 2


@pytest.mark.parametrize("error", [
    status_error(anthropic.BadRequestError, 400, "invalid_request_error"),
    status_error(anthropic.AuthenticationError, 401, "authentication_error"),
    status_error(anthropic.NotFoundError, 404, "not_found_error"),
    # The monthly spend cap is a 429 too, but waiting cannot lift it.
    status_error(anthropic.RateLimitError, 429, "rate_limit_error", error_code="enforced_spend_limit_reached"),
    RuntimeError("a bug, not the network"),
], ids=["400", "401", "404", "spend-cap", "non-api"])
def test_permanent_failures_are_not_retried(error, sleeps):
    client, fake = fake_client(error, reply())
    with pytest.raises(type(error)):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert len(fake.calls) == 1 and sleeps == []


def test_backoff_is_jittered_exponential_and_capped():
    policy = llm.RetryPolicy(max_attempts=10, base_delay_s=0.5, max_delay_s=8.0)
    for attempt, ceiling in [(1, 0.5), (2, 1.0), (3, 2.0), (4, 4.0), (5, 8.0), (9, 8.0)]:
        draws = [policy.delay_s(attempt) for _ in range(200)]
        assert all(0 <= d <= ceiling for d in draws)
        assert len(set(draws)) > 1  # jittered, not a fixed schedule


def test_retry_after_is_a_floor_but_never_past_the_cap():
    policy = llm.RetryPolicy(base_delay_s=0.5, max_delay_s=8.0)
    assert policy.delay_s(1, rate_limited({"retry-after": "3"})) == 3.0
    assert policy.delay_s(1, rate_limited({"retry-after": "120"})) == 8.0
    assert policy.delay_s(1, rate_limited({"retry-after": "Wed, 21 Oct 2026 07:28:00 GMT"})) <= 0.5


def test_make_client_leaves_retrying_to_the_layer():
    client = llm.make_client()
    assert isinstance(client, BudgetedClient)
    assert client.raw.max_retries == 0  # else the SDK's 2 retries multiply ours


# ---------- failures that are never retried ----------

def test_spent_budget_fails_before_any_request(monkeypatch, sleeps):
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0")
    client, fake = fake_client(reply())
    with pytest.raises(AIBudgetExceeded):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert fake.calls == []


def test_budget_is_rechecked_before_each_retry(monkeypatch, sleeps):
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "1")
    ledger = SpendLedger(None)

    def spend_it_all(_seconds):  # another worker spends the rest while we wait
        ledger.add_micro(2 * ai_budget.MICRO)

    monkeypatch.setattr(llm.retry, "sleep", spend_it_all)
    client, fake = fake_client(overloaded(), reply(), ledger=ledger)
    with pytest.raises(AIBudgetExceeded):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert len(fake.calls) == 1


def test_refusal_raises_at_once_with_its_category(sleeps):
    client, fake = fake_client(reply(stop_reason="refusal", category="cyber"), reply())
    with pytest.raises(llm.LLMRefused) as caught:
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert caught.value.category == "cyber" and caught.value.feature == "t"
    assert len(fake.calls) == 1


def test_truncated_json_raises_at_once(sleeps):
    client, fake = fake_client(reply('{"a": ', stop_reason="max_tokens"), reply('{"a": 1}'))
    with pytest.raises(llm.LLMTruncated):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10, json_schema={"type": "object"})
    assert len(fake.calls) == 1


def test_truncated_prompt_only_json_is_not_asked_again(sleeps):
    client, fake = fake_client(reply('{"a": ', stop_reason="max_tokens"), reply('{"a": 1}'))
    with pytest.raises(llm.LLMTruncated):
        llm.complete_json(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert len(fake.calls) == 1


def test_truncated_plain_text_is_returned_with_its_stop_reason():
    client, _ = fake_client(reply("partial prose", stop_reason="max_tokens"))
    result = llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert result.text == "partial prose" and result.stop_reason == "max_tokens"


def test_every_call_needs_a_feature_tag():
    client, fake = fake_client(reply())
    with pytest.raises(ValueError, match="feature"):
        llm.complete(client, feature=" ", messages=MESSAGES, max_tokens=10)
    with pytest.raises(ValueError, match="feature"):
        llm.stream(client, feature="", messages=MESSAGES, max_tokens=10)
    assert fake.calls == []


# ---------- structured output and JSON replies ----------

def test_structured_output_request_and_parsing():
    schema = {"type": "object", "properties": {"note": {"type": "string"}}, "required": ["note"]}
    # A code fence inside a string value must not be mistaken for the reply.
    payload = {"note": "use ```python\nprint(1)\n``` here"}
    client, fake = fake_client(reply(json.dumps(payload)))
    result = llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10, json_schema=schema)
    assert result.data == payload
    assert fake.calls[0]["output_config"] == {"format": {"type": "json_schema", "schema": schema}}


def test_prompt_only_json_is_pulled_out_of_a_fenced_reply():
    client, fake = fake_client(reply('Here it is:\n```json\n["recursion"]\n```'))
    assert llm.complete_json(client, feature="t", messages=MESSAGES, max_tokens=10) == ["recursion"]
    assert "output_config" not in fake.calls[0]


def test_unparseable_json_is_asked_once_more_then_fails_as_invalid_output(sleeps):
    client, fake = fake_client(reply("not json"), reply("still not"))
    with pytest.raises(llm.LLMInvalidOutput):
        llm.complete_json(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert len(fake.calls) == 2 and sleeps == []  # a content retry, not a backoff


def test_validator_rejection_is_asked_again_and_its_return_value_is_used():
    client, fake = fake_client(reply('{"hint": null}'), reply('{"hint": "check the base case"}'))
    data = llm.complete_json(client, feature="t", messages=MESSAGES, max_tokens=10,
                             validate=llm.require_keys("hint"))
    assert data == {"hint": "check the base case"} and len(fake.calls) == 2

    client, _ = fake_client(reply('{"n": 2}'))
    assert llm.complete_json(client, feature="t", messages=MESSAGES, max_tokens=10,
                             validate=lambda d: d["n"] * 10) == 20


def test_invalid_output_is_a_value_error_for_existing_callers():
    assert issubclass(llm.LLMInvalidOutput, ValueError) and issubclass(llm.LLMTruncated, ValueError)


def test_schema_enforcement_failure_is_resent_and_both_replies_are_charged(sleeps):
    ledger = SpendLedger(None)
    client, fake = fake_client(reply("", stop_reason="schema_enforcement_failed", u=usage(i=100, o=5)),
                               reply('{"a": 1}', u=usage(i=100, o=5)), ledger=ledger)
    result = llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10, json_schema={"type": "object"})
    assert result.data == {"a": 1} and result.attempts == 2
    assert result.usage.input_tokens == 200
    assert ledger.spent_micro() == round(call_cost_usd(MODEL, usage(i=200, o=10)) * ai_budget.MICRO)


# ---------- request shape ----------

def test_cache_system_marks_the_system_prompt_as_a_cache_breakpoint():
    client, fake = fake_client(reply(), reply())
    llm.complete(client, feature="t", system="stable rules", messages=MESSAGES, max_tokens=10, cache_system=True)
    llm.complete(client, feature="t", system="per-request rules", messages=MESSAGES, max_tokens=10)
    assert fake.calls[0]["system"] == [{"type": "text", "text": "stable rules", "cache_control": {"type": "ephemeral"}}]
    assert fake.calls[1]["system"] == "per-request rules"


def test_request_carries_model_and_a_per_call_timeout():
    client, fake = fake_client(reply())
    llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10, timeout=4.5)
    assert fake.calls[0]["model"] == llm.CLAUDE_MODEL and fake.calls[0]["timeout"] == 4.5


# ---------- metering and observability ----------

def test_one_log_event_per_call_with_feature_tokens_cost_and_outcome(sleeps):
    u = usage(i=1000, o=200, cw=300, cr=400)
    client, _ = fake_client(rate_limited(), reply(u=u))
    with capture_logs() as logs:
        llm.complete(client, feature="scoring", messages=MESSAGES, max_tokens=10)
    [event] = llm_events(logs)
    assert event["feature"] == "scoring" and event["model"] == MODEL and event["outcome"] == "ok"
    assert event["attempts"] == 2 and event["retried"] == ["RateLimitError"]
    assert (event["input_tokens"], event["output_tokens"]) == (1000, 200)
    assert (event["cache_creation_input_tokens"], event["cache_read_input_tokens"]) == (300, 400)
    assert event["cost_usd"] == pytest.approx(call_cost_usd(MODEL, u), abs=1e-6)
    assert isinstance(event["latency_ms"], int) and event["streamed"] is False


@pytest.mark.parametrize("script, outcome", [
    ([reply(stop_reason="refusal")], "refused"),
    ([reply("{", stop_reason="max_tokens")], "truncated"),
    ([status_error(anthropic.BadRequestError, 400, "invalid_request_error")], "error"),
])
def test_failed_calls_are_logged_with_their_outcome(script, outcome):
    client, _ = fake_client(*script)
    with capture_logs() as logs, pytest.raises((llm.LLMError, anthropic.APIError)):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10, json_schema={"type": "object"})
    [event] = llm_events(logs)
    assert event["outcome"] == outcome and event["log_level"] == "warning"


def test_budget_refusal_is_logged_as_budget_exceeded(monkeypatch):
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0")
    client, _ = fake_client(reply())
    with capture_logs() as logs, pytest.raises(AIBudgetExceeded):
        llm.complete(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert llm_events(logs)[0]["outcome"] == "budget_exceeded"


def test_spend_is_recorded_once_per_call_under_its_feature():
    ledger = SpendLedger(None)
    client, _ = fake_client(reply(u=usage(i=10_000)), reply(u=usage(i=20_000)), ledger=ledger)
    with capture_logs() as logs:
        llm.complete(client, feature="scoring", messages=MESSAGES, max_tokens=10)
        llm.complete(client, feature="coding_hint", messages=MESSAGES, max_tokens=10)
    by_feature = ledger.spent_by_feature_micro()
    assert by_feature == {"scoring": 30_000, "coding_hint": 60_000}  # $3/M input on Sonnet 4.6
    assert ledger.spent_micro() == 90_000  # charged by the layer only, not again by the wrapper
    assert not [e for e in logs if e["event"] == "ai_call_cost"]


def test_direct_budgeted_client_use_is_still_capped_and_unattributed():
    ledger = SpendLedger(None)
    client, _ = fake_client(reply(u=usage(i=10_000)), ledger=ledger)
    client.messages.create(model=MODEL, max_tokens=10, messages=MESSAGES)
    assert ledger.spent_by_feature_micro() == {ai_budget.UNATTRIBUTED: 30_000}


def test_feature_split_is_kept_in_redis_beside_the_total():
    class FakeRedis:
        def __init__(self):
            self.values, self.hashes = {}, {}

        def get(self, key):
            return self.values.get(key)

        def hgetall(self, key):
            return {k: str(v) for k, v in self.hashes.get(key, {}).items()}

        def pipeline(self):
            redis, ops = self, []

            class Pipe:
                def incrby(self, key, n):
                    ops.append(lambda: redis.values.__setitem__(key, redis.values.get(key, 0) + n))

                def hincrby(self, key, field, n):
                    ops.append(lambda: redis.hashes.setdefault(key, {}).__setitem__(
                        field, redis.hashes.get(key, {}).get(field, 0) + n))

                def expire(self, key, seconds):
                    ops.append(lambda: None)

                def execute(self):
                    for op in ops:
                        op()
                    return [next(v for k, v in redis.values.items())]

            return Pipe()

    ledger = SpendLedger(FakeRedis())
    ledger.add_micro(500, "scoring")
    ledger.add_micro(250, "company_dna")
    assert ledger.spent_micro() == 750
    assert ledger.spent_by_feature_micro() == {"scoring": 500, "company_dna": 250}


# ---------- streaming ----------

class FakeStream:
    def __init__(self, chunks, final=None, fail_after=None):
        self.text_stream = self._chunks(chunks, fail_after)
        self.final = final
        self.current_message_snapshot = SimpleNamespace(usage=usage(i=80, o=1))
        self.closed = False

    @staticmethod
    def _chunks(chunks, fail_after):
        for i, chunk in enumerate(chunks):
            if fail_after is not None and i == fail_after:
                raise overloaded()
            yield chunk

    def get_final_message(self):
        return self.final

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.closed = True


class FakeStreamingMessages:
    def __init__(self, *script):
        self.script = list(script)
        self.calls = []

    def stream(self, **kwargs):
        self.calls.append(kwargs)
        item = self.script.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item


def streaming_client(*script, ledger=None):
    inner = SimpleNamespace(messages=FakeStreamingMessages(*script))
    return BudgetedClient(inner, ledger or SpendLedger(None)), inner.messages


def test_stream_yields_chunks_and_is_metered_and_logged_like_complete():
    ledger = SpendLedger(None)
    final = reply("Hello there", u=usage(i=1000, o=50))
    client, fake = streaming_client(FakeStream(["Hello", " there"], final), ledger=ledger)
    with capture_logs() as logs:
        with llm.stream(client, feature="voice_reply", messages=MESSAGES, max_tokens=64,
                        system="rules", cache_system=True) as s:
            chunks = list(s)
    assert chunks == ["Hello", " there"]
    assert s.result.text == "Hello there" and s.result.stop_reason == "end_turn"
    assert ledger.spent_by_feature_micro() == {"voice_reply": round(call_cost_usd(MODEL, final.usage) * ai_budget.MICRO)}
    [event] = llm_events(logs)
    assert event["feature"] == "voice_reply" and event["streamed"] is True and event["outcome"] == "ok"
    assert event["output_tokens"] == 50
    assert fake.calls[0]["system"][0]["cache_control"] == {"type": "ephemeral"}


def test_stream_retries_a_failure_before_the_first_chunk(sleeps):
    client, fake = streaming_client(overloaded(), FakeStream(["a"], reply("a")))
    s = llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert list(s) == ["a"] and s.result.attempts == 2 and len(sleeps) == 1


def test_stream_does_not_retry_once_text_was_handed_out(sleeps):
    ledger = SpendLedger(None)
    client, fake = streaming_client(FakeStream(["a", "b"], fail_after=1), FakeStream(["x"], reply("x")),
                                    ledger=ledger)
    received = []
    with pytest.raises(anthropic.OverloadedError):
        for chunk in llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10):
            received.append(chunk)
    assert received == ["a"] and len(fake.calls) == 1 and sleeps == []
    assert ledger.spent_micro() > 0  # the partial stream's input tokens were billed and are counted


def test_an_abandoned_stream_charges_what_it_used_and_says_so():
    ledger = SpendLedger(None)
    inner = FakeStream(["a", "b", "c"], reply("abc"))
    client, _ = streaming_client(inner, ledger=ledger)
    with capture_logs() as logs:
        with llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10) as s:
            for _chunk in s:
                break
    assert inner.closed and s.result is None
    assert ledger.spent_micro() == round(call_cost_usd(MODEL, usage(i=80, o=1)) * ai_budget.MICRO)
    assert llm_events(logs)[0]["outcome"] == "abandoned"


def test_stream_refusal_raises_after_the_stream_ends():
    client, _ = streaming_client(FakeStream(["I can"], reply("I can", stop_reason="refusal")))
    with pytest.raises(llm.LLMRefused):
        list(llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10))


def test_stream_checks_the_budget_and_sends_nothing_until_iterated(monkeypatch):
    client, fake = streaming_client(FakeStream(["a"], reply("a")))
    s = llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10)
    assert fake.calls == []
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0")
    with pytest.raises(AIBudgetExceeded):
        list(s)
    assert fake.calls == []


def test_a_stream_can_only_be_iterated_once():
    client, _ = streaming_client(FakeStream(["a"], reply("a")))
    s = llm.stream(client, feature="t", messages=MESSAGES, max_tokens=10)
    list(s)
    with pytest.raises(RuntimeError):
        iter(s)


# ---------- the engines use the layer ----------

def test_every_engine_call_is_tagged_with_its_feature(monkeypatch):
    """The engines send through llm with a feature tag each; read from the
    llm_call events their calls produce."""
    from coding_engine import CodingEngine
    from engines.company_dna import CompanyDNAEngine
    import engines.company_dna as dna_module

    monkeypatch.setattr(dna_module, "redis_client", None)
    coding = CodingEngine.__new__(CodingEngine)
    coding.client, _ = fake_client(reply('{"hint": "h", "severity": "gentle"}'))
    dna = CompanyDNAEngine.__new__(CompanyDNAEngine)
    dna._local_cache = {}
    dna.client, _ = fake_client(reply("not json"), reply("not json"))
    with capture_logs() as logs:
        coding.get_hint("p", "code", "python")
        dna.get_profile("acme")
    assert [e["feature"] for e in llm_events(logs)] == ["coding_hint", "company_dna", "company_dna"]
