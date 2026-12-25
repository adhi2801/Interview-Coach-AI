# backend/llm/__init__.py
# The app's LLM layer: everything the engines share about calling the AI models.
#
#   complete()       one call; plain text, or structured JSON with json_schema
#   complete_json()  a call whose reply must be JSON, validated and re-asked once
#   stream()         the same call streamed chunk by chunk
#   make_client()    the budget-metered client the engines hold
#
# Every call needs a feature tag ("scoring", "coding_hint", ...). It labels
# the call's log event and its share of the daily spend, which is how the
# bill is read per feature. See llm/core.py for what every call guarantees.

from dotenv import load_dotenv

load_dotenv()  # before llm.core reads CLAUDE_MODEL

from llm.core import (  # noqa: E402
    CLAUDE_MODEL,
    DEFAULT_TIMEOUT_S,
    LLMResult,
    Usage,
    complete,
    complete_json,
    make_client,
    model_for,
    require_keys,
)
from llm.errors import LLMError, LLMInvalidOutput, LLMRefused, LLMTruncated  # noqa: E402
from llm.retry import DEFAULT_RETRY, RetryPolicy, is_retryable  # noqa: E402
from llm.streaming import LLMStream, stream  # noqa: E402
from llm.text import fence, strip_markdown_fence  # noqa: E402


__all__ = [
    "CLAUDE_MODEL", "DEFAULT_RETRY", "DEFAULT_TIMEOUT_S",
    "LLMError", "LLMInvalidOutput", "LLMRefused", "LLMResult", "LLMStream", "LLMTruncated",
    "RetryPolicy", "Usage",
    "complete", "complete_json", "fence", "is_retryable", "make_client", "model_for", "require_keys", "stream",
    "strip_markdown_fence",
]
