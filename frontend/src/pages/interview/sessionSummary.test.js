import { describe, expect, it } from "vitest";
import { sessionSummary } from "./sessionSummary";

const q = (technical, rest, { gaps = [], met = [], ...flags } = {}) => ({
  gaps: gaps.map(([gap, urgency]) => ({ gap, urgency })),
  scores: {
    score_technical: technical, score_problem_solving: rest, score_communication: rest, score_cultural_fit: rest, score_confidence: rest,
    checks: met.map((m, i) => ({ text: `p${i}`, met: m })), ...flags,
  },
});

describe("sessionSummary", () => {
  it("averages each dimension and counts the points made", () => {
    expect(sessionSummary([q(9, 6, { met: ["yes", "no"] }), q(8, 6, { met: ["yes", "partly"] })])).toEqual({
      answers: 2, strongest: { label: "Technical depth", average: 8.5 }, weakest: { label: "Confidence", average: 6 }, points: { said: 2, of: 4 }, study: null });
  });
  it("names the gap that came up most, then the most urgent", () => {
    expect(sessionSummary([q(5, 6, { gaps: [["caching", "high"], ["sharding", "low"]] }), q(5, 6, { gaps: [["sharding", "low"]] })]).study).toEqual({ gap: "sharding", times: 2 });
    expect(sessionSummary([q(5, 6, { gaps: [["sharding", "low"]] }), q(5, 6, { gaps: [["caching", "high"]] })]).study).toEqual({ gap: "caching", times: 1 });
  });
  it("claims nothing the answers don't show", () => {
    expect(sessionSummary([q(7, 7)])).toBeNull(); // one answer is not a pattern
    expect(sessionSummary([q(7, 7), { scores: null }, q(0, 0, { manipulation_attempt: true })])).toBeNull();
    expect(sessionSummary([q(7, 7), q(7, 7)])).toMatchObject({ strongest: null, weakest: null, points: null, study: null });
  });
});
