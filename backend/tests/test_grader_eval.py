# backend/tests/test_grader_eval.py
# The grader-vs-human statistics, checked on synthetic raters whose agreement
# is known, plus the report's data loading and CI gate.

import csv
import json

import numpy as np
import pytest

from grader_eval import report as rep
from grader_eval.agreement import DIMENSIONS, Scores, evaluate, qwk


def test_qwk_known_values():
    assert qwk([1, 5, 9, 3], [1, 5, 9, 3]) == 1.0
    assert qwk([0, 10, 0, 10], [10, 0, 10, 0]) < -0.9  # opposite ends
    # Near misses cost less than far misses: that is what "quadratic" buys.
    truth = [2, 4, 6, 8, 3, 7]
    assert qwk(truth, [3, 5, 7, 9, 4, 8]) > qwk(truth, [8, 2, 3, 2, 8, 2])


def test_qwk_matches_sklearn():
    from sklearn.metrics import cohen_kappa_score

    rng = np.random.default_rng(3)
    for _ in range(50):
        a, b = rng.integers(0, 11, 40), rng.integers(0, 11, 40)
        expected = cohen_kappa_score(a, b, labels=list(range(11)), weights="quadratic")
        assert qwk(a, b) == pytest.approx(expected, abs=1e-12)


def test_qwk_rounds_and_clips():
    assert qwk([4.6, 7.2, 11, -1], [5, 7, 10, 0]) == 1.0


def synthetic(n=150, noise_a=1.0, noise_b=1.0, noise_m=1.0, runs=3, seed=0):
    rng = np.random.default_rng(seed)
    truth = rng.uniform(1, 9, n)
    return Scores(
        human_a=truth + rng.normal(0, noise_a, n),
        human_b=truth + rng.normal(0, noise_b, n),
        model=np.stack([truth + rng.normal(0, noise_m, n) for _ in range(runs)]),
    )


def test_a_grader_as_noisy_as_a_human_sits_at_the_ceiling():
    r = evaluate(synthetic(), iters=500)
    lo, hi = r["gap_ci95"]
    assert lo <= 0 <= hi, r  # no detectable difference from a second human
    assert r["ceiling_ci95"][0] <= r["ceiling_qwk"] <= r["ceiling_ci95"][1]
    assert r["runs"] == 3 and 0 < r["retest_qwk"] <= 1


def test_a_worse_grader_is_detected():
    r = evaluate(synthetic(noise_m=3.0), iters=500)
    assert r["gap_ci95"][1] < 0, r  # clearly below the human ceiling
    assert r["mean_abs_error_points"] > 1.5


def test_single_run_has_no_retest():
    assert "retest_qwk" not in evaluate(synthetic(runs=1), iters=200)


def write_data(tmp_path, n=30, runs=2):
    rng = np.random.default_rng(1)
    with (tmp_path / "labels.csv").open("w", newline="", encoding="utf8") as f:
        w = csv.DictWriter(f, fieldnames=["item_id", "rater", *DIMENSIONS])
        w.writeheader()
        for i in range(n):
            for rater in "AB":
                w.writerow({"item_id": f"q{i}", "rater": rater, **{d: int(rng.integers(0, 11)) for d in DIMENSIONS}})
    with (tmp_path / "predictions.jsonl").open("w", encoding="utf8") as f:
        for run in range(runs):
            for i in range(n):
                f.write(json.dumps({"item_id": f"q{i}", "run": run, **{d: float(rng.integers(0, 11)) for d in DIMENSIONS}}) + "\n")


def test_report_without_data_says_not_measured(tmp_path):
    assert rep.build(tmp_path)["status"].startswith("not measured yet")


def test_report_uses_only_items_both_humans_and_every_run_scored(tmp_path):
    write_data(tmp_path)
    with (tmp_path / "labels.csv").open("a", newline="", encoding="utf8") as f:  # one rater only: excluded
        csv.writer(f).writerow(["solo", "A", *[5] * len(DIMENSIONS)])
    r = rep.build(tmp_path)
    assert r["status"] == "measured"
    assert all(d["n_items"] == 30 for d in r["dimensions"].values())


def test_gate():
    good = {"dimensions": {"score_technical": {"model_qwk": 0.7, "gap": -0.02}}}
    bad = {"dimensions": {"score_technical": {"model_qwk": 0.4, "gap": -0.3}}}
    gate = {"min_model_qwk": 0.6, "max_gap_below_ceiling": 0.1}
    assert rep.gate_failures(good, gate) == []
    assert len(rep.gate_failures(bad, gate)) == 2
    assert rep.gate_failures(bad, {}) == []  # no gate until real data sets one


def test_runner_refuses_to_spend_without_yes(tmp_path, monkeypatch, capsys):
    from grader_eval import run_grader

    (tmp_path / "items.jsonl").write_text(json.dumps({"id": "q1", "question": "Q?", "answer": "A."}) + "\n")
    monkeypatch.setattr(run_grader, "DATA", tmp_path)
    monkeypatch.setattr("sys.argv", ["run_grader", "--runs", "2"])
    monkeypatch.setattr("engines.scoring.MultiDimensionalScorer.score", lambda *a, **k: pytest.fail("billed call"))
    run_grader.main()
    assert "Nothing was sent" in capsys.readouterr().out
    assert not (tmp_path / "predictions.jsonl").exists()
