# backend/llm/core.py
# The one call path to the AI models. Every engine goes through complete(),
# complete_json() or stream() (llm/streaming.py), so all of them get, in one
# place and the same way:
#   - the daily AI budget, checked before every attempt and charged with each
#     response's real cost under the caller's feature tag (ai_budget.py);
#   - retries with backoff for transient failures only (llm/retry.py);
#   - typed, non-retried failures for replies asking again cannot fix
#     (llm/errors.py): a refusal, a truncated JSON reply, unusable output;
#   - a circuit breaker, so a provider that keeps failing is left alone for a
#     while instead of costing everyone a timeout (circuit_breaker.py);
#   - one structured log event per call (llm_call) with feature, model,
#     latency, tokens, cost, attempts and outcome, also kept as a row for the
#     admin report (ai_calls.py).

from __future__ import annotations

import json
import os
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any

import anthropic
import structlog

import ai_budget
import ai_calls
import circuit_breaker
from ai_budget import AIBudgetExceeded, BudgetedClient, SpendLedger, call_cost_usd
from circuit_breaker import CircuitOpen
from llm import cloudflare, groq, openrouter
from llm import retry as _retry
from llm.errors import LLMError, LLMInvalidOutput, LLMRefused, LLMTruncated
from llm.retry import DEFAULT_RETRY, RetryPolicy, is_retryable
from llm.text import strip_markdown_fence

logger = structlog.get_logger()

# Who answers: "cloudflare" (open models, a free plan that can't be billed;
# docs/MODEL_CHOICE.md) unless another is asked for by name, so a Claude key
# lying in the environment can never start a bill.
PROVIDER = os.getenv("LLM_PROVIDER", "").strip().lower() or "cloudflare"

# Used only with LLM_PROVIDER=anthropic. Override per environment (e.g. CLAUDE_MODEL=claude-sonnet-5) without a
# code change. The default is the model the app has been tuned against.
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6")

# Per-attempt request timeout. Every engine runs inside a request or a scoring
# job that a person is waiting on, so a hung connection must fail and be
# retried long before the SDK's 10-minute default.
DEFAULT_TIMEOUT_S = 30.0


def make_client(timeout: float = DEFAULT_TIMEOUT_S) -> BudgetedClient:
    """A client for the chosen provider, metered against the app's daily AI budget.

    The SDK's own retries are off: llm.retry owns retrying, so each attempt
    is budget-checked, counted and logged, and the two layers never multiply."""
    if PROVIDER == "groq":
        return BudgetedClient(groq.GroqClient(timeout), ai_budget.ledger())
    if PROVIDER == "openrouter":
        return BudgetedClient(openrouter.OpenRouterClient(max(timeout, 60.0)), ai_budget.ledger())
    if PROVIDER == "cloudflare":
        return BudgetedClient(cloudflare.CloudflareClient(max(timeout, 60.0)), ai_budget.ledger())
    raw = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"), timeout=timeout, max_retries=0)
    return BudgetedClient(raw, ai_budget.ledger())


def model_for(feature: str) -> str:
    """The model that does this job with the provider in use."""
    service = {"groq": groq, "openrouter": openrouter, "cloudflare": cloudflare}.get(PROVIDER)
    return service.model_for(feature) if service else CLAUDE_MODEL


@dataclass(frozen=True)
class Usage:
    """Token counts of one or more responses, as the API reported them."""

    input_tokens: int = 0
    output_tokens: int = 0
    cache_creation_input_tokens: int = 0
    cache_read_input_tokens: int = 0

    @classmethod
    def of(cls, usage: Any) -> Usage:
        """Reads a response's usage block field by field. A missing block or
        field (or a non-integer, as from a test double) counts as zero rather
        than failing a call that already succeeded."""

        def count(name: str) -> int:
            value = getattr(usage, name, 0)
            return value if isinstance(value, int) and not isinstance(value, bool) else 0

        return cls(*(count(f) for f in ("input_tokens", "output_tokens",
                                        "cache_creation_input_tokens", "cache_read_input_tokens")))

    def __add__(self, other: Usage) -> Usage:
        return Usage(
            self.input_tokens + other.input_tokens,
            self.output_tokens + other.output_tokens,
            self.cache_creation_input_tokens + other.cache_creation_input_tokens,
            self.cache_read_input_tokens + other.cache_read_input_tokens,
        )

    def __bool__(self) -> bool:
        return any((self.input_tokens, self.output_tokens,
                    self.cache_creation_input_tokens, self.cache_read_input_tokens))


@dataclass(frozen=True)
class LLMResult:
    """A finished call. `usage` and `cost_usd` cover every attempt that got a
    response, since each of those was billed; `data` is the parsed JSON when
    JSON was requested, else None."""

    text: str
    stop_reason: str | None
    model: str
    usage: Usage
    cost_usd: float
    attempts: int
    latency_ms: int
    data: Any = None


@dataclass
class _Tally:
    """What one call has done so far; becomes the llm_call log event."""

    feature: str
    model: str
    ledger: SpendLedger
    streamed: bool = False
    started: float = field(default_factory=time.monotonic)
    attempts: int = 0
    retried: list[str] = field(default_factory=list)
    usage: Usage = field(default_factory=Usage)
    cost_usd: float = 0.0
    stop_reason: str | None = None
    spent_today_usd: float | None = None

    def charge(self, usage: Usage) -> None:
        """Records a response's real cost against the budget, at once, so a
        later failure in the same call cannot leave billed tokens uncounted."""
        if not usage:
            return
        cost = call_cost_usd(self.model, usage)
        self.usage += usage
        self.cost_usd += cost
        self.spent_today_usd = ai_budget.record_spend(self.ledger, cost, self.feature)

    def elapsed_s(self) -> float:
        return time.monotonic() - self.started

    def latency_ms(self) -> int:
        return round(self.elapsed_s() * 1000)

    def result(self, text: str, data: Any = None) -> LLMResult:
        return LLMResult(text=text, stop_reason=self.stop_reason, model=self.model, usage=self.usage,
                         cost_usd=self.cost_usd, attempts=self.attempts, latency_ms=self.latency_ms(), data=data)


def _outcome(exc: BaseException) -> str:
    if isinstance(exc, AIBudgetExceeded):
        return "budget_exceeded"
    if isinstance(exc, CircuitOpen):
        return "circuit_open"
    if isinstance(exc, LLMRefused):
        return "refused"
    if isinstance(exc, LLMTruncated):
        return "truncated"
    if isinstance(exc, LLMInvalidOutput):
        return "invalid_output"
    if isinstance(exc, GeneratorExit):
        return "abandoned"  # a stream's consumer stopped reading
    return "error"


@contextmanager
def _observed(tally: _Tally) -> Iterator[None]:
    """Emits exactly one llm_call event, and stores one ai_calls row, when the
    call ends, however it ends."""
    outcome, error_type = "ok", None
    try:
        yield
    except BaseException as exc:
        outcome, error_type = _outcome(exc), type(exc).__name__
        raise
    finally:
        log = logger.info if outcome == "ok" else logger.warning
        shared = {
            "feature": tally.feature,
            "model": tally.model,
            "outcome": outcome,
            "error_type": error_type,
            "attempts": tally.attempts,
            "latency_ms": tally.latency_ms(),
            "input_tokens": tally.usage.input_tokens,
            "output_tokens": tally.usage.output_tokens,
            "cache_creation_input_tokens": tally.usage.cache_creation_input_tokens,
            "cache_read_input_tokens": tally.usage.cache_read_input_tokens,
        }
        log(
            "llm_call",
            **shared,
            streamed=tally.streamed,
            stop_reason=tally.stop_reason,
            retried=tally.retried,
            cost_usd=round(tally.cost_usd, 6),
            spent_today_usd=tally.spent_today_usd,
        )
        ai_calls.record(**shared, cost_usd=tally.cost_usd)


def ledger_for(client: Any) -> SpendLedger:
    """The ledger a call on this client is charged to: a BudgetedClient's own,
    else the process-wide one, so no client escapes the cap."""
    return client.ledger if isinstance(client, BudgetedClient) else ai_budget.ledger()


def build_request(*, model: str, system: str | None, messages: list[dict], max_tokens: int,
                  json_schema: dict | None, timeout: float, cache_system: bool) -> dict:
    """The keyword arguments for messages.create / messages.stream.

    cache_system marks the system prompt as a cache breakpoint. Only worth it
    for a prompt that is byte-identical across requests; below the model's
    minimum cacheable length (1024 tokens on Sonnet 4.6) the API ignores the
    marker at no cost, so a stable prompt can be marked before it is long
    enough to benefit."""
    request: dict[str, Any] = {"model": model, "max_tokens": max_tokens, "messages": messages, "timeout": timeout}
    if system is not None:
        request["system"] = (
            [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}] if cache_system else system
        )
    if json_schema is not None:
        request["output_config"] = {"format": {"type": "json_schema", "schema": json_schema}}
    return request


def _text_of(response: Any) -> str:
    return "".join(b.text for b in getattr(response, "content", None) or [] if getattr(b, "type", None) == "text").strip()


def _refusal(response: Any, feature: str) -> LLMRefused:
    details = getattr(response, "stop_details", None)
    category = getattr(details, "category", None)
    return LLMRefused(f"{feature}: the model refused (category={category})", feature=feature,
                      category=category if isinstance(category, str) else None)


def _check_feature(feature: str) -> None:
    if not isinstance(feature, str) or not feature.strip():
        raise ValueError("every AI call needs a feature tag, e.g. feature='scoring'")


def _parse(text: str, *, structured: bool, validate: Callable[[Any], Any] | None, feature: str) -> Any:
    try:
        data = json.loads(text if structured else strip_markdown_fence(text))
    except json.JSONDecodeError as exc:
        raise LLMInvalidOutput(f"{feature}: reply is not valid JSON ({exc})", feature=feature) from exc
    if validate is None:
        return data
    try:
        return validate(data)
    except LLMError:
        raise
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise LLMInvalidOutput(f"{feature}: reply rejected by validator ({exc})", feature=feature) from exc


def _complete(client: Any, *, feature: str, messages: list[dict], max_tokens: int, system: str | None,
              model: str | None, json_schema: dict | None, timeout: float, cache_system: bool, retry: RetryPolicy,
              parse_json: bool, validate: Callable[[Any], Any] | None) -> LLMResult:
    _check_feature(feature)
    model = model or model_for(feature)
    ledger = ledger_for(client)
    request = build_request(model=model, system=system, messages=messages, max_tokens=max_tokens,
                            json_schema=json_schema, timeout=timeout, cache_system=cache_system)
    tally = _Tally(feature=feature, model=model, ledger=ledger)
    with _observed(tally):
        while True:
            tally.attempts += 1
            ai_budget.ensure_budget(ledger)
            try:
                with circuit_breaker.ai.guard(is_retryable), ai_budget.metered_upstream():
                    response = client.messages.create(**request)
            except Exception as exc:
                if not is_retryable(exc) or not retry.allows_another(tally.attempts, tally.elapsed_s()):
                    raise
                tally.retried.append(type(exc).__name__)
                _retry.sleep(retry.delay_s(tally.attempts, exc))
                continue
            if PROVIDER != "anthropic":  # the next model may have answered instead
                tally.model = getattr(response, "model", None) or model
            tally.charge(Usage.of(getattr(response, "usage", None)))
            tally.stop_reason = getattr(response, "stop_reason", None)
            # The API could not make the reply fit the schema; it documents
            # that resending can succeed, unlike a refusal or truncation.
            if tally.stop_reason == "schema_enforcement_failed" and tally.attempts < retry.max_attempts:
                tally.retried.append("schema_enforcement_failed")
                continue
            break

        if tally.stop_reason == "refusal":
            raise _refusal(response, feature)
        if tally.stop_reason == "schema_enforcement_failed":
            raise LLMInvalidOutput(f"{feature}: reply never matched the schema", feature=feature,
                                   stop_reason=tally.stop_reason)
        text = _text_of(response)
        if not parse_json:
            return tally.result(text)
        if tally.stop_reason == "max_tokens":
            raise LLMTruncated(f"{feature}: JSON reply hit max_tokens={max_tokens}", feature=feature)
        data = _parse(text, structured=json_schema is not None, validate=validate, feature=feature)
        return tally.result(text, data)


def complete(client: Any, *, feature: str, messages: list[dict], max_tokens: int, system: str | None = None,
             model: str | None = None, json_schema: dict | None = None, timeout: float = DEFAULT_TIMEOUT_S,
             cache_system: bool = False, retry: RetryPolicy = DEFAULT_RETRY) -> LLMResult:
    """One Claude call: budget-checked, retried on transient failures,
    logged once.

    With json_schema the reply is constrained by structured outputs and
    returned parsed in result.data; a refusal raises LLMRefused and a
    max_tokens stop raises LLMTruncated. Without it the reply is plain text:
    a refusal still raises, but a max_tokens stop is returned (check
    result.stop_reason), since partial prose can still be shown."""
    return _complete(client, feature=feature, messages=messages, max_tokens=max_tokens, system=system, model=model,
                     json_schema=json_schema, timeout=timeout, cache_system=cache_system, retry=retry,
                     parse_json=json_schema is not None, validate=None)


def complete_json(client: Any, *, feature: str, messages: list[dict], max_tokens: int, system: str | None = None,
                  model: str | None = None, json_schema: dict | None = None,
                  validate: Callable[[Any], Any] | None = None, attempts: int = 2,
                  timeout: float = DEFAULT_TIMEOUT_S, cache_system: bool = False,
                  retry: RetryPolicy = DEFAULT_RETRY) -> Any:
    """A Claude call whose reply must be JSON; returns the parsed (and, with
    `validate`, checked) value.

    json_schema enforces the shape with structured outputs. Without it the
    JSON is asked for in the prompt and pulled out of the reply, fenced or
    not. `validate` receives the parsed value and returns what the caller
    gets; raising ValueError, KeyError, TypeError or AttributeError (the
    usual result of a reply with the wrong shape) rejects the reply.

    An unparseable or rejected reply is asked for again, up to `attempts`
    calls in all: sampling differs between calls, so a second reply can be
    good where the first was not. A refusal, a truncated reply or a spent
    budget is never asked again. After the last attempt the final
    LLMInvalidOutput is raised."""
    if attempts < 1:
        raise ValueError("attempts must be at least 1")

    def call() -> Any:
        return _complete(client, feature=feature, messages=messages, max_tokens=max_tokens, system=system,
                         model=model, json_schema=json_schema, timeout=timeout, cache_system=cache_system,
                         retry=retry, parse_json=True, validate=validate).data

    for _ in range(attempts - 1):
        try:
            return call()
        except LLMInvalidOutput:
            continue  # already logged as outcome=invalid_output; ask again
    return call()


def require_keys(*keys: str) -> Callable[[Any], dict]:
    """A complete_json validator: the reply must be an object with a non-null
    value for each key. A reply missing a key the caller reads is a failed
    reply (asked again), not a dict with a hole in it."""

    def validate(data: Any) -> dict:
        if not isinstance(data, dict):
            raise TypeError(f"expected a JSON object, got {type(data).__name__}")
        missing = [k for k in keys if data.get(k) is None]
        if missing:
            raise ValueError(f"reply missing required key(s): {missing}")
        return data

    return validate
