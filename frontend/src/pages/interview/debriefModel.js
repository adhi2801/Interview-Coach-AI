// What the debrief says, computed from the grader's real output only.
// Pure functions, so every sentence the screen shows can be tested
// against the data that produced it.

import { DIMENSIONS, overallScore } from "./dimensions";

// Flags that mean the answer wasn't graded on its content.
export function gradingFlags(scores) {
  const summary = (scores?.overall_summary || "").toLowerCase();
  const profanity = summary.includes("inappropriate language") || summary.includes("unprofessional language");
  const manipulation = scores?.manipulation_attempt === true;
  return { profanity, manipulation, flagged: profanity || manipulation };
}

export function verdictFor(overall, flagged) {
  if (flagged) return "Not graded on its content.";
  if (overall == null) return "This answer wasn't scored.";
  if (overall >= 7) return "A strong answer.";
  if (overall >= 5) return "Close. Another pass will help.";
  return "This one needs work.";
}

// The highest-scoring dimension. Ties go to the dimension with a written
// sentence from the grader (something concrete to end on), then to rubric
// order. Returns null when the answer was flagged or nothing was scored, so
// the screen never praises an answer the grader zeroed.
export function strongestDimension(scores, { flagged = false } = {}) {
  if (!scores || flagged) return null;
  const scored = DIMENSIONS
    .map((d, order) => ({ ...d, order, score: scores[d.key], note: (d.feedback && scores[d.feedback]?.trim()) || null }))
    .filter((d) => typeof d.score === "number" && Number.isFinite(d.score));
  if (!scored.length) return null;
  const top = Math.max(...scored.map((d) => d.score));
  const tied = scored.filter((d) => d.score === top);
  const pick = tied.find((d) => d.note) || tied[0];
  return {
    key: pick.key,
    label: pick.label,
    score: pick.score,
    note: pick.note,
    tiedWith: tied.filter((d) => d.key !== pick.key).map((d) => d.label),
    // Every dimension on the same score: there is no "strongest" to name.
    level: tied.length === scored.length && scored.length > 1,
  };
}

// What changed since the first try at the same question, or null when there is
// nothing to compare: no first try, or one of the two wasn't graded on its content.
export function sinceFirstTry(first, now) {
  const before = overallScore(first), after = overallScore(now);
  if (before == null || after == null || gradingFlags(first).flagged || gradingFlags(now).flagged) return null;
  const was = Object.fromEntries(DIMENSIONS.filter((d) => typeof first[d.key] === "number").map((d) => [d.key, first[d.key]]));
  const missed = new Set((first.checks || []).filter((c) => c.met !== "yes").map((c) => c.text));
  const added = (now.checks || []).filter((c) => c.met === "yes" && missed.has(c.text)).map((c) => c.text);
  return { before, after, was, added };
}

// Where a rating sits against the role's level band ({label, low, high}).
export function bandPosition(rating, band) {
  if (!band || typeof rating !== "number" || !(band.high > band.low)) return null;
  const pct = Math.max(0, Math.min(100, ((rating - band.low) / (band.high - band.low)) * 100));
  const where = rating < band.low ? "below" : rating > band.high ? "above" : "inside";
  return { pct, where };
}

// The one next step. The backend (api/routes/interview.py) decides whether the
// next question follows up on this answer and says so; the copy repeats that
// and no more.
export function nextStep({ isLastNode, questionNum, total, followsUp, saving }) {
  if (isLastNode) {
    return { action: "Finish session", detail: `That was question ${total} of ${total}. Finishing closes the session.` };
  }
  const n = questionNum + 1;
  if (saving) return { action: "Next question", detail: `Question ${n} of ${total} is being written while you read.` };
  if (followsUp) {
    return { action: "Next question", detail: `Question ${n} of ${total} follows up on this answer.` };
  }
  return { action: "Next question", detail: `Question ${n} of ${total} is a new one, set at your updated rating.` };
}

export { overallScore };

// ---------------------------------------------------------------------
// Marked script: span-level annotations on the answer.
//
// From backend/engines/marking.py (scores.marks). Empty when the marking
// call failed or found nothing, and absent on older answers: the script then
// shows the answer unmarked. Each annotation is
//   { start, end, kind, note? }
// start/end are character offsets into the answer (end exclusive); kind is
// "good" (underlined: this landed), "query" (boxed: needs backing up) or
// "wrong" (struck through); note is the grader's margin comment.
// Out-of-range, empty, unknown-kind or overlapping spans are dropped, never
// guessed at.
// ---------------------------------------------------------------------

export const ANNOTATION_KINDS = {
  good: "Landed",
  query: "Needs backing up",
  wrong: "Wrong",
};

export function segmentAnswer(answer, annotations) {
  const text = answer || "";
  if (!Array.isArray(annotations) || !annotations.length || !text) {
    return { segments: text ? [{ text }] : [], marks: [] };
  }
  const valid = annotations
    .filter((a) => a && Number.isInteger(a.start) && Number.isInteger(a.end)
      && a.start >= 0 && a.end <= text.length && a.end > a.start && ANNOTATION_KINDS[a.kind])
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const marks = [];
  let cursor = 0;
  const segments = [];
  for (const a of valid) {
    if (a.start < cursor) continue; // overlaps the previous mark
    if (a.start > cursor) segments.push({ text: text.slice(cursor, a.start) });
    const mark = { n: marks.length + 1, kind: a.kind, note: typeof a.note === "string" && a.note.trim() ? a.note.trim() : null };
    marks.push(mark);
    segments.push({ text: text.slice(a.start, a.end), mark });
    cursor = a.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return { segments, marks };
}
