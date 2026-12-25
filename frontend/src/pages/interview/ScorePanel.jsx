// The two ways a score is drawn, shared by the debrief and the replay: circled
// in pen on the sheet, and dimension by dimension beside it.

import { DIMENSIONS } from "./dimensions";
import SkillShape from "./SkillShape";

function barTone(v, flagged) {
  if (flagged) return "bg-ink-4/60";
  if (v >= 8) return "bg-good";
  if (v < 6) return "bg-[#ff8a70]";
  return "bg-[#ffe14d]";
}

// The score, circled in the grader's pen in the corner of the sheet.
export function ScoreRing({ overall }) {
  return (
    <p className="relative grid h-[6.5rem] w-[8.25rem] shrink-0 place-items-center md:h-[8.5rem] md:w-[11rem]"
      aria-label={overall == null ? "Not scored" : `Score ${overall.toFixed(1)} out of 10`}>
      <svg aria-hidden="true" viewBox="0 0 176 136" className="score-ring absolute inset-0 h-full w-full">
        <path pathLength="1" d="M96 9 C 142 8, 170 34, 167 70 C 163 109, 122 129, 80 126 C 36 123, 7 101, 10 66 C 13 30, 52 8, 112 15" />
      </svg>
      <span className="hand flex items-baseline text-[52px] leading-none md:text-[72px]">
        {overall == null ? "–" : overall.toFixed(1)}{overall != null && <span className="text-[24px] md:text-[30px]">/10</span>}
      </span>
    </p>
  );
}

const SHORT = { score_technical: "Technical", score_problem_solving: "Problem solving", score_communication: "Clarity", score_cultural_fit: "Culture", score_confidence: "Confidence" };

// `was`: the first try's scores, when this is another go at the same question.
export function Dimensions({ scores, flagged, extraNote = () => null, was = null }) {
  const scored = DIMENSIONS.filter((d) => typeof scores?.[d.key] === "number");
  return (
    <>
      {scored.length >= 3 && !flagged && (
        <SkillShape className="mx-auto w-full max-w-[21rem]" dimensions={scored.map((d) => ({ key: d.key, short: SHORT[d.key] || d.label, score: scores[d.key] }))} />
      )}
      <ul className="mt-3 grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-1">
        {DIMENSIONS.map((d, i) => {
          const v = scores?.[d.key];
          const has = typeof v === "number";
          const note = (d.feedback && scores?.[d.feedback]) || extraNote(d.key) || null;
          return (
            <li key={d.key}>
              <div className="flex items-baseline justify-between gap-4 text-white">
                <span className="text-[16px] font-medium">{d.label}</span>
                <span className="whitespace-nowrap font-headline text-[20px] font-bold tabular-nums">
                  {typeof was?.[d.key] === "number" && <span className="mr-2 font-sans text-[15px] font-normal text-[#cdc9ec]">was {was[d.key].toFixed(1)}</span>}
                  {has ? v.toFixed(1) : "–"}<span className="sr-only"> out of 10</span>
                </span>
              </div>
              <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-white/15" aria-hidden="true">
                <div className={`debrief-bar h-full rounded-full ${barTone(v, flagged)}`}
                  style={{ width: `${Math.max(2, Math.min(100, (has ? v : 0) * 10))}%`, animationDelay: `${0.25 + i * 0.06}s` }} />
              </div>
              {note && <p className="mt-2 text-pretty text-[15px] leading-normal text-[#d5d2ee]">{note}</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
