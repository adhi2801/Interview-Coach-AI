// Choosing what to solve: one suggestion, then every problem with what you've
// done on it. Topics stay out of the rows, because naming the technique gives
// away the first step; filtering by one is the reader's own choice. Problems
// also carry company names, but nothing backs them up, so they aren't shown.

import { useEffect, useMemo, useRef, useState } from "react";
import api from "../../lib/api";
import { DIFF_TOKENS, diffTier } from "./constants";
import { ANY, countBy, narrow } from "./problemFilters";
import "../../styles/desk.css";

const field = "min-h-11 w-full rounded-lg border border-[#1b1938]/35 bg-white px-3 text-[16px] text-[#1b1938]";

function Status({ done }) {
  if (!done) return null;
  return done.solved
    ? <span className="font-medium text-[#0a7547]">Solved</span>
    : <span className="text-[#8a3a12]">{done.passed} of {done.total} tests passed</span>;
}

export default function ProblemBrowser({ open, problems, current, onPick, onClose }) {
  const dialog = useRef(null);
  const [filters, setFilters] = useState(ANY);
  const [progress, setProgress] = useState({ status: "loading", byId: {} });
  const [next, setNext] = useState(null);

  useEffect(() => {
    const el = dialog.current;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  // Fresh each time it opens: a submit in between changes both.
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    api.get("/coding/progress")
      .then(({ data }) => alive && setProgress({ status: "ready", byId: Object.fromEntries(data.problems.map((p) => [p.id, p])) }))
      .catch(() => alive && setProgress({ status: "failed", byId: {} }));
    api.get("/coding/next", { params: { besides: current } })
      .then(({ data }) => alive && setNext(data.slug === current ? null : data))
      .catch(() => alive && setNext(null));
    return () => { alive = false; };
  }, [open, current]);

  const { byId } = progress;
  const shown = useMemo(() => narrow(problems, filters, byId), [problems, filters, byId]);
  const topics = useMemo(() => countBy(problems, filters, byId, "topic"), [problems, filters, byId]);
  const levels = useMemo(() => countBy(problems, filters, byId, "level"), [problems, filters, byId]);
  const solved = Object.values(byId).filter((p) => p.solved).length;
  const set = (change) => setFilters((f) => ({ ...f, ...change }));

  return (
    <dialog ref={dialog} aria-labelledby="problems-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === dialog.current) onClose(); }} className="desk-dialog problem-browser on-desk">
      {/* Built only while open: the room re-renders on every key typed. */}
      {open && <div className="sheet-face flex h-full flex-col">
        <div className="px-5 pt-6 sm:px-9 sm:pt-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="problems-title" className="font-headline text-[30px] font-extrabold leading-none tracking-[-0.035em] sm:text-[38px]">Choose a problem</h2>
              <p role="status" className="mt-2 text-[16px] text-[#55537a]">
                {progress.status === "ready" ? `You've solved ${solved} of ${problems.length}.`
                  : progress.status === "failed" ? "What you've solved couldn't be loaded. The problems still open." : "Looking up what you've solved…"}
              </p>
            </div>
            <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-full border border-[#1b1938]/35 px-5 text-[16px] font-medium hover:bg-[#1b1938]/[0.07]">Close</button>
          </div>

          {next && (
            <button type="button" onClick={() => onPick(next.slug)}
              className="mt-5 flex w-full flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-lg bg-[#ffe14d] px-5 py-4 text-left transition-colors hover:bg-[#ffd91f]">
              <span className="font-headline text-[21px] font-bold leading-tight tracking-[-0.02em]">Pick up next: {next.title}</span>
              <span className="text-[16px]">Level {next.difficulty}, near your rating</span>
            </button>
          )}

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
            <input type="search" value={filters.text} onChange={(e) => set({ text: e.target.value })} placeholder="Search titles" aria-label="Search titles"
              className={`${field} col-span-2 placeholder:text-[#55537a] sm:col-span-1`} />
            <select value={filters.topic} onChange={(e) => set({ topic: e.target.value })} aria-label="Topic" className={field}>
              <option value="">Any topic</option>
              {topics.map(([name, n]) => <option key={name} value={name}>{name} ({n})</option>)}
            </select>
            <select value={filters.level} onChange={(e) => set({ level: e.target.value })} aria-label="Level" className={field}>
              <option value="">Any level</option>
              {levels.map(([name, n]) => <option key={name} value={name}>{DIFF_TOKENS[name].label} ({n})</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-[#1b1938]/20 py-2 text-[16px]">
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={filters.unsolved} onChange={(e) => set({ unsolved: e.target.checked })} className="size-[18px] accent-[#1b1938]" />
              Hide the ones I've solved
            </label>
            <span aria-live="polite" className="text-[#55537a]">{shown.length} {shown.length === 1 ? "problem" : "problems"}</span>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 sm:px-6">
          {shown.length === 0 ? (
            <div className="px-3 py-8">
              <p className="text-[17px]">No problem matches all of that.</p>
              <button type="button" onClick={() => setFilters(ANY)} className="mt-4 min-h-11 rounded-full bg-[#1b1938] px-5 text-[16px] font-medium text-white hover:bg-[#2f2b5c]">Show every problem</button>
            </div>
          ) : (
            <ul>
              {shown.map((p) => (
                <li key={p.slug} className="problem-row">
                  <button type="button" onClick={() => onPick(p.slug)} aria-current={p.slug === current || undefined}
                    className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-5 rounded-md px-3 py-2.5 text-left text-[16px] hover:bg-[#1b1938]/[0.07]">
                    <span className="flex flex-wrap items-baseline gap-x-4">
                      <span className="text-[17px] font-medium">{p.title}</span>
                      {p.slug === current ? <span className="text-[#55537a]">Open now</span> : <Status done={byId[p.id]} />}
                    </span>
                    <span className="tabular-nums text-[#55537a]">{diffTier(p.difficulty).label}, level {p.difficulty}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>}
    </dialog>
  );
}
