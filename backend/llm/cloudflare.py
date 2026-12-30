# backend/llm/cloudflare.py
# Open models on Cloudflare Workers AI. The free plan gives 10,000 neurons a
# day, shared by every model, and can't run up a bill. Cloudflare says it
# neither trains on what is sent nor keeps it after replying. Read 2026-12-30:
# https://developers.cloudflare.com/workers-ai/platform/pricing/
# https://developers.cloudflare.com/workers-ai/platform/data-usage/
#
# The client, limits and errors are Groq's (llm/groq.py); what differs is here.

from __future__ import annotations

import os
import time

import httpx2

from llm import groq

URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions"

GRADER = os.getenv("CLOUDFLARE_GRADER_MODEL", "@cf/openai/gpt-oss-120b")
WRITER = os.getenv("CLOUDFLARE_WRITER_MODEL", "@cf/google/gemma-4-26b-a4b-it")
SMALL = os.getenv("CLOUDFLARE_SMALL_MODEL", "@cf/openai/gpt-oss-20b")

# Room to think, on top of the reply's own limit.
ROOM = {GRADER: ("medium", 2000), SMALL: ("low", 800)}
# As on Groq, a grade never falls to a smaller model: better none than a poor one.
NEXT = {GRADER: (), WRITER: (GRADER, SMALL), SMALL: (WRITER, GRADER)}

# "No free neurons left today": 3036 in the documentation, 4006 in the reply
# actually received on 2026-12-30.
DAY_USED_UP = {3036, 4006}


def model_for(feature: str) -> str:
    return {groq.GRADER: GRADER, groq.WRITER: WRITER, groq.SMALL: SMALL}[groq.model_for(feature)]


def _payload(model: str, request: dict) -> dict:
    effort, room = ROOM.get(model, ("low", 1200))
    payload = {**groq.base_payload(model, request), "max_tokens": request["max_tokens"] + room}
    if "gpt-oss" in model:
        return {**payload, "reasoning_effort": effort}
    # Left to think, Gemma used up its room on 6 of 8 questions and never wrote one.
    return {**payload, "chat_template_kwargs": {"enable_thinking": False}}


def seconds_to_midnight(now: float | None = None) -> float:
    """The allowance starts again at 00:00 UTC."""
    return 86400 - (time.time() if now is None else now) % 86400


def _limit(response: httpx2.Response) -> float | None:
    """How long to leave everything alone, when it is the day's allowance that is gone."""
    try:
        body = response.json()
        codes = {e.get("code") for e in body.get("errors") or []} | {body.get("code"), body.get("internalCode")}
    except (ValueError, AttributeError):
        return None
    return seconds_to_midnight() if DAY_USED_UP & codes else None


class CloudflareClient:
    def __init__(self, timeout: float = 60.0, http: httpx2.Client | None = None, clock=time.monotonic):
        self.messages = groq.Messages(http or httpx2.Client(timeout=timeout), clock, url=URL.format(account=os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()),
                                      key_name="CLOUDFLARE_API_TOKEN", payload=_payload, following=NEXT, day_limit=_limit)
