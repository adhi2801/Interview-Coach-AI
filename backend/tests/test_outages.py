# backend/tests/test_outages.py
# Switches off each thing the app depends on (the AI provider, Redis, the code
# runner) and checks that people get a plain message or the fallback, quickly,
# and that the app stops calling and later recovers by itself.

import socket
import threading
import time
from types import SimpleNamespace

import anthropic
import httpx
import pytest

import ai_budget
import circuit_breaker
import code_executor
import llm.retry
from ai_budget import BudgetedClient, SpendLedger
from api import services
from circuit_breaker import CircuitBreaker, CircuitOpen
from engines import company_dna, peer_comparison
from login_throttle import LoginThrottle
from models import CodingSubmission, InterviewSession
from redis_client import GuardedRedis

from tests.test_api import (  # noqa: F401  (fixtures)
    answer_payload, client, db_factory, fake_run, problem, signup, start_session, user_elo,
)
from tests.test_code_executor import batch_judge, done
from tests.test_llm import MESSAGES, FakeMessages, _REQUEST, overloaded, reply

START = {"user_name": "Ada", "company": "google", "role": "Software Engineer"}


class Clock:
    now = 1000.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock(monkeypatch):
    c = Clock()
    for breaker in circuit_breaker.ALL:
        monkeypatch.setattr(breaker, "clock", c)
    return c


# ---------- the breaker ----------

def fail(breaker, exc=ConnectionError):
    with pytest.raises(exc), breaker.guard(lambda e: isinstance(e, ConnectionError)):
        raise exc("x")


def succeed(breaker):
    with breaker.guard(lambda e: True):
        pass


@pytest.fixture
def breaker():
    return CircuitBreaker("t", user_message="m", failure_threshold=3, window_s=60, cooldown_s=30, clock=Clock())


def test_it_opens_after_repeated_failures_then_tests_with_one_call(breaker):
    for _ in range(3):
        assert breaker.state == "closed"
        fail(breaker)
    assert breaker.state == "open"
    with pytest.raises(CircuitOpen) as refused:
        succeed(breaker)
    assert refused.value.retry_after_s == 30

    breaker.clock.now += 31
    breaker.check()  # asking does not use up the test call
    with breaker.guard(lambda e: True):  # the one test call; anyone else is still refused
        with pytest.raises(CircuitOpen):
            succeed(breaker)
    assert breaker.state == "closed"
    succeed(breaker)


def test_a_failed_test_call_starts_the_wait_again(breaker):
    for _ in range(3):
        fail(breaker)
    breaker.clock.now += 31
    fail(breaker)
    assert breaker.state == "open"
    breaker.clock.now += 29
    with pytest.raises(CircuitOpen):
        breaker.check()


def test_only_recent_consecutive_outages_count(breaker):
    fail(breaker), fail(breaker), succeed(breaker), fail(breaker), fail(breaker)
    assert breaker.state == "closed"  # a success in between
    breaker.clock.now += 61
    fail(breaker)
    assert breaker.state == "closed"  # the others are too old
    for _ in range(5):
        fail(breaker, ValueError)  # not the dependency's fault
    assert breaker.state == "closed"


def test_a_test_call_without_a_verdict_leaves_room_for_another(breaker):
    for _ in range(3):
        fail(breaker)
    breaker.clock.now += 31
    fail(breaker, ValueError)
    assert breaker.state == "half_open"
    succeed(breaker)
    assert breaker.state == "closed"


# ---------- the AI provider is off ----------

@pytest.fixture
def ai_off(monkeypatch, clock):
    """Every engine's client fails like a provider outage until `off.up = True`."""
    off = SimpleNamespace(calls=0, up=False)

    class Messages:
        def create(self, **kwargs):
            off.calls += 1
            if off.up:
                return reply('{"hint": "Think about the edge cases."}')
            raise anthropic.APIConnectionError(request=_REQUEST)

    fake = BudgetedClient(SimpleNamespace(messages=Messages()), SpendLedger(None))
    for engine in (services.difficulty_engine, services.scorer, services.coding_engine, services.company_engine,
                   services.gap_engine, services.marker):
        monkeypatch.setattr(engine, "client", fake)
    monkeypatch.setattr(llm.retry, "sleep", lambda s: None)
    monkeypatch.setattr(services.difficulty_engine.vector_store, "search", lambda **kw: [])
    return off


def assert_ai_unavailable(res):
    assert res.status_code == 503, res.text
    assert res.json() == {"error": circuit_breaker.ai.user_message, "code": "ai_unavailable"}
    assert int(res.headers["retry-after"]) >= 1


def test_ai_off_hints_say_so_then_stop_calling_then_recover(client, ai_off, clock):  # noqa: F811
    headers, _ = signup(client)

    def hint():
        return client.post("/coding/hint", headers=headers, json={"problem": "p", "current_code": "c"})
    assert_ai_unavailable(hint())
    assert_ai_unavailable(hint())
    assert ai_off.calls == 5  # three attempts, then two more before the breaker opened
    for _ in range(3):
        assert_ai_unavailable(hint())
    assert ai_off.calls == 5
    assert services._local_budget and set(services._local_budget.values()) == {0}  # nothing charged for no hint

    ai_off.up = True
    clock.now += 31
    assert hint().json() == {"hint": "Think about the edge cases."}
    assert circuit_breaker.ai.state == "closed" and ai_off.calls == 6


def test_ai_off_a_session_does_not_start_half_way(client, db_factory, ai_off, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    monkeypatch.delattr(services.difficulty_engine, "select_question")  # the real one, not the fixture's stub
    assert_ai_unavailable(client.post("/session/start", headers=headers, json=START))
    db = db_factory()
    assert db.query(InterviewSession).count() == 0
    db.close()


def test_ai_off_a_queued_answer_fails_plainly_and_later_ones_are_not_queued(client, db_factory, ai_off, monkeypatch):  # noqa: F811
    headers, user_id = signup(client)
    session = start_session(client, headers)
    monkeypatch.delattr(services.scorer, "score")
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session)).json()["job_id"]
    assert client.get(f"/answer/status/{job_id}", headers=headers).json() == {
        "status": "failed", "error": circuit_breaker.ai.user_message, "retryable": True}

    client.post("/answer/submit", headers=headers, json=answer_payload(session))  # opens the breaker
    allowance = dict(services._local_budget)
    assert_ai_unavailable(client.post("/answer/submit", headers=headers, json=answer_payload(session)))
    assert services._local_budget == allowance  # refused before it was charged
    assert user_elo(db_factory, user_id) == 1200


def test_ai_off_code_is_still_tested_and_rated(client, problem, ai_off, monkeypatch):  # noqa: F811
    headers, _ = signup(client)
    monkeypatch.setattr(services.code_executor, "run_test_cases", fake_run)
    body = client.post("/coding/submit", headers=headers, json={"problem_id": problem, "code": "x"}).json()
    assert body["tests_passed"] == 2 and body["quality_review_unavailable"] is True


def test_ai_off_an_unknown_company_gets_the_generic_profile(ai_off):
    assert services.company_engine.get_profile("Nobody Ltd")["name"] == "Nobody Ltd"


def test_a_provider_that_never_answers_is_not_waited_for_three_times(monkeypatch):
    now = [0.0]
    monkeypatch.setattr("llm.core._Tally.elapsed_s", lambda self: now[0])
    monkeypatch.setattr(llm.retry, "sleep", lambda s: None)

    class Hangs:
        calls = 0

        def create(self, **kwargs):
            self.calls += 1
            now[0] += kwargs["timeout"]
            raise anthropic.APITimeoutError(request=_REQUEST)
    hangs = Hangs()
    with pytest.raises(anthropic.APITimeoutError):
        llm.complete(BudgetedClient(SimpleNamespace(messages=hangs), SpendLedger(None)),
                     feature="t", messages=MESSAGES, max_tokens=10)
    assert hangs.calls == 2 and now[0] == 60


def test_a_request_the_provider_rejects_is_not_an_outage():
    bad = anthropic.BadRequestError("m", response=httpx_response(400), body=None)
    fake = BudgetedClient(SimpleNamespace(messages=FakeMessages(*[bad] * 8)), SpendLedger(None))
    for _ in range(8):
        with pytest.raises(anthropic.BadRequestError):
            llm.complete(fake, feature="t", messages=MESSAGES, max_tokens=10)
    assert circuit_breaker.ai.state == "closed"


def httpx_response(status):
    return type(overloaded().response)(status, request=_REQUEST)


# ---------- Redis is off ----------

@pytest.fixture
def silent_redis():
    """A server that accepts connections and never says a word: the outage
    that hangs a client without a read timeout."""
    server = socket.create_server(("127.0.0.1", 0))
    server.settimeout(0.2)
    held, stop = [], threading.Event()

    def accept():
        while not stop.is_set():
            try:
                held.append(server.accept()[0])
            except TimeoutError:
                pass
    thread = threading.Thread(target=accept, daemon=True)
    thread.start()
    yield SimpleNamespace(port=server.getsockname()[1], connections=held)
    stop.set()
    thread.join()
    for s in (*held, server):
        s.close()


def use_redis(monkeypatch, port):
    redis = GuardedRedis(host="127.0.0.1", port=port, decode_responses=True,
                         socket_connect_timeout=0.2, socket_timeout=0.2)
    monkeypatch.setattr(services, "redis_client", redis)
    monkeypatch.setattr(services, "login_throttle", LoginThrottle(redis))
    monkeypatch.setattr(company_dna, "redis_client", redis)
    monkeypatch.setattr(peer_comparison, "redis_client", redis)
    monkeypatch.setattr(ai_budget, "_ledger", SpendLedger(redis))
    return redis


def test_redis_silent_a_whole_interview_still_works(client, db_factory, silent_redis, monkeypatch):  # noqa: F811
    use_redis(monkeypatch, silent_redis.port)
    started = time.monotonic()
    headers, user_id = signup(client)
    assert client.post("/auth/login", json={"email": "ada@example.com", "password": "correct-horse"}).status_code == 200
    preview = client.post("/session/preview", headers=headers, json=START)
    assert preview.status_code == 200
    session = client.post("/session/start", headers=headers, json=START | {"preview_id": preview.json()["preview_id"]})
    assert session.status_code == 200, session.text
    job_id = client.post("/answer/submit", headers=headers, json=answer_payload(session.json())).json()["job_id"]
    assert client.get(f"/answer/status/{job_id}", headers=headers).json()["status"] == "done"
    assert user_elo(db_factory, user_id) != 1200
    health = client.get("/health")
    assert health.status_code == 200 and health.json()["cache"] == "unavailable"

    assert circuit_breaker.redis.state == "open"
    assert len(silent_redis.connections) <= circuit_breaker.redis.failure_threshold  # then nobody waited any more
    assert time.monotonic() - started < 10


def test_redis_off_the_allowance_still_holds(client, monkeypatch):  # noqa: F811
    use_redis(monkeypatch, 9)  # nothing listens there
    monkeypatch.setattr(services, "DAILY_TOKEN_BUDGET", 700)
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: {"hint": "ok"})
    headers, _ = signup(client)
    codes = [client.post("/coding/hint", headers=headers, json={"problem": "p", "current_code": "c"}).status_code
             for _ in range(4)]
    assert codes == [200, 200, 429, 429]


def test_redis_back_again_is_used_again_without_a_restart(monkeypatch, clock):
    redis = use_redis(monkeypatch, 9)
    for _ in range(3):
        with pytest.raises(Exception, match="(?i)connect|refused|timeout"):
            redis.ping()
    with pytest.raises(CircuitOpen):
        redis.ping()
    with pytest.raises(CircuitOpen):
        redis.pipeline().incrby("k", 1).execute()
    clock.now += 16
    monkeypatch.setattr("redis.Redis.execute_command", lambda self, *a, **kw: True)
    assert redis.ping() is True and circuit_breaker.redis.state == "closed"


# ---------- the code runner is off ----------

@pytest.fixture
def judge(monkeypatch, clock):
    """The real CodeExecutor against a Judge0 that does what `judge.answer` says."""
    monkeypatch.setattr(code_executor.time, "sleep", lambda s: None)
    state = SimpleNamespace(calls=0, answer=None)

    def handler(request):
        state.calls += 1
        return state.answer(request)
    executor = code_executor.CodeExecutor()
    executor.client = httpx.Client(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(services, "code_executor", executor)
    monkeypatch.setattr(services.coding_engine, "grade_submission", lambda *a: pytest.fail("nothing to review"))
    return state


def refuse(request):
    raise httpx.ConnectError("refused")


def hang(request):
    raise httpx.ReadTimeout("no answer")


@pytest.mark.parametrize("answer", [refuse, hang, lambda r: httpx.Response(503), lambda r: httpx.Response(429),
                                    lambda r: httpx.Response(200, text="<html>maintenance</html>")],
                         ids=["refused", "hangs", "503", "out-of-quota", "not-json"])
def test_code_runner_off_is_said_plainly_and_never_costs_rating(client, db_factory, problem, judge, answer):  # noqa: F811
    judge.answer = answer
    headers, user_id = signup(client)
    for path in ("/coding/submit", "/coding/run"):
        res = client.post(path, headers=headers, json={"problem_id": problem, "code": "x"})
        assert res.status_code == 503, res.text
        assert res.json() == {"error": circuit_breaker.code_runner.user_message, "code": "code_runner_unavailable"}
        assert int(res.headers["retry-after"]) >= 1
    assert user_elo(db_factory, user_id) == 1200
    assert set(services._local_budget.values()) == {0}
    db = db_factory()
    assert db.query(CodingSubmission).count() == 0
    db.close()


def test_code_runner_off_is_left_alone_then_tried_again(client, problem, judge, clock, monkeypatch):  # noqa: F811
    judge.answer = refuse
    headers, _ = signup(client)

    def run():
        return client.post("/coding/run", headers=headers, json={"problem_id": problem, "code": "x"})
    for _ in range(6):
        assert run().status_code == 503
    assert judge.calls == circuit_breaker.code_runner.failure_threshold

    judge.answer, _ = batch_judge([[done("3")]])
    clock.now += 31
    assert run().json()["passed_count"] == 1
    assert circuit_breaker.code_runner.state == "closed"


def test_a_sandbox_internal_error_is_not_a_wrong_answer(judge):
    judge.answer, _ = batch_judge([[done(status_id=13, description="Internal Error")]])
    with pytest.raises(code_executor.CodeRunnerUnavailable):
        services.code_executor.run_test_cases("x", "python", [{"input": "", "expected_output": "3"}])
