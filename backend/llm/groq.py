# backend/llm/groq.py
# Open models on Groq behind the same client shape as the Anthropic SDK, so
# budget, retries, circuit breaker and call records work the same for both.
#
# Limits on Groq are per model. Each job has its own model, and a model that
# has reached its limit hands the call to the next one that may do that job.
# Errors are raised as the SDK's own classes, which the rest of the app
# already handles.

from __future__ import annotations

import os
import threading
import time
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx2
import structlog

from ai_budget import AIBudgetExceeded

logger = structlog.get_logger()

URL = "https://api.groq.com/openai/v1/chat/completions"

GRADER = os.getenv("GROQ_GRADER_MODEL", "openai/gpt-oss-120b")
WRITER = os.getenv("GROQ_WRITER_MODEL", "qwen/qwen3.8-27b")
SMALL = os.getenv("GROQ_SMALL_MODEL", "openai/gpt-oss-20b")

GRADING = {"scoring", "coding_grade", "drill_grade"}
# Judges what another model wrote (a problem solved from its statement alone, a drill's answer), so not the model that wrote it.
SECOND_OPINION = {"problem_brute", "drill_review"}
# The reviewer must not be the model that wrote the question.
SORTING = {"gap_analysis", "topics_addressed", "question_review"}

# Thinking is billed as output, so it gets room on top of the reply's own limit.
EFFORT = {GRADER: ("medium", 2000), WRITER: ("low", 1200), SMALL: ("low", 800)}
# A grade never falls to the smallest model: better no score than a poor one.
NEXT = {GRADER: (WRITER,), WRITER: (GRADER, SMALL), SMALL: (WRITER, GRADER)}

LONG_WAIT_S = 15 * 60  # a limit further off than this is the day's, not the minute's


def model_for(feature: str) -> str:
    return GRADER if feature in GRADING | SECOND_OPINION else SMALL if feature in SORTING else WRITER


def base_payload(model: str, request: dict) -> dict:
    """The part of a request every service of this kind takes."""
    system = request.get("system")
    if isinstance(system, list):  # cache markers mean nothing here
        system = "\n\n".join(block["text"] for block in system)
    payload = {"model": model, "messages": ([{"role": "system", "content": system}] if system else []) + request["messages"]}
    schema = ((request.get("output_config") or {}).get("format") or {}).get("schema")
    if schema:
        payload["response_format"] = {"type": "json_schema", "json_schema": {"name": "reply", "strict": True, "schema": schema}}
    return payload


def _payload(model: str, request: dict) -> dict:
    effort, room = EFFORT.get(model, ("low", 1200))
    return {
        **base_payload(model, request),
        "max_completion_tokens": request["max_tokens"] + room,
        "reasoning_effort": effort,
        # Only the reply, never the model's thinking.
        **({"include_reasoning": False} if "gpt-oss" in model else {"reasoning_format": "hidden"}),
    }


def _reply(model: str, body: dict) -> SimpleNamespace:
    choice = body["choices"][0]
    usage = body.get("usage") or {}
    cached = (usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
    refused = bool(choice["message"].get("refusal"))
    return SimpleNamespace(
        model=model,
        content=[SimpleNamespace(type="text", text=choice["message"].get("content") or "")],
        stop_reason="refusal" if refused else "max_tokens" if choice.get("finish_reason") == "length" else "end_turn",
        usage=SimpleNamespace(input_tokens=max(0, usage.get("prompt_tokens", 0) - cached), cache_read_input_tokens=cached,
                              cache_creation_input_tokens=0, output_tokens=usage.get("completion_tokens", 0)),
    )


def _seconds(headers: Any) -> float:
    try:
        return max(1.0, float(headers.get("retry-after", "")))
    except ValueError:
        return 60.0


class Messages:
    def __init__(self, http: httpx2.Client, clock=time.monotonic, *, url=URL, key_name="GROQ_API_KEY", payload=_payload, following=NEXT, day_limit=lambda response: None):
        self._url, self._key_name, self._payload, self._following = url, key_name, payload, following
        self._day_limit = day_limit  # seconds to wait when one allowance for all models is used up, else None
        self._http = http
        self._clock = clock
        self._lock = threading.Lock()
        self._resting: dict[str, float] = {}  # model -> when it may be asked again

    def _wait_s(self, model: str) -> float:
        with self._lock:
            return self._resting.get(model, 0) - self._clock()

    def _rest(self, model: str, seconds: float, why: str) -> None:
        with self._lock:
            self._resting[model] = self._clock() + seconds
        logger.warning("ai_model_resting", model=model, seconds=round(seconds), reason=why)

    def create(self, *, model: str, timeout: float = 30.0, **request) -> SimpleNamespace:
        key = os.getenv(self._key_name, "").strip()
        chain = (model, *self._following.get(model, ()))
        for name in chain:
            if self._wait_s(name) > 0:
                continue
            try:
                response = self._http.post(self._url, json=self._payload(name, request), timeout=timeout,
                                           headers={"Authorization": f"Bearer {key}"})
            except httpx2.TimeoutException as exc:
                raise anthropic.APITimeoutError(request=httpx2.Request("POST", self._url)) from exc
            except httpx2.HTTPError as exc:
                raise anthropic.APIConnectionError(request=httpx2.Request("POST", self._url)) from exc
            if response.status_code == 200:
                return _reply(name, response.json())
            if response.status_code == 429:
                if (day := self._day_limit(response)) is not None:
                    for each in chain:
                        self._rest(each, max(day, LONG_WAIT_S + 1), "day_used_up")
                    raise AIBudgetExceeded()
                self._rest(name, _seconds(response.headers), "limit")
            elif response.status_code == 404:  # a preview model can be withdrawn
                self._rest(name, 3600, "not_found")
            else:
                self._fail(name, response)
                return SimpleNamespace(model=name, content=[], stop_reason="schema_enforcement_failed", usage=None)
        wait = max(1.0, min(self._wait_s(name) for name in chain))
        if wait > LONG_WAIT_S:
            raise AIBudgetExceeded()
        raise anthropic.RateLimitError("every model for this job is at its limit", body=None, response=httpx2.Response(
            429, headers={"retry-after": str(round(wait))}, request=httpx2.Request("POST", self._url)))

    @staticmethod
    def _fail(model: str, response: httpx2.Response) -> None:
        """Raises, except for a reply that didn't fit the schema: asking again can fix that."""
        try:
            error = response.json().get("error") or {}
        except ValueError:
            error = {}
        if error.get("code") == "json_validate_failed":
            return
        # The provider's own text can quote the prompt, so only its type is kept.
        kind = {401: anthropic.AuthenticationError, 400: anthropic.BadRequestError}.get(
            response.status_code, anthropic.InternalServerError if response.status_code >= 500 else anthropic.APIStatusError)
        raise kind(f"{model}: HTTP {response.status_code} ({error.get('code') or error.get('type')})", response=response, body=None)


class GroqClient:
    def __init__(self, timeout: float = 30.0, http: httpx2.Client | None = None, clock=time.monotonic):
        self.messages = Messages(http or httpx2.Client(timeout=timeout), clock)
