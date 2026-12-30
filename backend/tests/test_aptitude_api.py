# backend/tests/test_aptitude_api.py
# A test keeps its key and its clock on the server, survives a refresh, belongs
# to one person and never asks the same thing twice.

from datetime import timedelta

from engines.aptitude_plan import SECONDS_EACH, fingerprint
from models import AptitudeTest

from tests.test_api import client, db_factory, signup, user_elo  # noqa: F401  (fixtures)

SECRET = ("answer", "steps", "mistakes", "seed", "kind", "level")


def start(client, headers, **body):  # noqa: F811
    res = client.post("/aptitude", headers=headers, json={"mode": "test", "sections": ["numerical", "logical"], "length": 10, **body})
    assert res.status_code == 200, res.text
    return res.json()


def key(db_factory, test_id):  # noqa: F811
    db = db_factory()
    try:
        return db.get(AptitudeTest, test_id).current["answer"]
    finally:
        db.close()


def reply(client, headers, state, choice, sure=True):  # noqa: F811
    return client.post(f"/aptitude/{state['id']}/answer", headers=headers, json={"number": state["number"], "choice": choice, "sure": sure})


def test_a_whole_test_from_start_to_result(client, db_factory):  # noqa: F811
    headers, user_id = signup(client)
    rating = user_elo(db_factory, user_id)
    state = start(client, headers)
    assert state["seconds_left"] in (SECONDS_EACH * 10, SECONDS_EACH * 10 - 1)
    for n in range(1, 11):
        assert state["number"] == n and not any(k in state["question"] for k in SECRET)
        right = key(db_factory, state["id"])
        assert client.get(f"/aptitude/{state['id']}", headers=headers).json()["question"] == state["question"]  # a refresh
        state = reply(client, headers, state, None if n == 10 else right if n % 2 else (right + 1) % 4, sure=n < 6).json()
        assert "last" not in state
    assert state["finished"] and state["result"]["right"] == 5 and state["result"]["skipped"] == 1
    assert state["result"]["sure"] == {"right": 3, "of": 5}
    assert len(state["review"]) == 10 and all(r["steps"] for r in state["review"])
    assert all(bool(r["mistake"]) == (not r["right"] and r["choice"] is not None) for r in state["review"])
    assert reply(client, headers, {**state, "number": 10}, 0).status_code == 409
    assert user_elo(db_factory, user_id) == rating
    listed = client.get("/aptitude", headers=headers).json()["tests"][0]
    assert (listed["right"], listed["answered"], listed["finished"]) == (5, 10, True)


def test_practice_shows_the_steps_after_each_answer_and_has_no_clock(client, db_factory):  # noqa: F811
    headers, _ = signup(client)
    state = start(client, headers, mode="practice", sections=["pseudocode"])
    assert state["seconds_left"] is None
    right = key(db_factory, state["id"])
    after = reply(client, headers, state, (right + 1) % 4).json()
    assert after["last"]["answer"] == right and after["last"]["mistake"] and after["number"] == 2
    ended = client.post(f"/aptitude/{state['id']}/finish", headers=headers).json()
    assert ended["finished"] and ended["result"]["of"] == 1


def test_the_same_question_number_counts_once(client, db_factory):  # noqa: F811
    headers, _ = signup(client)
    state = start(client, headers)
    assert reply(client, headers, state, 0).status_code == 200
    assert reply(client, headers, state, 1).status_code == 409


def test_an_answer_after_time_is_not_counted(client, db_factory):  # noqa: F811
    headers, _ = signup(client)
    state = start(client, headers)
    db = db_factory()
    test = db.get(AptitudeTest, state["id"])
    test.created_at -= timedelta(seconds=SECONDS_EACH * 10 + 30)
    db.commit()
    db.close()
    late = reply(client, headers, state, 0).json()
    assert late["finished"] and late["result"]["of"] == 0


def test_someone_elses_test_does_not_exist_for_you(client, db_factory):  # noqa: F811
    headers, _ = signup(client)
    state = start(client, headers)
    eve, _ = signup(client, email="eve@example.com", name="Eve")
    assert client.get(f"/aptitude/{state['id']}", headers=eve).status_code == 404
    assert reply(client, eve, state, 0).status_code == 404
    assert client.post(f"/aptitude/{state['id']}/finish", headers=eve).status_code == 404
    assert client.get("/aptitude", headers=eve).json() == {"tests": []}


def test_nothing_comes_back_over_six_tests(client, db_factory):  # noqa: F811
    headers, user_id = signup(client)
    for _ in range(6):
        state = start(client, headers, mode="practice", sections=["numerical", "logical", "pseudocode"])
        while not state["finished"]:
            state = reply(client, headers, state, 0).json()
    db = db_factory()
    prints = [fingerprint(q) for t in db.query(AptitudeTest).filter(AptitudeTest.user_id == user_id) for q in t.asked]
    db.close()
    assert len(prints) == 60 == len(set(prints))
    assert len(client.get("/user/me/export", headers=headers).json()["aptitude_tests"]) == 6
