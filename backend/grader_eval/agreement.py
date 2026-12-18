# backend/grader_eval/agreement.py
#
# How far can the AI grader's scores be trusted? Measured against people:
#
#   ceiling      two humans score the same answers independently; their
#                agreement is the most any grader can be expected to reach
#   model        the AI grader against each human (averaged), so it is held to
#                the same standard as a second human, not to a consensus it
#                could never see
#   gap          model minus ceiling, with a paired bootstrap CI: "as good as a
#                second human" is a claim only if this interval reaches zero
#   test-retest  the grader against itself on repeated runs (consistency)
#
# Agreement is quadratic-weighted Cohen's kappa on the 0-10 scale (scores
# rounded to whole points): disagreeing by 1 point costs far less than by 5,
# which matches how much a score difference matters to a candidate. CIs come
# from resampling answers (items), the unit that was sampled.

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

DIMENSIONS = ["score_technical", "score_communication", "score_problem_solving", "score_cultural_fit", "score_confidence"]
SCALE = list(range(11))


K = len(SCALE)
_W = (np.subtract.outer(np.arange(K), np.arange(K)) ** 2) / (K - 1) ** 2  # quadratic disagreement weights


def qwk(a, b) -> float:
    """Quadratic-weighted kappa between two raters' 0-10 scores on the same items.
    Same definition as sklearn.metrics.cohen_kappa_score(weights="quadratic",
    labels=0..10), which a test checks; written with NumPy because the
    bootstrap calls it tens of thousands of times."""
    a = np.clip(np.rint(np.asarray(a, dtype=float)), 0, 10).astype(int)
    b = np.clip(np.rint(np.asarray(b, dtype=float)), 0, 10).astype(int)
    if len(a) != len(b) or len(a) < 2:
        raise ValueError("need two equal-length score lists with at least 2 items")
    if np.array_equal(a, b):
        return 1.0  # kappa is undefined when both raters use one value only
    observed = np.bincount(a * K + b, minlength=K * K).reshape(K, K) / len(a)
    expected = np.outer(np.bincount(a, minlength=K), np.bincount(b, minlength=K)) / len(a) ** 2
    denom = (_W * expected).sum()
    return float(1 - (_W * observed).sum() / denom) if denom else 1.0


@dataclass
class Scores:
    """One dimension's scores, aligned by item: human_a[i], human_b[i] and
    model[r][i] (r = repeated run) all refer to item i."""

    human_a: np.ndarray
    human_b: np.ndarray
    model: np.ndarray  # shape (runs, items)

    def ceiling(self, idx=slice(None)) -> float:
        return qwk(self.human_a[idx], self.human_b[idx])

    def model_vs_humans(self, idx=slice(None)) -> float:
        m = self.model[0][idx]
        return (qwk(m, self.human_a[idx]) + qwk(m, self.human_b[idx])) / 2

    def retest(self, idx=slice(None)) -> float | None:
        if self.model.shape[0] < 2:
            return None
        runs = self.model[:, idx]
        pairs = [qwk(runs[i], runs[j]) for i in range(len(runs)) for j in range(i + 1, len(runs))]
        return float(np.mean(pairs))


def _ci(values: list[float]) -> list[float]:
    v = np.asarray([x for x in values if np.isfinite(x)])
    return [round(float(np.percentile(v, 2.5)), 4), round(float(np.percentile(v, 97.5)), 4)]


def evaluate(s: Scores, iters: int = 2000, seed: int = 0) -> dict:
    """Point estimates and paired bootstrap 95% CIs (one resample of items
    feeds every statistic, so the gap's CI accounts for their correlation)."""
    n = len(s.human_a)
    rng = np.random.default_rng(seed)
    boot = {"ceiling": [], "model": [], "gap": [], "retest": []}
    for _ in range(iters):
        idx = rng.integers(0, n, n)
        try:
            c, m = s.ceiling(idx), s.model_vs_humans(idx)
        except ValueError:
            continue
        boot["ceiling"].append(c)
        boot["model"].append(m)
        boot["gap"].append(m - c)
        r = s.retest(idx)
        if r is not None:
            boot["retest"].append(r)
    ceiling, model = s.ceiling(), s.model_vs_humans()
    out = {
        "n_items": n,
        "ceiling_qwk": round(ceiling, 4), "ceiling_ci95": _ci(boot["ceiling"]),
        "model_qwk": round(model, 4), "model_ci95": _ci(boot["model"]),
        "gap": round(model - ceiling, 4), "gap_ci95": _ci(boot["gap"]),
        "mean_abs_error_points": round(float(np.mean(np.abs(s.model[0] - (s.human_a + s.human_b) / 2))), 3),
    }
    r = s.retest()
    if r is not None:
        out |= {"retest_qwk": round(r, 4), "retest_ci95": _ci(boot["retest"]), "runs": int(s.model.shape[0])}
    return out
