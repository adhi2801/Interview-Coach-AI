# backend/log_redaction.py
# Keeps personal data and credentials out of the logs. Call sites should not
# log them in the first place; this is the net under them, for exception text
# that quotes its input, access-log lines with a ticket in the URL, and the
# next careless logger.info(...).
#
# Two rules: a field whose NAME says it is private loses its value, and any
# other text has credential- and email-shaped parts masked.

import logging
import re
from datetime import datetime

REDACTED = "[redacted]"

_PRIVATE_FIELDS = {
    "email", "password", "new_password", "current_password", "hashed_password",
    "token", "access_token", "reset_token", "ticket", "authorization", "cookie",
    "secret", "api_key", "answer", "answer_text", "transcript", "code", "current_code", "source_code",
}

# This one event exists to print a localhost reset link when no mail server is
# set up (api/routes/auth.py only emits it for localhost links).
_LOCAL_DEV_LINK_EVENT = "password_reset_link_for_local_dev"
_LOCAL_LINK = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?/")

_PATTERNS = [
    (re.compile(r"\beyJ[\w-]+\.[\w-]+\.[\w-]+"), REDACTED),                         # JWTs
    (re.compile(r"\bsk-[A-Za-z0-9_-]{8,}"), REDACTED),                               # Anthropic-style keys
    (re.compile(r"\bgsk_[A-Za-z0-9]{8,}"), REDACTED),                                 # Groq keys
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}"), rf"\1 {REDACTED}"),
    (re.compile(r"(?i)\b(ticket|token|api_key|apikey|password|secret)=[^\s&#\"']+"), rf"\1={REDACTED}"),
    (re.compile(r"(?i)\b([a-z][a-z0-9+.-]*://[^\s:/@]*):[^\s@/]+@"), rf"\1:{REDACTED}@"),  # DB / Redis URLs
    (re.compile(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+"), "[email]"),
]


def redact_text(text: str) -> str:
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def redact(value, field: str = ""):
    if value is None or isinstance(value, (bool, int, float, datetime)):
        return value  # e.g. code=404 is a status, not somebody's program
    if field.lower() in _PRIVATE_FIELDS:
        return REDACTED
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, dict):
        return {k: redact(v, str(k)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v) for v in value]
    return redact_text(str(value))  # an exception or object the renderer would repr()


def redact_processor(logger, method_name, event_dict):
    """structlog processor; goes right before the renderer."""
    clean = redact(event_dict)
    link = event_dict.get("link")
    if event_dict.get("event") == _LOCAL_DEV_LINK_EVENT and isinstance(link, str) and _LOCAL_LINK.match(link):
        clean["link"] = link
    return clean


class RedactingFilter(logging.Filter):
    """The same masking for standard-library loggers (uvicorn, httpx, ...)."""

    def filter(self, record: logging.LogRecord) -> bool:
        # Arguments are masked one by one, not merged into the message:
        # uvicorn's access formatter unpacks record.args itself.
        if isinstance(record.args, dict):
            record.args = {k: redact(v, str(k)) for k, v in record.args.items()}
        elif record.args:
            record.args = tuple(redact(a) for a in record.args)
        record.msg = redact_text(str(record.msg))
        if record.exc_info and not record.exc_text:
            record.exc_text = logging.Formatter().formatException(record.exc_info)
        if record.exc_text:
            record.exc_text = redact_text(record.exc_text)
        return True


def install_stdlib_redaction() -> None:
    """Filters on handlers catch records from every child logger; the uvicorn
    loggers have their own handlers, set up before this app is imported."""
    for name in ("", "uvicorn", "uvicorn.error", "uvicorn.access"):
        target = logging.getLogger(name)
        for owner in (target, *target.handlers):
            if not any(isinstance(f, RedactingFilter) for f in owner.filters):
                owner.addFilter(RedactingFilter())


def scrub_sentry_event(event, hint):
    """Sentry's before_send: the same masking for error reports."""
    return redact(event)
