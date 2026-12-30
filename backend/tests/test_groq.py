# backend/tests/test_groq.py
# Groq behind the app's own client: the request it is sent, one model stepping
# in for another at a limit, and errors the rest of the app already handles.

import os
import subprocess
import sys
import json

import anthropic
import httpx2
import llm
import pytest
from ai_budget import AIBudgetExceeded, BudgetedClient, SpendLedger
from llm import core, groq

SCHEMA = {"type": "object", "properties": {"a": {"type": "number"}}, "required": ["a"], "additionalProperties": False}


def said(text='{"a": 1}', finish="stop"):
    return httpx2.Response(200, json={
        "choices": [{"message": {"content": text}, "finish_reason": finish}],
        "usage": {"prompt_tokens": 100, "completion_tokens": 20, "prompt_tokens_details": {"cached_tokens": 40}}})


def limited(seconds):
    return httpx2.Response(429, headers={"retry-after": str(seconds)}, json={"error": {"message": "slow down"}})


class Groq:
    """Answers each model from its own list of replies; the last one repeats."""

    def __init__(self, **replies):
        self.replies = {getattr(groq, name): list(r) for name, r in replies.items()}
        self.sent = []
        self.now = 0.0
        http = httpx2.Client(transport=httpx2.MockTransport(self._answer))
        self.client = BudgetedClient(groq.GroqClient(http=http, clock=lambda: self.now), SpendLedger())

    def _answer(self, request):
        body = json.loads(request.content)
        self.sent.append(body)
        left = self.replies[body["model"]]
        return left.pop(0) if len(left) > 1 else left[0]

    @property
    def models(self):
        return [b["model"] for b in self.sent]


@pytest.fixture(autouse=True)
def on_groq(monkeypatch):
    monkeypatch.setattr(core, "PROVIDER", "groq")
    monkeypatch.setattr(llm.retry, "sleep", lambda s: None)


def ask(fake, feature="scoring", **kw):
    return llm.complete(fake.client, feature=feature, messages=[{"role": "user", "content": "hi"}], max_tokens=50,
                        system="Rules", cache_system=True, json_schema=SCHEMA, **kw)


def test_the_request_and_the_reply():
    fake = Groq(GRADER=[said()])
    result = ask(fake)
    [body] = fake.sent
    assert body["messages"] == [{"role": "system", "content": "Rules"}, {"role": "user", "content": "hi"}]
    assert body["response_format"]["json_schema"] == {"name": "reply", "strict": True, "schema": SCHEMA}
    assert body["max_completion_tokens"] > 50 and body["include_reasoning"] is False
    assert result.data == {"a": 1} and result.model == groq.GRADER and result.cost_usd > 0
    assert (result.usage.input_tokens, result.usage.cache_read_input_tokens, result.usage.output_tokens) == (60, 40, 20)


def test_every_feature_in_the_app_has_the_right_kind_of_model():
    assert llm.model_for("scoring") == llm.model_for("coding_grade") == groq.GRADER
    assert llm.model_for("gap_analysis") == groq.SMALL
    assert llm.model_for("question_followup") == llm.model_for("landing_pushback") == groq.WRITER


def test_a_model_at_its_limit_is_left_alone_until_it_may_be_asked_again():
    fake = Groq(GRADER=[limited(20), said()], WRITER=[said()])
    assert ask(fake).model == groq.WRITER
    assert ask(fake).model == groq.WRITER
    assert fake.models == [groq.GRADER, groq.WRITER, groq.WRITER]
    fake.now = 21
    assert ask(fake).model == groq.GRADER


def test_a_grade_never_falls_to_the_smallest_model():
    fake = Groq(GRADER=[limited(5)], WRITER=[limited(5)], SMALL=[said()])
    with pytest.raises(anthropic.RateLimitError):
        ask(fake)
    assert groq.SMALL not in fake.models
    assert ask(fake, feature="coding_hint").model == groq.SMALL


def test_when_the_day_is_used_up_it_says_so_and_does_not_retry():
    fake = Groq(GRADER=[limited(20_000)], WRITER=[limited(20_000)])
    with pytest.raises(AIBudgetExceeded):
        ask(fake)
    assert len(fake.sent) == 2


def test_a_withdrawn_model_is_replaced():
    fake = Groq(WRITER=[httpx2.Response(404, json={"error": {"code": "model_not_found"}})], GRADER=[said()])
    assert ask(fake, feature="coding_hint").model == groq.GRADER


def test_failures_become_errors_the_app_knows():
    with pytest.raises(anthropic.AuthenticationError):
        ask(Groq(GRADER=[httpx2.Response(401, json={"error": {"code": "invalid_api_key"}})]))
    down = Groq(GRADER=[httpx2.Response(503, text="down"), said()])
    assert ask(down).attempts == 2
    unfit = Groq(GRADER=[httpx2.Response(400, json={"error": {"code": "json_validate_failed"}}), said()])
    assert ask(unfit).attempts == 2
    with pytest.raises(llm.LLMTruncated):
        ask(Groq(GRADER=[said('{"a"', finish="length")]))


def test_the_providers_error_text_is_not_repeated():
    leak = httpx2.Response(400, json={"error": {"type": "invalid_request_error", "message": "bad prompt: SECRET ANSWER"}})
    with pytest.raises(anthropic.BadRequestError) as caught:
        ask(Groq(GRADER=[leak]))
    assert "SECRET" not in str(caught.value)


def test_claude_is_only_used_when_named(monkeypatch):
    assert isinstance(llm.make_client().raw, groq.GroqClient)
    # What an environment that says nothing gets, read in a process of its own.
    unset = {**os.environ, "LLM_PROVIDER": ""}
    said_nothing = subprocess.run([sys.executable, "-c", "from llm import core; print(core.PROVIDER)"], env=unset, capture_output=True, text=True, timeout=60)
    assert said_nothing.stdout.strip().endswith("cloudflare"), said_nothing.stderr
    monkeypatch.setattr(core, "PROVIDER", "anthropic")
    assert isinstance(llm.make_client().raw, anthropic.Anthropic)
    assert llm.model_for("scoring") == llm.CLAUDE_MODEL
