# backend/tests/test_log_redaction.py
#
# Nothing private reaches the logs or an error report, by field name or
# buried in text, and what makes a log useful is left alone.

import json
import logging

import pytest
import structlog

import main  # noqa: F401  (configures logging)
from log_redaction import RedactingFilter, redact, redact_processor, scrub_sentry_event

JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJl"


@pytest.mark.parametrize("field", ["email", "password", "answer", "code", "token", "ticket", "Authorization"])
def test_private_fields_lose_their_value(field):
    assert redact({field: "something private"}) == {field: "[redacted]"}
    assert redact({"outer": [{field: "something private"}]}) == {"outer": [{field: "[redacted]"}]}


@pytest.mark.parametrize("text, secret", [
    ("no user ada.lovelace+x@example.co.uk found", "ada.lovelace"),
    (f"bad token {JWT}", JWT),
    ("Authorization: Bearer abcdef1234567890", "abcdef1234567890"),
    ("key sk-ant-api03-abcDEF_123-xyz rejected", "abcDEF"),
    (f"GET /ws/coaching/4?ticket={JWT}&x=1", "eyJ"),
    ("/reset-password#token=opaque-value", "opaque-value"),
    ("cannot reach postgresql://ic:hunter2@db:5432/ic", "hunter2"),
    ("cannot reach redis://:hunter2@cache:6379", "hunter2"),
])
def test_secrets_inside_text_are_masked(text, secret):
    assert secret not in redact(text)
    assert secret not in redact(ValueError(text))


def test_useful_fields_survive():
    event = {"event": "request_completed", "path": "/session/start", "status": 200, "code": 404,
             "duration_ms": 12.5, "user_id": 7, "request_id": "ab12", "ok": True, "note": None}
    assert redact(event) == event


def test_structlog_is_wired_to_redact_and_to_print_tracebacks():
    processors = structlog.get_config()["processors"]
    assert processors[-2] is redact_processor  # nothing runs after it but the renderer
    try:
        raise ValueError("cannot mail ada@example.com")
    except ValueError:
        event = {"event": "unhandled_error", "exc_info": True}
        for p in processors[1:]:
            event = p(None, "error", event)
    line = json.loads(event)
    assert "Traceback" in line["exception"] and "[email]" in line["exception"]
    assert "ada@" not in event


def test_the_local_reset_link_is_the_only_exception():
    def run(event, link):
        return redact_processor(None, "warning", {"event": event, "link": link})["link"]
    local = "http://localhost:3000/reset-password#token=abc"
    assert run("password_reset_link_for_local_dev", local) == local
    assert "abc" not in run("password_reset_link_for_local_dev", "https://app.example.com/reset-password#token=abc")
    assert "abc" not in run("anything_else", local)


def test_access_log_lines_hide_the_socket_ticket():
    """uvicorn's access formatter unpacks record.args, so they must stay a 5-tuple."""
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                               ("1.2.3.4:5", "GET", f"/ws/coaching/4?ticket={JWT}", "1.1", 200), None)
    assert RedactingFilter().filter(record) is True
    assert record.args[4] == 200 and len(record.args) == 5
    assert "eyJ" not in record.getMessage() and "/ws/coaching/4" in record.getMessage()


def test_every_stdlib_logger_that_prints_is_filtered():
    for name in ("", "uvicorn", "uvicorn.error", "uvicorn.access"):
        target = logging.getLogger(name)
        for owner in (target, *(h for h in target.handlers if type(h) is logging.StreamHandler)):
            assert any(isinstance(f, RedactingFilter) for f in owner.filters), (name, owner)


def test_error_reports_are_scrubbed():
    event = {"exception": {"values": [{"type": "ValueError", "value": "no user ada@example.com"}]},
             "request": {"headers": {"Cookie": "ic_session=abc"}, "url": "https://x/y?token=abc"}}
    out = json.dumps(scrub_sentry_event(event, {}))
    assert "ada@" not in out and "abc" not in out and "ValueError" in out


def test_database_errors_do_not_quote_their_values():
    from database import engine
    assert engine.hide_parameters is True
