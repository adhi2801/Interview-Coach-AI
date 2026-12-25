# backend/tests/test_problem_writer.py
# A new coding problem is kept only if running it proves it. One sound problem
# passes; each way of being broken is caught. Programs here are written by
# hand, so they run directly; model-written ones only ever run in Docker.

import json
import sys

import numpy as np
import pytest

import llm
from problem_bank import writer
from problem_bank.writer import HARNESS, Rejected, judge, run_harness, write_one

# Longest stretch of requests whose total stays within a budget.
SOLUTION = """
n, budget = map(int, input().split())
xs = list(map(int, input().split()))
best = left = total = 0
for right, x in enumerate(xs):
    total += x
    while total > budget:
        total -= xs[left]
        left += 1
    best = max(best, right - left + 1)
print(best)
"""
BRUTE = """
n, budget = map(int, input().split())
xs = list(map(int, input().split()))
best = 0
for i in range(n):
    for j in range(i, n):
        if sum(xs[i:j + 1]) <= budget:
            best = max(best, j - i + 1)
print(best)
"""
MAKE = """
def make(rng, size):
    n = 1 + size * (1 if size <= 10 else 25)
    return "%d %d\\n%s" % (n, rng.randint(1, 20 + 5 * n), " ".join(str(rng.randint(1, 20)) for _ in range(n)))
"""
CHECK = """
def valid(text):
    try:
        head, row = text.split("\\n")
        n, budget = map(int, head.split())
        xs = list(map(int, row.split()))
    except ValueError:
        return False
    return 1 <= n == len(xs) <= 5000 and 1 <= budget <= 10**9 and all(1 <= x <= 20 for x in xs)
"""
JOB = {"solution": SOLUTION, "brute": BRUTE, "make_input": MAKE, "check_input": CHECK,
       "samples": ["3 5\n2 3 4", "1 1\n9"], "small": 16, "large": 1}


def run_here(job):
    return run_harness([sys.executable, "-I", "-c", HARNESS], job, 60)


@pytest.fixture(scope="module")
def sound():
    return run_here(JOB)


def test_a_sound_problem_keeps_its_tests(sound):
    tests = judge(sound, difficulty=6)
    assert len(tests) == writer.KEPT_TESTS
    assert tests[:2] == [{"input": "3 5\n2 3 4", "expected_output": "2"}, {"input": "1 1\n9", "expected_output": "0"}]
    assert max(len(t["input"]) for t in tests) > 1000  # a large case is among them


def spoiled(report, kind, **change):
    copy = json.loads(json.dumps(report))
    for case in copy["cases"]:
        if case["kind"] == kind:
            for key, value in change.items():
                case[key] = {**case[key], **value} if isinstance(value, dict) else value
    return copy


@pytest.mark.parametrize("kind, change, why", [
    ("small", {"valid": False}, "break its own rules"),
    ("small", {"brute": {"out": "-7"}}, "disagree"),
    ("small", {"brute": {"out": None}}, "simple solution failed"),
    ("small", {"solution": {"out": "1"}, "brute": {"out": "1"}}, "same answer"),
    ("large", {"solution": {"s": 3.0}}, "too slow"),
    ("large", {"brute": {"out": "-7"}}, "large input"),
    ("large", {"input": "1" * 70_000}, "too big"),
])
def test_each_way_of_being_broken_is_caught(sound, kind, change, why):
    with pytest.raises(Rejected, match=why):
        judge(spoiled(sound, kind, **change), difficulty=3)


def test_a_check_that_accepts_anything_is_caught():
    with pytest.raises(Rejected, match="broken input"):
        judge(run_here({**JOB, "check_input": "def valid(text):\n    return True", "small": 1, "large": 0}), 3)


def test_from_the_middle_levels_the_obvious_way_must_not_do(sound):
    quick = spoiled(sound, "large", brute={"out": next(c for c in sound["cases"] if c["kind"] == "large")["solution"]["out"], "s": 0.06},
                    solution={"s": 0.05})
    assert judge(quick, difficulty=3)
    with pytest.raises(Rejected, match="nothing to find"):
        judge(quick, difficulty=6)


def test_a_broken_input_maker_is_a_rejection_not_a_crash():
    with pytest.raises(Rejected, match="input maker"):
        run_here({**JOB, "make_input": "def make(rng, size):\n    raise KeyError('x')"})


WRITTEN = {
    "title": "Calls Within Budget", "topic": "sliding window", "description": "Find the longest stretch.", "input_format": "n b",
    "output_format": "one number", "constraints": ["n <= 5000"], "insight": "secret trick", "time_complexity_target": "O(n)",
    "space_complexity_target": "O(1)", "samples": JOB["samples"], "solution": SOLUTION, "make_input": MAKE, "check_input": CHECK,
}
SEED = {"title": "Old One", "description": "Something else.", "difficulty": 6}


@pytest.fixture
def replies(monkeypatch):
    calls = []

    def reply(client, *, feature, messages, validate, **_):
        calls.append((feature, messages[0]["content"]))
        return validate(dict(WRITTEN) if feature == "problem_write" else {"program": BRUTE})
    monkeypatch.setattr(llm, "complete_json", reply)
    return calls


def test_the_second_model_sees_only_the_statement(replies, sound):
    problem = write_one(None, SEED, 6, [SEED], lambda job: sound, lambda texts: np.eye(len(texts)))
    [_, (feature, seen)] = replies
    assert feature == "problem_brute" and "Find the longest stretch." in seen
    assert "secret trick" not in seen and "while total" not in seen
    assert problem["slug"] == "calls-within-budget" and len(problem["test_cases"]) == writer.KEPT_TESTS


def test_a_near_copy_is_dropped_before_anything_runs(replies):
    with pytest.raises(Rejected, match="too close to 'Old One'"):
        write_one(None, SEED, 6, [SEED], lambda job: pytest.fail("ran"), lambda texts: np.ones((len(texts), 3)))
    assert len(replies) == 1


def test_different_models_write_and_solve():
    from llm import groq
    assert groq.model_for("problem_write") != groq.model_for("problem_brute")


def test_nothing_unread_is_published(tmp_path, monkeypatch):
    from scripts import write_problems as w
    monkeypatch.setattr(w, "DATA", tmp_path)
    monkeypatch.setattr(w, "TO_READ", tmp_path / "problems_to_read.json")
    monkeypatch.setattr(w, "PUBLISHED", tmp_path / "verified_problems_written.json")
    w.save(w.TO_READ, [{"slug": "a"}, {"slug": "b"}])
    assert w.bank() == []  # what the deploy loads
    w.publish("a")
    assert w.bank() == [{"slug": "a"}] and w.load(w.TO_READ) == [{"slug": "b"}]
    with pytest.raises(SystemExit):
        w.publish("a")
