// frontend/src/pages/landing/MarkedAnswer.jsx
//
// The hero's signature: one answer as a marked exam script. The interviewer
// pushes back, the answer sits on lit paper, and the grader's pen underlines,
// strikes and highlights the words themselves, with a note in the margin
// beside each. A rubric card is clipped to the corner. Same materials as the
// real debrief (styles/desk.css), so the page shows what you get.
//
// CSS motion only, played once (the ring draws, notes fade in); reduced
// motion shows the finished marking.

import "../../styles/desk.css";

const RUBRIC = [
  [true, "Clarified the limits first"],
  [true, "Stated the trade-off"],
  [false, "Did the capacity maths"],
  [false, "Had a plan for scrapers"],
];

function Note({ children, delay }) {
  return <span className="pen-note hand block text-[20px] leading-[1.12] sm:text-[21px]" style={{ animationDelay: `${delay}s` }}>{children}</span>;
}

// One line of thought with its margin note: side by side, so a note can never
// drift away from the words it is about.
function Row({ children, note, delay }) {
  return (
    <div className="grid gap-x-5 sm:grid-cols-[minmax(0,1fr)_9.5rem]">
      <p className="answer-text !text-[19px] !leading-[1.7]">{children}</p>
      <div className="sheet-margin pl-3 pt-1.5">{note && <Note delay={delay}>{note}</Note>}</div>
    </div>
  );
}

export default function MarkedAnswer() {
  return (
    <figure className="on-desk relative mx-auto w-full max-w-[720px]" aria-label="Example: an answer marked by the grader">
      <div className="sheet">
        <div className="sheet-face px-5 pb-24 pt-6 sm:px-9 sm:pt-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[14px] text-[color:var(--ink-soft)]">Meta, Backend Engineer L5</p>
              <p className="mt-2 max-w-[24ch] text-balance font-headline text-[24px] font-bold leading-[1.12] tracking-[-0.02em] sm:text-[29px]">
                You fail open. A scraper just found that out. Do you still fail open?
              </p>
            </div>
            <p className="relative grid h-[6.25rem] w-[8rem] shrink-0 place-items-center" aria-label="Score 6.4 out of 10">
              <svg aria-hidden="true" viewBox="0 0 176 136" className="score-ring absolute inset-0 h-full w-full">
                <path pathLength="1" d="M96 9 C 142 8, 170 34, 167 70 C 163 109, 122 129, 80 126 C 36 123, 7 101, 10 66 C 13 30, 52 8, 112 15" />
              </svg>
              <span className="hand text-[52px] leading-none">6.4<span className="text-[22px]">/10</span></span>
            </p>
          </div>

          <div className="mt-6">
            <Row note="Why 100? Show the maths." delay={1.3}>
              I&apos;d keep one token bucket per API key in Redis, <mark className="mark mark-query text-inherit">100 requests a second</mark> each.
            </Row>
            <Row note="Good: the trade-off, said out loud." delay={1.6}>
              Yes, still fail open, because <mark className="mark mark-good bg-transparent text-inherit">a blocked paying customer costs more than a few leaked calls</mark>.
            </Row>
            <Row note="This doesn't stop a scraper." delay={1.9}>
              For the scraper I&apos;d <mark className="mark mark-wrong bg-transparent text-inherit">just add more Redis nodes</mark>.
            </Row>
          </div>
        </div>
      </div>

      {/* The rubric, clipped over the bottom corner. */}
      <div className="index-card relative -mt-16 ml-auto mr-3 w-[min(100%-1.5rem,21rem)] rotate-[1.6deg] px-5 pb-5 pt-3 sm:-mr-4 lg:-mr-6">
        <p className="font-headline text-[18px] font-bold">Marked against the L5 rubric</p>
        <ul className="mt-5 grid gap-2 text-[15.5px]">
          {RUBRIC.map(([ok, text]) => (
            <li key={text} className="flex items-center gap-2.5">
              <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white ${ok ? "bg-[color:var(--tick)]" : "bg-[color:var(--red)]"}`}>{ok ? "✓" : "✕"}</span>
              <span><span className="sr-only">{ok ? "Covered: " : "Missing: "}</span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-5 text-[14px] text-[#cdc9ec]">An example answer and marking.</figcaption>
    </figure>
  );
}
