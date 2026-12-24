// frontend/src/pages/landing/TryQuestion.jsx
//
// Answer one real question on the landing page and get it marked by the real
// grader, before signing up. Nothing is sent until "Mark my answer".

import { Suspense, lazy, useRef, useState } from "react";
import { STARTER } from "./starter";

const loadScore = () => import("./tryScore");
const loadResult = () => import("./TryResult");
const TryResult = lazy(loadResult);

const MIN_WORDS = 8;
const countWords = (text) => (text.trim() ? text.trim().split(/\s+/).length : 0);

export default function TryQuestion({ onAuth }) {
  const [answer, setAnswer] = useState("");
  const [state, setState] = useState({ phase: "writing", error: "", result: null });
  const box = useRef(null);
  const words = countWords(answer);
  const marking = state.phase === "marking";

  async function send(e) {
    e.preventDefault();
    if (marking) return;
    if (words < MIN_WORDS) {
      setState({ phase: "writing", error: "Write a sentence or two first, so there is something to mark.", result: null });
      box.current?.focus();
      return;
    }
    setState({ phase: "marking", error: "", result: null });
    try {
      const [{ markAnswer }] = await Promise.all([loadScore(), loadResult()]);
      setState({ phase: "marked", error: "", result: await markAnswer(answer.trim(), () => setState((s) => ({ ...s, scored: true }))) });
    } catch (err) {
      setState({ phase: "writing", error: err.message || "Your answer couldn't be marked. Please try again.", result: null });
    }
  }

  if (state.phase === "marked") {
    return (
      <Suspense fallback={null}>
        <TryResult result={state.result} onContinue={() => onAuth(state.result.user)} onAgain={() => setState({ phase: "writing", error: "", result: null })} />
      </Suspense>
    );
  }

  return (
    <form id="try" onSubmit={send} className="on-desk scroll-mt-24">
      <div className="sheet">
        <div className="sheet-face px-5 pb-6 pt-6 text-[#1b1938] sm:px-8 sm:pt-8">
          <p className="text-[16px] leading-relaxed text-[#55537a]">{STARTER.scenario}</p>
          <label htmlFor="try-answer" className="mt-2 block text-balance font-headline text-[23px] font-bold leading-[1.18] tracking-[-0.02em] md:text-[28px]">{STARTER.ask}</label>
          <ul className="mt-3 list-disc space-y-0.5 pl-5 text-[15px] text-[#55537a]">
            {STARTER.constraints.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <textarea id="try-answer" ref={box} value={answer} readOnly={marking} maxLength={4000} rows={5}
            onFocus={() => { loadScore(); loadResult(); }} onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(e); }}
            placeholder="Two or three sentences is plenty." aria-describedby="try-note" aria-invalid={Boolean(state.error) || undefined}
            className="answer-text mt-5 block w-full resize-y rounded-lg border border-[#1b1938]/45 bg-white px-4 py-3 !text-[18px] !leading-[1.6] placeholder:text-[#6b6990] focus:outline-none focus-visible:border-[#5a3fd6] focus-visible:ring-2 focus-visible:ring-[#5a3fd6]" />
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="submit" aria-disabled={marking} className="min-h-12 rounded-full bg-[#1b1938] px-6 text-[16px] font-bold text-white transition-[transform,background-color] hover:bg-[#2c2960] active:scale-[0.97] aria-disabled:cursor-wait aria-disabled:opacity-80">
              {marking ? "Marking your answer…" : "Mark my answer"}
            </button>
            <p className="text-[15px] tabular-nums text-[#55537a]">{words} {words === 1 ? "word" : "words"}</p>
          </div>
          <p role="status" className="mt-3 text-[16px] font-medium">{marking && (state.scored ? "Your answer is scored. Writing the follow-up question…" : "Reading it now. This can take a minute.")}</p>
          {state.error && <p role="alert" className="text-[16px] font-medium text-[#b3152f]">{state.error}</p>}
          <p id="try-note" className="mt-2 text-[15px] leading-relaxed text-[#55537a]">
            No sign-up. Your answer goes to an AI grader and is kept in a guest account for 7 days.
          </p>
        </div>
      </div>
    </form>
  );
}
