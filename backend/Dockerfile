# backend/Dockerfile

FROM python:3.12-slim

# Speech goes to Cloudflare. For a local Whisper instead, install
# requirements-speech.txt here; its PyAV wheel brings its own ffmpeg.

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Run as an unprivileged user. Its home directory holds the Hugging Face
# cache of the local Whisper, when that is installed.
RUN useradd --create-home --uid 10001 app
COPY --chown=app:app . .
# Compiled here, as the user below may not write in this folder: a start would
# otherwise compile it all again, every time.
RUN python -m compileall -q .
USER app

# The sandbox that runs candidates' Python (sandbox/) and the embedder.
RUN python -m sandbox.fetch && python -m rag.embedder

# start.py updates the database when needed, then runs the server on $PORT.
EXPOSE 8000
CMD ["python", "start.py"]
