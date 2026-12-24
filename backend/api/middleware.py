# backend/api/middleware.py
# Pure ASGI middleware (not BaseHTTPMiddleware), so it adds no per-request
# task overhead and passes WebSockets through untouched.

import json
import re
import time
import uuid

import structlog

from api.session_cookie import COOKIE_NAME

logger = structlog.get_logger()

_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
]
HSTS = (b"strict-transport-security", b"max-age=31536000; includeSubDomains")
# This is a JSON API: nothing it returns should load or run anything. The
# interactive docs are the exception (Swagger UI loads its own scripts).
CSP = (b"content-security-policy", b"default-src 'none'; frame-ancestors 'none'")
DOCS_PATHS = ("/docs", "/redoc")

# The largest legitimate body is a coding hint (50k characters of code plus
# 10k of problem text), which stays under this even fully \u-escaped.
MAX_BODY_BYTES = 1024 * 1024


def _is_personal(path: str, headers: dict) -> bool:
    """Responses that may hold one person's data, so no cache may keep them."""
    return (path.startswith("/auth/") or b"authorization" in headers
            or COOKIE_NAME.encode() + b"=" in headers.get(b"cookie", b""))


class BodySizeLimitMiddleware:
    """Refuses bodies over MAX_BODY_BYTES with a 413 before they are parsed.
    A declared Content-Length is checked up front (the server enforces that
    the body matches it); a chunked body, which declares nothing, is read
    here up to the cap and then handed on."""

    def __init__(self, app, max_bytes: int = MAX_BODY_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        declared = headers.get(b"content-length", b"")
        if declared.isdigit():
            if int(declared) > self.max_bytes:
                await self._refuse(send)
                return
            await self.app(scope, receive, send)
            return
        if b"transfer-encoding" not in headers:  # no body at all
            await self.app(scope, receive, send)
            return

        chunks, size = [], 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            size += len(chunk)
            if size > self.max_bytes:
                await self._refuse(send)
                return
            chunks.append(chunk)
            if not message.get("more_body"):
                break
        replayed = False

        async def replay():
            nonlocal replayed
            if replayed:
                return await receive()  # later calls wait for the disconnect
            replayed = True
            return {"type": "http.request", "body": b"".join(chunks), "more_body": False}

        await self.app(scope, replay, send)

    @staticmethod
    async def _refuse(send):
        body = json.dumps({"error": "That request is too large."}).encode()
        await send({"type": "http.response.start", "status": 413, "headers": [
            (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
            (b"connection", b"close"),
        ]})
        await send({"type": "http.response.body", "body": body})


class RequestContextMiddleware:
    """
    - Gives every request an id (reusing a well-formed incoming
      X-Request-ID), binds it to every log line written while handling the
      request, and returns it in the response — so a user's "it broke" can
      be traced to the exact server logs.
    - Logs one request_completed line with status and duration.
    - Adds security headers to every HTTP response (HSTS only over HTTPS,
      which behind Railway's proxy shows up as X-Forwarded-Proto), and
      Cache-Control: no-store to anything that may be personal.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers") or [])
        incoming = headers.get(b"x-request-id", b"").decode("latin-1")
        request_id = incoming if _SAFE_REQUEST_ID.match(incoming) else uuid.uuid4().hex
        https = scope.get("scheme") == "https" or headers.get(b"x-forwarded-proto") == b"https"
        scope.setdefault("state", {})["request_id"] = request_id

        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started = time.perf_counter()
        finished = None
        status = 500

        async def send_with_headers(message):
            nonlocal status, finished
            if message["type"] == "http.response.body" and not message.get("more_body"):
                # Background tasks (e.g. answer scoring) run after this,
                # still inside the call; they are not response time.
                finished = time.perf_counter()
            if message["type"] == "http.response.start":
                status = message["status"]
                extra = [(b"x-request-id", request_id.encode()), *SECURITY_HEADERS]
                if https:
                    extra.append(HSTS)
                if not scope["path"].startswith(DOCS_PATHS):
                    extra.append(CSP)
                existing = list(message.get("headers", []))
                if _is_personal(scope["path"], headers):
                    existing = [h for h in existing if h[0].lower() != b"cache-control"]
                    extra.append((b"cache-control", b"no-store"))
                message["headers"] = existing + extra
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        finally:
            logger.info(
                "request_completed",
                method=scope["method"], path=scope["path"], status=status,
                duration_ms=round(((finished or time.perf_counter()) - started) * 1000, 1),
            )
            structlog.contextvars.clear_contextvars()
