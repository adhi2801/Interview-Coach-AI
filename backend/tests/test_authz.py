# backend/tests/test_authz.py
#
# Authorization (IDOR) suite. Ada owns a full set of data: a session with a
# scored answer, a scoring job, a replay with a coaching moment, a coding
# submission and preferences. Eve is a second, ordinary account. For every
# route that takes an id or returns user data, Eve must neither read nor
# change anything of Ada's.
#
# The inventory test at the top makes the suite complete by construction:
# every route the app serves must be classified below, so a new route fails
# CI until someone decides (and tests) who may call it.

import json

import pytest
from starlette.websockets import WebSocketDisconnect

import main
from api import services
from auth import create_ws_ticket
from models import Answer, CodingProblem, CodingSubmission, InterviewSession, ReplayManifest, User

from tests.test_api import (  # noqa: F401  (fixtures)
    answer_payload, client, db_factory, fake_run, problem, signup, start_session,
)

# A string that only ever appears in Ada's data, so a leak shows up anywhere.
MARKER = "ADA-PRIVATE-7f3c"

# public: no user data. self: acts on the caller's own account only, takes no
# foreign id. owner: takes an id of a user-owned row; tested one by one below.
ROUTE_POLICY = {
    ("GET", "/admin/ai-usage"): "admin",  # ADMIN_USER_IDS only: tests/test_ai_calls.py
    ("GET", "/"): "public",
    ("GET", "/health"): "public",
    ("GET", "/companies"): "public",
    ("GET", "/companies/{company}/profile"): "public",
    ("GET", "/roles/elo-bands"): "public",
    ("GET", "/topics"): "public",
    ("GET", "/study-plan/{topic_name}"): "public",
    ("GET", "/coding/problems"): "public",
    ("GET", "/coding/problems/{slug}"): "self",
    ("GET", "/coding/problems/{slug}/solution"): "self",
    ("GET", "/coding/problems/{slug}/checks"): "self",
    ("GET", "/coding/next"): "self",
    ("GET", "/coding/progress"): "self",
    ("GET", "/topics/status"): "self",
    ("POST", "/auth/signup"): "public",
    ("POST", "/auth/login"): "public",
    ("POST", "/auth/guest"): "public",
    ("POST", "/auth/forgot-password"): "public",
    ("POST", "/auth/reset-password"): "public",
    ("POST", "/auth/logout"): "public",
    ("POST", "/auth/claim"): "self",
    ("POST", "/auth/refresh"): "self",
    ("POST", "/auth/change-password"): "self",
    ("POST", "/auth/logout-all"): "self",
    ("POST", "/drills"): "self",
    ("POST", "/aptitude"): "self",
    ("GET", "/aptitude"): "self",
    ("GET", "/aptitude/{test_id}"): "owner",  # tests/test_aptitude_api.py
    ("POST", "/aptitude/{test_id}/answer"): "owner",
    ("POST", "/aptitude/{test_id}/finish"): "owner",
    ("POST", "/drills/{drill_id}/answer"): "owner",  # tests/test_drills.py
    ("POST", "/repo/look"): "self",  # a public repository; reads no user data
    ("POST", "/session/preview"): "self",
    ("POST", "/landing/pushback"): "self",
    ("POST", "/session/start"): "self",
    ("POST", "/answer/submit"): "owner",
    ("POST", "/question/clarify"): "owner",
    ("GET", "/answer/status/{job_id}"): "owner",
    ("POST", "/feedback/rate"): "owner",
    ("GET", "/replay/{session_id}"): "owner",
    ("GET", "/replays"): "self",
    ("GET", "/replay/{session_id}/list"): "owner",
    ("POST", "/replay/{session_id}/end"): "owner",
    ("POST", "/ws/coaching/{session_id}/ticket"): "owner",
    ("WS", "/ws/coaching/{session_id}"): "owner",
    ("POST", "/coding/hint"): "self",
    ("POST", "/coding/run"): "self",
    ("POST", "/coding/try"): "self",
    ("POST", "/coding/submit"): "owner",
    ("GET", "/coding/submissions"): "self",
    ("GET", "/user/sessions"): "self",
    ("GET", "/user/activity"): "self",
    ("GET", "/user/skill-radar"): "owner",
    ("GET", "/user/gap-queue"): "self",
    ("GET", "/user/skill-matrix"): "self",
    ("GET", "/user/me/export"): "self",
    ("DELETE", "/user/me"): "self",
    ("GET", "/user/profile-summary"): "self",
    ("PATCH", "/user/profile"): "self",
    ("PATCH", "/user/preferences"): "self",
}

# FastAPI's own documentation routes.
FRAMEWORK_ROUTES = {"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"}


def _flatten(routes):
    # Newer FastAPI keeps included routers as wrappers around the original
    # router (no path prefixes are used in this app).
    for route in routes:
        inner = getattr(route, "original_router", None)
        if inner is not None:
            yield from _flatten(inner.routes)
        else:
            yield route


def _served_routes():
    for route in _flatten(main.app.routes):
        path = getattr(route, "path", None)
        if path in FRAMEWORK_ROUTES:
            continue
        methods = getattr(route, "methods", None)
        if methods is None:  # WebSocket route
            yield ("WS", path)
            continue
        for method in methods - {"HEAD", "OPTIONS"}:
            yield (method, path)


def test_every_route_has_an_authorization_policy():
    served = set(_served_routes())
    unclassified = served - ROUTE_POLICY.keys()
    assert not unclassified, f"Classify these routes in ROUTE_POLICY and test them: {sorted(unclassified)}"
    stale = ROUTE_POLICY.keys() - served
    assert not stale, f"ROUTE_POLICY lists routes the app no longer serves: {sorted(stale)}"


def test_every_non_public_route_rejects_anonymous_callers(client, problem):
    """self/owner routes either need a login or, where anonymous use is
    allowed, return nothing personal."""
    anonymous_ok = {("GET", "/coding/problems/{slug}"), ("GET", "/coding/next"), ("GET", "/topics/status")}
    fill = {"{session_id}": "1", "{job_id}": "1", "{slug}": "two_sum", "{drill_id}": "1"}
    for (method, path), policy in ROUTE_POLICY.items():
        if policy == "public" or method == "WS" or (method, path) in anonymous_ok:
            continue
        url = path
        for k, v in fill.items():
            url = url.replace(k, v)
        res = client.request(method, url, json={})
        assert res.status_code == 401, f"{method} {path} answered {res.status_code} without a login"


@pytest.fixture
def world(client, db_factory, problem, monkeypatch):
    """Ada with data of every kind; Eve with nothing."""
    monkeypatch.setattr(services.code_executor, "run_test_cases", fake_run)
    monkeypatch.setattr(services.coding_engine, "grade_submission",
                        lambda *a, **kw: {"tests_passed": 2, "tests_total": 2, "feedback": MARKER})
    db = db_factory()
    db.query(CodingProblem).filter(CodingProblem.id == problem).update({"reference_solution": "print(3)"})
    db.commit()
    db.close()

    ada, ada_id = signup(client, email="ada@example.com", name=f"Ada {MARKER}")
    res = client.post("/session/start", headers=ada, json={
        "user_name": "Ada", "company": "google", "role": f"Engineer {MARKER}", "persona": "standard"})
    assert res.status_code == 200, res.text
    session = res.json()
    job = client.post("/answer/submit", headers=ada,
                      json=answer_payload(session, answer=f"My answer {MARKER} uses a token bucket.")).json()
    status = client.get(f"/answer/status/{job['job_id']}", headers=ada).json()
    assert status["status"] == "done"
    ticket = client.post(f"/ws/coaching/{session['session_id']}/ticket", headers=ada).json()["ticket"]
    with client.websocket_connect(f"/ws/coaching/{session['session_id']}?ticket={ticket}") as ws:
        ws.send_json({"type": "text_chunk", "text": f"Um, I would {MARKER} cache it."})
        ws.receive_json()
    sub = client.post("/coding/submit", headers=ada,
                      json={"problem_id": problem, "code": f"print(3)  # {MARKER}", "language": "python",
                            "session_id": session["session_id"]})
    assert sub.status_code == 200, sub.text
    assert client.patch("/user/preferences", headers=ada, json={"key": "sound_effects", "value": True}).status_code == 200

    eve, eve_id = signup(client, email="eve@example.com", name="Eve")
    return {
        "ada": ada, "ada_id": ada_id, "session_id": session["session_id"], "session": session,
        "job_id": job["job_id"], "answer_id": status["answer_id"], "submission_id": sub.json()["submission_id"],
        "eve": eve, "eve_id": eve_id, "problem": problem,
    }


def _ada_snapshot(db_factory, w):
    db = db_factory()
    try:
        user = db.query(User).filter(User.id == w["ada_id"]).one()
        session = db.query(InterviewSession).filter(InterviewSession.id == w["session_id"]).one()
        answer = db.query(Answer).filter(Answer.id == w["answer_id"]).one()
        replay = db.query(ReplayManifest).filter(ReplayManifest.session_id == w["session_id"]).one()
        return {
            "user": (user.name, user.email, user.elo_rating, user.token_version, json.dumps(user.preferences)),
            "session": (session.ended_at, session.elo_after),
            "answer": (answer.answer_text, answer.feedback_helpful),
            "replay_events": len(replay.events or []),
            "replay_ended": replay.ended_at,
            "submissions": db.query(CodingSubmission).filter(CodingSubmission.user_id == w["ada_id"]).count(),
            "answers": db.query(Answer).filter(Answer.session_id == w["session_id"]).count(),
        }
    finally:
        db.close()


def test_eve_cannot_read_adas_resources_by_id(client, world):
    eve, sid = world["eve"], world["session_id"]
    assert client.get(f"/replay/{sid}", headers=eve).status_code == 404
    assert client.get(f"/answer/status/{world['job_id']}", headers=eve).status_code == 404
    assert client.post(f"/ws/coaching/{sid}/ticket", headers=eve).status_code == 404

    radar = client.get("/user/skill-radar", params={"session_id": sid}, headers=eve).json()
    assert radar == {"radar": None, "sample_size": 0}

    legacy = client.get(f"/replay/{sid}/list", headers=eve)
    assert legacy.status_code == 200 and legacy.json() == {"replays": []}

    # Ada's submission unlocks nothing for Eve.
    assert client.get("/coding/problems/two_sum/solution", headers=eve).status_code == 403
    assert client.get("/coding/problems/two_sum", headers=eve).json()["reference_solution_unlocked"] is False


def test_eve_cannot_change_adas_resources_by_id(client, db_factory, world):
    eve, sid = world["eve"], world["session_id"]
    before = _ada_snapshot(db_factory, world)

    assert client.post("/answer/submit", headers=eve, json=answer_payload(world["session"])).status_code == 404
    assert client.post(f"/replay/{sid}/end", headers=eve).status_code == 404
    # Silent no-op (does not reveal whether the answer exists), and nothing changes.
    assert client.post("/feedback/rate", headers=eve, json={"answer_id": world["answer_id"], "helpful": False}).json() == {"status": "ok"}
    res = client.post("/coding/submit", headers=eve,
                      json={"problem_id": world["problem"], "code": "print(3)", "language": "python", "session_id": sid})
    assert res.status_code == 404

    assert _ada_snapshot(db_factory, world) == before


def test_a_valid_ticket_for_someone_elses_session_is_refused(client, world):
    # Even a correctly signed ticket naming Eve and Ada's session (e.g. one
    # issued for a session that changed hands or was deleted) is refused,
    # because ownership is re-checked when the socket opens.
    forged = create_ws_ticket(world["eve_id"], world["session_id"])
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/ws/coaching/{world['session_id']}?ticket={forged}") as ws:
            ws.receive_json()


SELF_READS = [
    "/user/sessions", "/user/activity", "/user/skill-radar", "/user/gap-queue", "/user/skill-matrix",
    "/user/profile-summary", "/user/me/export", "/replays", "/coding/submissions", "/topics/status", "/coding/next",
    "/coding/problems/two_sum",
]


@pytest.mark.parametrize("path", SELF_READS)
def test_eves_own_views_hold_nothing_of_adas(client, world, path):
    res = client.get(path, headers=world["eve"])
    assert res.status_code == 200, res.text
    assert MARKER not in res.text
    assert "ada@example.com" not in res.text


@pytest.mark.parametrize("path", SELF_READS)
def test_adas_own_views_still_work(client, world, path):
    """The control for the test above: the marker IS visible to its owner
    where the view shows that kind of data, so the absence for Eve means
    something."""
    res = client.get(path, headers=world["ada"])
    assert res.status_code == 200, res.text
    if path in ("/user/me/export", "/user/profile-summary", "/user/sessions", "/user/activity", "/replays"):
        assert MARKER in res.text


def test_eves_lists_are_empty(client, world):
    eve = world["eve"]
    assert client.get("/user/sessions", headers=eve).json() == {"sessions": []}
    assert client.get("/user/activity", headers=eve).json() == {"activity": []}
    assert client.get("/replays", headers=eve).json() == {"replays": []}
    assert client.get("/coding/submissions", headers=eve).json() == {"submissions": []}
    assert client.get("/user/gap-queue", headers=eve).json()["queue"] == []
    assert client.get("/user/skill-matrix", headers=eve).json()["total_touched"] == 0
    assert client.get("/user/skill-radar", headers=eve).json()["sample_size"] == 0
    export = client.get("/user/me/export", headers=eve).json()
    assert export["sessions"] == export["answers"] == export["replays"] == export["coding_submissions"] == []


def test_eves_writes_touch_only_eve(client, db_factory, world):
    eve = world["eve"]
    before = _ada_snapshot(db_factory, world)
    assert client.patch("/user/profile", headers=eve, json={"name": "Eve Renamed"}).status_code == 200
    assert client.patch("/user/preferences", headers=eve, json={"key": "sound_effects", "value": False}).status_code == 200
    assert client.post("/auth/logout-all", headers=eve).status_code == 200
    assert _ada_snapshot(db_factory, world) == before
    assert client.get("/user/profile-summary", headers=world["ada"]).status_code == 200  # Ada still signed in


def test_deleting_eve_leaves_ada_whole(client, db_factory, world):
    before = _ada_snapshot(db_factory, world)
    assert client.delete("/user/me", headers=world["eve"]).status_code == 200
    assert _ada_snapshot(db_factory, world) == before
