# backend/tests/test_openrouter.py
# The spare provider: what it is asked, and that people's answers don't go to
# anyone who keeps them. Limits and errors are tested in test_groq.py.

import json

import httpx2
import llm
import pytest
from ai_budget import BudgetedClient, SpendLedger
from llm import core, openrouter

SCHEMA = {"type": "object", "properties": {"a": {"type": "number"}}, "required": ["a"], "additionalProperties": False}


@pytest.fixture
def service(monkeypatch):
    monkeypatch.setattr(core, "PROVIDER", "openrouter")
    monkeypatch.setattr(llm.retry, "sleep", lambda s: None)
    monkeypatch.setenv("OPENROUTER_API_KEY", "key-for-this-test")
    monkeypatch.delenv("OPENROUTER_ALLOW_TRAINING", raising=False)
    sent = []

    def answer(request):
        sent.append((str(request.url), request.headers["authorization"], json.loads(request.content)))
        if len(sent) == 1:
            return httpx2.Response(429, headers={"retry-after": "9"}, json={"error": {"code": 429}})
        return httpx2.Response(200, json={"choices": [{"message": {"content": '{"a": 1}'}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}})

    client = BudgetedClient(openrouter.OpenRouterClient(http=httpx2.Client(transport=httpx2.MockTransport(answer))), SpendLedger())
    return lambda: llm.complete(client, feature="scoring", messages=[{"role": "user", "content": "hi"}], max_tokens=50, json_schema=SCHEMA), sent


def test_answers_only_go_where_they_are_not_kept(service):
    ask, sent = service
    assert ask().data == {"a": 1}
    assert [body["model"] for *_, body in sent] == [openrouter.GRADER, openrouter.WRITER]  # the first was at its limit
    for url, key, body in sent:
        assert url == openrouter.URL and key == "Bearer key-for-this-test"
        assert body["provider"] == {"data_collection": "deny", "require_parameters": True}
        assert body["reasoning"]["exclude"] is True and body["response_format"]["json_schema"]["strict"] is True


def test_keeping_is_allowed_only_by_its_exact_name(service, monkeypatch):
    ask, sent = service
    monkeypatch.setenv("OPENROUTER_ALLOW_TRAINING", "true")
    ask()
    assert sent[-1][2]["provider"]["data_collection"] == "deny"


def test_the_grader_does_not_grade_what_it_wrote(monkeypatch):
    monkeypatch.setattr(core, "PROVIDER", "openrouter")
    assert llm.model_for("scoring") == openrouter.GRADER != llm.model_for("question_followup")
    assert isinstance(llm.make_client().raw, openrouter.OpenRouterClient)
