# backend/api/errors.py
# Every failure leaves the API as {"error": "<human-readable message>"} with
# a real HTTP status code — the one body shape the frontend reads. Failures the
# frontend may want to act on also carry a stable "code".

import anthropic
import structlog
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from ai_budget import AIBudgetExceeded
from api.session_cookie import clear_session_cookie
from circuit_breaker import CircuitOpen, ai as ai_circuit
from code_executor import CodeRunnerUnavailable
from repo_reader import RepoError


logger = structlog.get_logger()


class APIError(Exception):
    """
    Raised by route handlers for any expected failure. Rendered by the
    handler below as {"error": message} with a real HTTP status code —
    the same body shape the frontend has always read, but no longer
    disguised as a 200 OK, so clients, logs, and monitoring can tell a
    failure from a success.
    """
    def __init__(self, status_code: int, message: str, clear_session: bool = False,
                 headers: dict[str, str] | None = None, code: str | None = None):
        self.status_code = status_code
        self.message = message
        self.headers = headers
        self.code = code
        # Set when a session cookie turned out to be expired or revoked, so
        # the browser drops it instead of sending it with every request.
        self.clear_session = clear_session


RETRY_AFTER_S = 30  # for an outage whose circuit breaker is not open yet


def _unavailable(dependency: str, message: str, retry_after_s: int = RETRY_AFTER_S) -> JSONResponse:
    return JSONResponse(status_code=503, content={"error": message, "code": f"{dependency}_unavailable"},
                        headers={"Retry-After": str(retry_after_s)})


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(CircuitOpen)
    async def circuit_open_handler(request: Request, exc: CircuitOpen):
        return _unavailable(exc.name, exc.user_message, exc.retry_after_s)

    @app.exception_handler(CodeRunnerUnavailable)
    async def code_runner_handler(request: Request, exc: CodeRunnerUnavailable):
        logger.error("code_runner_unavailable", path=request.url.path, error=str(exc))
        return _unavailable("code_runner", exc.user_message)

    @app.exception_handler(anthropic.APIError)
    async def ai_error_handler(request: Request, exc: anthropic.APIError):
        # Retries are over by now, or the error (a bad key, say) is ours to fix.
        logger.error("ai_unavailable", path=request.url.path, error_type=type(exc).__name__, error=str(exc))
        return _unavailable("ai", ai_circuit.user_message)

    @app.exception_handler(AIBudgetExceeded)
    async def ai_budget_handler(request: Request, exc: AIBudgetExceeded):
        return JSONResponse(status_code=503, content={"error": exc.user_message, "code": "ai_budget_spent"})

    @app.exception_handler(RepoError)
    async def repo_error_handler(request: Request, exc: RepoError):
        headers = {"Retry-After": str(exc.retry_after_s)} if exc.retry_after_s else None
        return JSONResponse(status_code=exc.status, content={"error": exc.message, "code": "repo_unusable"}, headers=headers)

    @app.exception_handler(APIError)
    async def api_error_handler(request: Request, exc: APIError):
        body = {"error": exc.message} | ({"code": exc.code} if exc.code else {})
        response = JSONResponse(status_code=exc.status_code, content=body, headers=exc.headers)
        if exc.clear_session:
            clear_session_cookie(response, request)
        return response

    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
        return JSONResponse(
            status_code=429,
            content={"error": "Too many requests. Please slow down and try again in a minute."},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        # Turn pydantic's nested error list into one readable sentence, keeping
        # the {"error": ...} shape every other failure uses.
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", []) if p != "body")
        message = first.get("msg", "Invalid request")
        return JSONResponse(
            status_code=422,
            content={"error": f"{field}: {message}" if field else message},
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        return JSONResponse(status_code=exc.status_code, content={"error": str(exc.detail)})

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception):
        # Same {"error": ...} shape as every other failure (was a plain-text
        # "Internal Server Error"), with the id that finds this in the logs.
        request_id = getattr(request.state, "request_id", None)
        # Runs in Starlette's outermost error layer, after the request
        # middleware has unbound its log context, so the id is passed here.
        logger.exception("unhandled_error", request_id=request_id, path=request.url.path,
                         error_type=type(exc).__name__)
        return JSONResponse(status_code=500, content={
            "error": "Something went wrong on our end. Please try again.",
            "request_id": request_id,
        })
