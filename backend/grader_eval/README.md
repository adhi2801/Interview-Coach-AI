# Can the AI grader be trusted?

Every interview answer is scored 0-10 on five dimensions by an LLM (`engines/scoring.py`). This folder measures how
far those scores agree with people, using the standard method for checking a rater, and keeps the result honest in CI.

## The measurement

| Quantity | What it answers |
|---|---|
| **Human ceiling**: kappa between two humans who score the same answers independently | How well can anyone agree on this? No grader is expected to beat it |
| **Model**: kappa between the grader and each human, averaged | Is the grader as good as a second human? |
| **Gap**: model minus ceiling, with a paired bootstrap 95% CI | "As good as a human" is claimed only if this interval reaches 0 |
| **Test-retest**: kappa between repeated grader runs | Does the same answer get the same score? |
| **Mean absolute error** in points against the human average | The size of a typical disagreement, in the units a candidate sees |

Kappa is quadratic-weighted Cohen's kappa on whole points (`agreement.py`; checked against scikit-learn in the tests):
a 1-point disagreement costs far less than a 5-point one. CIs resample answers, the unit that was sampled.

## Protocol

1. **Items** (`data/items.jsonl`): about 150 answers spread across weak, average and strong, across behavioural,
   system-design and coding-concept questions, including a few manipulation attempts. 150 items puts the half-width of
   a kappa near 0.7 at about 0.06-0.08.
2. **Human labels** (`data/labels.csv`): two raters (A and B) score every item on the five dimensions using the same
   rubric text the grader gets, **independently and before seeing the grader's scores**.
3. **Grader runs**: `python -m grader_eval.run_grader --runs 3` prints the estimated cost and stops;
   add `--yes` to run it (billed).
4. **Report**: `python -m grader_eval.report` writes `reports/grader_eval.json`.
5. **Gate**: once real numbers exist, `gate.json` sets the floor (for example
   `{"min_model_qwk": 0.6, "max_gap_below_ceiling": 0.1}`). CI then fails if the committed report does not match its
   data, or if the grader falls below the floor after a prompt or model change.

## Status

- **Exam answers: measured.** `python -m grader_eval.people` compares the grader with two human markers on 90 published
  student answers; the result is in `reports/people.json` and the app's README.
- **Interview answers: not measured yet.** The harness, statistics and CI check above are in place and tested; the human
  labels are still to be collected.
