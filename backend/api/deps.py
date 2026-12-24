# backend/api/deps.py
# Request-scoped dependencies shared by every router: auth and rate limiting.

import hmac
import os
from datetime import datetime, timezone

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from slowapi import Limiter
from slowapi.util import get_remote_address

from api.errors import APIError
from api.session_cookie import COOKIE_NAME, is_forged_write
from auth import decode_access_token
from database import db_session
from models import RevokedToken, User
from timeutil import utcnow

security = HTTPBearer(auto_error=False)
PROXY_SECRET = os.getenv("PROXY_SECRET", "")

def client_ip(request: Request) -> str:
    """The caller's address as our hosting proxy saw it.

    uvicorn runs with --proxy-headers --forwarded-allow-ips='*' (see the
    Dockerfile), which makes request.client the LEFTMOST X-Forwarded-For
    entry — a value the caller can write themselves, so keying the rate
    limit on it let anyone reset their limit per request. The proxy sets
    X-Real-IP, and appends the address it saw as the RIGHTMOST
    X-Forwarded-For entry; neither can be forged from outside.
    """
    # The web app's /api proxy (frontend/api/backend.js) connects from the
    # host's shared addresses, so it passes on the caller's address along
    # with a secret only it knows. Without the secret the header is ignored.
    proxied_for = request.headers.get("x-client-ip", "").strip()
    if proxied_for and PROXY_SECRET and hmac.compare_digest(
        request.headers.get("x-proxy-secret", "").encode(), PROXY_SECRET.encode()
    ):
        return proxied_for
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded.strip():
        return forwarded.split(",")[-1].strip()
    return get_remote_address(request)


# Rate limiter: protects the Anthropic API budget (and logins from
# guessing) by capping how many requests one address, or one account, can
# make per window. Counters live in Redis when REDIS_URL is set, so every
# worker and replica shares them (in memory each process had its own, which
# multiplied every limit by the worker count); if Redis goes away the
# limiter switches to per-process memory instead of failing open.
_REDIS_URL = os.getenv("REDIS_URL", "").strip()
limiter = Limiter(
    key_func=client_ip,
    storage_uri=_REDIS_URL or "memory://",
    storage_options={"socket_connect_timeout": 2, "socket_timeout": 2} if _REDIS_URL else {},
    in_memory_fallback_enabled=bool(_REDIS_URL),
    key_prefix="rl",
)


def _request_token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(COOKIE_NAME)


def account_key(request: Request) -> str:
    """Rate-limit key for per-account caps: the signed-in user, whichever
    address they come from (a script rotating IPs or proxies still hits
    one bucket). Falls back to the address for anonymous callers. The token
    was already verified by the route's auth dependency, which runs first."""
    token = _request_token(request)
    payload = decode_access_token(token) if token else None
    if payload and payload.get("user_id"):
        return f"user:{payload['user_id']}"
    return "ip:" + client_ip(request)


def get_current_user_id(request: Request, credentials: HTTPAuthorizationCredentials = Depends(security)) -> int | None:
    """
    Optional auth, from a bearer header or else the web app's session
    cookie. No credential -> None (anonymous use is allowed on routes that
    depend on this directly). A credential that IS sent but is expired or
    invalid -> 401, rather than silently treating the caller as anonymous:
    previously an expired token made every personalized route quietly
    return empty data, so the UI looked logged-in but showed nothing.
    """
    from_cookie = not credentials
    token = request.cookies.get(COOKIE_NAME) if from_cookie else credentials.credentials
    if not token:
        return None
    if from_cookie and is_forged_write(request):
        raise APIError(403, "This request didn't come from the InterviewCoach app.")
    expired = APIError(401, "Your session has expired. Please log in again.", clear_session=from_cookie)
    payload = decode_access_token(token)
    if not payload or not payload.get("user_id"):
        raise expired

    # Revocation: the token's version must match the account's current one
    # (bumped by "sign out everywhere" and password changes). Tokens issued
    # before versions existed carry none and count as 0. A deleted account
    # also fails here instead of reaching the route.
    # A token signed out on its own device (by jti) fails the same way.
    with db_session() as db:
        current = db.query(User.token_version).filter(User.id == payload["user_id"]).scalar()
        revoked = bool(payload.get("jti")) and db.query(RevokedToken.jti).filter(
            RevokedToken.jti == payload["jti"]).first() is not None
    if current is None or payload.get("tv", 0) != current or revoked:
        raise expired
    return payload["user_id"]


def revoke_token(token: str | None) -> bool:
    """Signs out one token until it would have expired. Returns False for a
    token that is already invalid or carries no jti (nothing to revoke).
    Expired rows are cleared on the way, so the table stays small."""
    payload = decode_access_token(token) if token else None
    if not payload or not payload.get("jti") or not payload.get("exp"):
        return False
    expires_at = datetime.fromtimestamp(payload["exp"], timezone.utc).replace(tzinfo=None)
    with db_session() as db:
        db.query(RevokedToken).filter(RevokedToken.expires_at < utcnow()).delete(synchronize_session=False)
        if not db.query(RevokedToken.jti).filter(RevokedToken.jti == payload["jti"]).first():
            db.add(RevokedToken(jti=payload["jti"], expires_at=expires_at))
        db.commit()
    return True


def require_user_id(user_id: int | None = Depends(get_current_user_id)) -> int:
    """Required auth — use on every route that reads or writes user data."""
    if not user_id:
        raise APIError(401, "Authentication required")
    return user_id
