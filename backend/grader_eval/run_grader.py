# backend/grader_eval/run_grader.py
#
#   python -m grader_eval.run_grader --runs 3            # prints the estimated cost and stops
#   python -m grader_eval.run_grader --runs 3 --yes      # calls the real grader (billed) and writes predictions.jsonl
#
# Runs the production grader (engines/scoring.py, same prompt, schema and
# model as the app) on every item, --runs times for the test-retest check.
from __future__ import annotations

import argparse
import json

from ai_budget import PRICES
from grader_eval.agreement import DIMENSIONS
from grader_eval.report import DATA
from llm import model_for

PROMPT_OVERHEAD_TOKENS = 450  # system prompt + fences
OUTPUT_TOKENS = 300


def estimate_usd(items: list[dict], runs: int) -> float:
    price_in, price_out = PRICES.get(model_for("scoring"), max(PRICES.values()))
    tokens_in = sum(PROMPT_OVERHEAD_TOKENS + (len(i["question"]) + len(i["answer"])) // 4 for i in items)
    return runs * (tokens_in * price_in + len(items) * OUTPUT_TOKENS * price_out) / 1e6


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--yes", action="store_true", help="actually call the API (billed)")
    args = ap.parse_args()
    items = [json.loads(line) for line in (DATA / "items.jsonl").read_text(encoding="utf8").splitlines() if line.strip()]
    cost = estimate_usd(items, args.runs)
    print(f"{len(items)} items x {args.runs} runs on {model_for("scoring")}: about ${cost:.2f}")
    if not args.yes:
        print("Nothing was sent. Re-run with --yes to call the grader.")
        return
    from engines.scoring import MultiDimensionalScorer

    scorer = MultiDimensionalScorer()
    with (DATA / "predictions.jsonl").open("w", encoding="utf8") as out:
        for run in range(args.runs):
            for item in items:
                s = scorer.score(item["question"], item["answer"])
                out.write(json.dumps({"item_id": item["id"], "run": run, **{d: s[d] for d in DIMENSIONS},
                                      "manipulation_attempt": s["manipulation_attempt"]}) + "\n")
            print(f"run {run + 1}/{args.runs} done")


if __name__ == "__main__":
    main()
