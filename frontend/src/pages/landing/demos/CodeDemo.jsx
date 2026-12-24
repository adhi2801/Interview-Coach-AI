// frontend/src/pages/landing/demos/CodeDemo.jsx
//
// The coding tab: real Python the visitor can edit and run in the page. It
// starts with a bug that passes both samples and fails a hidden test, so the
// point of hidden tests is felt rather than claimed.

import React, { useEffect, useRef, useState } from "react";
import { Check, Play, RotateCcw, X } from "lucide-react";
import { cn } from "../../../lib/utils";
import { BUG_LINE, CASES, FIXED, STARTER } from "./pyHarness";
import { usePython } from "./usePython";

const SAMPLES = CASES.filter((c) => !c.hidden).length;

function verdict(status, results, passed) {
  if (status === "loading") return "Fetching Python (230 KB, once)…";
  if (status === "running") return "Running your code…";
  if (status === "slow") return "Stopped after 3 seconds. Is there a loop that never ends?";
  if (status === "failed") return "Python didn't load. Check your connection and run it again.";
  if (!results) return "It passes both samples. Would you submit it?";
  const broken = results.find((r) => r.error);
  if (broken) return `${broken.error}${broken.line ? `, line ${broken.line}` : ""}`;
  if (passed === CASES.length) return "All four pass. That bug gets past the samples every time.";
  if (results.slice(0, SAMPLES).every((r, i) => r.value === CASES[i].want)) return "Both samples pass. A hidden test doesn't.";
  return "A sample fails now. Look at what it returned.";
}

// `runNow`: the visitor opened this tab, so the code runs without another click.
export default function CodeDemo({ runNow = false }) {
  const [code, setCode] = useState(STARTER);
  const [hint, setHint] = useState(false);
  const { status, results, run, warm, reset } = usePython(CASES);
  const area = useRef(null);
  // Once, on opening.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (runNow) run(STARTER); }, []);
  const gutter = useRef(null);
  const busy = status === "loading" || status === "running";
  const ok = (i) => results?.[i].value === CASES[i].want;
  const passed = results ? CASES.filter((_, i) => ok(i)).length : 0;
  const solved = passed === CASES.length;
  const lines = code.split("\n").length;

  const edit = (value) => { setCode(value); if (results) reset(); };
  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(code); }
    // Enter keeps the indent. Tab is left alone: it must still move focus.
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b } = e.currentTarget;
      const line = code.slice(code.lastIndexOf("\n", a - 1) + 1, a);
      const indent = line.match(/^ */)[0] + (line.trimEnd().endsWith(":") ? "    " : "");
      edit(`${code.slice(0, a)}\n${indent}${code.slice(b)}`);
      const at = a + 1 + indent.length;
      requestAnimationFrame(() => area.current?.setSelectionRange(at, at));
    }
  };

  return (
    <div className="grid overflow-hidden rounded-xl bg-[#0f0a2c] shadow-[0_30px_70px_-28px_rgb(4_0_30/0.9)] lg:h-[clamp(24rem,calc(100svh-18rem),30rem)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-3 py-2.5 pl-5 pr-2.5">
        <label htmlFor="try-code" className="text-[16px] font-semibold text-white"><span className="whitespace-nowrap">Two Sum</span><span className="ml-2.5 font-normal text-[#cdc9ec] max-sm:sr-only">edit it</span></label>
        <div className="flex gap-1.5">
          {(code !== STARTER || results) && (
            <button type="button" aria-label="Start again" onClick={() => { setCode(STARTER); setHint(false); reset(); }} className="grid h-11 w-11 place-items-center rounded-lg text-[#cdc9ec] transition-colors hover:bg-white/10 hover:text-white">
              <RotateCcw size={17} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={() => run(code)} onPointerEnter={warm} onFocus={warm} disabled={busy}
            className="flex h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-[#ffe14d] px-5 text-[16px] font-bold text-[#1b1938] transition-transform active:scale-[0.97] disabled:opacity-70">
            <Play size={15} fill="currentColor" aria-hidden="true" /> {busy ? "Running" : "Run it"}
          </button>
        </div>
      </div>

      <div className="relative flex flex-1 font-mono text-[14px] leading-[1.85] sm:text-[16px]">
        <div ref={gutter} aria-hidden="true" className="select-none overflow-hidden py-3 pl-4 pr-3 text-right text-[#8f8ac0]">
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} className={cn("px-1", hint && !solved && i + 1 === BUG_LINE && "rounded bg-[#ffe14d] font-bold text-[#1b1938]")}>{i + 1}</div>
          ))}
        </div>
        <textarea id="try-code" ref={area} value={code} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off"
          onChange={(e) => edit(e.target.value)} onKeyDown={onKeyDown} onFocus={warm}
          onScroll={(e) => { gutter.current.scrollTop = e.currentTarget.scrollTop; }}
          rows={7} className="min-h-[190px] flex-1 resize-none overflow-auto bg-transparent py-3 pr-4 text-[16px] leading-[1.85] text-white caret-[#ffe14d] outline-none max-sm:leading-[1.62] focus-visible:bg-white/[0.04]" />
      </div>

      </div>
      <div className="bg-[#f4f5fb] px-5 pb-6 pt-5 text-[#1b1938] lg:overflow-y-auto lg:px-7 lg:pt-7">
        <p role="status" className="min-h-[1.4em] font-headline text-[21px] font-bold leading-snug tracking-[-0.015em] sm:text-[25px] lg:min-h-[2.6em]">{verdict(status, results, passed)}</p>
        <ul className="mt-4 grid gap-y-3 font-mono text-[15px]">
          {CASES.map((c, i) => {
            const shown = Boolean(results);
            return (
              <li key={c.args} className="flex min-h-6 items-start gap-2">
                <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full", !shown ? "bg-[#1b1938]/12" : ok(i) ? "bg-[#0c7a4d] text-white" : "bg-[#cf1f3c] text-white")}>
                  {shown && (ok(i) ? <Check size={13} strokeWidth={3} aria-label="Passed" /> : <X size={13} strokeWidth={3} aria-label="Failed" />)}
                </span>
                {c.hidden && !shown ? <span className="text-[#55537a]">hidden test</span> : (
                  <span>{c.args}{shown && !ok(i) && results[i].value !== undefined && <span className="block font-sans text-[15px] text-[#a3172f]">returned {results[i].value}, expected {c.want}</span>}</span>
                )}
              </li>
            );
          })}
        </ul>
        {results && !solved && (
          <p className="mt-3 text-[16px]">
            {hint ? (
              <>In Python <code className="font-mono text-[15px]">0</code> counts as false. What does <code className="font-mono text-[15px]">seen.get()</code> give back when the partner is the first number?{" "}
                <button type="button" onClick={() => { setCode(FIXED); run(FIXED); }} className="font-semibold underline decoration-[#5a3fd6] decoration-2 underline-offset-4">Fix it for me</button></>
            ) : <button type="button" onClick={() => setHint(true)} className="font-semibold underline decoration-[#5a3fd6] decoration-2 underline-offset-4">Give me a hint</button>}
          </p>
        )}
      </div>
    </div>
  );
}
