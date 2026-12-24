# backend/llm/retry.py
# Which failures are worth another attempt, and how long to wait first.
#
# This is the only retry loop on the path to Claude: make_client() turns the
# SDK's own retries off (max_retries=0) so attempts are counted and logged in
# one place and never multiplied (the old engine loops x the SDK's 2 retries
# made up to 6 requests per call).

from __future__ import annotations

import random
import time
from dataclasses import dataclass

import anthropic

# An error event inside a stream arrives on an HTTP 200 response, so its
# status says nothing; its API error type does.
_RETRYABLE_STREAM_ERROR_TYPES = frozenset({"rate_limit_error", "overloaded_error", "api_error"})

# A 429 that is the organisation's monthly spend cap, not a rate limit:
# waiting a few seconds cannot lift it.
_NON_RETRYABLE_ERROR_CODES = frozenset({"enforced_spend_limit_reached"})


def _error_code(exc: anthropic.APIStatusError) -> str | None:
    body = exc.body if isinstance(exc.body, dict) else {}
    error = body.get("error") if isinstance(body.get("error"), dict) else {}
    details = error.get("details") if isinstance(error.get("details"), dict) else {}
    code = details.get("error_code")
    return code if isinstance(code, str) else None


def is_retryable(exc: BaseException) -> bool:
    """True for failures another attempt can fix: connection errors and
    timeouts, 429 rate limits, 529 overloaded and other 5xx. False for
    everything else, including 4xx request errors (the same request fails the
    same way) and anything that is not an API error at all."""
    if isinstance(exc, anthropic.APIConnectionError):  # APITimeoutError is a subclass
        return True
    if isinstance(exc, anthropic.APIStatusError):
        if _error_code(exc) in _NON_RETRYABLE_ERROR_CODES:
            return False
        if exc.status_code == 429 or exc.status_code >= 500:
            return True
        return exc.status_code == 200 and getattr(exc, "type", None) in _RETRYABLE_STREAM_ERROR_TYPES
    return False


def _retry_after_s(exc: BaseException) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if headers is None:
        return None
    try:
        value = float(headers.get("retry-after", ""))
    except (TypeError, ValueError):
        return None  # absent, or an HTTP date: fall back to our own backoff
    return value if value >= 0 else None


@dataclass(frozen=True)
class RetryPolicy:
    """Exponential backoff with full jitter.

    Full jitter (a uniform draw between 0 and the exponential ceiling) keeps
    workers that failed together from retrying together. A server-sent
    retry-after is honoured as a floor, and every wait is capped so a request
    thread never sleeps for longer than max_delay_s."""

    max_attempts: int = 3
    base_delay_s: float = 0.5
    max_delay_s: float = 8.0
    # No new attempt starts this long after the first: with 30 s timeouts,
    # three attempts at a provider that never answers would take 90 s.
    give_up_after_s: float = 45.0

    def allows_another(self, attempts: int, elapsed_s: float) -> bool:
        return attempts < self.max_attempts and elapsed_s < self.give_up_after_s

    def delay_s(self, attempt: int, exc: BaseException | None = None) -> float:
        """Seconds to wait after failed attempt number `attempt` (1-based)."""
        ceiling = min(self.max_delay_s, self.base_delay_s * 2 ** (attempt - 1))
        delay = random.uniform(0, ceiling)
        retry_after = _retry_after_s(exc) if exc is not None else None
        if retry_after is not None:
            delay = max(delay, retry_after)
        return min(delay, self.max_delay_s)


DEFAULT_RETRY = RetryPolicy()


def sleep(seconds: float) -> None:
    """The wait between attempts. A module-level function so tests can
    replace it and run retry paths instantly."""
    time.sleep(seconds)
