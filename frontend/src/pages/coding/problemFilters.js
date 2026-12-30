// Which problems match, and how many each option would leave.
import { humanize } from "../knowledge/graph";
import { DIFF_TOKENS, diffTier } from "./constants";

export const ANY = { text: "", topic: "", level: "", unsolved: false };

const levelOf = (p) => Object.keys(DIFF_TOKENS).find((k) => DIFF_TOKENS[k] === diffTier(p.difficulty));

// The bank names pairs, "Graphs & BFS"; each half is a topic of its own.
const topicsOf = (p) => [...new Set((p.topics || []).flatMap((t) => t.split(" & ")).map((t) => (/[A-Z]/.test(t) ? t : humanize(t))))];

/** The matching problems, easiest first. `done` maps a problem id to its best run. */
export function narrow(problems, { text, topic, level, unsolved }, done) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return problems
    .filter((p) => words.every((w) => p.title.toLowerCase().includes(w))
      && (!topic || topicsOf(p).includes(topic)) && (!level || levelOf(p) === level) && !(unsolved && done[p.id]?.solved))
    .sort((a, b) => a.difficulty - b.difficulty || a.title.localeCompare(b.title));
}

/** [option, count] for "topic" or "level", counted with the other filters on. Only options that lead somewhere. */
export function countBy(problems, filters, done, field) {
  const counts = new Map();
  for (const p of narrow(problems, { ...filters, [field]: "" }, done)) {
    for (const value of field === "topic" ? topicsOf(p) : [levelOf(p)]) counts.set(value, (counts.get(value) || 0) + 1);
  }
  if (filters[field] && !counts.has(filters[field])) counts.set(filters[field], 0); // the chosen one stays visible
  const order = Object.keys(DIFF_TOKENS);
  return [...counts].sort(([a], [b]) => (field === "level" ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b)));
}
