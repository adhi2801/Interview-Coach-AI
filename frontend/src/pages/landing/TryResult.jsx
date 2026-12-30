// The visitor's own answer, marked: the same sheet, ring and red pen the app
// uses after every question. Loaded when they send an answer.

import { useEffect, useRef } from "react";
import MarkedScript from "../interview/MarkedScript";
import { ScoreRing } from "../interview/ScorePanel";

const FIVE = [
  ["score_technical", "Technical accuracy"], ["score_problem_solving", "Problem solving"], ["score_communication", "Communication"],
  ["score_cultural_fit", "Culture fit"], ["score_confidence", "Confidence"],
];

export default function TryResult({ result, onContinue, onAgain }) {
  const { answer, scores, overall_score: overall, next_question: next, gaps } = result;
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.focus({ preventScroll: true });
    // The form this replaces may have been anywhere on the screen, or still on its way.
    import("../../components/fx/SmoothScroll").then(({ scrollToTarget }) => { if (el.isConnected) scrollToTarget(el); });
  }, []);
  const gap = gaps?.[0]?.gap;

  return (
    <div ref={ref} tabIndex={-1} aria-label="Your marked answer" role="region" className="scroll-mt-24 outline-none">
      <div className="on-desk">
        <MarkedScript answer={answer} annotations={scores.marks} summary={scores.overall_summary} corner={<ScoreRing overall={overall} />} />
      </div>
      <dl className="relative z-10 mt-12 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-5">
        {FIVE.map(([key, label]) => typeof scores[key] === "number" && (
          <div key={key} className="flex flex-col-reverse justify-end">
            <dt className="text-[14px] leading-snug text-[#cdc9ec]">{label}</dt>
            <dd className="font-headline text-[26px] font-bold leading-none tabular-nums text-white">{scores[key].toFixed(1)}</dd>
          </div>
        ))}
      </dl>
      {gap && <p className="mt-5 text-[17px] text-[#e3dffb]">Study first: <span className="font-semibold text-white">{gap.replaceAll("_", " ")}</span></p>}
      {next && (
        <div className="mt-6 rounded-xl bg-white/10 px-5 py-4">
          <p className="text-[15px] text-[#cdc9ec]">{overall >= 7 ? "The interviewer would push back with" : "The interviewer would ask next"}</p>
          <p className="mt-1 text-pretty font-headline text-[20px] font-bold leading-snug text-white">{next}</p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={onContinue} className="min-h-12 rounded-full bg-[#ffe14d] px-6 text-[16px] font-bold text-[#1b1938] transition-transform active:scale-[0.97]">Keep practising</button>
        <button type="button" onClick={onAgain} className="min-h-12 px-1 text-[16px] font-medium text-white underline decoration-white/50 underline-offset-4 hover:decoration-white">Answer it again</button>
      </div>
      <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-[#cdc9ec]">Saved in a guest account for 7 days. Add an email in Settings to keep it.</p>
    </div>
  );
}
