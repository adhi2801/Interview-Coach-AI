# backend/engines/transcriber.py
#
# Speech-to-text for the live coaching socket. Whisper large-v3-turbo on
# Cloudflare Workers AI does it (47 of the day's 10,000 free neurons for a
# minute of speech). Without Cloudflare's keys, or when it fails, a smaller
# Whisper runs here if requirements-speech.txt is installed; that one needs ~0.5 GB.
#
# Local runs are bounded: WHISPER_WORKERS model workers, and a semaphore of
# the same size, so a burst of recordings waits briefly instead of
# oversubscribing the CPU and running a small instance out of memory.

import base64
import importlib.util
import io
import os
import threading
from dataclasses import dataclass

import httpx
import structlog

import circuit_breaker

logger = structlog.get_logger()

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
WHISPER_WORKERS = max(1, int(os.getenv("WHISPER_WORKERS", "2")))
WHISPER_CPU_THREADS = max(1, int(os.getenv("WHISPER_CPU_THREADS", "2")))
CLOUDFLARE_URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/openai/whisper-large-v3-turbo"

# Whisper tends to "clean up" disfluencies, silently dropping the very
# ums and uhs the coach exists to catch. A disfluent prompt nudges it to
# transcribe speech as spoken (a documented Whisper prompting technique).
DISFLUENT_PROMPT = "Umm, so, like, let me think... uh, okay. I mean, you know, it's, hmm, basically this."


@dataclass
class Transcript:
    text: str
    audio_seconds: float


class SpeechUnavailable(Exception):
    """Nothing could listen to it. Says nothing about the recording."""

    user_message = circuit_breaker.speech.user_message


class Transcriber:
    def __init__(self):
        self.http = httpx.Client(timeout=30)
        self._model = None
        self._load_lock = threading.Lock()
        self._slots = threading.BoundedSemaphore(WHISPER_WORKERS)

    def _get_model(self):
        # Loaded lazily, once: most requests never touch audio, and the
        # model download/initialisation shouldn't delay app startup.
        if self._model is None:
            with self._load_lock:
                if self._model is None:
                    from faster_whisper import WhisperModel
                    logger.info("whisper_model_loading", model=WHISPER_MODEL, workers=WHISPER_WORKERS)
                    self._model = WhisperModel(
                        WHISPER_MODEL, device="cpu", compute_type="int8",
                        cpu_threads=WHISPER_CPU_THREADS, num_workers=WHISPER_WORKERS,
                    )
                    logger.info("whisper_model_ready")
        return self._model

    def warm_up(self) -> None:
        self._get_model()

    def transcribe(self, audio_bytes: bytes) -> Transcript:
        """Blocking: call via run_in_threadpool, never on the event loop."""
        account, token = (os.getenv(k, "").strip() for k in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"))
        if account and token:
            try:
                return self._on_cloudflare(audio_bytes, account, token)
            except (httpx.HTTPError, circuit_breaker.CircuitOpen, KeyError, TypeError, ValueError) as e:
                logger.warning("cloudflare_speech_failed", error_type=type(e).__name__, status=getattr(getattr(e, "response", None), "status_code", None))
        if importlib.util.find_spec("faster_whisper") is None:
            raise SpeechUnavailable
        return self._here(audio_bytes)

    def _on_cloudflare(self, audio_bytes: bytes, account: str, token: str) -> Transcript:
        with circuit_breaker.speech.guard(lambda e: isinstance(e, httpx.HTTPError)):
            answer = self.http.post(CLOUDFLARE_URL.format(account=account), headers={"Authorization": f"Bearer {token}"}, json={
                "audio": base64.b64encode(audio_bytes).decode(), "language": "en", "vad_filter": True,
                "condition_on_previous_text": False, "initial_prompt": DISFLUENT_PROMPT})
            answer.raise_for_status()
        heard = answer.json()["result"]
        return Transcript(text=heard["text"].strip(), audio_seconds=float((heard.get("transcription_info") or {}).get("duration") or 0.0))

    def _here(self, audio_bytes: bytes) -> Transcript:
        with self._slots:
            segments, info = self._get_model().transcribe(
                io.BytesIO(audio_bytes),
                language="en",
                beam_size=1,
                vad_filter=True,
                condition_on_previous_text=False,
                initial_prompt=DISFLUENT_PROMPT,
            )
            # segments is a generator: decoding happens while iterating, so
            # this must stay inside the semaphore.
            text = "".join(segment.text for segment in segments).strip()
        return Transcript(text=text, audio_seconds=float(info.duration or 0.0))
