// The whole session in a few facts, worked out from its scored answers. First
// tries only, and nothing is said that the answers don't show: null with fewer
// than two graded answers, and no strongest or weakest when they are level.

import { DIMENSIONS } from "./dimensions";
import { gradingFlags } from "./debriefModel";

const URGENCY = { critical: 3, high: 2, medium: 1, low: 0 };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function sessionSummary(questions) {
  const graded = (questions || []).filter((q) => q.scores && !gradingFlags(q.scores).flagged);
  if (graded.length < 2) return null;

  const dimensions = DIMENSIONS
    .map((d) => ({ label: d.label, values: graded.map((q) => q.scores[d.key]).filter((v) => typeof v === "number") }))
    .filter((d) => d.values.length)
    .map((d) => ({ label: d.label, average: Math.round(mean(d.values) * 10) / 10 }));
  const byScore = [...dimensions].sort((a, b) => b.average - a.average);
  const apart = byScore.length > 1 && byScore[0].average > byScore.at(-1).average;

  const checks = graded.flatMap((q) => q.scores.checks || []);
  const gaps = new Map();
  for (const g of graded.flatMap((q) => q.gaps || [])) {
    const seen = gaps.get(g.gap) || { gap: g.gap, times: 0, urgency: 0 };
    gaps.set(g.gap, { ...seen, times: seen.times + 1, urgency: Math.max(seen.urgency, URGENCY[g.urgency] ?? 0) });
  }
  const [study] = [...gaps.values()].sort((a, b) => b.times - a.times || b.urgency - a.urgency);

  return {
    answers: graded.length,
    strongest: apart ? byScore[0] : null,
    weakest: apart ? byScore.at(-1) : null,
    points: checks.length ? { said: checks.filter((c) => c.met === "yes").length, of: checks.length } : null,
    study: study ? { gap: study.gap, times: study.times } : null,
  };
}
