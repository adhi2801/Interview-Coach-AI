// frontend/src/pages/landing/InterviewWindow.jsx
//
// One full interview question as a conversation, drawn for one point `p`
// (0..1): the interviewer asks (voice orb, serif, like a person talking),
// you answer out loud with live coaching, the grader's red pen marks the
// answer, five scores and the rubric fill in, and the interviewer pushes
// back with a harder follow-up while your rating moves.
//
// Performance: the window re-renders only when `p` changes (the demo
// section quantises it). Marks switch on at thresholds (one paint each, not
// a paint per frame); everything that moves continuously is transform or
// opacity. Every number is illustrative and labelled "Example session".

import React from "react";
import { Mic, TrendingUp } from "lucide-react";
import { cn } from "../../lib/utils";

const SCENARIO = {
  company: "Google",
  role: "Backend Engineer · L4",
  persona: "Socratic",
  context: "Your public API takes bursts of a million requests a second across five regions, and every customer has a per-second quota.",
  constraints: ["The check adds at most 5 ms at p99", "A cut-off region keeps serving its customers"],
  ask: "How do the regions share what each customer has used, and how wrong can a limit be while they disagree?",
  // The answer in parts so the pen can mark exact phrases.
  answer: [
    ["I'd keep a token bucket per customer in Redis inside each region, so the check never leaves the region. Each region owns a ", null],
    ["fixed share", "circle"],
    [" of the quota and they rebalance every few seconds, so ", null],
    ["a customer can overshoot by at most one rebalance window", "under"],
    [". If a region is cut off it keeps its last share and ", null],
    ["just blocks everyone above it", "strike"],
    [".", null],
  ],
  notes: [
    ["circle", "Fixed how? Busy regions starve."],
    ["under", "Good: you bounded the error."],
    ["strike", "Paying customers too?"],
  ],
  rubric: [
    [true, "Kept the check local"],
    [true, "Bounded the error"],
    [false, "Handled uneven traffic"],
    [false, "Protected paying customers"],
  ],
  scores: [
    ["Technical accuracy", 7.8],
    ["Problem solving", 7.1],
    ["Communication", 8.2],
    ["Culture fit", 7.4],
    ["Confidence", 6.9],
  ],
  eloBefore: 1284,
  eloAfter: 1301,
  followUp: "One customer now sends 40% of all traffic, from a single region. Your fixed shares just broke. What changes?",
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (p, a, b) => clamp01((p - a) / (b - a));

// Phase map (fractions of the whole timeline).
export const PH = { ask: [0.0, 0.16], answer: [0.18, 0.46], mark: [0.48, 0.62], scores: [0.64, 0.8], push: [0.82, 0.97] };

// The steps the demo's rail shows; this is also "how it works".
export const DEMO_STEPS = [
  { title: "It asks", body: "Your company, level and interviewer shape a fresh question. Nothing to memorise.", range: [PH.ask[0], PH.answer[0]] },
  { title: "You answer out loud", body: "Talk it through. Pace and filler words are tracked while you speak.", range: [PH.answer[0], PH.mark[0]] },
  { title: "It marks your answer", body: "The grader marks what you actually said: what landed, what was missing.", range: [PH.mark[0], PH.scores[0]] },
  { title: "Five scores, with reasons", body: "Each score comes with a sentence on why, against the rubric for your level.", range: [PH.scores[0], PH.push[0]] },
  { title: "It pushes back", body: "Your rating moves, and the next question goes straight at your weakest point.", range: [PH.push[0], PH.push[1]] },
];

export function stepFor(p) {
  let s = 0;
  DEMO_STEPS.forEach((d, i) => {
    if (p >= d.range[0]) s = i;
  });
  return s;
}

function Orb({ on }) {
  return <span aria-hidden="true" className={cn("voice-orb shrink-0 scale-75 transition-opacity duration-500", on ? "opacity-100" : "orb-quiet opacity-50")} />;
}

export default function InterviewWindow({ p, className, scenario = SCENARIO }) {
  const qT = seg(p, ...PH.ask);
  const aT = seg(p, ...PH.answer);
  const mT = seg(p, ...PH.mark);
  const sT = seg(p, ...PH.scores);
  const pT = seg(p, ...PH.push);

  const askChars = Math.round(scenario.ask.length * seg(qT, 0.25, 1));
  const fullAnswer = scenario.answer.map(([t]) => t).join("");
  // Whole words only, so the answer reads as speech and doesn't re-wrap per character.
  const shown = (() => {
    const n = Math.round(fullAnswer.length * aT);
    if (n >= fullAnswer.length) return n;
    const cut = fullAnswer.lastIndexOf(" ", n);
    return cut < 0 ? 0 : cut;
  })();
  const words = fullAnswer.slice(0, shown).split(/\s+/).filter(Boolean).length;
  const listening = aT > 0 && aT < 1;
  const wpm = aT > 0 ? Math.round(118 + 24 * Math.min(1, aT * 1.3)) : 0;
  const fillers = aT > 0.62 ? 2 : aT > 0.3 ? 1 : 0;
  const markOn = { circle: mT > 0.05, under: mT > 0.35, strike: mT > 0.65 };
  const overall = scenario.scores.reduce((s, [, v]) => s + v, 0) / scenario.scores.length;
  const elo = Math.round(scenario.eloBefore + (scenario.eloAfter - scenario.eloBefore) * pT);

  // The answer, cut to what has been "spoken", with marks on their phrases.
  let left = shown;
  const answerParts = scenario.answer.map(([text, mark], i) => {
    if (left <= 0) return null;
    const t = text.slice(0, left);
    left -= text.length;
    if (!mark) return <span key={i}>{t}</span>;
    if (mark === "circle") {
      return (
        <span key={i} className="pen-mark whitespace-nowrap">
          {t}
          <svg aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none" className="pen-svg pen-svg-static" style={{ opacity: markOn.circle ? 1 : 0, transform: markOn.circle ? "none" : "scale(1.1)" }}>
            <path d="M55 4 C 82 3, 99 10, 97 21 C 95 33, 70 38, 47 37 C 21 36, 2 31, 3 20 C 4 9, 24 3, 62 5" />
          </svg>
        </span>
      );
    }
    return (
      <span key={i} className={cn(markOn[mark] ? `pen-line pen-${mark}` : "text-ink-1")}>
        {t}
      </span>
    );
  });

  return (
    <div className={cn("relative overflow-hidden rounded-panel border border-line-2 bg-stage-1 shadow-stage", className)}>
      {/* Window chrome */}
      <div className="flex h-11 items-center justify-between border-b border-line-1 px-4">
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </div>
        <div className="flex items-center gap-2 text-[12px] text-ink-3">
          <span className="text-ink-1">{scenario.company}</span>
          <span aria-hidden="true">·</span>
          <span className="hidden sm:inline">{scenario.role}</span>
          <span className="rounded border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-brand">{scenario.persona}</span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-ink-3">Q1 / 5</span>
      </div>

      {/* The interviewer asks */}
      <div className="border-b border-line-1 px-5 py-5 md:px-7">
        <div className="flex items-start gap-3">
          <Orb on={qT > 0 && qT < 1} />
          <div className="min-w-0">
            <p className="text-[12px] text-ink-3">Interviewer</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-3" style={{ opacity: 0.3 + 0.7 * seg(qT, 0, 0.25) }}>{scenario.context}</p>
            <p className="mt-2 min-h-[3.2em] font-display text-[21px] leading-[1.25] text-ink-1 md:text-[24px]">
              {scenario.ask.slice(0, askChars)}
              {qT > 0 && qT < 1 && <span className="ml-0.5 inline-block h-[0.9em] w-[2px] translate-y-[2px] bg-brand" />}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {scenario.constraints.map((c) => (
                <li key={c} className="rounded-full border border-line-1 px-2.5 py-1 text-[11.5px] text-ink-3" style={{ opacity: qT >= 1 ? 1 : 0.25 }}>{c}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12">
        {/* Your answer, then the pen */}
        <div className="flex flex-col border-b border-line-1 p-5 md:col-span-8 md:border-b-0 md:border-r md:p-7">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[12px] text-ink-3">Your answer {words ? `· ${words} words` : ""}</p>
            <span className={cn("flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px]", listening ? "border-pen/40 bg-pen/10 text-pen" : "border-line-1 text-ink-3")}>
              <Mic size={11} aria-hidden="true" /> {listening ? "Listening" : aT >= 1 ? "Submitted" : "Your turn next"}
            </span>
          </div>
          <p className="min-h-[9rem] text-[14.5px] leading-[1.85] text-ink-2">
            {answerParts}
            {listening && <span className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-pen" />}
            {aT === 0 && <span className="text-ink-4">Waiting for the question…</span>}
          </p>
          <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
            {scenario.notes.map(([k, note]) => (
              <p key={k} className="font-display text-[16px] italic leading-snug text-pen transition-opacity duration-300" style={{ opacity: markOn[k] ? 1 : 0 }}>
                {note}
              </p>
            ))}
          </div>
          {/* Voice level: CSS transform animation (compositor only) */}
          <div className={cn("mt-4 flex h-7 items-center gap-[3px] transition-opacity duration-500", listening ? "opacity-100" : "opacity-15")} aria-hidden="true">
            {Array.from({ length: 40 }).map((_, i) => (
              <span key={i} className="voice-bar w-[3px] rounded-full bg-brand/80" style={{ animationDelay: `${(i * 97) % 900}ms`, animationPlayState: listening ? "running" : "paused" }} />
            ))}
          </div>
        </div>

        {/* Coaching while you speak, then the rubric and scores */}
        <div className="p-5 md:col-span-4 md:p-6">
          {sT === 0 ? (
            <>
              <p className="mb-3 text-[12px] text-ink-3">Live coaching</p>
              <div className="grid grid-cols-3 gap-2 md:grid-cols-1">
                {[["Pace", wpm ? `${wpm}` : "--", "wpm"], ["Fillers", `${fillers}`, ""], ["Rubric", mT > 0 ? `${scenario.rubric.filter(([ok]) => ok).length}/${scenario.rubric.length}` : "--", "met"]].map(([k, v, unit]) => (
                  <div key={k} className="rounded-card border border-line-1 bg-stage-2 px-3 py-2">
                    <p className="text-[11px] text-ink-3">{k}</p>
                    <p className="text-lg font-semibold tabular-nums text-ink-1">{v}<span className="ml-1 text-[11px] font-normal text-ink-3">{unit}</span></p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mb-3 text-[12px] text-ink-3">Marked against the L4 rubric</p>
              <ul className="grid gap-2">
                {scenario.rubric.map(([ok, text]) => (
                  <li key={text} className="flex items-start gap-2 text-[13px]">
                    <span aria-hidden="true" className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold", ok ? "bg-good/15 text-good" : "bg-pen/15 text-pen")}>{ok ? "✓" : "✕"}</span>
                    <span className={ok ? "text-ink-2" : "text-ink-1"}><span className="sr-only">{ok ? "Covered: " : "Missing: "}</span>{text}</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-4 space-y-2">
                {scenario.scores.map(([label, value], i) => {
                  const t = clamp01(sT * 1.35 - i * 0.08);
                  return (
                    <li key={label}>
                      <div className="flex justify-between text-[11.5px]">
                        <span className="text-ink-3">{label}</span>
                        <span className="tabular-nums text-ink-1">{(value * t).toFixed(1)}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full origin-left rounded-full bg-linear-to-r from-brand-deep to-brand" style={{ transform: `scaleX(${(value / 10) * t})` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* The interviewer pushes back */}
      <div className="grid grid-cols-1 border-t border-line-1 md:grid-cols-12" style={{ opacity: 0.25 + 0.75 * clamp01(sT * 2) }}>
        <div className="flex items-center gap-4 border-b border-line-1 px-5 py-4 md:col-span-4 md:border-b-0 md:border-r md:px-7">
          <div>
            <p className="text-[12px] text-ink-3">Overall</p>
            <p className="font-display text-[34px] leading-none tabular-nums text-ink-1">{(overall * clamp01(sT * 1.2)).toFixed(1)}</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-[12px] text-ink-3">Rating</p>
            <p className="flex items-center justify-end gap-1.5 text-2xl font-semibold tabular-nums text-ink-1">
              {elo}
              {pT > 0 && <span className="flex items-center text-sm text-good"><TrendingUp size={14} aria-hidden="true" />+{elo - scenario.eloBefore}</span>}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 px-5 py-4 md:col-span-8" style={{ opacity: 0.2 + 0.8 * pT }}>
          <Orb on={pT > 0 && pT < 1} />
          <div>
            <p className="text-[12px] text-pen">Follow-up · aimed at your weakest point</p>
            <p className="mt-1 font-display text-[19px] leading-snug text-ink-1">“{scenario.followUp}”</p>
          </div>
        </div>
      </div>
      <p className="absolute bottom-2 right-3 text-[11px] text-ink-4">Example session</p>
    </div>
  );
}
