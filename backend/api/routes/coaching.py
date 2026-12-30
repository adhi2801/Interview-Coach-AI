# backend/api/routes/coaching.py
# Real-time confidence coaching over a WebSocket. The browser sends each
# typed snapshot or recorded clip as it happens, and gets back live pace,
# filler and confidence feedback without a new HTTP request each time.

import json
import time
from collections import Counter, deque

import structlog
from fastapi import APIRouter, Depends, Request, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from api import services
from api.deps import account_key, limiter, require_user_id
from api.errors import APIError
from auth import create_ws_ticket, decode_ws_ticket
from database import db_session
from engines.confidence_coach import CoachingFeedback, ConfidenceCoach
from engines.transcriber import SpeechUnavailable
from models import InterviewSession

logger = structlog.get_logger()
router = APIRouter(tags=["coaching"])


MAX_AUDIO_CHUNK_BYTES = 5 * 1024 * 1024   # ~5 minutes of opus audio
MAX_TEXT_CHUNK_CHARS = 20000              # same cap as a submitted answer
MAX_TEXT_FRAME_BYTES = 256 * 1024         # that many characters, fully \u-escaped, with room to spare

# Far above what the app sends (one snapshot per typing pause, one recording
# per answer, a ping every 20 s), low enough that a script cannot keep
# Whisper or the database busy.
MAX_MESSAGES, MESSAGE_WINDOW_S = 60, 10
MAX_RECORDINGS, RECORDING_WINDOW_S = 12, 300
MAX_SOCKET_SECONDS = 2 * 60 * 60          # the app then reconnects with a fresh ticket
MAX_SOCKETS_PER_USER = 4                  # per process; a few tabs, plus one still timing out

CLOSE_REFUSED = 1008                      # the app does not retry this one
CLOSE_TRY_LATER = 1013                    # the app retries these with backoff

_open_sockets: Counter[int] = Counter()   # only touched on the event loop


class _Window:
    """At most `limit` events in any `seconds`-long stretch."""

    def __init__(self, limit: int, seconds: float):
        self.limit, self.seconds, self.times = limit, seconds, deque()

    def allow(self) -> bool:
        now = time.monotonic()
        while self.times and now - self.times[0] >= self.seconds:
            self.times.popleft()
        if len(self.times) >= self.limit:
            return False
        self.times.append(now)
        return True


def _owns_session(session_id: int, user_id: int) -> bool:
    with db_session() as db:
        return db.query(InterviewSession.id).filter(
            InterviewSession.id == session_id,
            InterviewSession.user_id == user_id
        ).first() is not None


def _payload(feedback: CoachingFeedback) -> dict:
    return {
        "confidence_score": feedback.confidence_score,
        "words_per_minute": feedback.words_per_minute,
        "pace_source": feedback.pace_source,
        "fillers_found": feedback.fillers_found,
        "filler_count": feedback.filler_count,
        "word_count": feedback.word_count,
        "suggestion": feedback.suggestion,
    }


@router.post("/ws/coaching/{session_id}/ticket")
@limiter.limit("30/minute")
@limiter.limit("120/hour", key_func=account_key)
def issue_coaching_ticket(session_id: int, request: Request, user_id: int = Depends(require_user_id)):
    """One-minute ticket to open the coaching socket for this session."""
    if not _owns_session(session_id, user_id):
        raise APIError(404, "Session not found")
    return {"ticket": create_ws_ticket(user_id, session_id)}


@router.websocket("/ws/coaching/{session_id}")
async def coaching_websocket(websocket: WebSocket, session_id: int, ticket: str = None):
    user_id = decode_ws_ticket(ticket, session_id) if ticket else None
    # Ownership is re-checked even with a valid ticket: the session may have
    # been deleted in the minute since it was issued.
    if not user_id or not await run_in_threadpool(_owns_session, session_id, user_id):
        await websocket.close(code=CLOSE_REFUSED)
        return
    if _open_sockets[user_id] >= MAX_SOCKETS_PER_USER:
        logger.warning("websocket_too_many", user_id=user_id)
        await websocket.accept()  # a close before accept reaches the browser as a bare 1006
        await websocket.close(code=CLOSE_TRY_LATER)
        return
    _open_sockets[user_id] += 1
    try:
        await _coach(websocket, session_id, user_id)
    finally:
        _open_sockets[user_id] -= 1
        if _open_sockets[user_id] <= 0:
            del _open_sockets[user_id]


async def _coach(websocket: WebSocket, session_id: int, user_id: int) -> None:
    # Every blocking call below (DB, Whisper, replay writes) goes through
    # run_in_threadpool. This handler runs ON the event loop — a
    # transcription run inline would freeze every other user's requests.
    await websocket.accept()
    coach = ConfidenceCoach()
    # Typed snapshots arrive on every typing pause and each carries the whole
    # answer, so only moments that changed the advice are kept in the replay
    # (an intervention, or a new suggestion) — not one copy per pause.
    last_logged_suggestion = None
    logger.info("websocket_connected", session_id=session_id, user_id=user_id)

    async def log_moment(source: str, text: str, payload: dict):
        # Persist to the replay, so coaching_moments shows what was said live.
        await run_in_threadpool(services.replay_system.log_event, session_id, "coaching_feedback", {
            "source": source, "text": text, **payload,
        })

    messages = _Window(MAX_MESSAGES, MESSAGE_WINDOW_S)
    recordings = _Window(MAX_RECORDINGS, RECORDING_WINDOW_S)
    deadline = time.monotonic() + MAX_SOCKET_SECONDS

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                raise WebSocketDisconnect(message.get("code", 1000))

            # The app pings every 20 s, so checking per message is enough.
            if time.monotonic() >= deadline:
                await websocket.close(code=CLOSE_TRY_LATER)
                return
            if not messages.allow():
                logger.warning("websocket_flood", session_id=session_id, user_id=user_id)
                await websocket.close(code=CLOSE_REFUSED)
                return

            # Audio path: one complete recording (webm/ogg) per message.
            if message.get("bytes"):
                audio_bytes = message["bytes"]
                if len(audio_bytes) > MAX_AUDIO_CHUNK_BYTES:
                    await websocket.send_json({"type": "error", "message": "Audio chunk too large"})
                    continue
                if not recordings.allow():
                    await websocket.send_json({"type": "error", "message": "Too many recordings. Wait a few minutes."})
                    continue

                try:
                    transcript = await run_in_threadpool(services.transcriber.transcribe, audio_bytes)
                except SpeechUnavailable as e:
                    await websocket.send_json({"type": "error", "message": e.user_message})
                    continue
                if transcript.text:
                    payload = _payload(coach.analyze_spoken(transcript.text, transcript.audio_seconds))
                    await websocket.send_json({"type": "transcription", "text": transcript.text, **payload})
                    await log_moment("audio", transcript.text, payload)
                else:
                    await websocket.send_json({"type": "transcription", "text": ""})  # silence: say so

            # Text path: the whole typed answer so far.
            elif message.get("text"):
                if len(message["text"].encode("utf-8", "replace")) > MAX_TEXT_FRAME_BYTES:
                    await websocket.send_json({"type": "error", "message": "Message too large"})
                    continue
                try:
                    data = json.loads(message["text"])
                except (json.JSONDecodeError, RecursionError):
                    data = None
                if not isinstance(data, dict):  # valid JSON, but not a message
                    await websocket.send_json({"type": "error", "message": "Malformed message"})
                    continue
                msg_type = data.get("type")

                if msg_type == "text_chunk":
                    snapshot = str(data.get("text", ""))[:MAX_TEXT_CHUNK_CHARS]
                    if snapshot.strip():
                        feedback = coach.analyze_typed(snapshot)
                        intervention = None
                        if data.get("pause_detected") and feedback.confidence_score < 5:
                            intervention = "Take a breath. Start with: 'The approach I'd take is...'"
                        payload = {**_payload(feedback), "intervention": intervention}
                        await websocket.send_json({"type": "coaching_update", **payload})
                        if intervention or feedback.suggestion != last_logged_suggestion:
                            last_logged_suggestion = feedback.suggestion
                            await log_moment("text", snapshot, payload)

                elif msg_type == "reset":
                    # The frontend sends this when the next question starts.
                    coach.reset()
                    last_logged_suggestion = None
                    await websocket.send_json({"type": "reset_ack"})

                elif msg_type == "ping":
                    await websocket.send_json({"type": "pong"})

    except WebSocketDisconnect:
        logger.info("websocket_disconnected", session_id=session_id, user_id=user_id)
    except Exception as e:
        logger.error("websocket_error", session_id=session_id, user_id=user_id, error=str(e))
        try:
            # Generic message only — raw exception text can leak internals.
            await websocket.send_json({"type": "error", "message": "Coaching connection error"})
            await websocket.close(code=1011)
        except Exception:  # noqa: S110 (the socket is already gone)
            pass
