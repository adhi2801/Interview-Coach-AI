# backend/llm/errors.py
# Typed failures of a Claude call that asking again would not fix. Each one
# ends the call at once, without a retry: the same request gets the same
# refusal, the same truncation, or pays twice for the same unusable reply.
# Transport failures (rate limit, overload, 5xx, timeouts) are not here: they
# are retried, and once retries run out the SDK's own exception is raised
# unchanged so callers keep its status code and request id.


class LLMError(Exception):
    """Base class for a Claude reply the app cannot use."""

    def __init__(self, message: str, *, feature: str, stop_reason: str | None = None):
        super().__init__(message)
        self.feature = feature
        self.stop_reason = stop_reason


class LLMRefused(LLMError):
    """The model declined the request (stop_reason == "refusal")."""

    def __init__(self, message: str, *, feature: str, category: str | None = None):
        super().__init__(message, feature=feature, stop_reason="refusal")
        self.category = category


class LLMTruncated(LLMError, ValueError):
    """A JSON reply hit max_tokens. Half a JSON object is not data, and the
    same request would stop at the same limit, so it is not retried.

    Also a ValueError: before this layer existed, callers raised ValueError
    for the same condition and their callers still catch that."""

    def __init__(self, message: str, *, feature: str):
        super().__init__(message, feature=feature, stop_reason="max_tokens")


class LLMInvalidOutput(LLMError, ValueError):
    """The reply was not the JSON the caller needs: unparseable, rejected by
    the caller's validator, or the API reported it could not satisfy the
    schema. Also a ValueError, for the same reason as LLMTruncated."""
