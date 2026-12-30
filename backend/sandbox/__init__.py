"""
Runs a candidate's Python or JavaScript on our own server, for free.

The language itself is compiled to WebAssembly (CPython by a CPython core
developer, QuickJS by its maintainers) and runs inside wasmtime. A program in
there has no network, no processes and no threads, and sees two read-only
folders: the standard library and its own file. Memory, output and time are
capped. On top of that every submission is run by a process of its own, with
none of our environment variables, which is killed when time is up.

  fetch.py   downloads the pinned files and prepares them (Docker build, CI)
  worker.py  the process that runs one submission
"""

import json
import os
import queue
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path

HOME = Path(os.getenv("SANDBOX_DIR") or Path(__file__).resolve().parent / "files")
LANGUAGES = ("python", "javascript")
CASE_S = 10  # for one input, as on the judge
TOTAL_S = 40  # for a whole submission
AT_ONCE = max(1, int(os.getenv("SANDBOX_WORKERS", "2")))
WAIT_S = 45  # for a free place
START_S = 15  # for the process to load, on a busy server

_places = threading.BoundedSemaphore(AT_ONCE)


class SandboxUnavailable(Exception):
    """It could not run the program. Says nothing about the program."""


@dataclass
class Ran:
    stdout: str
    stderr: str
    ok: bool
    timed_out: bool = False


def ready(language: str) -> bool:
    return language in LANGUAGES and (HOME / f"{language}.cwasm").exists()


def _start(code: str, language: str, inputs: list[str]) -> tuple[subprocess.Popen, queue.Queue]:
    # Only what a process needs to start: no keys, no database address.
    env = {k: os.environ[k] for k in ("SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LD_LIBRARY_PATH") if k in os.environ}
    # -I: nothing is imported from the current folder or the user's site.
    process = subprocess.Popen([sys.executable, "-I", str(Path(__file__).with_name("worker.py")), str(HOME)],  # noqa: S603 - our own worker
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, text=True, encoding="utf-8")
    said: queue.Queue = queue.Queue()

    def listen():
        for line in process.stdout:
            said.put(json.loads(line))
        said.put(None)  # it ended

    def tell():
        try:
            process.stdin.write(json.dumps({"code": code, "language": language, "inputs": inputs, "limit": CASE_S}))
            process.stdin.close()
        except OSError:
            pass  # it died; listen() says so

    threading.Thread(target=listen, daemon=True).start()
    threading.Thread(target=tell, daemon=True).start()
    return process, said


def run(code: str, language: str, inputs: list[str]) -> list[Ran]:
    """One result for each input, in order. After a time-out the rest still
    run, until the submission has had TOTAL_S."""
    if not ready(language):
        raise SandboxUnavailable(f"no sandbox for {language}")
    if not _places.acquire(timeout=WAIT_S):
        raise SandboxUnavailable("busy")
    try:
        return _run(code, language, inputs)
    finally:
        _places.release()


def _run(code, language, inputs):
    results: list[Ran] = []
    until = time.monotonic() + TOTAL_S
    while len(results) < len(inputs) and time.monotonic() < until:
        process, said = _start(code, language, inputs[len(results):])
        try:
            try:
                started = said.get(timeout=START_S)
            except queue.Empty:
                started = None
            if started != "ready":
                raise SandboxUnavailable("the worker did not start")
            while len(results) < len(inputs):
                left = min(CASE_S + 2, until - time.monotonic())  # the worker's own limit comes first
                one = said.get(timeout=max(left, 0.01))
                if one is None:
                    # Nothing a program does should end the worker. If one
                    # ever does, it is that program's failure, not everyone's.
                    results.append(Ran("", "The program crashed.", ok=False))
                    break
                results.append(Ran(**one))
        except queue.Empty:
            # Asleep, or still busy at the limit: only the kill below ends it.
            results.append(Ran("", "Time limit exceeded", ok=False, timed_out=True))
        finally:
            process.kill()
            process.wait()
    while len(results) < len(inputs):
        results.append(Ran("", "Not run, because the inputs before it took too long.", ok=False, timed_out=True))
    return results
