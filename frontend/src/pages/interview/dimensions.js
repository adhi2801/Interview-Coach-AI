// The five scored dimensions, in rubric order, and the average the app shows.
// Drawn by ScorePanel.jsx.

export const DIMENSIONS = [
  { key: "score_technical", label: "Technical depth", feedback: "technical_feedback" },
  { key: "score_problem_solving", label: "Problem solving", feedback: "problem_solving_feedback" },
  { key: "score_communication", label: "Communication", feedback: "communication_feedback" },
  { key: "score_cultural_fit", label: "Culture fit" },
  { key: "score_confidence", label: "Confidence" },
];

export function overallScore(scores) {
  const values = DIMENSIONS.map((d) => scores?.[d.key]).filter((v) => typeof v === "number");
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
