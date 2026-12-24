# backend/api/quota.py
# The per-account daily AI allowance, charged before every route that calls
# the model. Request-count limits (api.deps.limiter) cap how OFTEN someone
# can call; this caps how MUCH text they can push through per day, so one
# account cannot stay under the request limits while pasting the maximum
# into every call. Guests get a smaller allowance.

from collections.abc import Iterator
from contextlib import contextmanager

from api import services
from api.errors import APIError
from database import db_session
from models import User

OVER_BUDGET_MESSAGE = "Daily usage limit reached. Please try again tomorrow."


def daily_limit(user_id: int) -> int:
    with db_session() as db:
        guest = db.query(User.is_guest).filter(User.id == user_id).scalar()
    return services.GUEST_DAILY_TOKEN_BUDGET if guest else services.DAILY_TOKEN_BUDGET


def charge_ai_call(user_id: int, *texts: str | None, base: int = services.AI_CALL_BASE_TOKENS) -> int:
    """Charges one AI call (the caller's text plus a flat estimate for the
    model's reply) to today's allowance; 429 if it would go over. Returns the
    tokens charged."""
    estimated = base + sum(services.estimate_tokens(t) for t in texts if t)
    if not services.check_and_charge_token_budget(user_id, estimated, limit=daily_limit(user_id)):
        raise APIError(429, OVER_BUDGET_MESSAGE)
    return estimated


@contextmanager
def charged_ai_call(user_id: int, *texts: str | None) -> Iterator[None]:
    """charge_ai_call() for the block, refunded if the block fails: a person
    told to try again must not pay twice for one result."""
    estimated = charge_ai_call(user_id, *texts)
    try:
        yield
    except Exception:
        services.refund_token_budget(user_id, estimated)
        raise
