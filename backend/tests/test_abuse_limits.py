# backend/tests/test_abuse_limits.py
#
# Caps on the routes that cost money or mint accounts: per address, per
# account (whatever address it comes from), per day, and the per-account
# daily AI allowance, including when Redis is down.

import limits.storage.memory as limits_memory
import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from slowapi import Limiter

import main
from api import services
from api.deps import account_key, client_ip
from api.routes import auth as auth_routes

from tests.test_api import answer_payload, client, db_factory, signup, start_session  # noqa: F401  (fixtures)


class FakeTime:
    """Stands in for the time module inside the limiter's memory storage."""

    def __init__(self):
        self.now = 2_000_000_000.0

    def time(self):
        return self.now


@pytest.fixture
def limited(client, monkeypatch):  # noqa: F811
    t = FakeTime()
    monkeypatch.setattr(limits_memory, "time", t)
    monkeypatch.setattr(main.limiter, "enabled", True)
    main.limiter.reset()
    yield t
    main.limiter.reset()


def ip(n):
    return {"X-Real-IP": f"203.0.113.{n}"}


# ---------- account creation ----------

def test_guest_accounts_are_capped_per_address_per_hour_and_per_day(client, limited):  # noqa: F811
    codes = [client.post("/auth/guest", headers=ip(1)).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert client.post("/auth/guest", headers=ip(2)).status_code == 200  # another address is unaffected

    made = 3
    for _ in range(6):  # hour after hour, the daily cap still binds
        limited.now += 3601
        made += sum(client.post("/auth/guest", headers=ip(1)).status_code == 200 for _ in range(3))
    assert made == 10


def test_signup_is_capped_per_address_per_minute_and_per_day(client, limited):  # noqa: F811
    def attempt(i):
        return client.post("/auth/signup", headers=ip(1),
                           json={"email": f"u{i}@example.com", "password": "correct-horse", "name": "U"}).status_code
    assert [attempt(i) for i in range(6)] == [200] * 5 + [429]
    made, i = 5, 6
    for _ in range(5):
        limited.now += 61
        for _ in range(5):
            made += attempt(i) == 200
            i += 1
    assert made == 20


def test_reset_emails_to_one_address_are_capped_whoever_asks(client, limited, monkeypatch):  # noqa: F811
    import mailer
    sent = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subject, body: sent.append(to) or True)
    signup(client)
    replies = [client.post("/auth/forgot-password", headers=ip(n), json={"email": "ada@example.com"}) for n in range(5)]
    assert all(r.status_code == 200 for r in replies)
    assert len({r.text for r in replies}) == 1  # the capped replies look exactly the same
    assert len(sent) == 3
    limited.now += 3601
    client.post("/auth/forgot-password", headers=ip(9), json={"email": "ada@example.com"})
    assert len(sent) == 4


# ---------- per-account caps on paid routes ----------

def test_one_account_cannot_dodge_the_hint_cap_by_changing_address(client, limited, monkeypatch):  # noqa: F811
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: {"hint": "Think about a hash map."})
    headers, _ = signup(client)
    body = {"problem": "Two sum", "current_code": "pass", "language": "python"}
    ok = 0
    for n in range(4):  # 10 per address, under the 15/minute address cap
        ok += sum(client.post("/coding/hint", headers={**headers, **ip(n)}, json=body).status_code == 200 for _ in range(10))
    assert ok == 40
    assert client.post("/coding/hint", headers={**headers, **ip(99)}, json=body).status_code == 429
    other, _ = signup(client, email="grace@example.com", name="Grace")
    assert client.post("/coding/hint", headers={**other, **ip(99)}, json=body).status_code == 200


AI_ROUTES = {
    "api.routes.interview.preview_session", "api.routes.interview.start_session", "api.routes.interview.submit_answer",
    "api.routes.coding.get_coding_hint", "api.routes.coding.run_code", "api.routes.coding.submit_code",
    "api.routes.meta.get_company_profile", "api.routes.coaching.issue_coaching_ticket",
}


def test_every_paid_route_has_an_address_cap_and_an_account_cap():
    for name in AI_ROUTES:
        key_funcs = {lim.key_func for lim in main.limiter._route_limits.get(name, [])}
        assert client_ip in key_funcs, f"{name} has no per-address limit"
        assert account_key in key_funcs, f"{name} has no per-account limit"


def test_every_account_creating_or_password_route_has_an_address_cap():
    for fn in ("signup", "start_guest", "login", "forgot_password", "reset_password", "change_password", "claim_guest_account"):
        assert main.limiter._route_limits.get(f"api.routes.auth.{fn}"), f"/auth {fn} is not rate limited"


def test_account_key_names_the_user_not_the_address(client):  # noqa: F811
    headers, user_id = signup(client)
    from starlette.requests import Request as StarletteRequest

    def req(h):
        raw = [(k.lower().encode(), v.encode()) for k, v in h.items()]
        return StarletteRequest({"type": "http", "headers": raw, "client": ("10.0.0.1", 1)})
    assert account_key(req({**headers, "X-Real-IP": "1.1.1.1"})) == f"user:{user_id}"
    assert account_key(req({**headers, "X-Real-IP": "2.2.2.2"})) == f"user:{user_id}"
    assert account_key(req({"X-Real-IP": "1.1.1.1"})) == "ip:1.1.1.1"
    assert account_key(req({"Authorization": "Bearer junk", "X-Real-IP": "1.1.1.1"})) == "ip:1.1.1.1"


# ---------- the daily AI allowance ----------

def test_the_ai_allowance_holds_without_redis(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(services, "redis_client", None)
    monkeypatch.setattr(services, "DAILY_TOKEN_BUDGET", 2000)
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: {"hint": "ok"})
    headers, _ = signup(client)
    big = {"problem": "p" * 2000, "current_code": "c" * 2000, "language": "python"}  # ~1000 + 300 tokens
    assert client.post("/coding/hint", headers=headers, json=big).status_code == 200
    res = client.post("/coding/hint", headers=headers, json=big)
    assert res.status_code == 429 and "Daily usage limit" in res.json()["error"]
    other, _ = signup(client, email="grace@example.com", name="Grace")
    assert client.post("/coding/hint", headers=other, json=big).status_code == 200


def test_the_ai_allowance_survives_a_redis_outage(monkeypatch):
    class DownRedis:
        def pipeline(self):
            raise ConnectionError("redis down")
    monkeypatch.setattr(services, "redis_client", DownRedis())
    monkeypatch.setattr(services, "_local_budget", {})
    assert services.check_and_charge_token_budget(5, 600, limit=1000) is True
    assert services.check_and_charge_token_budget(5, 600, limit=1000) is False


def test_every_ai_route_charges_the_allowance(client, monkeypatch):  # noqa: F811
    charged = []
    monkeypatch.setattr(services, "check_and_charge_token_budget", lambda uid, est, limit: charged.append(est) or True)
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: {"hint": "ok"})
    monkeypatch.setattr(services.company_engine, "get_profile", lambda name: {"name": name})
    headers, _ = signup(client)
    payload = {"user_name": "Ada", "company": "google", "role": "Software Engineer"}
    client.post("/session/preview", headers=headers, json=payload)
    session = start_session(client, headers)
    client.post("/answer/submit", headers=headers, json=answer_payload(session))
    client.post("/coding/hint", headers=headers, json={"problem": "p", "current_code": "c"})
    client.get("/companies/some-new-startup/profile", headers=headers)
    monkeypatch.setattr(services.pushback, "reply", lambda *a: {"hit": "", "back": "Why?"})
    client.post("/landing/pushback", headers=headers, json={"company": "google", "answer": "One Redis."})
    assert len(charged) == 6 and all(c > 0 for c in charged)
    client.get("/companies/google/profile", headers=headers)  # built-in profiles are free
    assert len(charged) == 6


def test_an_exhausted_allowance_blocks_before_any_paid_call(client, monkeypatch):  # noqa: F811
    called = []
    monkeypatch.setattr(services, "check_and_charge_token_budget", lambda uid, est, limit: False)
    monkeypatch.setattr(services.coding_engine, "get_hint", lambda *a: called.append("hint"))
    monkeypatch.setattr(services.difficulty_engine, "select_question", lambda **kw: called.append("question"))
    headers, _ = signup(client)
    assert client.post("/coding/hint", headers=headers, json={"problem": "p", "current_code": "c"}).status_code == 429
    assert client.post("/session/start", headers=headers, json={"user_name": "A", "company": "google", "role": "SWE"}).status_code == 429
    assert called == []


# ---------- the limiter itself ----------

def test_limits_still_hold_when_redis_is_unreachable():
    """REDIS_URL set but the server is gone: the limiter falls back to
    per-process memory instead of letting every request through."""
    lim = Limiter(key_func=lambda request: "k", storage_uri="redis://127.0.0.1:9/0",
                  storage_options={"socket_connect_timeout": 1, "socket_timeout": 1},
                  in_memory_fallback_enabled=True)
    app = FastAPI()
    app.state.limiter = lim
    from slowapi.errors import RateLimitExceeded
    from slowapi import _rate_limit_exceeded_handler
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    @app.get("/x")
    @lim.limit("2/minute")
    def x(request: Request):
        return {}

    c = TestClient(app)
    codes = [c.get("/x").status_code for _ in range(4)]
    assert codes[-1] == 429, codes


def test_forgot_password_cap_is_skipped_only_when_limits_are_off(monkeypatch):
    monkeypatch.setattr(main.limiter, "enabled", False)
    assert all(auth_routes._may_mail("x@example.com") for _ in range(10))
