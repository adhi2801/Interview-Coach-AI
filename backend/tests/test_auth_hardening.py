# backend/tests/test_auth_hardening.py
#
# Login backoff per account, per-device logout that really revokes the token,
# cross-site requests to the auth routes, cookie flags, and reset-token expiry.

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

import main
from api import services
from auth import ALGORITHM, RESET_TOKEN_TTL_MINUTES, SECRET_KEY, create_reset_token
from login_throttle import BASE_LOCK_SECONDS, FREE_FAILURES, MAX_LOCK_SECONDS, LoginThrottle, lock_seconds
from models import RevokedToken

from tests.test_api import ADA, WEB_APP, client, db_factory, signup  # noqa: F401  (fixtures)

LOGIN = {"email": "ada@example.com", "password": "correct-horse"}
WRONG = {"email": "ada@example.com", "password": "wrong-password"}


def _claims(token):
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])


class FakeClock:
    def __init__(self):
        self.now = 1_000_000.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock(monkeypatch):
    c = FakeClock()
    monkeypatch.setattr(services, "login_throttle", LoginThrottle(clock=c))
    return c


# ---------- login backoff ----------

def test_lock_grows_from_30_seconds_and_caps_at_15_minutes():
    assert [lock_seconds(n) for n in range(1, FREE_FAILURES)] == [0] * (FREE_FAILURES - 1)
    assert lock_seconds(FREE_FAILURES) == BASE_LOCK_SECONDS == 30
    assert lock_seconds(FREE_FAILURES + 1) == 60
    assert lock_seconds(FREE_FAILURES + 2) == 120
    assert lock_seconds(FREE_FAILURES + 20) == MAX_LOCK_SECONDS == 15 * 60


def test_wrong_passwords_from_many_addresses_lock_the_account(client, clock):  # noqa: F811
    signup(client)
    for i in range(FREE_FAILURES - 1):
        res = client.post("/auth/login", json=WRONG, headers={"X-Real-IP": f"203.0.113.{i}"})
        assert res.status_code == 401
    locked = client.post("/auth/login", json=WRONG, headers={"X-Real-IP": "198.51.100.7"})
    assert locked.status_code == 429
    assert locked.headers["retry-after"] == "30"
    assert "Too many wrong passwords" in locked.json()["error"]

    # While locked even the right password is refused, so guessing cannot go on.
    assert client.post("/auth/login", json=LOGIN).status_code == 429

    clock.now += 31
    assert client.post("/auth/login", json=LOGIN).status_code == 200
    # Success clears the count: the next mistake is a plain 401 again.
    assert client.post("/auth/login", json=WRONG).status_code == 401


def test_each_further_failure_doubles_the_lock(client, clock):  # noqa: F811
    signup(client)
    for _ in range(FREE_FAILURES):
        client.post("/auth/login", json=WRONG)
    clock.now += 31
    again = client.post("/auth/login", json=WRONG)
    assert again.status_code == 429 and again.headers["retry-after"] == "60"


def test_unknown_emails_lock_exactly_like_real_ones(client, clock):  # noqa: F811
    signup(client)
    ghost = {"email": "nobody@example.com", "password": "wrong-password"}
    real = [client.post("/auth/login", json=WRONG) for _ in range(FREE_FAILURES)]
    fake = [client.post("/auth/login", json=ghost) for _ in range(FREE_FAILURES)]
    assert [(r.status_code, r.json()) for r in real] == [(r.status_code, r.json()) for r in fake]


def test_one_locked_account_does_not_lock_another(client, clock):  # noqa: F811
    signup(client)
    signup(client, email="grace@example.com", name="Grace")
    for _ in range(FREE_FAILURES):
        client.post("/auth/login", json=WRONG)
    assert client.post("/auth/login", json={"email": "grace@example.com", "password": "correct-horse"}).status_code == 200


def test_a_password_reset_lifts_the_lock(client, clock, monkeypatch):  # noqa: F811
    import mailer
    sent = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subject, body: sent.append(body) or True)
    signup(client)
    for _ in range(FREE_FAILURES):
        client.post("/auth/login", json=WRONG)
    client.post("/auth/forgot-password", json={"email": "ada@example.com"})
    token = sent[0].split("#token=")[1].split()[0]
    assert client.post("/auth/reset-password", json={"token": token, "new_password": "a-new-password"}).status_code == 200
    assert client.post("/auth/login", json={"email": "ada@example.com", "password": "a-new-password"}).status_code == 200


def test_change_password_cannot_be_used_to_guess(client, clock):  # noqa: F811
    headers, _ = signup(client)
    body = {"current_password": "guess", "new_password": "new-battery-staple"}
    codes = [client.post("/auth/change-password", headers=headers, json=body).status_code for _ in range(FREE_FAILURES)]
    assert codes == [400] * (FREE_FAILURES - 1) + [429]
    right = {"current_password": "correct-horse", "new_password": "new-battery-staple"}
    assert client.post("/auth/change-password", headers=headers, json=right).status_code == 429


class FakeRedis:
    """The few hash commands the throttle uses, shared like a real server."""

    def __init__(self):
        self.data = {}

    def hgetall(self, key):
        return {k: str(v) for k, v in self.data.get(key, {}).items()}

    def hincrby(self, key, field, amount):
        h = self.data.setdefault(key, {})
        h[field] = int(h.get(field, 0)) + amount
        return h[field]

    def pipeline(self):
        outer = self

        class Pipe:
            def hset(self, key, mapping):
                outer.data.setdefault(key, {}).update(mapping)

            def expire(self, key, seconds):
                pass

            def execute(self):
                return []
        return Pipe()

    def delete(self, key):
        self.data.pop(key, None)


def test_the_lock_is_shared_by_every_worker_through_redis():
    redis, c = FakeRedis(), FakeClock()
    worker_a, worker_b = LoginThrottle(redis, clock=c), LoginThrottle(redis, clock=c)
    for i in range(FREE_FAILURES):
        (worker_a if i % 2 else worker_b).record_failure("Ada@Example.com")
    assert worker_a.retry_after("ada@example.com") == 30
    assert worker_b.retry_after("ada@example.com") == 30
    assert not any("ada" in k for k in redis.data)  # emails are hashed, never stored in the clear
    worker_b.reset("ada@example.com")
    assert worker_a.retry_after("ada@example.com") == 0


def test_a_redis_outage_falls_back_to_a_local_lock():
    class DownRedis:
        def __getattr__(self, name):
            def fail(*a, **kw):
                raise ConnectionError("redis down")
            return fail
    throttle = LoginThrottle(DownRedis(), clock=FakeClock())
    for _ in range(FREE_FAILURES):
        throttle.record_failure("ada@example.com")
    assert throttle.retry_after("ada@example.com") == 30


# ---------- logout revokes the token itself ----------

def test_logout_revokes_the_bearer_token_only(client):  # noqa: F811
    headers, _ = signup(client)
    other = {"Authorization": "Bearer " + client.post("/auth/login", json=LOGIN).json()["access_token"]}
    assert client.post("/auth/logout", headers=headers).json() == {"status": "ok"}
    assert client.get("/user/sessions", headers=headers).status_code == 401
    assert client.get("/user/sessions", headers=other).status_code == 200  # the other device stays in


def test_logout_revokes_a_copied_session_cookie(client):  # noqa: F811
    client.post("/auth/signup", headers=WEB_APP, json=ADA)
    stolen = client.cookies.get("ic_session")
    assert client.get("/user/sessions", headers={"Authorization": f"Bearer {stolen}"}).status_code == 200
    client.post("/auth/logout", headers=WEB_APP)
    assert client.get("/user/sessions", headers={"Authorization": f"Bearer {stolen}"}).status_code == 401


def test_logout_without_a_valid_token_still_succeeds(client):  # noqa: F811
    assert client.post("/auth/logout").json() == {"status": "ok"}
    assert client.post("/auth/logout", headers={"Authorization": "Bearer junk"}).json() == {"status": "ok"}


def test_expired_revocations_are_cleared(client, db_factory):  # noqa: F811
    db = db_factory()
    db.add(RevokedToken(jti="old", expires_at=datetime(2020, 1, 1)))
    db.commit()
    db.close()
    headers, _ = signup(client)
    client.post("/auth/logout", headers=headers)
    db = db_factory()
    try:
        assert [r.jti for r in db.query(RevokedToken)] != ["old"]
        assert db.query(RevokedToken).filter(RevokedToken.jti == "old").count() == 0
        assert db.query(RevokedToken).count() == 1
    finally:
        db.close()


def test_every_token_is_distinct(client):  # noqa: F811
    signup(client)
    a = client.post("/auth/login", json=LOGIN).json()["access_token"]
    b = client.post("/auth/login", json=LOGIN).json()["access_token"]
    assert _claims(a)["jti"] != _claims(b)["jti"]


# ---------- cross-site requests to the auth routes ----------

EVIL = "https://evil.example"


@pytest.mark.parametrize("path,body", [
    ("/auth/login", LOGIN),
    ("/auth/signup", {"email": "new@example.com", "password": "correct-horse", "name": "New"}),
    ("/auth/guest", None),
])
def test_another_site_cannot_sign_a_browser_in(client, path, body):  # noqa: F811
    signup(client)
    res = client.post(path, json=body, headers={"X-Session-Mode": "cookie", "Origin": EVIL})
    assert res.status_code == 403
    assert "set-cookie" not in res.headers


def test_cookie_mode_requires_an_origin(client):  # noqa: F811
    signup(client)
    res = client.post("/auth/login", json=LOGIN, headers={"X-Session-Mode": "cookie"})
    assert res.status_code == 403 and "set-cookie" not in res.headers


def test_another_site_cannot_sign_a_browser_out(client):  # noqa: F811
    client.post("/auth/signup", headers=WEB_APP, json=ADA)
    res = client.post("/auth/logout", headers={"Origin": EVIL})
    assert res.status_code == 403
    assert client.get("/user/profile-summary").status_code == 200


def test_scripts_without_an_origin_still_use_bearer_tokens(client):  # noqa: F811
    signup(client)
    res = client.post("/auth/login", json=LOGIN)
    assert res.status_code == 200 and res.json()["access_token"]


# ---------- cookie flags ----------

def _cookie(res):
    return {part.strip().split("=")[0].lower(): part.strip() for part in res.headers["set-cookie"].split(";")}


@pytest.mark.parametrize("base_url,secure", [
    ("http://localhost", False),                                      # local development only
    ("https://interview-coach-ai-production.up.railway.app", True),   # production
    ("http://api.example.com", True),                                 # any non-local host, even if TLS was lost upstream
])
def test_session_cookie_flags(db_factory, base_url, secure):  # noqa: F811
    c = TestClient(main.app, base_url=base_url)
    res = c.post("/auth/signup", json=ADA, headers=WEB_APP)
    assert res.status_code == 200, res.text
    flags = _cookie(res)
    assert "httponly" in flags
    assert flags["samesite"].lower() == "samesite=lax"
    assert flags["path"] == "Path=/"
    assert flags["max-age"] == "Max-Age=86400"
    assert ("secure" in flags) is secure


# ---------- reset tokens ----------

def test_reset_tokens_expire_after_30_minutes(client):  # noqa: F811
    _, user_id = signup(client)
    claims = _claims(create_reset_token(user_id, "hash"))
    lifetime = claims["exp"] - datetime.now(timezone.utc).timestamp()
    assert RESET_TOKEN_TTL_MINUTES == 30
    assert 29 * 60 < lifetime <= 30 * 60


def test_an_expired_reset_token_is_refused(client, db_factory):  # noqa: F811
    from models import User
    _, user_id = signup(client)
    db = db_factory()
    hashed = db.query(User).filter(User.id == user_id).one().hashed_password
    db.close()
    good = _claims(create_reset_token(user_id, hashed))
    expired = jwt.encode({**good, "exp": datetime.now(timezone.utc) - timedelta(seconds=1)}, SECRET_KEY, algorithm=ALGORITHM)
    res = client.post("/auth/reset-password", json={"token": expired, "new_password": "a-new-password"})
    assert res.status_code == 400
    assert client.post("/auth/login", json=LOGIN).status_code == 200  # password unchanged


def test_a_reset_token_is_not_a_login_token(client):  # noqa: F811
    _, user_id = signup(client)
    token = create_reset_token(user_id, "hash")
    assert client.get("/user/sessions", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_unsigned_and_wrongly_signed_tokens_are_refused():
    from auth import decode_access_token
    claims = {"user_id": 1, "exp": datetime.now(timezone.utc) + timedelta(hours=1)}
    assert decode_access_token(jwt.encode(claims, SECRET_KEY, algorithm=ALGORITHM))["user_id"] == 1
    assert decode_access_token(jwt.encode(claims, None, algorithm="none")) is None
    assert decode_access_token(jwt.encode(claims, SECRET_KEY, algorithm="HS512")) is None
    assert decode_access_token(jwt.encode(claims, "x" * 40, algorithm=ALGORITHM)) is None
