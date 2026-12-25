# backend/llm/streaming.py
# The streaming variant of llm.complete(), for features that show text as it
# is generated (live voice, a typing interviewer). Same budget, same feature
# tags, same single llm_call event; only the delivery differs.

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import ai_budget
import circuit_breaker
from llm import retry as _retry
from llm.core import (DEFAULT_TIMEOUT_S, LLMResult, Usage, _check_feature, _observed, _refusal,
                      _Tally, _text_of, build_request, ledger_for, model_for)
from llm.retry import DEFAULT_RETRY, RetryPolicy, is_retryable


def _partial_usage(stream: Any) -> Usage:
    """What a stream that never finished has been billed for, as far as the
    client can tell: the snapshot holds the input tokens from message_start,
    but output tokens only arrive with the final message_delta, so this is a
    lower bound on the real cost."""
    try:
        return Usage.of(getattr(stream.current_message_snapshot, "usage", None))
    except Exception:  # no message_start yet: nothing was billed
        return Usage()


class LLMStream:
    """Iterate to receive text chunks as Claude writes them; `result` holds
    the finished call afterwards.

    A transient failure before the first chunk is retried like complete().
    After a chunk has been handed out it is raised instead: the caller has
    already shown that text, and a fresh attempt would start over and repeat
    it. A refusal raises LLMRefused once the stream ends, even if some text
    came first. Use it as a context manager (or call close()) to release the
    connection when stopping early."""

    def __init__(self, client: Any, *, feature: str, request: dict, model: str, retry: RetryPolicy):
        # BudgetedClient.messages.stream is an unmetered pass-through, so the
        # call is checked and charged here only.
        self._client = client
        self._ledger = ledger_for(client)
        self._feature = feature
        self._request = request
        self._model = model
        self._retry = retry
        self._chunks: Iterator[str] | None = None
        self.result: LLMResult | None = None

    def __iter__(self) -> Iterator[str]:
        if self._chunks is not None:
            raise RuntimeError("an LLMStream can only be iterated once")
        self._chunks = self._run()
        return self._chunks

    def __enter__(self) -> LLMStream:
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()

    def close(self) -> None:
        if self._chunks is not None:
            self._chunks.close()  # type: ignore[attr-defined]  # a generator

    def _run(self) -> Iterator[str]:
        tally = _Tally(feature=self._feature, model=self._model, ledger=self._ledger, streamed=True)
        with _observed(tally):
            while True:
                tally.attempts += 1
                ai_budget.ensure_budget(self._ledger)
                started_output = False
                try:
                    with circuit_breaker.ai.guard(is_retryable), self._client.messages.stream(**self._request) as stream:
                        final = None
                        try:
                            for text in stream.text_stream:
                                started_output = True
                                yield text
                            final = stream.get_final_message()
                        finally:
                            if final is None:  # failed or abandoned mid-stream: charge what is known
                                tally.charge(_partial_usage(stream))
                except Exception as exc:
                    if (started_output or not is_retryable(exc)
                            or not self._retry.allows_another(tally.attempts, tally.elapsed_s())):
                        raise
                    tally.retried.append(type(exc).__name__)
                    _retry.sleep(self._retry.delay_s(tally.attempts, exc))
                    continue
                break

            tally.charge(Usage.of(getattr(final, "usage", None)))
            tally.stop_reason = getattr(final, "stop_reason", None)
            if tally.stop_reason == "refusal":
                raise _refusal(final, self._feature)
            self.result = tally.result(_text_of(final))


def stream(client: Any, *, feature: str, messages: list[dict], max_tokens: int, system: str | None = None,
           model: str | None = None, timeout: float = DEFAULT_TIMEOUT_S, cache_system: bool = False,
           retry: RetryPolicy = DEFAULT_RETRY) -> LLMStream:
    """A streamed Claude call (plain text). Nothing is sent until the
    returned LLMStream is iterated.

        with llm.stream(client, feature="voice_reply", messages=..., max_tokens=1024) as s:
            for chunk in s:
                send(chunk)
        s.result.stop_reason  # "end_turn", or "max_tokens" if it was cut off
    """
    _check_feature(feature)
    model = model or model_for(feature)
    request = build_request(model=model, system=system, messages=messages, max_tokens=max_tokens,
                            json_schema=None, timeout=timeout, cache_system=cache_system)
    return LLMStream(client, feature=feature, request=request, model=model, retry=retry)
