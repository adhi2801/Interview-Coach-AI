# Cloudflare behind the app's own client: the request, and one free allowance
# shared by every model. Everything else is tested in test_groq.py.

import json

import httpx2
import llm
import pytest
from ai_budget import AIBudgetExceeded, BudgetedClient, SpendLedger
from llm import cloudflare, core

SCHEMA = {"type": "object", "properties": {"a": {"type": "number"}}, "required": ["a"], "additionalProperties": False}
SAID = httpx2.Response(200, json={"choices": [{"message": {"content": '{"a": 1}', "reasoning_content": "thinking"}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}})
SPENT = httpx2.Response(429, json={"success": False, "errors": [{"code": 3036, "message": "daily free allocation used"}]})
BUSY = httpx2.Response(429, json={"success": False, "errors": [{"code": 3040, "message": "out of capacity"}]})


@pytest.fixture
def ask(monkeypatch):
    monkeypatch.setattr(core, "PROVIDER", "cloudflare")
    monkeypatch.setattr(llm.retry, "sleep", lambda s: None)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acc")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "token-for-this-test")
    sent = []

    def start(*replies):
        left = list(replies)

        def answer(request):
            sent.append((str(request.url), request.headers["authorization"], json.loads(request.content)))
            return left.pop(0) if len(left) > 1 else left[0]

        client = BudgetedClient(cloudflare.CloudflareClient(http=httpx2.Client(transport=httpx2.MockTransport(answer))), SpendLedger())
        return lambda feature="scoring": llm.complete(client, feature=feature, messages=[{"role": "user", "content": "hi"}], max_tokens=50, json_schema=SCHEMA)

    start.sent = sent
    return start


def test_the_request_and_the_reply(ask):
    assert ask(SAID)().data == {"a": 1}
    [(url, key, body)] = ask.sent
    assert url == cloudflare.URL.format(account="acc") and key == "Bearer token-for-this-test"
    assert body["model"] == cloudflare.GRADER and body["max_tokens"] == 2050 and body["response_format"]["type"] == "json_schema"


def test_when_the_free_allowance_is_gone_no_model_is_tried_again_today(ask):
    call = ask(SPENT)
    for _ in range(3):
        with pytest.raises(AIBudgetExceeded):
            call("question_followup")
    assert len(ask.sent) == 1


def test_a_busy_model_hands_over_but_a_grade_never_goes_to_another(ask):
    assert ask(BUSY, SAID)("question_followup").model == cloudflare.GRADER
    assert ask.sent[0][2]["chat_template_kwargs"] == {"enable_thinking": False} and "reasoning_effort" not in ask.sent[0][2]
    ask.sent.clear()
    with pytest.raises(llm.core.anthropic.RateLimitError):
        ask(BUSY)()
    assert {body["model"] for *_, body in ask.sent} == {cloudflare.GRADER}


def test_the_day_starts_again_at_midnight_utc():
    assert cloudflare.seconds_to_midnight(86400 * 5 + 3600) == 82800


def test_the_grader_does_not_write_the_questions(monkeypatch):
    monkeypatch.setattr(core, "PROVIDER", "cloudflare")
    assert len({llm.model_for(f) for f in ("scoring", "question_followup", "question_review")}) == 3


def test_the_reply_really_sent_when_the_day_is_used_up_is_understood():
    said = {"errors": [{"message": "AiError: AiError: you have used up your daily free allocation of 10,000 neurons, please upgrade", "code": 4006}],
            "success": False, "result": {}, "messages": []}
    assert cloudflare._limit(httpx2.Response(429, json=said)) > 0
    assert cloudflare._limit(httpx2.Response(429, json={"errors": [{"code": 3040}]})) is None
