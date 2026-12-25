# backend/ai_calls.py
# One database row per AI call, and the daily summary the admin report shows.
#
# ai_budget.py answers "may we still spend today?" and forgets after two days;
# this keeps what each call was for, what it cost, how long it took and how it
# ended, so cost and reliability can be read per purpose over time. Never the
# prompt, the reply or who asked: request_id leads to the logs if one call has
# to be traced.

from __future__ import annotations

import math
from collections import defaultdict
from datetime import timedelta

import structlog

from database import db_session
from models import AICall
from timeutil import utcnow

logger = structlog.get_logger()

KEEP_DAYS = 90
MICRO = 1_000_000
# Refused by our own guards before anything was sent, when no attempt was made.
_REFUSED_HERE = ("budget_exceeded", "circuit_open")


def record(*, cost_usd: float, **fields) -> None:
    """Stores one finished call. Never raises: losing a row must not lose the
    reply the person is waiting for."""
    try:
        with db_session() as db:
            db.add(AICall(
                **fields,
                cost_micro_usd=round(cost_usd * MICRO),
                request_id=structlog.contextvars.get_contextvars().get("request_id"),
            ))
            db.commit()
    except Exception as e:
        logger.warning("ai_call_not_recorded", error_type=type(e).__name__)


def delete_old() -> int:
    with db_session() as db:
        deleted = db.query(AICall).filter(AICall.created_at < utcnow() - timedelta(days=KEEP_DAYS)).delete(
            synchronize_session=False)
        db.commit()
        return deleted


def _percentile(ordered: list[int], p: float) -> int | None:
    """Nearest rank: always a latency that really happened."""
    return ordered[max(0, math.ceil(p * len(ordered)) - 1)] if ordered else None


def _summary(rows: list) -> dict:
    sent = [r for r in rows if not (r.outcome in _REFUSED_HERE and r.attempts <= 1)]
    # "abandoned" is a reader who left mid-stream, not a failed call.
    errors = sum(r.outcome not in ("ok", "abandoned") for r in sent)
    latencies = sorted(r.latency_ms for r in sent)
    return {
        "calls": len(sent),
        "refused_before_sending": len(rows) - len(sent),
        "errors": errors,
        "error_rate": round(errors / len(sent), 4) if sent else None,
        "p50_latency_ms": _percentile(latencies, 0.50),
        "p95_latency_ms": _percentile(latencies, 0.95),
        "cost_usd": round(sum(r.cost_micro_usd for r in rows) / MICRO, 6),
        "input_tokens": sum(r.input_tokens + r.cache_creation_input_tokens + r.cache_read_input_tokens for r in rows),
        "output_tokens": sum(r.output_tokens for r in rows),
    }


def summarize(days: int) -> list[dict]:
    """Per UTC day and purpose, newest day first, for the last `days` days
    (today included)."""
    since = (utcnow() - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    groups = defaultdict(list)
    with db_session() as db:
        for row in db.query(
            AICall.created_at, AICall.feature, AICall.outcome, AICall.attempts, AICall.latency_ms, AICall.cost_micro_usd,
            AICall.input_tokens, AICall.output_tokens, AICall.cache_creation_input_tokens, AICall.cache_read_input_tokens,
        ).filter(AICall.created_at >= since):
            groups[row.created_at.date().isoformat(), row.feature].append(row)
    ordered = sorted(sorted(groups), key=lambda k: k[0], reverse=True)
    return [{"day": day, "purpose": purpose, **_summary(groups[day, purpose])} for day, purpose in ordered]
