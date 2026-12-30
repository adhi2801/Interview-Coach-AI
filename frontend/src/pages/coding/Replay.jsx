// Plays back how a solution was written, with the long pauses, pastes and
// runs marked, so the person can see where the time went.
import { useEffect, useMemo, useRef, useState } from "react";
import { codeAt, howLong, lineAt, moments } from "./writing";
import "../../styles/desk.css";

const PLAY_MS = 30_000; // the whole thing, at most
const LONGEST_WAIT_MS = 700;

const passedAll = (m) => m.total > 0 && m.passed === m.total;
function says(m) {
  if (m.kind === "before") return `${howLong(m.ms)} before the first change`;
  if (m.kind === "pause") return `Stopped for ${howLong(m.ms)}`;
  if (m.kind === "paste") return `${m.lines} lines pasted`;
  return `${m.kind === "submit" ? "Submitted" : "Ran"}: ${m.passed} of ${m.total} passed`;
}

function summary(rec, all) {
  const last = Math.max(rec.changes.at(-1)?.[0] ?? 0, rec.marks.at(-1)?.when ?? 0);
  const still = all.filter((m) => m.ms).reduce((sum, m) => sum + m.ms, 0);
  const runs = all.filter((m) => "passed" in m), failed = runs.filter((m) => !passedAll(m)).length;
  return `${howLong(last - rec.began)} from opening the problem to your last change or run.`
    + (still ? ` ${howLong(still)} of it without typing.` : "")
    + (runs.length ? ` ${runs.length === 1 ? `1 run, which ${failed ? "didn't pass" : "passed"}` : `${runs.length} runs, ${failed ? `${failed} of them not passing` : "all passing"}`}.` : "");
}

export default function Replay({ rec, onClose }) {
  const dialog = useRef(null), here = useRef(null);
  const count = rec.changes.length;
  const [i, setI] = useState(count);
  const [playing, setPlaying] = useState(false);
  const all = useMemo(() => moments(rec), [rec]);
  const text = useMemo(() => codeAt(rec, i), [rec, i]);
  const change = i ? rec.changes[i - 1] : null;
  const from = change ? lineAt(text, change[1]) : 0;
  const to = change ? lineAt(text, change[1] + change[3].length) : 0;
  const waits = useMemo(() => {
    const w = rec.changes.map((c, n) => Math.min(n ? c[0] - rec.changes[n - 1][0] : 0, LONGEST_WAIT_MS));
    const total = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x * Math.min(1, PLAY_MS / (total || 1)));
  }, [rec]);

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => { here.current?.scrollIntoView({ block: "nearest" }); }, [from, i]);
  useEffect(() => {
    if (!playing) return undefined;
    // Several changes can fall inside one frame of the screen.
    let at = i, due = performance.now() + (waits[at] ?? 0), frame;
    const tick = (now) => {
      while (at < count && now >= due) { at += 1; due += waits[at] ?? 0; }
      setI(at);
      if (at >= count) setPlaying(false); else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // Starts from where the slider is; moving it stops the playing first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const go = (n) => { setPlaying(false); setI(n); };
  const play = () => { if (!playing && i === count) setI(0); setPlaying(!playing); };
  const clock = howLong((change ? change[0] : rec.began) - rec.began);
  const near = all.findLastIndex((m) => m.at <= i);
  return (
    <dialog ref={dialog} aria-labelledby="replay-title" onCancel={(e) => { e.preventDefault(); onClose(); }} className="desk-dialog stepper on-desk">
      <div className="sheet-face flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 px-5 pt-4 sm:px-8 sm:pt-5">
          <h2 id="replay-title" className="font-headline text-[24px] font-extrabold leading-none tracking-[-0.03em] sm:text-[30px]">How you wrote it</h2>
          <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-full border border-[#1b1938]/35 px-5 text-[16px] font-medium hover:bg-[#1b1938]/[0.07]">Close</button>
        </div>
        <div className="border-b border-[#1b1938]/20 px-5 pb-3 pt-3 sm:px-8">
          <p className="text-pretty text-[17px] leading-relaxed">{summary(rec, all)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 sm:flex-nowrap">
            <button type="button" onClick={play} className="min-h-11 w-24 shrink-0 rounded-full bg-[#1b1938] px-5 text-[16px] font-semibold text-white hover:bg-[#2f2b5c]">{playing ? "Pause" : "Play"}</button>
            <input type="range" min={0} max={count} value={i} onChange={(e) => go(Number(e.target.value))} aria-label="Point in the writing" aria-valuetext={`${clock} in, change ${i} of ${count}`} className="step-range order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1" />
            <span className="ml-auto w-24 shrink-0 text-right text-[15px] sm:ml-0 tabular-nums text-[#55537a]">{clock} in</span>
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(8rem,3fr)_minmax(0,2fr)] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:grid-rows-1">
          <div role="group" aria-label="Your code at this point" tabIndex={0} className="min-h-0 overflow-auto bg-[#120d31] py-3 font-mono text-[15px] leading-6 text-[#e9e6ff]">
            <ol className="w-max min-w-full">
              {text.split("\n").map((line, n) => {
                const now = n + 1 >= from && n + 1 <= to;
                return (
                  <li key={n} ref={n + 1 === to ? here : null} className={`flex pr-4 ${now ? "bg-[#ffe14d] text-[#1b1938]" : ""}`}>
                    <span aria-hidden="true" className="w-12 shrink-0 pr-3 text-right tabular-nums opacity-60">{n + 1}</span>
                    <code className="whitespace-pre">{line || " "}</code>
                  </li>
                );
              })}
            </ol>
          </div>
          <div role="group" aria-label="What happened" tabIndex={0} className="min-h-0 overflow-y-auto px-5 pb-6 pt-3 sm:px-6">
            {all.length ? (
              <ol>
                {all.map((m, n) => (
                  <li key={n}>
                    <button type="button" onClick={() => go(m.at)} aria-current={n === near ? "step" : undefined}
                      className={`flex min-h-11 w-full items-baseline gap-3 border-b border-[#1b1938]/10 py-2 text-left text-[16px] hover:bg-[#1b1938]/[0.05] ${n === near ? "font-semibold" : ""}`}>
                      <span className="w-20 shrink-0 text-[15px] tabular-nums text-[#55537a]">{howLong(m.when - rec.began)}</span>
                      <span className={"passed" in m ? (passedAll(m) ? "text-[#0a7547]" : "text-[#b3152f]") : ""}>{says(m)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : <p className="py-2 text-[16px] text-[#55537a]">No long pauses or runs yet.</p>}
            <p className="mt-4 text-[15px] leading-relaxed text-[#55537a]">Kept only in this tab. Closing it deletes the recording.</p>
          </div>
        </div>
      </div>
    </dialog>
  );
}
