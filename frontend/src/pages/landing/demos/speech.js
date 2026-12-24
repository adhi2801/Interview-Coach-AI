// The same counting rules the app uses on a recording
// (backend/engines/confidence_coach.py), so the demo cannot flatter anyone.

const ALWAYS = [/\bu+h*m+\b/g, /\bu+h+\b/g, /\be+r+m*\b/g, /\bh+m+\b/g];
const MARKERS = [
  /\blike(?=,)/g, /\byou know(?=\s*[,.!?]|\s*$)/g, /\bi mean(?=,)/g, /\bbasically(?=,)/g, /\bactually(?=,)/g,
  /\bhonestly(?=,)/g, /\bliterally(?=,)/g, /(?<=^|[.!?,]\s*)so(?=,)/g, /(?<=,\s*)right(?=\?)/g,
];
const HEDGE = /(?:\b(\w+)\s+)?\b((?:kind|sort) of)\b/g;
const NAMES_A_KIND = new Set("what which this that these those the a an any some each every one same different another no other".split(" "));

// [start, end) of every filler, in order.
export function findFillers(text) {
  const lower = text.toLowerCase();
  const spans = [...ALWAYS, ...MARKERS].flatMap((re) => [...lower.matchAll(re)].map((m) => [m.index, m.index + m[0].length]));
  for (const m of lower.matchAll(HEDGE)) {
    if (!NAMES_A_KIND.has(m[1])) spans.push([m.index + m[0].length - m[2].length, m.index + m[0].length]);
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

export const countWords = (text) => text.split(/\s+/).filter(Boolean).length;

export function paceOf(words, seconds) {
  return seconds > 0 ? Math.round(words / (seconds / 60)) : 0;
}

// The app warns above 170 and below 80 words a minute.
export const FAST = 170;
export const SLOW = 80;
export function paceNote(wpm) {
  if (wpm > FAST) return "Fast. The app would tell you to slow down.";
  if (wpm < SLOW) return "Slow. Long gaps can read as being stuck.";
  return "Inside the range the app leaves alone.";
}

// "a [um] b" -> [{text, filler}]
export function markFillers(text) {
  const out = [];
  let at = 0;
  for (const [a, b] of findFillers(text)) {
    if (a > at) out.push({ text: text.slice(at, a), filler: false });
    out.push({ text: text.slice(a, b), filler: true });
    at = b;
  }
  if (at < text.length) out.push({ text: text.slice(at), filler: false });
  return out;
}
