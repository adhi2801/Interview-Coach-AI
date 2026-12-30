# backend/tests/test_people.py
# The comparison with human markers: the scales, the sample and the figures.

import json

import numpy as np
from grader_eval.people import BANDS, REPORTS, compare, out_of_ten, sample


def test_exams_were_marked_out_of_ten_and_assignments_out_of_five():
    assert out_of_ten({"id": "E11.Q01.A02", "score_grader_1": 8.0}, 1) == 8.0
    assert out_of_ten({"id": "E03.Q01.A02", "score_grader_2": 4.0}, 2) == 8.0


def test_the_sample_is_the_same_every_time_and_takes_a_third_from_each_band():
    rows = [{"id": f"E01.{i:03}", "score_avg": i % 11 / 2, "student_answer": "x"} for i in range(200)]
    chosen = sample(rows, 5)
    assert chosen == sample(rows[::-1], 5)
    assert [sum(low <= r["score_avg"] < high for r in chosen) for low, high in BANDS] == [5, 5, 5]


def test_a_grader_like_the_people_passes_and_a_random_one_does_not():
    rng = np.random.default_rng(1)
    true = rng.uniform(1, 9, 120)
    one, two, good = (np.clip(true + rng.normal(0, 1, 120), 0, 10) for _ in range(3))
    assert compare(one, two, good, 200)["passed"]
    assert not compare(one, two, rng.uniform(0, 10, 120), 200)["passed"]


def test_the_published_report_matches_its_own_marks():
    report = json.loads((REPORTS / "people.json").read_text(encoding="utf8"))
    again = compare(*(np.array([m[k] for m in report["marks"]], dtype=float) for k in ("person_1", "person_2", "grader")))
    assert {k: report[k] for k in again} == again
    assert not {"student_answer", "question"} & set(report["marks"][0])
