# backend/tests/test_problem_browser.py
# What the problem browser shows: your own best run, and a suggestion that isn't the open problem.

from models import CodingProblem, CodingSubmission

from tests.test_api import client, db_factory, signup  # noqa: F401  (fixtures)


def seed(db_factory, user_id):  # noqa: F811
    db = db_factory()
    a, b = (CodingProblem(slug=s, title=s, description="d", difficulty=4, topics=["arrays"]) for s in ("a", "b"))
    db.add_all([a, b])
    db.flush()
    db.add_all(CodingSubmission(user_id=user_id, problem_id=a.id, code="x", tests_passed=p, tests_total=t) for p, t in ((1, 4), (3, 4), (2, 4)))
    db.add(CodingSubmission(user_id=user_id, problem_id=b.id, code="x", tests_passed=5, tests_total=5))
    db.commit()
    ids = a.id, b.id
    db.close()
    return ids


def test_progress_is_the_best_run_and_only_yours(client, db_factory):  # noqa: F811
    headers, user_id = signup(client)
    a, b = seed(db_factory, user_id)
    assert client.get("/coding/progress", headers=headers).json()["problems"] == [
        {"id": a, "passed": 3, "total": 4, "solved": False}, {"id": b, "passed": 5, "total": 5, "solved": True}]
    other, _ = signup(client, email="grace@example.com", name="Grace")
    assert client.get("/coding/progress", headers=other).json() == {"problems": []}


def test_the_open_problem_is_suggested_only_when_nothing_else_is_left(client, db_factory):  # noqa: F811
    headers, user_id = signup(client)
    seed(db_factory, user_id)
    assert {client.get("/coding/next", headers=headers).json()["slug"] for _ in range(5)} == {"a"}  # b is solved
    assert client.get("/coding/next?besides=a", headers=headers).json()["slug"] == "a"
    other, _ = signup(client, email="grace@example.com", name="Grace")
    assert {client.get("/coding/next?besides=a", headers=other).json()["slug"] for _ in range(8)} == {"b"}
