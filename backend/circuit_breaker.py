# backend/circuit_breaker.py
# Stops calling a dependency that keeps failing, so people get an answer at
# once instead of each waiting for the same timeout.
#
# After `failure_threshold` failures in a row (none older than `window_s`) the
# breaker opens: every call is refused with CircuitOpen for `cooldown_s`. Then
# one call is let through as a test. If it works the breaker closes; if it
# fails the wait starts again. State is per process, like the app's other
# fallbacks: it must keep working when Redis is the thing that is down.

from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager

import structlog

logger = structlog.get_logger()


class CircuitOpen(Exception):
    """The call was not made: the dependency has just failed repeatedly."""

    def __init__(self, breaker: CircuitBreaker, retry_after_s: float):
        super().__init__(f"{breaker.name} circuit is open")
        self.name = breaker.name
        self.user_message = breaker.user_message
        self.retry_after_s = max(1, math.ceil(retry_after_s))


class CircuitBreaker:
    def __init__(self, name: str, *, user_message: str, failure_threshold: int = 5, window_s: float = 60,
                 cooldown_s: float = 30, clock: Callable[[], float] = time.monotonic):
        self.name = name
        self.user_message = user_message
        self.failure_threshold = failure_threshold
        self.window_s = window_s
        self.cooldown_s = cooldown_s
        self.clock = clock
        self._lock = threading.Lock()
        self.reset()

    def reset(self) -> None:
        with self._lock:
            self._failures: list[float] = []
            self._opened_at: float | None = None
            self._testing = False

    @property
    def state(self) -> str:
        with self._lock:
            if self._opened_at is None:
                return "closed"
            return "half_open" if self._testing or self._wait_s() <= 0 else "open"

    def _wait_s(self) -> float:
        return self._opened_at + self.cooldown_s - self.clock()

    def _refuse_if_open(self) -> None:
        if self._opened_at is not None and (self._testing or self._wait_s() > 0):
            raise CircuitOpen(self, self._wait_s())

    def check(self) -> None:
        """Raises CircuitOpen if a call made now would be refused. For
        turning work away before it is queued; it does not use up the test call."""
        with self._lock:
            self._refuse_if_open()

    @contextmanager
    def guard(self, is_failure: Callable[[Exception], bool]) -> Iterator[None]:
        """Wraps one call. Only exceptions `is_failure` accepts count against
        the dependency; any other (a bad request, say) is no verdict on it."""
        with self._lock:
            self._refuse_if_open()
            is_test = self._opened_at is not None
            self._testing = is_test
        verdict = None
        try:
            yield
            verdict = True
        except Exception as exc:
            if is_failure(exc):
                verdict = False
            raise
        finally:
            self._finish(is_test, verdict)

    def _finish(self, is_test: bool, ok: bool | None) -> None:
        event = None
        with self._lock:
            if is_test:
                self._testing = False
                if ok:
                    self._failures, self._opened_at, event = [], None, "circuit_closed"
                elif ok is False:
                    self._opened_at, event = self.clock(), "circuit_reopened"
            elif self._opened_at is None:  # a late result from before it opened decides nothing
                if ok:
                    self._failures = []
                elif ok is False:
                    now = self.clock()
                    self._failures = [t for t in self._failures if now - t <= self.window_s] + [now]
                    if len(self._failures) >= self.failure_threshold:
                        self._opened_at, event = now, "circuit_opened"
        if event:
            log = logger.info if event == "circuit_closed" else logger.warning
            log(event, dependency=self.name, cooldown_s=self.cooldown_s)


ai = CircuitBreaker(
    "ai",
    user_message="The AI isn't responding right now. Please try again in a minute.",
)
code_runner = CircuitBreaker(
    "code_runner",
    user_message=("The code runner isn't responding right now, so your code wasn't graded and your rating "
                  "hasn't changed. Please try again in a minute."),
)
speech = CircuitBreaker(
    "speech",
    user_message="We can't turn speech into text right now. Please type your answer instead.",
)
# Cheaper to test and always has a fallback, so it opens sooner and looks again sooner.
redis = CircuitBreaker(
    "redis",
    user_message="Something on our side isn't responding. Please try again in a minute.",
    failure_threshold=3, cooldown_s=15,
)
ALL = (ai, code_runner, speech, redis)
