# backend/tests/test_privacy.py
# Right of access and erasure: the export holds everything about the user and
# nothing secret or belonging to anyone else; deleting the account also clears
# what Redis holds about them.

from api import services

from tests.test_api import answer_payload, client, db_factory, signup, start_session  # noqa: F401  (fixtures)


def test_export_holds_the_users_data_and_no_secrets(client):  # noqa: F811
    headers, user_id = signup(client)
    session = start_session(client, headers)
    assert client.post("/answer/submit", headers=headers, json=answer_payload(session)).status_code == 200

    res = client.get("/user/me/export", headers=headers)
    assert res.status_code == 200
    assert "attachment" in res.headers["content-disposition"]
    data = res.json()
    assert data["format"] == "interview-coach-export/1"
    assert data["account"]["id"] == user_id
    assert "hashed_password" not in data["account"] and "token_version" not in data["account"]
    assert [s["id"] for s in data["sessions"]] == [session["session_id"]]
    assert len(data["answers"]) == 1 and data["answers"][0]["answer_text"]


def test_export_never_includes_another_users_data(client):  # noqa: F811
    headers_a, _ = signup(client)
    start_session(client, headers_a)
    headers_b, user_b = signup(client, email="bob@example.com", name="Bob")

    data = client.get("/user/me/export", headers=headers_b).json()
    assert data["account"]["id"] == user_b
    assert data["sessions"] == [] and data["answers"] == []


def test_export_needs_sign_in(client):  # noqa: F811
    assert client.get("/user/me/export").status_code == 401


class FakeRedis:
    def __init__(self, keys):
        self.keys = set(keys)

    def scan_iter(self, pattern):
        prefix = pattern.rstrip("*")
        return [k for k in self.keys if k.startswith(prefix)]

    def delete(self, *keys):
        self.keys -= set(keys)


def test_deleting_the_account_clears_its_redis_keys(client, monkeypatch):  # noqa: F811
    headers, user_id = signup(client)
    other = user_id + 1000
    fake = FakeRedis({f"token_budget:{user_id}:2026-12-18", f"preview:{user_id}:abc",
                      f"token_budget:{other}:2026-12-18", f"preview:{user_id}0:x"})
    monkeypatch.setattr(services, "redis_client", fake)

    assert client.delete("/user/me", headers=headers).status_code == 200
    # Only this user's keys go: not another user's, and not user 10's when this is user 1.
    assert fake.keys == {f"token_budget:{other}:2026-12-18", f"preview:{user_id}0:x"}
