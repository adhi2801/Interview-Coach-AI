import { describe, expect, it } from "vitest";
import { bandPosition, gradingFlags, nextStep, segmentAnswer, strongestDimension, verdictFor, sinceFirstTry } from "./debriefModel";

const SCORES = {
  score_technical: 7, score_communication: 8, score_problem_solving: 7, score_cultural_fit: 7, score_confidence: 8,
  technical_feedback: "Solid.", communication_feedback: "Clear.", problem_solving_feedback: "Good.",
  overall_summary: "A solid answer.", manipulation_attempt: false,
};

describe("strongestDimension", () => {
  it("picks the highest score, preferring one the grader wrote a sentence about", () => {
    // Communication and Confidence tie at 8; only Communication has a sentence.
    const best = strongestDimension(SCORES);
    expect(best).toMatchObject({ key: "score_communication", label: "Communication", score: 8, note: "Clear.", level: false });
    expect(best.tiedWith).toEqual(["Confidence"]);
  });

  it("falls back to rubric order when no tied dimension has a sentence", () => {
    const best = strongestDimension({ ...SCORES, communication_feedback: "" });
    expect(best.key).toBe("score_communication");
    expect(best.note).toBeNull();
  });

  it("names a single top dimension with no ties", () => {
    const best = strongestDimension({ ...SCORES, score_technical: 9.5 });
    expect(best).toMatchObject({ key: "score_technical", score: 9.5, note: "Solid.", tiedWith: [] });
  });

  it("says the scores are level when every dimension is equal", () => {
    const flat = { ...SCORES, score_technical: 6, score_communication: 6, score_problem_solving: 6, score_cultural_fit: 6, score_confidence: 6 };
    expect(strongestDimension(flat).level).toBe(true);
  });

  it("never names a strongest dimension for a flagged or unscored answer", () => {
    expect(strongestDimension(SCORES, { flagged: true })).toBeNull();
    expect(strongestDimension(null)).toBeNull();
    expect(strongestDimension({ overall_summary: "x" })).toBeNull();
  });
});

describe("grading flags and verdict", () => {
  it("flags manipulation attempts and disqualifying language", () => {
    expect(gradingFlags({ ...SCORES, manipulation_attempt: true })).toMatchObject({ manipulation: true, flagged: true });
    expect(gradingFlags({ ...SCORES, overall_summary: "Used unprofessional language." })).toMatchObject({ profanity: true, flagged: true });
    expect(gradingFlags(SCORES).flagged).toBe(false);
  });

  it("maps the overall score to the same verdicts as before", () => {
    expect(verdictFor(0, true)).toBe("Not graded on its content.");
    expect(verdictFor(7.4, false)).toBe("A strong answer.");
    expect(verdictFor(5.8, false)).toBe("Close. Another pass will help.");
    expect(verdictFor(3, false)).toBe("This one needs work.");
  });
});

describe("bandPosition", () => {
  const band = { label: "L4 Band", low: 1050, high: 1199 };
  it("places the rating inside, below or above the band, clamped to the track", () => {
    expect(bandPosition(1100, band)).toMatchObject({ where: "inside" });
    expect(bandPosition(1000, band)).toEqual({ pct: 0, where: "below" });
    expect(bandPosition(1212, band)).toEqual({ pct: 100, where: "above" });
  });
  it("returns null without a usable band", () => {
    expect(bandPosition(1200, null)).toBeNull();
    expect(bandPosition(1200, { label: "x", low: 5, high: 5 })).toBeNull();
  });
});

describe("nextStep", () => {
  it("says whether the next question follows up, as the server decided", () => {
    expect(nextStep({ isLastNode: false, questionNum: 1, total: 5, followsUp: true }).detail).toBe("Question 2 of 5 follows up on this answer.");
    expect(nextStep({ isLastNode: false, questionNum: 2, total: 5, followsUp: false }).detail).toMatch(/^Question 3 of 5 is a new one/);
    expect(nextStep({ isLastNode: false, questionNum: 2, total: 5, followsUp: undefined }).detail).toMatch(/is a new one/);
  });
  it("finishes on the last question", () => {
    expect(nextStep({ isLastNode: true, questionNum: 5, total: 5, followsUp: true }).action).toBe("Finish session");
  });
});

describe("segmentAnswer (future span annotations)", () => {
  const answer = "Token bucket per key. We fail open. Add more Redis nodes.";

  it("returns the answer as one plain segment when annotations are absent", () => {
    expect(segmentAnswer(answer)).toEqual({ segments: [{ text: answer }], marks: [] });
    expect(segmentAnswer(answer, [])).toEqual({ segments: [{ text: answer }], marks: [] });
    expect(segmentAnswer("", [{ start: 0, end: 1, kind: "good" }])).toEqual({ segments: [], marks: [] });
  });

  it("splits the answer around valid marks, numbered in reading order", () => {
    const { segments, marks } = segmentAnswer(answer, [
      { start: 36, end: 56, kind: "wrong", note: "Which nodes? How many?" },
      { start: 22, end: 34, kind: "good" },
    ]);
    expect(segments.map((s) => s.text).join("")).toBe(answer);
    expect(segments.filter((s) => s.mark).map((s) => [s.text, s.mark.kind, s.mark.n])).toEqual([
      ["We fail open", "good", 1],
      ["Add more Redis nodes", "wrong", 2],
    ]);
    expect(marks.map((m) => m.note)).toEqual([null, "Which nodes? How many?"]);
  });

  it("drops out-of-range, empty, unknown-kind and overlapping spans instead of guessing", () => {
    const { segments, marks } = segmentAnswer(answer, [
      { start: 0, end: 12, kind: "good" },
      { start: 5, end: 20, kind: "wrong" },     // overlaps the first
      { start: 10, end: 10, kind: "good" },     // empty
      { start: 50, end: 999, kind: "good" },    // past the end
      { start: 22, end: 30, kind: "sparkle" },  // unknown kind
      { start: "1", end: 4, kind: "good" },     // not an offset
    ]);
    expect(marks).toHaveLength(1);
    expect(segments.map((s) => s.text).join("")).toBe(answer);
  });
});

describe("sinceFirstTry", () => {
  const all = (n, extra) => ({ score_technical: n, score_problem_solving: n, score_communication: n, score_cultural_fit: n, score_confidence: n, ...extra });
  const checks = (...met) => ({ checks: met.map((m, i) => ({ text: `point ${i}`, met: m })) });
  it("gives the change and the points made only this time", () => {
    expect(sinceFirstTry(all(4, checks("yes", "partly", "no")), all(6, checks("yes", "yes", "no"))))
      .toMatchObject({ before: 4, after: 6, was: { score_technical: 4 }, added: ["point 1"] });
  });
  it("compares nothing that wasn't graded on its content", () => {
    expect(sinceFirstTry(null, all(6))).toBeNull();
    expect(sinceFirstTry(all(0, { manipulation_attempt: true }), all(6))).toBeNull();
  });
});
