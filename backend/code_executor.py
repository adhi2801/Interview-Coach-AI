# backend/code_executor.py
#
# Executes candidate-submitted code using Judge0 (via RapidAPI), a sandboxed
# code execution engine. Piston's public API (emkc.org) stopped granting
# access to portfolio/non-commercial projects as of Feb 2026 — this replaces
# it with Judge0 CE, keeping the exact same public interface (run_code,
# run_test_cases) so no other file needs to change.

import os
import time
import httpx
import base64
from dataclasses import dataclass
from dotenv import load_dotenv

import circuit_breaker

load_dotenv()

JUDGE0_URL = "https://judge0-ce.p.rapidapi.com/submissions"
JUDGE0_API_KEY = os.getenv("JUDGE0_API_KEY")

# Judge0 CE's ids, from https://ce.judge0.com/languages/all on 2026-12-25. The
# editor names these versions (frontend/src/pages/coding/constants.js), and its
# browser Python is 3.14 too, so Run and Submit agree.
LANGUAGE_IDS = {
    "python": 113,      # 3.14.0
    "javascript": 102,  # Node.js 22.08.0
    "java": 91,         # JDK 17.0.6
    "cpp": 105,         # GCC 14.1.0
    "c": 103,           # GCC 14.1.0
    "go": 107,          # 1.23.5
}
COMPILER_OPTIONS = {"cpp": "-std=c++20 -O2"}  # GCC 14 alone would mean C++17


def _submission(code: str, language: str, stdin: str) -> dict:
    return {
        "source_code": base64.b64encode(code.encode()).decode(),
        "language_id": LANGUAGE_IDS[language],
        "stdin": base64.b64encode(stdin.encode()).decode(),
        "cpu_time_limit": EXECUTION_TIMEOUT_SECONDS,
        **({"compiler_options": COMPILER_OPTIONS[language]} if language in COMPILER_OPTIONS else {}),
    }

EXECUTION_TIMEOUT_SECONDS = 10
MAX_RETRIES = 2
# How long to wait for Judge0 to finish, in wall-clock time. Queueing on the
# shared RapidAPI instance adds to the CPU limit, so this is well above it:
# the previous 20 x 0.5s budget reported correct-but-queued solutions as
# timed out — a failed submission and a lost ELO for a right answer.
POLL_BUDGET_SECONDS = 30

# One HTTP request to Judge0. Submissions are queued (wait=false) and polls
# read a status, so both answer at once when the service is healthy.
HTTP_TIMEOUT = httpx.Timeout(10, connect=5)
# When the batch endpoint is down the cases run one by one; no new case
# starts after this long, so a person is never left waiting for minutes.
FALLBACK_BUDGET_SECONDS = 60

# Judge0 status ids: 1 In Queue, 2 Processing, 3 Accepted, 4 Wrong Answer,
# 5 Time Limit Exceeded, 6 Compilation Error, 7-12 runtime errors, 13-14 internal.
PENDING_STATUSES = (1, 2)
TIME_LIMIT_EXCEEDED = 5
INTERNAL_ERROR = 13


def outputs_match(actual: str, expected: str) -> bool:
    """Compares program output the way online judges do: line endings and
    trailing whitespace on each line (and trailing blank lines) are ignored,
    so `print(*xs, end=" ")` or a CRLF from Windows-style output isn't
    failed as a wrong answer."""
    def normalize(text: str) -> list[str]:
        lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
        while lines and not lines[-1]:
            lines.pop()
        return lines
    return normalize(actual) == normalize(expected)


def _poll_delays():
    """Yields sleep intervals (0.5s growing to 2s) until the budget is spent,
    counting the time slow polls take as well as the sleeps."""
    waited, delay, started = 0.0, 0.5, time.monotonic()
    while max(waited, time.monotonic() - started) < POLL_BUDGET_SECONDS:
        yield delay
        waited += delay
        delay = min(delay * 1.5, 2.0)


class CodeRunnerUnavailable(Exception):
    """The sandbox could not run the code. Says nothing about the code, so it
    must never be graded as a wrong answer."""

    user_message = circuit_breaker.code_runner.user_message


def _is_outage(exc: Exception) -> bool:
    """Failures of the service itself, not of one submission: no answer, 5xx,
    or our key refused or out of quota (every other call would fail too)."""
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in (401, 403, 429) or exc.response.status_code >= 500
    return isinstance(exc, httpx.TransportError)


@dataclass
class TestCaseResult:
    passed: bool
    input: str
    expected: str
    actual: str
    stderr: str = ""
    timed_out: bool = False


@dataclass
class ExecutionResult:
    stdout: str
    stderr: str
    exit_code: int
    timed_out: bool = False


class CodeExecutor:
    def __init__(self):
        self.client = httpx.Client(timeout=HTTP_TIMEOUT)
        self.headers = {
            "content-type": "application/json",
            "X-RapidAPI-Key": JUDGE0_API_KEY,
            "X-RapidAPI-Host": "judge0-ce.p.rapidapi.com",
        }

    def _request(self, method: str, path: str, **kwargs):
        """One Judge0 call through the circuit breaker; returns its JSON."""
        with circuit_breaker.code_runner.guard(_is_outage):
            res = self.client.request(method, f"{JUDGE0_URL}{path}", headers=self.headers, **kwargs)
            res.raise_for_status()
        return res.json()

    def _decode(self, data: dict, field: str) -> str:
        val = data.get(field)
        return base64.b64decode(val).decode(errors="replace") if val else ""

    def _explain(self, data: dict) -> tuple[str, bool]:
        """(stderr to show the candidate, timed_out). Falls back to Judge0's
        status description, so a time-limit or runtime failure never shows
        up as a bare fail with no reason."""
        stderr = self._decode(data, "stderr") or self._decode(data, "compile_output")
        status = data.get("status") or {}
        if status.get("id") == INTERNAL_ERROR:
            raise CodeRunnerUnavailable("Judge0 internal error")
        timed_out = status.get("id") == TIME_LIMIT_EXCEEDED
        if not stderr and status.get("id") not in (3, 4, None):
            stderr = status.get("description") or "Execution failed"
        return stderr, timed_out

    def run_code(self, code: str, language: str, stdin: str = "") -> ExecutionResult:
        """
        Runs code once against a single stdin input. Used for the 'Run' button —
        candidate self-checking against a sample case, no grading, nothing persisted.
        Retries once on a transient failure, then raises CodeRunnerUnavailable
        (or CircuitOpen, if the sandbox has been failing for everyone).
        """
        if language not in LANGUAGE_IDS:
            raise ValueError(f"Unsupported language: {language}. Supported: {list(LANGUAGE_IDS.keys())}")

        payload = _submission(code, language, stdin)

        for attempt in range(MAX_RETRIES):
            try:
                token = self._request("POST", "?base64_encoded=true&wait=false", json=payload)["token"]

                for delay in _poll_delays():
                    time.sleep(delay)
                    data = self._request(
                        "GET", f"/{token}?base64_encoded=true&fields=stdout,stderr,status,compile_output")
                    status_id = data.get("status", {}).get("id")
                    if status_id not in PENDING_STATUSES:
                        break
                else:
                    return ExecutionResult(stdout="", stderr="Execution timed out.", exit_code=-1, timed_out=True)

                stdout = self._decode(data, "stdout")
                stderr, timed_out = self._explain(data)
                status_desc = data.get("status", {}).get("description", "")
                exit_code = 0 if status_desc == "Accepted" else -1

                return ExecutionResult(stdout=stdout, stderr=stderr, exit_code=exit_code, timed_out=timed_out)

            except (httpx.HTTPError, KeyError, ValueError) as e:  # ValueError: a reply that is not JSON
                # A timeout has already kept the person waiting; don't double it.
                if isinstance(e, httpx.TimeoutException) or attempt == MAX_RETRIES - 1:
                    raise CodeRunnerUnavailable(f"{type(e).__name__}: {e}") from e
                time.sleep(1.0)

    def run_test_cases(self, code: str, language: str, test_cases: list) -> list[TestCaseResult]:
        """
        test_cases: list of {"input": str, "expected_output": str}

        Uses Judge0's real batch endpoint — ONE submission call and ONE polling
        loop for ALL test cases, instead of the previous N separate full
        create+poll cycles (N real paid API calls for N test cases). Falls back
        to the original one-at-a-time approach if the batch call itself fails
        outright, so a single problem never fails entirely just because the
        batch endpoint had a bad moment — still correct, just slower that once.
        If the sandbox cannot run the code at all, raises CodeRunnerUnavailable
        or CircuitOpen: a case that never ran is not a failed case.
        """
        if language not in LANGUAGE_IDS:
            raise ValueError(f"Unsupported language: {language}. Supported: {list(LANGUAGE_IDS.keys())}")
        if not test_cases:
            return []

        try:
            submissions = [_submission(code, language, case["input"]) for case in test_cases]

            created = self._request("POST", "/batch?base64_encoded=true", json={"submissions": submissions})
            tokens = [item["token"] for item in created]
            tokens_param = ",".join(tokens)

            data_by_token = {}
            for delay in _poll_delays():
                time.sleep(delay)
                batch_data = self._request(
                    "GET", f"/batch?tokens={tokens_param}&base64_encoded=true&fields=token,stdout,stderr,status,compile_output",
                ).get("submissions", [])
                data_by_token = {item["token"]: item for item in batch_data}

                still_running = any(
                    data_by_token.get(t, {}).get("status", {}).get("id") in PENDING_STATUSES
                    for t in tokens
                )
                if not still_running:
                    break
            else:
                # Timed out waiting for the batch — every case in this batch
                # is honestly reported as timed out, not silently marked failed
                # with no explanation.
                return [
                    TestCaseResult(
                        passed=False, input=case["input"],
                        expected=(case.get("expected_output") or "").strip(),
                        actual="", stderr="Execution timed out.", timed_out=True,
                    )
                    for case in test_cases
                ]

            results = []
            for case, token in zip(test_cases, tokens, strict=False):
                item = data_by_token.get(token, {})
                stdout = self._decode(item, "stdout")
                stderr, timed_out = self._explain(item)
                status_desc = item.get("status", {}).get("description", "")
                exit_code = 0 if status_desc == "Accepted" else -1

                actual = stdout.strip()
                expected = (case.get("expected_output") or "").strip()
                results.append(TestCaseResult(
                    passed=(exit_code == 0 and outputs_match(actual, expected)),
                    input=case["input"], expected=expected, actual=actual,
                    stderr=stderr, timed_out=timed_out,
                ))
            return results

        except httpx.TimeoutException as e:
            raise CodeRunnerUnavailable(f"batch: {type(e).__name__}") from e
        except (httpx.HTTPError, KeyError, ValueError):
            # Batch endpoint itself failed — fall back to the original
            # one-at-a-time approach rather than failing the whole submission.
            # Slower and costs more real calls, but still correct.
            results = []
            deadline = time.monotonic() + FALLBACK_BUDGET_SECONDS
            for case in test_cases:
                if time.monotonic() > deadline:
                    raise CodeRunnerUnavailable("the one-by-one fallback ran out of time") from None
                exec_result = self.run_code(code, language, stdin=case["input"])
                actual = exec_result.stdout.strip()
                expected = (case.get("expected_output") or "").strip()
                results.append(TestCaseResult(
                    passed=(not exec_result.timed_out and exec_result.exit_code == 0 and outputs_match(actual, expected)),
                    input=case["input"], expected=expected, actual=actual,
                    stderr=exec_result.stderr, timed_out=exec_result.timed_out,
                ))
            return results

    def close(self):
        self.client.close()
