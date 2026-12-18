# backend/ai_budget.py
# A hard daily cap on what the whole app spends on the Claude API.
#
# Every engine builds its client with llm.make_client(), which wraps it here:
# each call first checks today's spend and refuses once the cap is reached,
# then adds the call's real cost, priced from the token counts the API
# returns (not an estimate). Spend is one atomic Redis counter in
# micro-dollars shared by every worker; if Redis is unavailable each process
# keeps its own counter, so the cap still holds (per process) instead of
# failing open. The per-user budget in api/services.py is a separate guard
# against one user; this one protects the bill.

from __future__ import annotations

import os
import threading
from datetime import datetime, timezone

import structlog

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
}
# A model missing from the table is priced as the most expensive one listed,
# so a new model can never make the cap too generous.
_FALLBACK_PRICE = max(PRICES.values())

MICRO = 1_000_000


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
    """Today's spend, in micro-dollars."""

    def __init__(self, redis_client=None, now=lambda: datetime.now(timezone.utc)):
        self.redis = redis_client
        self.now = now
        self._lock = threading.Lock()
        self._local: dict[str, int] = {}

    def _key(self) -> str:
        return f"ai_spend:{self.now():%Y-%m-%d}"

    def spent_micro(self) -> int:
        key = self._key()
        if self.redis is not None:
            try:
                return int(self.redis.get(key) or 0)
            except Exception as e:  # Redis went away: fall back, say so once per call
                logger.warning("ai_budget_redis_unavailable", error=str(e))
        with self._lock:
            return self._local.get(key, 0)

    def add_micro(self, amount: int) -> int:
        key = self._key()
        if self.redis is not None:
            try:
                pipe = self.redis.pipeline()
                pipe.incrby(key, amount)
                pipe.expire(key, 60 * 60 * 48)
                return int(pipe.execute()[0])
            except Exception as e:
                logger.warning("ai_budget_redis_unavailable", error=str(e))
        with self._lock:
            self._local = {key: self._local.get(key, 0) + amount}  # drops earlier days
            return self._local[key]


class _BudgetedMessages:
    def __init__(self, messages, ledger: SpendLedger):
        self._messages = messages
        self._ledger = ledger

    def create(self, **kwargs):
        budget = int(daily_budget_usd() * MICRO)
        spent = self._ledger.spent_micro()
        if spent >= budget:
            logger.warning("ai_budget_exceeded", spent_usd=spent / MICRO, budget_usd=budget / MICRO)
            raise AIBudgetExceeded()
        response = self._messages.create(**kwargs)
        cost = call_cost_usd(kwargs.get("model", ""), getattr(response, "usage", None))
        total = self._ledger.add_micro(round(cost * MICRO))
        logger.info("ai_call_cost", model=kwargs.get("model"), cost_usd=round(cost, 6), spent_today_usd=total / MICRO)
        return response

    def __getattr__(self, name):  # stream(), count_tokens(), ... pass through
        return getattr(self._messages, name)


class BudgetedClient:
    """Wraps an anthropic.Anthropic client; only messages.create is metered."""

    def __init__(self, client, ledger: SpendLedger):
        self._client = client
        self.messages = _BudgetedMessages(client.messages, ledger)

    def __getattr__(self, name):
        return getattr(self._client, name)


_ledger: SpendLedger | None = None


def ledger() -> SpendLedger:
    """The process-wide ledger, on the app's Redis when it has one."""
    global _ledger
    if _ledger is None:
        client = None
        url = os.getenv("REDIS_URL")
        if url:
            try:
                import redis

                client = redis.from_url(url, decode_responses=True, socket_connect_timeout=2)
                client.ping()
            except Exception:
                client = None
        _ledger = SpendLedger(client)
    return _ledger


def budget_left() -> bool:
    return ledger().spent_micro() < int(daily_budget_usd() * MICRO)
