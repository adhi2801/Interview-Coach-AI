// frontend/src/pages/landing/MarkedAnswer.jsx
//
// The hero's signature: one answer, marked the way the grader marks it.
// The interviewer pushes back (serif, like a person talking), the answer
// sits on a sheet of glass, and the red pen circles, underlines and strikes
// through it, with notes in the margin. A rubric card ticks off what the
// answer covered. The pen is the product: every mark is a real rubric item.
//
// Motion is CSS only and plays once (strokes draw, notes fade in), after
// the headline. Reduced motion shows the finished marking. The sheet lies
// back in 3D and flattens as it scrolls into view (CSS view timeline).

import React from "react";

// One pen stroke drawn under, around or through a phrase. The SVG stretches
// to the phrase's box, so the mark follows the text at any width.
function Pen({ kind, delay, children }) {
  // Underline and strike follow the text across line breaks (a background
  // drawn per line fragment); the circle is an SVG around a short phrase
  // that never wraps.
  if (kind !== "circle") {
    return (
      <span className={`pen-line pen-${kind}`} style={{ animationDelay: `${delay}s` }}>
        {children}
      </span>
    );
  }
  return (
    <span className="pen-mark whitespace-nowrap">
      {children}
      <svg aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none" className="pen-svg">
        <path d="M55 4 C 82 3, 99 10, 97 21 C 95 33, 70 38, 47 37 C 21 36, 2 31, 3 20 C 4 9, 24 3, 62 5" style={{ animationDelay: `${delay}s` }} />
      </svg>
    </span>
  );
}

function Note({ children, delay, className = "" }) {
  return (
    <span className={`pen-note font-display italic ${className}`} style={{ animationDelay: `${delay}s` }}>
      {children}
    </span>
  );
}

const RUBRIC = [
  [true, "Clarified the limits first"],
  [true, "Named a failure mode"],
  [true, "Stated the trade-off"],
  [false, "Did the capacity maths"],
  [false, "Had a plan for hot keys"],
];

export default function MarkedAnswer() {
  return (
    <figure className="marked relative mx-auto w-full max-w-[1120px]" aria-label="Example: an answer marked by the grader">
      {/* Light pooling under the sheet. Static gradient, no blur filter. */}
      <div aria-hidden="true" className="pointer-events-none absolute -inset-x-[10%] -bottom-[20%] top-[30%] bg-[radial-gradient(50%_50%_at_50%_55%,rgb(99_102_241/0.32),rgb(255_106_77/0.08)_45%,transparent_75%)]" />

      <div className="marked-tilt relative grid gap-4 lg:grid-cols-[1fr_300px]">
        {/* The sheet: question, pushback, the marked answer. */}
        <div className="relative overflow-hidden rounded-panel border border-line-2 bg-stage-1/90 shadow-stage">
          <div className="flex items-center justify-between border-b border-line-1 px-5 py-3 text-[12px] text-ink-3">
            <span>
              <span className="text-ink-1">Meta</span> · Backend Engineer, L5 · system design
            </span>
            <span className="font-mono">Q2 / 5</span>
          </div>

          <div className="grid gap-8 px-6 pb-8 pt-7 md:px-10">
            {/* The interviewer, pushing back. */}
            <div className="flex items-start gap-4">
              <span aria-hidden="true" className="voice-orb mt-1 shrink-0" />
              <div>
                <p className="text-[12px] text-ink-3">Interviewer · Hostile panel</p>
                <p className="mt-1 text-balance font-display text-[26px] leading-[1.2] text-ink-1 md:text-[32px]">
                  “You fail open. A scraper just found that out. Do you still fail open?”
                </p>
              </div>
            </div>

            {/* The answer, marked. */}
            <div className="relative md:pr-48">
              <p className="text-[12px] text-ink-3">Your answer</p>
              <p className="mt-2 text-[17px] leading-[1.9] text-ink-2 md:text-[19px]">
                Token bucket per API key in Redis, <Pen kind="circle" delay={1.6}>100 requests a second</Pen> per key. If Redis
                goes down we still fail open, because <Pen kind="under" delay={2.2}>a blocked paying customer costs more than a few
                leaked calls</Pen>. For the scraper I&apos;d <Pen kind="strike" delay={2.8}>just add more Redis nodes</Pen> and cap
                each key at the edge.
              </p>
              <div className="mt-4 grid gap-2 md:absolute md:right-0 md:top-6 md:mt-0 md:w-44 md:gap-7">
                <Note delay={1.9}>Why 100? Show the maths.</Note>
                <Note delay={2.5}>Good: the trade-off, out loud.</Note>
                <Note delay={3.1}>Which nodes? How many?</Note>
              </div>
            </div>
          </div>
        </div>

        {/* The rubric, ticked. */}
        <div className="relative flex flex-col rounded-panel border border-line-2 bg-stage-2/90 p-6 shadow-card">
          <p className="text-[12px] text-ink-3">Marked against the L5 rubric</p>
          <ul className="mt-4 grid gap-3">
            {RUBRIC.map(([ok, text], i) => (
              <li key={text} className="rubric-row flex items-start gap-3 text-[14px]" style={{ animationDelay: `${3.3 + i * 0.12}s` }}>
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${ok ? "bg-good/15 text-good" : "bg-pen/15 text-pen"}`}
                >
                  {ok ? "✓" : "✕"}
                </span>
                <span className={ok ? "text-ink-2" : "text-ink-1"}>
                  <span className="sr-only">{ok ? "Covered: " : "Missing: "}</span>
                  {text}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-card border border-line-1 bg-stage-1/80 p-4">
            <p className="text-[12px] text-ink-3">Strongest moment</p>
            <p className="mt-1 font-display text-[19px] italic leading-snug text-ink-1">“A blocked paying customer costs more than a few leaked calls.”</p>
          </div>
          <div className="mt-auto border-t border-line-1 pt-5">
            <div className="flex items-end justify-between">
              <p className="font-display text-[56px] leading-none tabular-nums text-ink-1">
                6.4<span className="ml-1 font-sans text-[15px] text-ink-3">/10</span>
              </p>
              <p className="pb-1 text-right text-[12px] leading-snug text-ink-3">
                Next question
                <br />
                <span className="text-pen">goes after the maths</span>
              </p>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-4 text-center text-[12px] text-ink-4">Example marking. Your own answers are marked the same way.</figcaption>
    </figure>
  );
}
