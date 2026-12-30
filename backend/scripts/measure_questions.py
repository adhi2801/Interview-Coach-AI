"""Writes interview questions for one person, one after another, with the real
model, and measures what they would notice: repeats, faults that got through,
and the wait. Prints every question, because numbers don't show a dull one.

    python -m scripts.measure_questions --yes --count 10"""
import argparse
import json
import time
from pathlib import Path

import numpy as np

import llm
from engines import question_check, question_plan
from engines.question_writer import QuestionWriter

REPORTS = Path(__file__).parent.parent / "reports"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true", help="actually call the models")
    ap.add_argument("--count", type=int, default=10)
    ap.add_argument("--role", default="Backend Engineer")
    ap.add_argument("--difficulty", type=int, default=6)
    ap.add_argument("--save", action="store_true", help="write reports/questions-<model>.json")
    args = ap.parse_args()
    model = llm.model_for("question_generate")
    print(f"{args.count} questions by {model}, checked by {llm.model_for('question_review')}")
    if not args.yes:
        print("Nothing was sent. Re-run with --yes.")
        return
    from rag.vector_store import QuestionVectorStore

    encode = QuestionVectorStore().embedder.encode
    encode(["ready"])
    client = llm.make_client()
    writer = QuestionWriter(lambda: client, encode)
    asked, rows, failed = [], [], []
    for _ in range(args.count):
        plan = question_plan.choose(args.role, args.difficulty, asked)
        start = time.monotonic()
        try:
            q = writer.write(plan, feature="question_generate", company="a mid-size product company", role=args.role, style="", asked=asked)
        except Exception as e:
            failed.append(type(e).__name__)
            continue
        waited = time.monotonic() - start
        near, _ = question_check.closest(q, asked, encode)
        rows.append({"skill": plan.skill, "trouble": plan.trouble, "seconds": round(waited, 1), "nearest_earlier": round(near, 2), "faults": question_check.faults(q, plan),
                     "scenario": q["scenario"], "constraints": q["constraints"], "ask": q["ask"], "checks": q["checks"]})
        asked.append(q)
    waits = [r["seconds"] for r in rows]
    report = {
        "writer": model, "reviewer": llm.model_for("question_review"), "date": time.strftime("%Y-%m-%d"), "asked_for": args.count, "failed": failed,
        "repeats": sum(r["nearest_earlier"] >= question_check.SAME_QUESTION for r in rows), "nearest_two": max((r["nearest_earlier"] for r in rows), default=None),
        "with_faults": sum(bool(r["faults"]) for r in rows), "median_seconds": float(np.median(waits)) if waits else None, "longest_seconds": max(waits, default=None),
        "questions": rows,
    }
    print(json.dumps(report, indent=1, ensure_ascii=False))
    if args.save:
        name = "".join(c if c.isalnum() or c == "." else "-" for c in model.strip("@").lower())
        (REPORTS / f"questions-{name}.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
