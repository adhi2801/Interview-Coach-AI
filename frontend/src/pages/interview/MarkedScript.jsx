// The answer as a marked script: the question in the interviewer's voice
// (serif), then what the candidate said, on a Stage sheet.
//
// `annotations` is for span-level marking ({ start, end, kind, note? }, see
// segmentAnswer in debriefModel.js). The grader doesn't return spans yet,
// so today it is absent and the answer shows unmarked: no pen marks are
// ever drawn that the grader didn't make. The pen colour appears here only
// when real marks exist.
//
// Marks are static (no stroke-drawing animation), so the sheet never
// repaints after it appears.

import { ANNOTATION_KINDS, segmentAnswer } from "./debriefModel";

const MARK_CLASS = {
  good: "pen-line pen-under",
  wrong: "pen-line pen-strike",
  query: "script-query",
};

export default function MarkedScript({ question, answer, annotations }) {
  const text = answer?.trim() || "";
  const words = text ? text.split(/\s+/).length : 0;
  const { segments, marks } = segmentAnswer(text, annotations);

  return (
    <figure className="script overflow-hidden rounded-panel border border-line-2 bg-stage-1 shadow-card" aria-labelledby="script-title">
      <div className="flex items-center justify-between gap-4 border-b border-line-1 px-5 py-3 text-[12.5px] text-ink-3">
        <span id="script-title" className="text-ink-2">Your answer</span>
        {words > 0 && <span className="font-mono tabular-nums">{words} {words === 1 ? "word" : "words"}</span>}
      </div>

      <div className="grid gap-6 px-5 pb-6 pt-5 md:px-7">
        {question && (
          <div>
            <p className="text-[12px] text-ink-3">The question</p>
            <p className="mt-1.5 text-pretty font-display text-[21px] leading-[1.3] text-ink-1 md:text-[23px]">{question}</p>
          </div>
        )}

        <div>
          {question && <p className="text-[12px] text-ink-3">What you said</p>}
          {text ? (
            <div tabIndex={0} role="region" aria-label="Your answer, full text" data-lenis-prevent
              className="mt-1.5 max-h-[26rem] overflow-y-auto whitespace-pre-wrap rounded-sm text-[15.5px] leading-[1.8] text-ink-2">
              {segments.map((s, i) => s.mark ? (
                <span key={i} className={MARK_CLASS[s.mark.kind]}>
                  <span className="sr-only">{`[mark ${s.mark.n}, ${ANNOTATION_KINDS[s.mark.kind].toLowerCase()}: `}</span>
                  {s.text}
                  <span className="sr-only">]</span>
                  <sup aria-hidden="true" className="ml-0.5 font-sans text-[10px] font-semibold text-pen">{s.mark.n}</sup>
                </span>
              ) : <span key={i}>{s.text}</span>)}
            </div>
          ) : (
            <p className="mt-1.5 text-[15px] text-ink-3">No answer was recorded.</p>
          )}
        </div>

        {marks.some((m) => m.note) && (
          <ol aria-label="Grader's margin notes" className="grid gap-2 border-t border-line-1 pt-4">
            {marks.filter((m) => m.note).map((m) => (
              <li key={m.n} className="flex gap-3">
                <span className="mt-1 font-sans text-[11px] font-semibold tabular-nums text-pen">{m.n}</span>
                <span className="font-display text-[18px] italic leading-snug text-pen">
                  <span className="sr-only">{`${ANNOTATION_KINDS[m.kind]}: `}</span>{m.note}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </figure>
  );
}
