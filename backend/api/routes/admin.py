# backend/api/routes/admin.py
# For whoever runs the app: what the AI calls cost and how reliable they are.

import os

import structlog
from fastapi import APIRouter, Depends, Query

import ai_budget
import ai_calls
import circuit_breaker
from api.deps import require_user_id
from api.errors import APIError

logger = structlog.get_logger()
router = APIRouter(tags=["admin"])


def require_admin(user_id: int = Depends(require_user_id)) -> int:
    """Signed in, and listed in ADMIN_USER_IDS (comma-separated account ids).
    Nobody is an admin while that is unset. Ids, not emails: signup does not
    prove that an address belongs to the person typing it."""
    allowed = {part.strip() for part in os.getenv("ADMIN_USER_IDS", "").split(",")}
    if str(user_id) not in allowed:
        logger.warning("admin_refused", user_id=user_id)
        raise APIError(403, "This page is only for administrators.")
    return user_id


@router.get("/admin/ai-usage")
def ai_usage(days: int = Query(default=7, ge=1, le=31), _admin: int = Depends(require_admin)):
    return {
        "days": days,
        "spent_today_usd": round(ai_budget.ledger().spent_micro() / ai_budget.MICRO, 6),
        "daily_budget_usd": ai_budget.daily_budget_usd(),
        "circuits": {breaker.name: breaker.state for breaker in circuit_breaker.ALL},
        "usage": ai_calls.summarize(days),
    }
