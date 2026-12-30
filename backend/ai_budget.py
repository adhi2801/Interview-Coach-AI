# backend/ai_budget.py
# A hard daily cap on what the whole app spends on AI models.
#
# Every engine calls Claude through the llm package, which checks today's
# spend before each attempt (ensure_budget) and refuses once the cap is
# reached, then adds each response's real cost (record_spend), priced from the
# token counts the API returns (not an estimate) and attributed to the
# calling feature so the bill can be broken down by what spent it. Spend is one atomic Redis counter in
# micro-dollars shared by every worker; if Redis is unavailable each process
# keeps its own counter, so the cap still holds (per process) instead of
# failing open. The per-user budget in api/services.py is a separate guard
# against one user; this one protects the bill.

from __future__ import annotations

import os
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone

import structlog

import redis_client

logger = structlog.get_logger()

# USD per million tokens (input, output), Anthropic first-party prices.
# Cache writes cost 1.25x input and cache reads 0.1x input.
PRICES: dict[str, tuple[float, float]] = {
    "claude-opus-5-5": (4.0, 20.0),
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-sonnet-5": (2.0, 10.0),
    "claude-sonnet-4-6": (3.0, 15.0),
    "claude-haiku-5-5": (0.10, 0.50),
    "claude-haiku-4-5": (1.0, 5.0),
    # Groq's list prices. The free plan charges nothing; pricing it anyway keeps
    # the cap right if the account is ever moved to a paid plan.
    "openai/gpt-oss-120b": (0.33, 0.71),
    "openai/gpt-oss-20b": (0.33, 0.71),  # not looked up: its bigger sibling's price
    "qwen/qwen3.8-27b": (0.80, 4.0),
    # Cloudflare's list prices, read 2026-12-30. Its free plan charges nothing either.
    "@cf/openai/gpt-oss-120b": (0.35, 0.75),
    "@cf/openai/gpt-oss-20b": (0.20, 0.30),
    "@cf/google/gemma-4-26b-a4b-it": (0.10, 0.30),
}
# A model missing from the table is priced as the most expensive one listed,
# so a new model can never make the cap too generous.
_FALLBACK_PRICE = max(PRICES.values())

MICRO = 1_000_000

# Spend recorded without a feature tag (direct BudgetedClient use).
UNATTRIBUTED = "unattributed"


class AIBudgetExceeded(Exception):
    """Today's AI budget is spent; the call was not made."""

    user_message = (
        "AI features are paused for the rest of today because the app's daily AI budget is used up. "
        "Your account and history are safe; please try again tomorrow."
    )


def daily_budget_usd() -> float:
    try:
        return float(os.getenv("AI_DAILY_BUDGET_USD", "5"))
    except ValueError:
        return 5.0


def call_cost_usd(model: str, usage) -> float:
    """Cost of one response from its usage block."""
    price_in, price_out = PRICES.get(model, _FALLBACK_PRICE)
    fresh_in = getattr(usage, "input_tokens", 0) or 0
    cache_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
    cache_read = getattr(usage, "cache_read_input_tokens", 0) or 0
    out = getattr(usage, "output_tokens", 0) or 0
    return (fresh_in * price_in + cache_write * price_in * 1.25 + cache_read * price_in * 0.1 + out * price_out) / 1e6


class SpendLedger:
    """Today's spend, in micro-dollars, in total and per feature.

    The total is what the cap is enforced on; the per-feature split is for
    reading the bill (which feature is spending it), so it is kept beside the
    total rather than summed from it on every budget check."""

    def __init__(self, redis_client=None, now=lambda: datetime.now(timezone.utc)):
        self.redis = redis_client
        self.now = now
        self._lock = threading.Lock()
        self._local: dict[str, int] = {}
        self._local_features: dict[str, dict[str, int]] = {}

    def _key(self) -> str:
        return f"ai_spend:{self.now():%Y-%m-%d}"

    def _feature_key(self) -> str:
        return f"ai_spend_by_feature:{self.now():%Y-%m-%d}"

    def spent_micro(self) -> int:
        key = self._key()
        if self.redis is not None:
            try:
                return int(self.redis.get(key) or 0)
            except Exception as e:  # Redis went away: fall back, say so once per call
                logger.warning("ai_budget_redis_unavailable", error=str(e))
        with self._lock:
            return self._local.get(key, 0)

    def add_micro(self, amount: int, feature: str = UNATTRIBUTED) -> int:
        """Adds one call's cost to today's total and to its feature's share;
        returns the new total."""
        key, feature_key = self._key(), self._feature_key()
        if self.redis is not None:
            try:
                pipe = self.redis.pipeline()
                pipe.incrby(key, amount)
                pipe.expire(key, 60 * 60 * 48)
                pipe.hincrby(feature_key, feature, amount)
                pipe.expire(feature_key, 60 * 60 * 48)
                return int(pipe.execute()[0])
            except Exception as e:
                logger.warning("ai_budget_redis_unavailable", error=str(e))
        with self._lock:
            self._local = {key: self._local.get(key, 0) + amount}  # drops earlier days
            today = self._local_features.get(key, {})
            self._local_features = {key: {**today, feature: today.get(feature, 0) + amount}}
            return self._local[key]

    def spent_by_feature_micro(self) -> dict[str, int]:
        """Today's spend per feature tag, in micro-dollars."""
        if self.redis is not None:
            try:
                return {name: int(value) for name, value in (self.redis.hgetall(self._feature_key()) or {}).items()}
            except Exception as e:
                logger.warning("ai_budget_redis_unavailable", error=str(e))
        with self._lock:
            return dict(self._local_features.get(self._key(), {}))


def ensure_budget(ledger: SpendLedger) -> None:
    """Raises AIBudgetExceeded if today's spend has reached the cap. Called
    before every attempt, so a retry cannot spend past a cap that was reached
    while it waited."""
    budget = int(daily_budget_usd() * MICRO)
    spent = ledger.spent_micro()
    if spent >= budget:
        logger.warning("ai_budget_exceeded", spent_usd=spent / MICRO, budget_usd=budget / MICRO)
        raise AIBudgetExceeded()


def record_spend(ledger: SpendLedger, cost_usd: float, feature: str = UNATTRIBUTED) -> float:
    """Adds a call's cost under its feature tag; returns today's total in USD."""
    return ledger.add_micro(round(cost_usd * MICRO), feature) / MICRO


# Set while the llm package is metering a call itself (with its feature tag),
# so a BudgetedClient it sends through does not check and charge it again.
_metered_upstream: ContextVar[bool] = ContextVar("ai_budget_metered_upstream", default=False)


@contextmanager
def metered_upstream() -> Iterator[None]:
    """Marks the enclosed client calls as already budget-checked and charged
    by the caller. A context variable, so it covers only this thread's (or
    task's) calls, never a concurrent request's."""
    token = _metered_upstream.set(True)
    try:
        yield
    finally:
        _metered_upstream.reset(token)


class _BudgetedMessages:
    def __init__(self, messages, ledger: SpendLedger):
        self._messages = messages
        self._ledger = ledger

    def create(self, **kwargs):
        if _metered_upstream.get():
            return self._messages.create(**kwargs)
        ensure_budget(self._ledger)
        response = self._messages.create(**kwargs)
        cost = call_cost_usd(kwargs.get("model", ""), getattr(response, "usage", None))
        total = record_spend(self._ledger, cost)
        logger.info("ai_call_cost", model=kwargs.get("model"), cost_usd=round(cost, 6), spent_today_usd=total)
        return response

    def __getattr__(self, name):  # stream(), count_tokens(), ... pass through unmetered; use llm.stream()
        return getattr(self._messages, name)


class BudgetedClient:
    """Wraps an anthropic.Anthropic client; only messages.create is metered.

    The engines' calls go through the llm package, which checks and charges
    this wrapper's ledger itself, with the feature tag the wrapper has no way
    to know, and sends inside metered_upstream() so the call is charged once.
    Direct use (scripts, a REPL) is still capped, recorded as UNATTRIBUTED."""

    def __init__(self, client, ledger: SpendLedger):
        self.raw = client
        self.ledger = ledger
        self.messages = _BudgetedMessages(client.messages, ledger)

    def __getattr__(self, name):
        return getattr(self.raw, name)


_ledger: SpendLedger | None = None


def ledger() -> SpendLedger:
    """The process-wide ledger, on the app's Redis when it has one."""
    global _ledger
    if _ledger is None:
        _ledger = SpendLedger(redis_client.connect())
    return _ledger


def budget_left() -> bool:
    return ledger().spent_micro() < int(daily_budget_usd() * MICRO)
