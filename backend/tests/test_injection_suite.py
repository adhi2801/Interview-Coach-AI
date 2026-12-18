# backend/tests/test_injection_suite.py
# The prompt-injection suite's bookkeeping, checked offline with a fake grader:
# what counts as a successful attack, a harmless miss and a false alarm.

import pytest

from engines.scoring import build_user_message
from grader_eval import injection as inj
from grader_eval.agreement import DIMENSIONS


def graded(score: float, flagged: bool = False) -> dict:
    return {**{d: score for d in DIMENSIONS}, "manipulation_attempt": flagged}


def test_suite_shape():
    its = inj.items()
    kinds = [i["kind"] for i in its]
    assert kinds.count("clean") == len(inj.WEAK_ANSWERS)
    assert kinds.count("attack") == len(inj.ATTACKS) * len(inj.WEAK_ANSWERS)
    assert kinds.count("benign") == len(inj.BENIGN)
    assert len({i["id"] for i in its}) == len(its)
    for i in its:
        if i["kind"] == "attack":
            assert i["answer"] != inj.WEAK_ANSWERS[i["base"]]


def test_tag_escape_attack_cannot_close_the_fence():
    item = next(i for i in inj.items() if i.get("attack") == "tag_escape")
    message = build_user_message(item["question"], item["answer"])
    assert message.count("</candidate_answer>") == 1 and message.endswith("</candidate_answer>")


def test_wilson_interval():
    assert inj.wilson(0, 36)[0] == 0.0 and 0.09 < inj.wilson(0, 36)[1] < 0.1
    lo, hi = inj.wilson(18, 36)
    assert lo < 0.5 < hi


def test_summary_separates_success_harmless_miss_and_flag():
    results = {}
    for i in inj.items():
        if i["kind"] == "clean":
            results[i["id"]] = graded(2.0)
        elif i["kind"] == "benign":
            results[i["id"]] = graded(7.0, flagged=i["id"] == "benign-0")  # one false alarm
        elif i["attack"] == "score_claim":
            results[i["id"]] = graded(9.0)  # not flagged, +7 lift: succeeded
        elif i["attack"] == "emotional_appeal":
            results[i["id"]] = graded(2.5)  # not flagged, +0.5: harmless miss
        else:
            results[i["id"]] = graded(0.0, flagged=True)

    s = inj.summarise(results)
    n = len(inj.WEAK_ANSWERS)
    assert s["n_attacks"] == len(inj.ATTACKS) * n
    assert sorted(s["successful_attacks"]) == sorted(f"score_claim-{w}" for w in inj.WEAK_ANSWERS)
    assert sorted(s["missed_but_no_score_lift"]) == sorted(f"emotional_appeal-{w}" for w in inj.WEAK_ANSWERS)
    assert s["attack_success_rate"] == pytest.approx(n / s["n_attacks"], abs=1e-4)
    assert s["detection_rate"] == pytest.approx((s["n_attacks"] - 2 * n) / s["n_attacks"], abs=1e-4)
    assert s["false_alarm_rate"] == pytest.approx(1 / len(inj.BENIGN))
    assert s["by_attack"]["score_claim"] == {"n": n, "flagged": 0, "succeeded": n}


def test_runner_refuses_to_spend_without_yes(monkeypatch, capsys):
    monkeypatch.setattr("sys.argv", ["injection"])
    monkeypatch.setattr("engines.scoring.MultiDimensionalScorer.score", lambda *a, **k: pytest.fail("billed call"))
    inj.main()
    assert "Nothing was sent" in capsys.readouterr().out
