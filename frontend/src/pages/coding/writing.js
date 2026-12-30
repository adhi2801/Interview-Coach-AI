// How a solution was written: every change to the editor with its time, and
// the runs in between, so the person can play it back. It never leaves this
// tab: it is kept in memory and in sessionStorage, which a closed tab empties.

const MOST = 20_000; // changes; past this the earliest part is still there
const PREFIX = "ic_writing:";
const PAUSE_MS = 30_000;
const PASTE_CHARS = 40;

export const newRecording = (start, now) => ({ start, began: now, changes: [], marks: [] });

/** One change: [when, where, how many characters went, what came]. */
export function splice(before, after, when) {
  let at = 0;
  const most = Math.min(before.length, after.length);
  while (at < most && before[at] === after[at]) at++;
  let tail = 0;
  while (tail < most - at && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return [when, at, before.length - at - tail, after.slice(at, after.length - tail)];
}

const apply = (text, [, at, gone, came]) => text.slice(0, at) + came + text.slice(at + gone);

/** The code after the first `count` changes. */
export function codeAt(rec, count) {
  let text = rec.start;
  for (let i = 0; i < count; i++) text = apply(text, rec.changes[i]);
  return text;
}

/** Remembers recordings by problem and language. */
export function createWriting(store = globalThis.sessionStorage) {
  const kept = new Map(); // key -> { rec, now: the code as last seen }
  const key = (slug, language) => `${PREFIX}${slug}:${language}`;

  function open(slug, language, code, now = Date.now()) {
    const k = key(slug, language);
    if (!kept.has(k)) {
      let rec = null;
      try { rec = JSON.parse(store.getItem(k)); } catch { /* blocked or damaged: start again */ }
      if (rec && codeAt(rec, rec.changes.length) !== code) rec = null; // written elsewhere since
      kept.set(k, { rec: rec || newRecording(code, now), now: code });
    }
    return kept.get(k);
  }

  return {
    open: (slug, language, code) => open(slug, language, code).rec,
    change(slug, language, code, now = Date.now()) {
      const entry = kept.get(key(slug, language));
      if (!entry || entry.now === code || entry.rec.changes.length >= MOST) return;
      entry.rec.changes.push(splice(entry.now, code, now));
      entry.now = code;
    },
    mark(slug, language, mark, now = Date.now()) {
      kept.get(key(slug, language))?.rec.marks.push({ ...mark, when: now });
    },
    save(slug, language) {
      const entry = kept.get(key(slug, language));
      try { if (entry) store.setItem(key(slug, language), JSON.stringify(entry.rec)); } catch { /* full or blocked: it is still in memory */ }
    },
    get: (slug, language) => kept.get(key(slug, language))?.rec ?? null,
  };
}

/** What happened, in order: pauses, pastes and runs, each with the number of changes made by then. */
export function moments(rec) {
  const found = [];
  const { changes, marks } = rec;
  const times = [...changes.map((c) => c[0]), ...marks.map((m) => m.when)].sort((a, b) => a - b);
  const done = (when) => { let n = 0; while (n < changes.length && changes[n][0] <= when) n++; return n; };
  let last = rec.began;
  for (const when of times) {
    if (when - last >= PAUSE_MS) found.push({ kind: last === rec.began ? "before" : "pause", when: last, ms: when - last, at: done(last) });
    last = when;
  }
  changes.forEach(([when, , , came], i) => {
    if (i && came.length >= PASTE_CHARS && came.includes("\n")) found.push({ kind: "paste", when, lines: came.split("\n").length, at: i + 1 });
  });
  for (const m of marks) found.push({ ...m, at: done(m.when) });
  // A pause that starts with a run comes after it.
  return found.sort((a, b) => a.when - b.when || (a.kind === "pause") - (b.kind === "pause"));
}

/** Minutes and seconds in words: "4 min 10 s". */
export function howLong(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return s % 60 && m < 10 ? `${m} min ${s % 60} s` : `${m} min`;
}

export const lineAt = (text, position) => text.slice(0, position).split("\n").length;
