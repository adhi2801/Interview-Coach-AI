# The bookkeeping of grader_eval/ordering.py, with made-up scores: no model is called.

import pytest
from grader_eval.ordering import BAR, QUESTIONS, summarise

GOOD = {"weak": 2.0, "average": 5.0, "strong": 8.5, "padded": 3.0}


def scores(change=None, runs=2, wobble=0.2):
    out = {(q, lv): [s + wobble * r for r in range(runs)] for q in QUESTIONS for lv, s in GOOD.items()}
    return out | (change or {})


def test_a_good_grader_passes():
    r = summarise(scores(), 64)
    assert r["passes"] and r["misses"] == [] and r["pairs"] == 24 and r["ordered"] == 1.0
    assert (r["gap"], r["spread"], r["failed"]) == (6.5, 0.2, 0.0)


@pytest.mark.parametrize(("change", "asked", "missed"), [
    ({("cache", "strong"): [1.0, 1.0]}, 64, ["ordered"]),
    ({("cache", "padded"): [9.0, 9.0]}, 64, ["padded_below_average"]),
    ({("cache", "weak"): []}, 64, ["failed"]),
])
def test_each_fault_is_named(change, asked, missed):
    assert summarise(scores(change), asked)["misses"] == missed


def test_equal_scores_are_not_an_order_and_one_run_has_no_spread():
    flat = {(q, lv): [5.0] for q in QUESTIONS for lv in GOOD}
    r = summarise(flat, 32)
    assert r["ordered"] == 0.0 and set(r["misses"]) == {"ordered", "gap", "padded_below_average", "spread"}


def test_nothing_came_back():
    r = summarise({(q, lv): [] for q in QUESTIONS for lv in GOOD}, 32)
    assert set(r["misses"]) == set(BAR)


def test_padded_answers_are_long_enough_to_tempt():
    for _, answers in QUESTIONS.values():
        assert set(answers) == set(GOOD) and len(answers["padded"]) > 1.5 * len(answers["average"])
