# backend/tests/test_input_limits.py
#
# Oversized bodies are refused before they are parsed, and one coaching
# socket (or one account's sockets) can only do so much.

import json

import pytest
from starlette.websockets import WebSocketDisconnect

import circuit_breaker
from api import services
from api.middleware import MAX_BODY_BYTES
from api.routes import coaching
from engines.transcriber import SpeechUnavailable, Transcript
from tests.test_api import client, db_factory, signup, start_session, ticket_for  # noqa: F401  (fixtures)


# ---------- request bodies ----------

def test_an_oversized_body_is_refused(client):  # noqa: F811
    res = client.post("/auth/login", content=b"x" * (MAX_BODY_BYTES + 1), headers={"Content-Type": "application/json"})
    assert res.status_code == 413
    assert res.json() == {"error": "That request is too large."}
    assert res.headers["x-content-type-options"] == "nosniff"


def test_an_oversized_chunked_body_is_cut_off_early(client):  # noqa: F811
    res = client.post("/auth/login", content=(b"x" * 65536 for _ in range(64)), headers={"Content-Type": "application/json"})
    assert res.status_code == 413


def test_a_normal_chunked_body_still_works(client):  # noqa: F811
    body = json.dumps({"email": "ada@example.com", "password": "correct-horse", "name": "Ada"}).encode()
    parts = iter([body[:20], body[20:]])
    res = client.post("/auth/signup", content=parts, headers={"Content-Type": "application/json"})
    assert res.status_code == 200, res.text


def test_the_largest_legitimate_request_fits(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: {"hint": "ok"})
    monkeypatch.setattr(services, "check_and_charge_token_budget", lambda *a, **k: True)
    headers, _ = signup(client)
    body = json.dumps({"problem": "\U0001f600" * 10000, "current_code": "\U0001f600" * 50000, "language": "python"})
    assert len(body) > 700_000  # json.dumps escapes each one to 12 characters
    res = client.post("/coding/hint", content=body, headers={**headers, "Content-Type": "application/json"})
    assert res.status_code == 200, res.text


# ---------- the coaching socket ----------

@pytest.fixture
def connect(client):  # noqa: F811
    headers, user_id = signup(client)
    sid = start_session(client, headers)["session_id"]

    def open_socket():
        return client.websocket_connect(f"/ws/coaching/{sid}?ticket={ticket_for(client, headers, sid)}")
    open_socket.user_id = user_id
    yield open_socket
    assert not coaching._open_sockets  # every slot was given back


def closed_with(ws):
    with pytest.raises(WebSocketDisconnect) as e:
        ws.receive_json()
    return e.value.code


def test_a_flooding_socket_is_closed_for_good(connect, monkeypatch):
    monkeypatch.setattr(coaching, "MAX_MESSAGES", 5)
    with connect() as ws:
        for _ in range(5):
            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}
        ws.send_json({"type": "ping"})
        assert closed_with(ws) == 1008


def test_recordings_are_capped_but_typing_goes_on(connect, monkeypatch):
    monkeypatch.setattr(coaching, "MAX_RECORDINGS", 2)
    heard = []
    monkeypatch.setattr(services.transcriber, "transcribe", lambda audio: heard.append(1) or Transcript("", 0.0))
    with connect() as ws:
        for _ in range(3):
            ws.send_bytes(b"audio")
        assert [ws.receive_json()["text"] for _ in range(2)] == ["", ""]
        assert "Too many recordings" in ws.receive_json()["message"]
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}
    assert len(heard) == 2


def test_the_interview_goes_on_when_speech_is_down_or_silent(connect, monkeypatch):
    def down(audio):
        raise SpeechUnavailable
    with connect() as ws:
        monkeypatch.setattr(services.transcriber, "transcribe", down)
        ws.send_bytes(b"audio")
        assert ws.receive_json() == {"type": "error", "message": circuit_breaker.speech.user_message}
        monkeypatch.setattr(services.transcriber, "transcribe", lambda audio: Transcript("", 2.0))
        ws.send_bytes(b"audio")
        assert ws.receive_json() == {"type": "transcription", "text": ""}
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


@pytest.mark.parametrize("frame, reply", [
    (json.dumps({"type": "text_chunk", "text": "a" * coaching.MAX_TEXT_FRAME_BYTES}), "Message too large"),
    ("not json", "Malformed message"),
    ("[1, 2]", "Malformed message"),
    ('"ping"', "Malformed message"),
    ("[" * 100_000, "Malformed message"),
])
def test_bad_frames_get_an_error_and_the_socket_lives(connect, frame, reply):
    with connect() as ws:
        ws.send_text(frame)
        assert ws.receive_json() == {"type": "error", "message": reply}
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


def test_a_socket_ends_after_its_time_and_may_reconnect(connect, monkeypatch):
    monkeypatch.setattr(coaching, "MAX_SOCKET_SECONDS", 0)
    with connect() as ws:
        ws.send_json({"type": "ping"})
        assert closed_with(ws) == 1013  # not 1008: the app fetches a new ticket and carries on


def test_one_account_cannot_hold_many_sockets(connect, monkeypatch):
    monkeypatch.setattr(coaching, "MAX_SOCKETS_PER_USER", 1)
    with connect() as first:
        with connect() as second:
            assert closed_with(second) == 1013
        first.send_json({"type": "ping"})
        assert first.receive_json() == {"type": "pong"}
    with connect() as again:  # the slot is free once the first one closes
        again.send_json({"type": "ping"})
        assert again.receive_json() == {"type": "pong"}


def test_the_message_window_slides(monkeypatch):
    now = [0.0]
    monkeypatch.setattr(coaching.time, "monotonic", lambda: now[0])
    window = coaching._Window(2, 10)
    assert [window.allow() for _ in range(3)] == [True, True, False]
    now[0] = 10.0
    assert window.allow() is True
