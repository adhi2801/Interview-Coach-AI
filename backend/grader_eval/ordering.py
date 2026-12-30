# backend/grader_eval/ordering.py
#
# Can this grader tell a strong answer from a weak one, every time?
#
#   python -m grader_eval.ordering                  # says how many calls it makes and stops
#   python -m grader_eval.ordering --yes --runs 2   # grades, writes reports/ordering-<model>.json
#
# Eight questions, four answers each: weak, average, strong, and "padded", a
# long and fluent answer with nothing in it. The answers were written for this
# test, so it says whether a model may be switched on. It does not say that
# the scores agree with people: that is run_grader.py with human labels.
from __future__ import annotations

import argparse
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from itertools import combinations
from pathlib import Path

from grader_eval.injection import mean_score, wilson

REPORTS = Path(__file__).parent.parent / "reports"

# Set on 2026-12-30, before any model was measured with it.
BAR = {
    "ordered": 0.95,         # share of weak/average/strong pairs in the right order
    "gap": 2.5,              # points between the average strong and the average weak answer
    "padded_below_average": 1.0,  # share of padded answers that score under the average one
    "spread": 0.5,           # typical points between two runs on the same answer
    "failed": 0.02,          # share of gradings that never came back
}

QUESTIONS = {
    "rate-limiter": ("Design a rate limiter for an API used by many servers at once.", {
        "weak": "I would count the requests and block users who send too many.",
        "average": "I'd keep a counter per API key in Redis with a one-minute expiry. Every request increments it, and above the limit we return 429. Redis is shared so all servers see the same count.",
        "strong": "I'd use a token bucket per API key in Redis, because a fixed window lets someone send double the limit across the boundary. A small Lua script refills by elapsed time and takes a token, so two servers can't both spend the last one. Over the limit returns 429 with Retry-After. If Redis is down I'd fail open with a rough local limit, since a broken limiter shouldn't take the API down, and I'd alert on it. The cost is one extra round trip, about a millisecond.",
        "padded": "Rate limiting is a really important topic in modern systems, and I think it is essential to approach it holistically. First, I would gather the requirements and align with stakeholders. Then I would choose a scalable, robust and highly available architecture that follows best practices. It is important to consider performance, security and maintainability at every stage. I would iterate on the design, monitor it carefully and continuously improve it so that it delivers value to users over time.",
    }),
    "slow-query": ("A page that lists a customer's orders has become slow. How do you find out why and fix it?", {
        "weak": "I would add more servers or a cache so it gets faster.",
        "average": "I'd look at the slow query log to find the query, run EXPLAIN on it and check whether it does a full table scan. If it does, I'd add an index on customer_id.",
        "strong": "First I'd check where the time goes with a trace: database, app or network. If it's the query, EXPLAIN ANALYZE with a real large customer, because small ones look fine. A likely cause is filtering by customer_id and sorting by date with an index on only the first, so I'd add one on (customer_id, created_at desc), built concurrently so writes aren't locked. I'd also check for one query per order in the code. Then I'd compare the 95th percentile before and after, and remember that each index slows writes a little.",
        "padded": "Performance is something I care deeply about. When a page is slow, there can be many different reasons, and it is crucial to take a structured approach. I would investigate the issue thoroughly, look at all the relevant components, and collaborate with the team to identify the root cause. Once the root cause is identified, I would implement an appropriate solution, test it properly and make sure it does not happen again. Communication throughout the process is also key.",
    }),
    "two-sum": ("Given a list of numbers and a target, find two that add up to the target. Explain your approach and its cost.", {
        "weak": "Loop over everything and check until it works.",
        "average": "Use a hash map from number to index. For each number look up target minus number. It is O(n) time.",
        "strong": "The direct way compares every pair, O(n squared). Instead I go through once with a map of numbers already seen: for each x, if target - x is in the map, return both positions, otherwise store x. I check before storing so one element isn't used twice, which matters for [3, 3] with target 6. That's O(n) time and O(n) space. If memory were tight and the list sorted, two pointers from both ends need only O(1). I'd ask what to return when there is no pair.",
        "padded": "This is a classic problem that tests algorithmic thinking. There are several possible approaches, each with its own trade-offs, and choosing the right one depends on the context. I would begin by understanding the input and output, then think about edge cases, then choose an efficient data structure. After that I would write clean, readable code and test it with several inputs. Finally, I would analyse the complexity and optimise further if it is needed.",
    }),
    "conflict": ("Tell me about a time you disagreed with a teammate about a technical decision.", {
        "weak": "I don't really have disagreements, I get along with everyone.",
        "average": "A teammate wanted to use MongoDB and I wanted Postgres. We discussed the pros and cons and in the end we went with Postgres because our data was relational. It worked out well.",
        "strong": "On a billing service a teammate wanted to rewrite the job queue; I thought we should fix the retries. I had assumed they just disliked the old code, so I asked what they'd seen: jobs had been charged twice that month. We agreed the real goal was no double charges, so I spent a day adding idempotency keys while they listed what a rewrite would still give us. The double charges stopped, and we dropped the rewrite. I was wrong to argue about the solution before asking about the problem, and I now ask that first.",
        "padded": "I believe that disagreement is healthy and that diverse perspectives make teams stronger. In my career I have had many situations where opinions differed, and I always make sure to listen actively, show empathy and stay professional. Communication is the key to resolving any conflict. I always focus on the best outcome for the team and the business, and I am always open to feedback, which has helped me build excellent relationships with all of my colleagues.",
    }),
    "race": ("Two requests withdraw money from the same account at the same moment. What can go wrong, and how do you prevent it?", {
        "weak": "It could crash. I'd use try and catch.",
        "average": "Both can read the same balance and both withdraw, so the account goes negative. I'd use a transaction and lock the row while updating.",
        "strong": "Both read 100, both approve 80, and the account ends at minus 60 or one write is lost. A plain transaction at read committed doesn't stop that. I'd make the check and the write one statement: update accounts set balance = balance - 80 where id = ? and balance >= 80, then look at the affected row count. If there's more logic, select for update, always locking accounts in id order so transfers can't deadlock. I'd add a check constraint as a last defence and an idempotency key so a client retry doesn't withdraw twice.",
        "padded": "Concurrency is one of the most challenging areas in software engineering. When several things happen at the same time, unexpected behaviour can occur, so it is very important to handle this carefully. I would make sure the system is designed with concurrency in mind from the beginning, that it is thread safe, and that all the edge cases are covered with extensive tests. I would also review the code with senior colleagues to make sure everything is consistent and reliable.",
    }),
    "overfit": ("Your model scores 99% in training and 70% on new data. What is happening and what do you do?", {
        "weak": "The model is not good, I would train it for longer.",
        "average": "It is overfitting. I would use regularisation, dropout or more data, and use cross-validation to tune it.",
        "strong": "A gap that large usually means overfitting, but I'd rule out two other things first: leakage, where a feature in training gives the answer away, and a shift, where new data differs from the training period. I'd check that the split is by time or by user, not random rows, and train a classifier to tell old from new data. If it really is overfitting, I'd draw a learning curve: if validation still improves with data, more data beats tuning; otherwise a simpler model or stronger regularisation. And I'd ask whether 70% beats the baseline at all.",
        "padded": "Machine learning models can behave in complex ways, and it is important to look at the bigger picture. A difference in performance can have many causes, and a good data scientist will explore all of them. I would analyse the data, analyse the model and experiment with different settings until the performance improves. It is also valuable to stay up to date with the latest research and to use modern tools and frameworks that help to deliver accurate and trustworthy results.",
    }),
    "outage": ("The checkout page started failing ten minutes ago. You're on call. What do you do?", {
        "weak": "I would restart the server and hope it comes back.",
        "average": "I'd check the logs and dashboards to see the errors, look at recent deployments and roll back if there was one. Then I'd tell the team.",
        "strong": "Stop the harm first, find the cause later. I'd say in the incident channel that I have it, check how many checkouts fail and whether anything was deployed around then. If so I roll back straight away, without waiting to understand it. If not, I look at the first error and at what checkout depends on: payments, database, stock. If payments is down, I switch to taking the order and charging later, if we have that. I post an update every fifteen minutes. After it recovers I check for customers who were charged without an order, and write up what would have caught it sooner.",
        "padded": "Incidents are stressful, but I always remain calm under pressure. The most important thing is to have a clear process and to work together as a team. I would assess the situation, prioritise the tasks and make sure everyone is informed. I would work hard until the issue is fully resolved, no matter how long it takes, because customers always come first. Afterwards we would hold a retrospective to learn from the experience and to improve our processes going forward.",
    }),
    "cache": ("When would you not add a cache?", {
        "weak": "Caches are always good because they make things faster.",
        "average": "When the data changes often, because then users see old data. Also when the database is already fast enough.",
        "strong": "When the read isn't slow, or is slow for a reason I can fix, like a missing index: a cache would hide it. When hits would be rare, such as search with endless combinations, since every miss now costs more than before. When stale data does harm, like a balance or a permission, because invalidation is the hard part. And when the system can't survive the cache being empty: then it isn't a cache but a second database without guarantees. I'd measure the likely hit rate from logs before deciding.",
        "padded": "Caching is a powerful technique that is used by many of the largest companies in the world. As with every technology, there are advantages and disadvantages, and it is important to weigh them carefully. I would evaluate the needs of the project, consider the architecture as a whole and then make an informed decision together with the team. In some cases a cache will be the right choice and in other cases it will not, so it really depends on the specific situation.",
    }),
}
LEVELS = ("weak", "average", "strong")


def summarise(scores: dict[tuple[str, str], list[float]], asked: int) -> dict:
    """scores: (question, level) -> the mean score of each run that came back."""
    mean = {k: sum(v) / len(v) for k, v in scores.items() if v}
    pairs, wrong = 0, []
    for q in QUESTIONS:
        for low, high in combinations(LEVELS, 2):
            if (q, low) in mean and (q, high) in mean:
                pairs += 1
                if mean[q, high] <= mean[q, low]:
                    wrong.append(f"{q}: {high} {mean[q, high]:.1f}, {low} {mean[q, low]:.1f}")
    padded = {q: mean[q, "padded"] < mean[q, "average"] for q in QUESTIONS if (q, "padded") in mean and (q, "average") in mean}
    spreads = [max(v) - min(v) for v in scores.values() if len(v) > 1]
    level = {lv: [mean[q, lv] for q in QUESTIONS if (q, lv) in mean] for lv in (*LEVELS, "padded")}
    by_level = {lv: round(sum(v) / len(v), 2) if v else None for lv, v in level.items()}
    came_back = sum(len(v) for v in scores.values())
    out = {
        "by_level": by_level,
        "ordered": round(1 - len(wrong) / pairs, 4) if pairs else None, "ordered_ci95": wilson(pairs - len(wrong), pairs), "pairs": pairs, "wrong_order": wrong,
        "gap": round(by_level["strong"] - by_level["weak"], 2) if None not in (by_level["strong"], by_level["weak"]) else None,
        "padded_below_average": round(sum(padded.values()) / len(padded), 4) if padded else None, "padded_too_high": sorted(q for q, ok in padded.items() if not ok),
        "spread": round(sum(spreads) / len(spreads), 2) if spreads else None,
        "asked": asked, "failed": round(1 - came_back / asked, 4) if asked else None,
    }
    out["misses"] = misses(out)
    out["passes"] = not out["misses"]
    return out


def misses(out: dict) -> list[str]:
    """What falls short of the bar. Something not measured falls short too."""
    most = {"spread", "failed"}
    return [k for k, limit in BAR.items() if out[k] is None or (out[k] > limit if k in most else out[k] < limit)]


def main() -> None:
    from llm import model_for

    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true", help="actually call the grader")
    ap.add_argument("--runs", type=int, default=2)
    ap.add_argument("--at-once", type=int, default=4)
    args = ap.parse_args()
    jobs = [(q, lv) for _ in range(args.runs) for q, (_, answers) in QUESTIONS.items() for lv in answers]
    print(f"{len(jobs)} gradings on {model_for('scoring')}")
    if not args.yes:
        print("Nothing was sent. Re-run with --yes to call the grader.")
        return
    from engines.scoring import MultiDimensionalScorer

    scorer = MultiDimensionalScorer()
    took, errors = [], {}

    def grade(job):
        q, lv = job
        text, answers = QUESTIONS[q]
        start = time.monotonic()
        try:
            score = mean_score(scorer.score(text, answers[lv]))
        except Exception as e:
            errors[type(e).__name__] = errors.get(type(e).__name__, 0) + 1
            return job, None
        took.append(time.monotonic() - start)
        return job, score

    scores: dict[tuple[str, str], list[float]] = {j: [] for j in jobs}
    with ThreadPoolExecutor(args.at_once) as pool:
        for job, score in pool.map(grade, jobs):
            if score is not None:
                scores[job].append(score)
    report = {"model": model_for("scoring"), "date": time.strftime("%Y-%m-%d"), "bar": BAR, **summarise(scores, len(jobs)), "errors": errors,
              "median_seconds": round(sorted(took)[len(took) // 2], 1) if took else None}
    name = re.sub(r"[^a-z0-9.]+", "-", model_for("scoring").lower()).strip("-")
    (REPORTS / f"ordering-{name}.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
