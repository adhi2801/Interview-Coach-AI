// The answer as a marked exam script on paper: the question, what the
// candidate said, the grader's marks on the words themselves, and their
// notes in the margin on the same line, so feedback never has to be matched
// up with the sentence it is about.
//
// `annotations` are span-level marks ({ start, end, kind, note? }, see
// segmentAnswer in debriefModel.js). When the grader sent none, the sheet is
// plain: no mark is ever drawn that the grader didn't make.

import { useLayoutEffect, useRef, useState } from "react";
import { ANNOTATION_KINDS, segmentAnswer } from "./debriefModel";

const GAP = 10;

// Each note sits level with its mark, pushed down only as far as it must be
// to clear the note above.
function useNoteTops(bodyRef, notes, text) {
  const [tops, setTops] = useState(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || !notes.length) return undefined;
    const place = () => {
      const base = body.getBoundingClientRect().top;
      let floor = 0;
      const next = {};
      for (const m of notes) {
        const mark = body.querySelector(`[data-mark="${m.n}"]`);
        const note = body.querySelector(`[data-note="${m.n}"]`);
        const line = mark?.getClientRects()[0];
        if (!line || !note) continue;
        const top = Math.max(floor, line.top - base);
        next[m.n] = top;
        floor = top + note.offsetHeight + GAP;
      }
      next.height = floor;
      setTops((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    place();
    document.fonts?.ready.then(place);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(place);
    ro.observe(body);
    return () => ro.disconnect();
  }, [bodyRef, notes, text]);
  return tops;
}

export default function MarkedScript({ question, scenario, answer, annotations, corner, summary, questionAs: Question = "p" }) {
  const raw = answer || "";
  const lead = raw.length - raw.trimStart().length;
  const text = raw.trim();
  const words = text ? text.split(/\s+/).length : 0;
  // Offsets arrive against the answer as sent; the sheet shows it trimmed.
  const shifted = lead && Array.isArray(annotations) ? annotations.map((a) => ({ ...a, start: a.start - lead, end: a.end - lead })) : annotations;
  const { segments, marks } = segmentAnswer(text, shifted);
  const notes = marks.filter((m) => m.note);
  const bodyRef = useRef(null);
  const tops = useNoteTops(bodyRef, notes, text);

  return (
    <figure className="sheet" aria-labelledby="script-title">
      <div className="sheet-face px-5 pb-8 pt-6 sm:px-8 md:px-11 md:pb-11 md:pt-10">
        <div className="flex items-start justify-between gap-5">
          <div className="min-w-0 pt-1">
            <p id="script-title" className="text-[14px] text-[color:var(--ink-soft)]">Your answer{words > 0 && `, ${words} ${words === 1 ? "word" : "words"}`}</p>
            {scenario && <p className="mt-2 max-w-[62ch] text-pretty text-[16px] leading-relaxed text-[color:var(--ink-soft)]">{scenario}</p>}
            {question && <Question className="mt-2 text-balance font-headline text-[24px] font-bold leading-[1.15] tracking-[-0.02em] md:text-[32px]">{question}</Question>}
          </div>
          {corner}
        </div>

        <div ref={bodyRef} className={`relative mt-7 ${notes.length ? "md:pr-[15.5rem]" : ""}`} style={{ minHeight: tops?.height || undefined }}>
          {text ? (
            <div tabIndex={0} role="region" aria-label="Your answer, full text" className="answer-text max-w-[66ch] whitespace-pre-wrap rounded-sm">
              {segments.map((s, i) => s.mark ? (
                <mark key={i} data-mark={s.mark.n} className={`mark mark-${s.mark.kind} text-inherit ${s.mark.kind === "query" ? "" : "bg-transparent"}`}>
                  <span className="sr-only">{`[${ANNOTATION_KINDS[s.mark.kind].toLowerCase()}: `}</span>
                  {s.text}
                  <span className="sr-only">]</span>
                </mark>
              ) : <span key={i}>{s.text}</span>)}
            </div>
          ) : (
            <p className="text-[16px] text-[color:var(--ink-soft)]">No answer was recorded.</p>
          )}

          {notes.length > 0 && (
            <ol aria-label="Grader's margin notes" className="mt-6 grid gap-2.5 md:absolute md:inset-y-0 md:right-0 md:mt-0 md:block md:w-[13.5rem] sheet-margin pl-4">
              {notes.map((m) => (
                <li key={m.n} data-note={m.n} style={{ "--top": `${tops?.[m.n] ?? 0}px` }}
                  className="hand text-[21px] leading-[1.15] md:absolute md:left-4 md:right-0 md:top-[var(--top)]">
                  <span className="sr-only">{`${ANNOTATION_KINDS[m.kind]}: `}</span>{m.note}
                </li>
              ))}
            </ol>
          )}
        </div>

        {summary && (
          <p className="hand mt-8 max-w-[40ch] text-balance text-[25px] leading-[1.2] md:text-[29px]">{summary}</p>
        )}
      </div>
    </figure>
  );
}
