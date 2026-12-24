// frontend/src/pages/landing/InterviewWindow.jsx
//
// One full interview question as a conversation, drawn for one point `p`
// (0..1): the interviewer asks (voice orb, serif, like a person talking),
// you answer out loud with live coaching, the grader's red pen marks the
// answer, five scores and what to study fill in, and the interviewer pushes
// back with a harder follow-up while your rating moves.
//
// Performance: the window re-renders only when `p` changes (the demo
// section quantises it). Marks switch on at thresholds (one paint each, not
// a paint per frame); everything that moves continuously is transform or
// opacity. Text not yet said is laid out but invisible, so the window has one
// height from start to end and nothing below it moves. Every number is illustrative and labelled "Example session".

import React from "react";
import { Mic, TrendingUp } from "lucide-react";
import { cn } from "../../lib/utils";

const SCENARIO = {
  company: "Google",
  role: "Backend Engineer, L4",
  persona: "Socratic",
  context: "Your public API takes bursts of a million requests a second across five regions, and every customer has a per-second quota.",
  constraints: ["The check adds at most 5 ms at p99", "A cut-off region keeps serving its customers"],
  ask: "How do the regions share what each customer has used, and how wrong can a limit be while they disagree?",
  // The answer in parts so the pen can mark exact phrases.
  answer: [
    ["So, um, I'd keep a token bucket per customer in Redis inside each region, so the check never leaves the region. Each region owns a ", null],
    ["fixed share", "query"],
    [" of the quota and they rebalance every few seconds, so ", null],
    ["a customer can overshoot by at most one rebalance window", "good"],
    [". If a region is cut off it keeps its last share and ", null],
    ["just blocks everyone above it", "wrong"],
    [".", null],
  ],
  notes: [
    ["query", "Fixed how? Busy regions starve."],
    ["good", "Good: you bounded the error."],
    ["wrong", "Paying customers too?"],
  ],
  study: ["Hash maps", "Caching", "Rate limiting"], // real prerequisites, in order
  scores: [
    ["Technical accuracy", 7.8],
    ["Problem solving", 7.1],
    ["Communication", 8.2],
    ["Culture fit", 7.4],
    ["Confidence", 6.9],
  ],
  eloBefore: 1284,
  eloAfter: 1288, // what update_elo() gives for 7.5 on a difficulty-4 question
  followUp: "One customer now sends 40% of all traffic, from a single region. Your fixed shares just broke. What changes?",
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (p, a, b) => clamp01((p - a) / (b - a));

// Phase map (fractions of the whole timeline).
export const PH = { ask: [0.0, 0.16], answer: [0.18, 0.46], mark: [0.48, 0.62], scores: [0.64, 0.8], push: [0.82, 0.97] };

// The steps the demo's rail shows; this is also "how it works".
export const DEMO_STEPS = [
  { title: "It asks", body: "Your company, role and interviewer shape a fresh question. Nothing to memorise.", range: [PH.ask[0], PH.answer[0]] },
  { title: "You answer", body: "Type, or talk. A recording is transcribed when you stop, then checked for pace and filler words.", range: [PH.answer[0], PH.mark[0]] },
  { title: "It marks your answer", body: "The grader marks what you actually said: what landed, what was missing.", range: [PH.mark[0], PH.scores[0]] },
  { title: "Five scores, with reasons", body: "Five scores out of ten, the grader's written reasons, and what to study first.", range: [PH.scores[0], PH.push[0]] },
  { title: "It pushes back", body: "Your rating moves. Score 7 or more and the next question makes the same problem harder.", range: [PH.push[0], PH.push[1]] },
];

export function stepFor(p) {
  let s = 0;
  DEMO_STEPS.forEach((d, i) => {
    if (p >= d.range[0]) s = i;
  });
  return s;
}

// Zero width, so it never pushes a word onto the next line.
function Caret({ className }) {
  return <span aria-hidden="true" className="relative inline-block h-[0.9em] w-0"><span className={cn("absolute left-px top-[2px] h-full w-[2px]", className)} /></span>;
}

function Unsaid({ children }) {
  return children ? <span className="invisible">{children}</span> : null;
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
    const n = Math.round(fullAnswer.length * seg(aT, 0.3, 1));
    if (n >= fullAnswer.length) return n;
    const cut = fullAnswer.lastIndexOf(" ", n);
    return cut < 0 ? 0 : cut;
  })();
  const words = fullAnswer.slice(0, shown).split(/\s+/).filter(Boolean).length;
  // As in the app: you record, and the transcript and its numbers come after.
  const listening = aT > 0 && aT < 0.3;
  const transcribing = aT >= 0.3 && aT < 1;
  const wpm = aT >= 1 ? 142 : 0;
  const fillers = aT >= 1 ? 1 : 0; // the "um"
  const markOn = { query: mT > 0.05, good: mT > 0.35, wrong: mT > 0.65 };
  const overall = scenario.scores.reduce((s, [, v]) => s + v, 0) / scenario.scores.length;
  const elo = Math.round(scenario.eloBefore + (scenario.eloAfter - scenario.eloBefore) * pT);

  // The answer, cut to what has been "spoken", with marks on their phrases.
  let left = shown;
  const answerParts = scenario.answer.map(([text, mark], i) => {
    const cut = Math.max(0, Math.min(text.length, left));
    left -= text.length;
    const said = <>{text.slice(0, cut)}{left <= 0 && cut > 0 && transcribing && <Caret className="bg-[#5a3fd6]" />}<Unsaid>{text.slice(cut)}</Unsaid></>;
    if (!mark) return <span key={i}>{said}</span>;
    return <mark key={i} className={cn("bg-transparent text-inherit", markOn[mark] && `mark mark-${mark}`)}>{said}</mark>;
  });

  return (
    <div className={cn("relative overflow-hidden rounded-[1.25rem] border border-white/20 bg-[#1d1550] shadow-[0_50px_120px_-30px_rgb(4_0_30/0.9)]", className)}>
      {/* Window chrome */}
      <div className="flex h-11 items-center justify-between border-b border-line-1 px-4">
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </div>
        <div className="flex items-center gap-2 text-[13.5px] text-[#cdc9ec]">
          <span className="text-ink-1">{scenario.company}</span>
                    <span className="hidden sm:inline">{scenario.role}</span>
          <span className="rounded border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-brand">{scenario.persona}</span>
        </div>
        <span className="text-[13px] tabular-nums text-[#cdc9ec]">Q1 / 5</span>
      </div>

      {/* The interviewer asks */}
      <div className="border-b border-line-1 px-5 py-5 md:px-7">
        <div className="flex items-start gap-3">
          <Orb on={qT > 0 && qT < 1} />
          <div className="min-w-0">
            <p className="text-[13.5px] text-[#cdc9ec]">Interviewer</p>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-2" style={{ opacity: 0.3 + 0.7 * seg(qT, 0, 0.25) }}>{scenario.context}</p>
            <p className="mt-2 min-h-[2.4em] font-headline text-[21px] font-bold leading-[1.2] tracking-[-0.02em] text-white md:text-[25px]">
              {scenario.ask.slice(0, askChars)}
              {qT > 0 && qT < 1 && <Caret className="bg-brand" />}
              <Unsaid>{scenario.ask.slice(askChars)}</Unsaid>
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {scenario.constraints.map((c) => (
                <li key={c} className="rounded-full border border-line-1 px-2.5 py-1 text-[13px] text-[#cdc9ec]" style={{ opacity: qT >= 1 ? 1 : 0.25 }}>{c}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12">
        {/* Your answer, then the pen */}
        <div className="flex flex-col bg-[#f4f5fb] p-5 text-[#1b1938] md:col-span-8 md:p-7">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[14px] text-[#55537a]">Your answer{words ? `, ${words} words` : ""}</p>
            <span className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px]", listening ? "border-[#5a3fd6]/50 bg-[#5a3fd6]/10 text-[#4a2fc4]" : "border-[#1b1938]/20 text-[#55537a]")}>
              <Mic size={11} aria-hidden="true" /> {listening ? "Recording" : transcribing ? "Transcribing" : aT >= 1 ? "Submitted" : "Your turn next"}
            </span>
          </div>
          <p className="answer-text relative !text-[18px] !leading-[1.7]">
            {answerParts}
            {aT === 0 && <span className="absolute left-0 top-0 text-[#55537a]">Waiting for the question…</span>}
          </p>
          <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
            {scenario.notes.map(([k, note]) => (
              <p key={k} className="hand text-[19px] leading-[1.1] transition-opacity duration-300" style={{ opacity: markOn[k] ? 1 : 0 }}>
                {note}
              </p>
            ))}
          </div>
          {/* Voice level: CSS transform animation (compositor only) */}
          <div className={cn("mt-4 flex h-6 items-center gap-[3px] transition-opacity duration-500", listening ? "opacity-100" : "opacity-15")} aria-hidden="true">
            {Array.from({ length: 40 }).map((_, i) => (
              <span key={i} className="voice-bar w-[3px] rounded-full bg-[#5a3fd6]/80" style={{ animationDelay: `${(i * 97) % 900}ms`, animationPlayState: listening ? "running" : "paused" }} />
            ))}
          </div>
        </div>

        {/* Coaching while you speak, then the scores */}
        <div className="grid p-5 md:col-span-4 md:p-6">
            <div className={cn("col-start-1 row-start-1", sT > 0 && "invisible")}>
              <p className="mb-3 text-[13.5px] text-[#cdc9ec]">Live coaching</p>
              <div className="grid grid-cols-3 gap-2 md:grid-cols-1">
                {[["Pace", wpm ? `${wpm}` : "--", "wpm"], ["Fillers", `${fillers}`, ""], ["Words", aT >= 1 ? `${words}` : "--", ""]].map(([k, v, unit]) => (
                  <div key={k} className="rounded-card border border-line-1 bg-white/[0.07] px-3 py-2">
                    <p className="text-[13px] text-[#cdc9ec]">{k}</p>
                    <p className="text-lg font-semibold tabular-nums text-ink-1">{v}<span className="ml-1 text-[13px] font-normal text-[#cdc9ec]">{unit}</span></p>
                  </div>
                ))}
              </div>
            </div>
            <div className={cn("col-start-1 row-start-1", sT === 0 && "invisible")}>
              <p className="mb-3 text-[13.5px] text-[#cdc9ec]">Five scores</p>
              <ul className="space-y-2.5">
                {scenario.scores.map(([label, value], i) => {
                  const t = clamp01(sT * 1.35 - i * 0.08);
                  return (
                    <li key={label}>
                      <div className="flex justify-between text-[13px]">
                        <span className="text-[#cdc9ec]">{label}</span>
                        <span className="tabular-nums text-ink-1">{(value * t).toFixed(1)}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full origin-left rounded-full bg-linear-to-r from-[#ffe14d] to-[#ffe14d]" style={{ transform: `scaleX(${(value / 10) * t})` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-[13.5px] text-[#cdc9ec]">Study first</p>
              <p className="mt-0.5 text-[15px] font-medium text-white">{scenario.study.join(", then ").toLowerCase()}</p>
            </div>
        </div>
      </div>

      {/* The interviewer pushes back */}
      <div className="grid grid-cols-1 border-t border-line-1 md:grid-cols-12" style={{ opacity: 0.25 + 0.75 * clamp01(sT * 2) }}>
        <div className="flex items-center gap-4 border-b border-line-1 px-5 py-4 md:col-span-4 md:border-b-0 md:border-r md:px-7">
          <div>
            <p className="text-[13.5px] text-[#cdc9ec]">Overall</p>
            <p className="font-headline font-extrabold text-[38px] leading-none tabular-nums text-ink-1">{(overall * clamp01(sT * 1.2)).toFixed(1)}</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-[13.5px] text-[#cdc9ec]">Rating</p>
            <p className="flex items-center justify-end gap-1.5 text-2xl font-semibold tabular-nums text-ink-1">
              {elo}
              {pT > 0 && <span className="flex items-center text-sm text-good"><TrendingUp size={14} aria-hidden="true" />+{elo - scenario.eloBefore}</span>}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 px-5 py-4 md:col-span-8" style={{ opacity: 0.2 + 0.8 * pT }}>
          <Orb on={pT > 0 && pT < 1} />
          <div>
            <p className="text-[14px] text-[#ffb3a1]">Follow-up, because you scored 7 or more</p>
            <p className="mt-1 font-headline font-semibold text-[18px] leading-snug text-ink-1">{scenario.followUp}</p>
          </div>
        </div>
      </div>
      <p className="border-t border-line-1 px-5 py-2 text-right text-[13px] text-[#cdc9ec]">Example session</p>
    </div>
  );
}
