# backend/grader_eval/report.py
#
#   python -m grader_eval.report            # writes reports/grader_eval.json from the data files
#   python -m grader_eval.report --check    # CI: the committed report must match the data, and pass the gate
#
# Inputs (grader_eval/data/):
#   items.jsonl        {"id", "question", "answer"}
#   labels.csv         item_id, rater (A or B), one column per dimension (0-10)
#   predictions.jsonl  {"item_id", "run", <dimension>: score, ...}   written by grader_eval.run_grader
# gate.json (optional): {"min_model_qwk": 0.6, "max_gap_below_ceiling": 0.1}, set once real data exists.
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np

from grader_eval.agreement import DIMENSIONS, Scores, evaluate

HERE = Path(__file__).parent
DATA = HERE / "data"
REPORT = HERE.parent / "reports" / "grader_eval.json"


def load(data: Path = DATA) -> dict[str, Scores] | None:
    labels_path, preds_path = data / "labels.csv", data / "predictions.jsonl"
    if not labels_path.exists() or not preds_path.exists():
        return None
    human: dict[tuple[str, str], dict] = {}
    with labels_path.open(encoding="utf8") as f:
        for row in csv.DictReader(f):
            human[(row["item_id"], row["rater"].strip().upper())] = row
    preds: dict[tuple[str, int], dict] = {}
    for line in preds_path.read_text(encoding="utf8").splitlines():
        if line.strip():
            p = json.loads(line)
            preds[(str(p["item_id"]), int(p["run"]))] = p
    runs = sorted({r for _, r in preds})
    items = sorted(i for (i, r) in human if r == "A" and (i, "B") in human and all((i, k) in preds for k in runs))
    if len(items) < 2:
        return None
    return {
        d: Scores(
            human_a=np.array([float(human[(i, "A")][d]) for i in items]),
            human_b=np.array([float(human[(i, "B")][d]) for i in items]),
            model=np.array([[float(preds[(i, k)][d]) for i in items] for k in runs]),
        )
        for d in DIMENSIONS
    }


def build(data: Path = DATA) -> dict:
    scores = load(data)
    if scores is None:
        return {"status": "not measured yet: needs two human raters' labels and grader predictions (see README)"}
    return {"status": "measured", "dimensions": {d: evaluate(s) for d, s in scores.items()}}


def gate_failures(report: dict, gate: dict) -> list[str]:
    fails = []
    for d, r in report.get("dimensions", {}).items():
        if "min_model_qwk" in gate and r["model_qwk"] < gate["min_model_qwk"]:
            fails.append(f"{d}: model kappa {r['model_qwk']} < {gate['min_model_qwk']}")
        if "max_gap_below_ceiling" in gate and r["gap"] < -gate["max_gap_below_ceiling"]:
            fails.append(f"{d}: {-r['gap']:.3f} below the human ceiling (allowed {gate['max_gap_below_ceiling']})")
    return fails


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    report = build()
    if args.check:
        committed = json.loads(REPORT.read_text(encoding="utf8")) if REPORT.exists() else None
        if committed != report:
            sys.exit("reports/grader_eval.json is out of date with grader_eval/data: run python -m grader_eval.report")
        gate_path = HERE / "gate.json"
        fails = gate_failures(report, json.loads(gate_path.read_text()) if gate_path.exists() else {})
        if fails:
            sys.exit("grader below the gate:\n  " + "\n  ".join(fails))
        print("grader report matches its data" + ("" if report["status"] == "measured" else f" ({report['status']})"))
        return
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
