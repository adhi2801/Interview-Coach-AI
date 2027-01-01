# start.py does the database work once, and again when a file behind it changes.

import bcrypt
import pytest
import start
from api.routes import auth


@pytest.fixture
def started(monkeypatch):
    ran, marks = [], {}

    def prepare(now):
        ran.append("prepare")
        marks["database"] = now
    monkeypatch.setattr(start, "prepare", prepare)
    monkeypatch.setattr(start, "prepared", lambda now: marks.get("database") == now)
    monkeypatch.setattr(start.os, "execv", lambda program, args: ran.append("serve"))
    return ran


def test_the_second_start_goes_straight_to_serving(started):
    start.main()
    start.main()
    assert started == ["prepare", "serve", "serve"]


def test_a_changed_file_is_noticed(tmp_path):
    (tmp_path / "data").mkdir()
    problems = tmp_path / "data" / "verified_problems.json"
    problems.write_text("[]")
    before = start.fingerprint(tmp_path)
    assert start.fingerprint(tmp_path) == before
    problems.write_text("[1]")
    assert start.fingerprint(tmp_path) != before


def test_a_failed_step_stops_the_start_and_leaves_no_mark(monkeypatch):
    monkeypatch.setattr(start, "STEPS", (("no_such_module_here",),))
    monkeypatch.setattr(start, "connect", lambda: pytest.fail("no mark after a failure"))
    with pytest.raises(start.subprocess.CalledProcessError):
        start.prepare("x")


def test_an_unknown_email_takes_as_long_to_refuse_as_a_known_one():
    cost = bcrypt.gensalt().split(b"$")[2]
    assert auth._DUMMY_HASH.encode().split(b"$")[2] == cost
