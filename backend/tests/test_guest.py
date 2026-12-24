# backend/tests/test_guest.py
# Guest mode (try it without signing up), claiming a guest account, expiry of
# unclaimed guests, and the per-user AI allowance being atomic.

import threading
from datetime import timedelta

from accounts import GUEST_TTL, purge_expired_guests
from api import services
from models import InterviewSession, User
from timeutil import utcnow

from tests.test_api import answer_payload, client, db_factory, signup, start_session  # noqa: F401  (fixtures)

NEW = {"email": "Grace@Example.com", "password": "correct-horse-battery", "name": "Grace"}


def guest(client):  # noqa: F811
    res = client.post("/auth/guest")
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, res.json()["user"]


def test_guest_starts_without_an_email_and_can_interview(client):  # noqa: F811
    headers, user = guest(client)
    assert user["is_guest"] is True and user["email"] is None and user["name"] == "Guest"
    session = start_session(client, headers)
    assert client.post("/answer/submit", headers=headers, json=answer_payload(session)).status_code == 200
    profile = client.get("/user/profile-summary", headers=headers).json()
    assert profile["is_guest"] is True and profile["email"] is None


def test_claiming_keeps_history_and_retires_the_guest_token(client, db_factory):  # noqa: F811
    headers, user = guest(client)
    start_session(client, headers)

    res = client.post("/auth/claim", headers=headers, json=NEW)
    assert res.status_code == 200, res.text
    claimed = res.json()["user"]
    assert claimed == {**claimed, "id": user["id"], "email": "grace@example.com", "name": "Grace", "is_guest": False}

    assert client.get("/user/profile-summary", headers=headers).status_code == 401  # old guest token
    login = client.post("/auth/login", json={"email": NEW["email"], "password": NEW["password"]})
    assert login.status_code == 200
    db = db_factory()
    try:
        assert db.query(InterviewSession).filter(InterviewSession.user_id == user["id"]).count() == 1
    finally:
        db.close()


def test_claim_rules(client):  # noqa: F811
    real_headers, _ = signup(client)
    assert client.post("/auth/claim", headers=real_headers, json=NEW).status_code == 409  # not a guest

    headers, _ = guest(client)
    taken = {**NEW, "email": "ada@example.com"}
    assert client.post("/auth/claim", headers=headers, json=taken).status_code == 409
    weak = {**NEW, "password": "short"}
    assert client.post("/auth/claim", headers=headers, json=weak).status_code == 400
    assert client.post("/auth/claim", json=NEW).status_code == 401


def test_unclaimed_guests_expire_and_nobody_else_does(client, db_factory):  # noqa: F811
    _, old_guest = guest(client)
    _, new_guest = guest(client)
    _, real_id = signup(client)
    start_session(client, guest(client)[0])  # a guest with data: still fresh, kept

    db = db_factory()
    try:
        old = utcnow() - GUEST_TTL - timedelta(hours=1)
        db.query(User).filter(User.id.in_([old_guest["id"], real_id])).update({"created_at": old}, synchronize_session=False)
        db.commit()
        assert purge_expired_guests(db) == 1
        remaining = {u.id for u in db.query(User)}
        assert old_guest["id"] not in remaining
        assert {new_guest["id"], real_id} <= remaining  # an old REAL account is never purged
    finally:
        db.close()


class CountingRedis:
    """Just enough of Redis for the budget check, with INCRBY atomic as in Redis."""

    def __init__(self):
        self.values = {}
        self.lock = threading.Lock()

    def pipeline(self):
        redis, ops = self, []

        class Pipe:
            def incrby(self, key, n):
                ops.append((key, n))

            def expire(self, key, ttl):
                pass

            def execute(self):
                key, n = ops[0]
                with redis.lock:
                    redis.values[key] = redis.values.get(key, 0) + n
                    return [redis.values[key]]

        return Pipe()

    def decrby(self, key, n):
        with self.lock:
            self.values[key] -= n


def test_budget_cannot_be_overspent_by_concurrent_requests(monkeypatch):
    fake = CountingRedis()
    monkeypatch.setattr(services, "redis_client", fake)
    results = []
    threads = [threading.Thread(target=lambda: results.append(services.check_and_charge_token_budget(7, 300, limit=1000)))
               for _ in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count(True) == 3  # 3 x 300 fits under 1000; a 4th would not
    assert list(fake.values.values()) == [900]  # refused charges were taken back


def test_guests_get_the_smaller_allowance(client, monkeypatch):  # noqa: F811
    seen = []
    monkeypatch.setattr(services, "check_and_charge_token_budget", lambda uid, est, limit: seen.append(limit) or True)
    headers, _ = guest(client)
    client.post("/answer/submit", headers=headers, json=answer_payload(start_session(client, headers)))
    real_headers, _ = signup(client)
    client.post("/answer/submit", headers=real_headers, json=answer_payload(start_session(client, real_headers)))
    # Session start and the answer are both charged, each against the right allowance.
    assert seen == [services.GUEST_DAILY_TOKEN_BUDGET] * 2 + [services.DAILY_TOKEN_BUDGET] * 2
