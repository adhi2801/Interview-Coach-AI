# backend/llm/openrouter.py
# Free open models through OpenRouter, for when Groq can't be used. The client,
# limits and errors are Groq's (llm/groq.py); the models and the request differ.
#
# The free plan allows 20 requests a minute and 50 a day over all models, so it
# is for building and measuring, not for visitors. Checked on 2026-12-30:
# https://openrouter.ai/docs/api/reference/limits

from __future__ import annotations

import os
import time

import httpx2

from llm import groq

URL = "https://openrouter.ai/api/v1/chat/completions"

# Free models that take a strict reply schema. Tried on 2026-12-30: with
# data_collection "deny" only GLM is offered at all, and it answered "rate-limited
# upstream" every time. So the free models can't serve visitors. Any other
# model goes in by its name below, once it passes grader_eval/ordering.py
# and grader_eval/injection.py.
GRADER = os.getenv("OPENROUTER_GRADER_MODEL", "z-ai/glm-5.3:free")
WRITER = os.getenv("OPENROUTER_WRITER_MODEL", "prime-intellect/intellect-4:free")
SMALL = os.getenv("OPENROUTER_SMALL_MODEL", "nvidia/nemotron-3.5-super-vl:free")

ROOM = {GRADER: ("medium", 3000), WRITER: ("low", 1500), SMALL: ("low", 1000)}
NEXT = {GRADER: (WRITER,), WRITER: (GRADER, SMALL), SMALL: (WRITER, GRADER)}


def model_for(feature: str) -> str:
    return {groq.GRADER: GRADER, groq.WRITER: WRITER, groq.SMALL: SMALL}[groq.model_for(feature)]


def _payload(model: str, request: dict) -> dict:
    payload = groq.base_payload(model, request)
    effort, room = ROOM.get(model, ("low", 1500))
    return {
        **payload,
        "max_tokens": request["max_tokens"] + room,
        "reasoning": {"effort": effort, "exclude": True},  # only the reply, never the model's thinking
        # Nobody who keeps or trains on what people write, unless this is set
        # for a run on made-up answers. And only providers that keep the schema.
        "provider": {"data_collection": "allow" if os.getenv("OPENROUTER_ALLOW_TRAINING") == "made-up-answers-only" else "deny", "require_parameters": True},
    }


class OpenRouterClient:
    def __init__(self, timeout: float = 60.0, http: httpx2.Client | None = None, clock=time.monotonic):
        self.messages = groq.Messages(http or httpx2.Client(timeout=timeout), clock, url=URL, key_name="OPENROUTER_API_KEY", payload=_payload, following=NEXT)
