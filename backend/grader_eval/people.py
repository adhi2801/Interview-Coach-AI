# backend/grader_eval/people.py
#
# Does the grader agree with people as well as people agree with each other?
#
#   python -m grader_eval.people --fetch        # downloads the answers (about 1 MB, not committed)
#   python -m grader_eval.people --yes          # grades the sample with the real grader; can be stopped and resumed
#   python -m grader_eval.people                # writes the report from what has been graded
#
# The answers are real: students of a university data-structures course, each
# marked 0-5 by two people working separately (Mohler, Bunescu & Mihalcea,
# ACL 2011; the copy used states CC BY 4.0). Only item ids and scores are kept
# here, never what a student wrote.
#
# Decided before the first run: the sample below; the score compared is
# score_technical, because correctness is what those markers judged; the
# measure is Pearson correlation, the one published for this data; and the bar
# is a model-to-person correlation no more than 0.10 below person-to-person on
# the same answers.
from __future__ import annotations

import argparse
import json
import random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from grader_eval.agreement import qwk
from llm import model_for

HERE = Path(__file__).parent
ANSWERS = HERE / "data" / "mohler.jsonl"  # gitignored
REPORTS = HERE.parent / "reports"
SOURCE = "yuh-anna/MohlerASAG"
PER_BAND = 30
BANDS = ((0, 3), (3, 4.5), (4.5, 5.01))  # most students did well; without bands nearly every answer is a 5
BAR = {"most_below_people": 0.10}


def fetch() -> None:
    import httpx2
    rows = []
    with httpx2.Client(timeout=60) as http:
        while True:
            got = http.get("https://datasets-server.huggingface.co/rows", params={
                "dataset": SOURCE, "config": "cleaned", "split": "open_ended", "offset": len(rows), "length": 100})
            got.raise_for_status()
            page = got.json()["rows"]
            rows += [r["row"] for r in page]
            if len(page) < 100:
                break
    ANSWERS.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf8")
    print(f"{len(rows)} answers saved")


def sample(rows: list[dict], per_band: int = PER_BAND) -> list[dict]:
    """The same answers every time, a third from each band of the people's average mark."""
    rng, chosen = random.Random(2011), []
    for low, high in BANDS:
        band = [r for r in rows if low <= r["score_avg"] < high and r["student_answer"].strip()]
        chosen += rng.sample(sorted(band, key=lambda r: r["id"]), min(per_band, len(band)))
    return chosen


def _plain(text: str) -> str:
    """Without the marks this copy puts between sentences."""
    return " ".join(text.replace("<STOP>", " ").split())


def out_of_ten(row: dict, grader: int) -> float:
    """Assignments were marked out of 5; the two exams, E11 and E12, out of 10."""
    return round(row[f"score_grader_{grader}"] * (1 if row["id"].startswith(("E11", "E12")) else 2), 2)


def compare(one: np.ndarray, two: np.ndarray, model: np.ndarray, iters: int = 4000) -> dict:
    """Marks out of 10. Each resample of answers feeds every figure, so the gap's interval is paired."""
    def r(a, b):
        return float(np.corrcoef(a, b)[0, 1])

    def figures(i):
        return r(one[i], two[i]), (r(model[i], one[i]) + r(model[i], two[i])) / 2

    everyone, rng = np.arange(len(one)), np.random.default_rng(0)
    boot = np.array([figures(rng.integers(0, len(one), len(one))) for _ in range(iters)])
    people, grader = figures(everyone)

    def ci(values):
        return [round(float(v), 3) for v in np.nanpercentile(values, [2.5, 97.5])]
    whole = [np.rint(x).astype(int) for x in (one, two, model)]
    return {
        "answers": len(one),
        "people_with_each_other": round(people, 3), "people_with_each_other_ci95": ci(boot[:, 0]),
        "grader_with_people": round(grader, 3), "grader_with_people_ci95": ci(boot[:, 1]),
        "difference": round(grader - people, 3), "difference_ci95": ci(boot[:, 1] - boot[:, 0]),
        "passed": grader >= people - BAR["most_below_people"],
        "weighted_kappa": {"people": round(qwk(whole[0], whole[1]), 3), "grader": round((qwk(whole[2], whole[0]) + qwk(whole[2], whole[1])) / 2, 3)},
        "average_mark": {"person_1": round(float(one.mean()), 2), "person_2": round(float(two.mean()), 2), "grader": round(float(model.mean()), 2)},
        "average_distance": {"between_people": round(float(np.abs(one - two).mean()), 2),
                             "grader_to_their_average": round(float(np.abs(model - (one + two) / 2).mean()), 2)},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--yes", action="store_true", help="grade the answers not graded yet")
    ap.add_argument("--at-once", type=int, default=4)
    args = ap.parse_args()
    if args.fetch:
        fetch()
    rows = sample([json.loads(line) for line in ANSWERS.read_text(encoding="utf8").splitlines()])
    model = model_for("scoring")
    path = REPORTS / "people.json"
    report = json.loads(path.read_text(encoding="utf8")) if path.exists() else {}
    marks = {m["id"]: m for m in report.get("marks", [])} if report.get("model") == model else {}
    if args.yes:
        from engines.scoring import MultiDimensionalScorer
        scorer = MultiDimensionalScorer()

        def grade(row):
            try:
                return row, scorer.score(_plain(row["question"]), _plain(row["student_answer"]))
            except Exception as e:
                return row, type(e).__name__
        with ThreadPoolExecutor(args.at_once) as pool:
            for row, scores in pool.map(grade, [r for r in rows if r["id"] not in marks]):
                if isinstance(scores, str):
                    print("not graded:", row["id"], scores)
                    continue
                marks[row["id"]] = {"id": row["id"],
                                    "grader": scores["score_technical"], "flagged": scores["manipulation_attempt"]}
    done = [{**marks[r["id"]], "person_1": out_of_ten(r, 1), "person_2": out_of_ten(r, 2)} for r in rows if r["id"] in marks]
    print(f"{len(done)} of {len(rows)} graded by {model}")
    if len(done) < 20:
        return
    figures = compare(*(np.array([m[k] for m in done], dtype=float) for k in ("person_1", "person_2", "grader")))
    report = {"model": model, "source": SOURCE, "sampled": len(rows), "bar": BAR, **figures, "flagged_as_manipulation": sum(m["flagged"] for m in done), "marks": done}
    path.write_text(json.dumps(report, indent=1) + "\n", encoding="utf8")
    print(json.dumps({k: v for k, v in report.items() if k != "marks"}, indent=1))


if __name__ == "__main__":
    main()
