"""The two models that no longer need a big server: matching questions (on ONNX
Runtime) and speech-to-text (on Cloudflare)."""

import base64
import json

import httpx
import numpy as np
import pytest

from engines import transcriber
from engines.transcriber import SpeechUnavailable, Transcriber, Transcript
from rag import embedder

HEARD = {"success": True, "result": {"text": " Um, a hash map. ", "transcription_info": {"duration": 4.5}}}


@pytest.fixture
def cloudflare(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acc")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "secret-token")
    monkeypatch.setattr(transcriber.importlib.util, "find_spec", lambda name: None)

    def make(answer):
        t, asked = Transcriber(), []
        t.http = httpx.Client(transport=httpx.MockTransport(lambda r: asked.append(r) or answer(r)))
        return t, asked
    return make


def test_speech_goes_to_cloudflare_whole_and_keeps_the_ums(cloudflare):
    t, asked = cloudflare(lambda r: httpx.Response(200, json=HEARD))
    assert t.transcribe(b"webm") == Transcript("Um, a hash map.", 4.5)
    sent = json.loads(asked[0].content)
    assert base64.b64decode(sent["audio"]) == b"webm" and "uh" in sent["initial_prompt"]
    assert asked[0].headers["authorization"] == "Bearer secret-token"


@pytest.mark.parametrize("answer", [
    lambda r: httpx.Response(429, json={"errors": [{"code": 4006}]}),
    lambda r: httpx.Response(200, text="<html>"),
    lambda r: httpx.Response(200, json={"success": False, "result": None}),
], ids=["allowance used up", "not json", "no result"])
def test_when_cloudflare_cannot_listen(cloudflare, monkeypatch, answer):
    t, asked = cloudflare(answer)
    with pytest.raises(SpeechUnavailable):
        t.transcribe(b"webm")
    # With a Whisper installed here, that one does it.
    monkeypatch.setattr(transcriber.importlib.util, "find_spec", lambda name: object())
    monkeypatch.setattr(t, "_here", lambda audio: Transcript("local", 1.0))
    assert t.transcribe(b"webm").text == "local"


@pytest.mark.skipif(not (embedder.HOME / "model.onnx").exists(), reason="run `python -m rag.embedder` first")
def test_similar_questions_are_near_each_other():
    e = embedder.Embedder()
    rows = e.encode(["How would you design a rate limiter?", "Design a service that limits requests per user.", "Tell me about a conflict with a teammate."] + ["word " * 2000] * 20)
    assert rows.shape == (23, 384) and rows.dtype == np.float32
    assert np.allclose(np.linalg.norm(rows, axis=1), 1, atol=1e-5)
    assert rows[0] @ rows[1] > 0.4 > 0.1 > rows[0] @ rows[2]
    assert np.allclose(e.encode(["How would you design a rate limiter?"])[0], rows[0], atol=1e-5)  # its neighbours in a batch don't matter
    assert e.encode([]).shape == (0, 384)


def test_a_changed_download_is_refused(monkeypatch, tmp_path):
    import io
    monkeypatch.setattr(embedder, "HOME", tmp_path)
    monkeypatch.setattr(embedder.urllib.request, "urlopen", lambda url, timeout: io.BytesIO(b"something else"))
    with pytest.raises(RuntimeError, match="not the file we checked"):
        embedder.fetch()
    assert not list(tmp_path.iterdir())
