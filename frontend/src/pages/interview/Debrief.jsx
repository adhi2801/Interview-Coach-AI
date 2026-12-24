// The results for one answered question, told in peak-end order: the
// verdict and score first (with the rating change against the level band),
// then each dimension with the grader's own sentence, what to study, the
// answer as a marked script, and it ENDS on the strongest dimension and the
// one next step. Real data only: anything missing is said plainly or left
// out, and nothing is praised that the grader didn't score.
//
// Motion: sections rise in once (opacity/transform), bars grow by scaleX.
// Reduced motion shows everything in place.

import { MotionConfig, motion } from "motion/react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { humanize } from "../knowledge/graph";
import { TOTAL_NODES } from "./constants";
import { DIMENSIONS } from "./ScoreBars";
import MarkedScript from "./MarkedScript";
import SkillShape from "./SkillShape";
import "../../styles/desk.css";
import { bandPosition, gradingFlags, nextStep, overallScore, strongestDimension, verdictFor } from "./debriefModel";

const EASE = [0.16, 1, 0.3, 1];

function Rise({ as = "section", i = 0, className, children, ...rest }) {
  const Tag = motion[as];
  return (
    <Tag initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE, delay: i * 0.07 }}
      className={className} {...rest}>
      {children}
    </Tag>
  );
}

function Eyebrow({ id, children }) {
  return <h3 id={id} className="text-[15px] font-medium text-[#e3dffb]">{children}</h3>;
}

const fmt = (n) => Math.round(n).toLocaleString("en-US");

function barTone(v, flagged) {
  if (flagged) return "bg-ink-4/60";
  if (v >= 8) return "bg-good";
  if (v < 6) return "bg-[#ff8a70]";
  return "bg-[#ffe14d]";
}

// The score, circled in the grader's pen in the corner of the sheet.
function ScoreRing({ overall }) {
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

function RatingLine({ currentElo, newElo, band }) {
  const delta = Math.round(newElo - currentElo);
  const pos = bandPosition(newElo, band);
  return (
    <div className="grid gap-4">
      <p className="text-[14px] text-[#cdc9ec]">
        <span className="block text-[14px]">Rating</span>
        <span className="mt-1 inline-flex items-baseline gap-1.5 font-mono tabular-nums">
          <span className="text-[#cdc9ec]">{fmt(currentElo)}</span>
          <ArrowRight size={12} aria-label="to" className="self-center text-[#cdc9ec]" />
          <span className="text-[24px] font-headline font-bold text-white">{fmt(newElo)}</span>
          <span className={delta >= 0 ? "text-good" : "text-[#ffb3a1]"}>({delta >= 0 ? "+" : "−"}{Math.abs(delta)})</span>
        </span>
      </p>
      {pos && (
        <div className="">
          <p className="flex items-baseline justify-between gap-3 text-[14px] text-[#cdc9ec]">
            <span>{band.label}</span>
            <span className="font-mono tabular-nums">{fmt(band.low)}–{fmt(band.high)}</span>
          </p>
          <div className="relative mt-2 h-[5px] rounded-full bg-white/25" aria-hidden="true">
            <span className="absolute top-1/2 h-[17px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffe14d]" style={{ left: `${pos.pct}%` }} />
          </div>
          <p className="mt-2 text-[14px] text-[#cdc9ec]">
            {pos.where === "inside" ? `Inside the ${band.label} for this role.`
              : pos.where === "above" ? `Above the ${band.label} this role is set at.`
              : `Below the ${band.label} this role is set at.`}
          </p>
        </div>
      )}
    </div>
  );
}

const SHORT = { score_technical: "Technical", score_problem_solving: "Problem solving", score_communication: "Clarity", score_cultural_fit: "Culture", score_confidence: "Confidence" };

function Dimensions({ scores, flagged, extraNote }) {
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
                <span className="font-headline text-[20px] font-bold tabular-nums">{has ? v.toFixed(1) : "–"}<span className="sr-only"> out of 10</span></span>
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

function StudyList({ gaps, gapAnalysisUnavailable, onOpenStudyPlan }) {
  if (gapAnalysisUnavailable) {
    return (
      <p className="mt-4 text-[16px] leading-relaxed text-[#e3dffb]">
        Gap detection didn&apos;t return a result for this answer. That&apos;s not a clean bill of health, just no analysis this time.
      </p>
    );
  }
  if (!gaps?.length) return <p className="mt-4 text-[16px] leading-relaxed text-[#e3dffb]">No gaps found in this answer.</p>;
  return (
    <ul className="mt-5 grid gap-5 sm:grid-cols-2">
      {gaps.map((g) => (
        <li key={g.gap} className="index-card flex min-h-[9.5rem] flex-col px-5 pb-4 pt-3">
          <p className="truncate font-headline text-[19px] font-bold tracking-[-0.01em]" title={humanize(g.gap)}>{humanize(g.gap)}</p>
          <p className="mt-4 text-[15px] leading-snug text-[color:var(--ink-soft)]">
            {g.prerequisites_to_study_first?.length
              ? `Study ${g.prerequisites_to_study_first.map(humanize).join(", ")} first.`
              : "No prerequisites: practise it directly."}
          </p>
          <button type="button" onClick={() => onOpenStudyPlan(g.gap)}
            className="mt-auto self-start rounded-full bg-[#1b1938] px-4 py-2 text-[14px] font-medium text-white transition-colors hover:bg-[#3a3570]">
            Study plan
          </button>
        </li>
      ))}
    </ul>
  );
}

function Strongest({ best }) {
  const eyebrow = best.level ? "Even across the board" : best.score >= 7 ? "Where you were strongest" : "Your best-scored dimension";
  return (
    <div>
      <Eyebrow id="strongest">{eyebrow}</Eyebrow>
      <p className="mt-2 font-headline text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-white md:text-[52px]">
        {best.level ? `Every dimension at ${best.score.toFixed(1)}` : <>{best.label}, <span className="tabular-nums">{best.score.toFixed(1)}</span></>}
      </p>
      {!best.level && best.tiedWith.length > 0 && (
        <p className="mt-1 text-[13px] text-ink-3">Level with {best.tiedWith.join(" and ")}.</p>
      )}
      {!best.level && best.note && (
        <blockquote className="mt-4 max-w-[46ch]">
          <p className="text-pretty text-[18px] leading-relaxed text-[#e6e3fa]">“{best.note}”</p>
          <footer className="mt-1.5 text-[14px] text-[#bdb8e2]">The grader, on {best.label.toLowerCase()}</footer>
        </blockquote>
      )}
    </div>
  );
}

export default function Debrief({
  personaMeta, questionNum, isLastNode, scores, gaps, gapAnalysisUnavailable, peer, newElo, currentElo, company,
  question, eloBand, annotations,
  answer, liveCoaching, currentAnswerId, feedbackRating, onRateFeedback, onOpenStudyPlan, onRetry, onNext, onFinish,
}) {
  const overall = overallScore(scores) ?? null; // null: nothing was scored, which is not a zero
  const { manipulation, flagged } = gradingFlags(scores);
  const verdict = verdictFor(overall, flagged);
  const best = strongestDimension(scores, { flagged });
  const next = nextStep({ isLastNode, questionNum, total: TOTAL_NODES, overall, flagged });
  const showRating = Boolean(newElo) && typeof currentElo === "number";

  const extraNote = (key) =>
    key === "score_confidence" && liveCoaching
      ? `Live coaching counted ${liveCoaching.filler_count ?? 0} filler ${liveCoaching.filler_count === 1 ? "word" : "words"}${liveCoaching.pace_source === "speech" && liveCoaching.words_per_minute ? ` at ${Math.round(liveCoaching.words_per_minute)} words a minute` : ""}.`
      : key === "score_cultural_fit" && company?.name ? `Judged against how ${company.name} interviews.` : null;

  return (
    <MotionConfig reducedMotion="user">
    <div className="desk h-full w-full flex-1 overflow-y-auto" data-lenis-prevent>
      <div className="mx-auto w-full max-w-[1320px] px-4 pb-14 pt-8 sm:px-6 md:px-10 md:pt-11">

        {/* 1. The verdict, and what it did to your rating. */}
        <Rise aria-labelledby="verdict" i={0} className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-end">
          <div>
            <p className="text-[15px] text-[#cdc9ec]">Question {questionNum} of {TOTAL_NODES}, {personaMeta.label.toLowerCase()} interviewer</p>
            <h2 id="verdict" className="mt-2 text-balance font-headline text-[42px] font-extrabold leading-[0.98] tracking-[-0.035em] text-white md:text-[68px]">{verdict}</h2>
          </div>
          {showRating && <RatingLine currentElo={currentElo} newElo={newElo} band={eloBand} />}
        </Rise>

        {flagged && (
          <p role="alert" className="mt-7 max-w-[70ch] rounded-lg bg-[#cf1f3c] px-5 py-4 text-[16px] leading-relaxed text-white">
            {manipulation
              ? "This answer addressed the grader instead of the question, so every dimension scored zero. Answer the question itself to be graded."
              : "The answer contained language an interviewer would treat as disqualifying, so it was scored down. Keep to professional, specific language."}
          </p>
        )}

        <div className="mt-9 grid gap-12 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
          {/* 2. The answer, marked where it was said. */}
          <div className="min-w-0">
          <Rise as="div" i={1}>
            <MarkedScript question={question} answer={answer} annotations={annotations} summary={scores?.overall_summary}
              corner={<ScoreRing overall={overall} />} />
          </Rise>
            {/* 3. What to study: one card per gap. */}
            <Rise aria-labelledby="study" i={3} className="mt-14">
              <h3 id="study" className="font-headline text-[30px] font-bold tracking-[-0.025em] text-white">What to study</h3>
              <StudyList gaps={gaps} gapAnalysisUnavailable={gapAnalysisUnavailable} onOpenStudyPlan={onOpenStudyPlan} />
            </Rise>
          </div>

          {/* 4. How it scored, dimension by dimension. */}
          {scores && (
            <Rise aria-labelledby="how" i={2}>
              <h3 id="how" className="font-headline text-[24px] font-bold tracking-[-0.02em] text-white">How it scored</h3>
              <Dimensions scores={scores} flagged={flagged} extraNote={extraNote} />
              {peer?.percentile != null && !flagged && (
                <p className="mt-5 text-[15px] text-[#cdc9ec]">
                  Better than <span className="font-semibold text-white">{peer.percentile}%</span> of answers at this difficulty ({peer.total_attempts} compared).
                </p>
              )}
            </Rise>
          )}
        </div>

        {/* 5. The end: the strongest dimension, and the one next step. */}
        <Rise aria-label="Where to go from here" i={3}
          className="mt-14 grid gap-8 rounded-[1.75rem] bg-[linear-gradient(120deg,#5a3fd6,#7a3fc4_55%,#b13f8f)] p-7 md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] md:gap-12 md:p-11">
          {best ? <Strongest best={best} /> : (
            <div>
              <Eyebrow id="strongest">Before the next one</Eyebrow>
              <p className="mt-2 text-pretty font-headline font-bold text-[28px] leading-[1.15] text-ink-1">
                {flagged ? "Answer the question the way you would to a person across the table." : "There's no score to learn from here. Retry the question, or move on."}
              </p>
            </div>
          )}

          <div className="grid content-start gap-5 md:border-l md:border-white/25 md:pl-10">
            <div>
              <Eyebrow id="next-step">Next</Eyebrow>
              <p className="mt-2 text-pretty text-[18px] leading-relaxed text-white">{next.detail}</p>
            </div>
            {currentAnswerId && (
              <div role="group" aria-label="Was this feedback useful?" className="flex items-center gap-1 whitespace-nowrap text-[15px] text-[#e3dffb]">
                <span className="mr-1.5">Useful feedback?</span>
                {[["Yes", true], ["No", false]].map(([label, value]) => (
                  <button key={label} type="button" aria-pressed={feedbackRating === value} onClick={() => onRateFeedback(value)}
                    className={`rounded-full px-3 py-1.5 transition-colors ${feedbackRating === value ? "bg-white/[0.12] text-ink-1" : "text-white hover:bg-white/15"}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={onFinish} className="justify-self-start text-[13.5px] text-ink-3 underline-offset-4 hover:text-ink-1 hover:underline sm:hidden">
              End session
            </button>
          </div>
        </Rise>
      </div>

      {/* The one primary action, always in reach; Ctrl/Cmd+Enter does the same. */}
      <div className="sticky bottom-0 z-20 border-t border-white/10 bg-[#120d31]">
        <div className="mx-auto flex w-full max-w-[1320px] items-center gap-2 px-4 py-3.5 sm:gap-3 sm:px-6 md:px-10">
          <button type="button" onClick={isLastNode ? onFinish : onNext}
            className="btn-liquid debrief-cta flex flex-1 items-center justify-center sm:flex-none gap-2 px-5 py-2.5 text-[14px] font-semibold">
            {next.action}
            <kbd className="hidden rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10.5px] text-black/60 sm:inline">Ctrl ↵</kbd>
          </button>
          <button type="button" onClick={onRetry}
            className="flex items-center gap-2 rounded-xl border border-line-2 px-3.5 py-2.5 text-[13.5px] text-ink-1 transition-colors hover:border-ink-4 hover:bg-white/[0.05] sm:px-4 sm:text-[14px]">
            <RefreshCw size={13} aria-hidden="true" /> Retry this question
          </button>
          <button type="button" onClick={onFinish} className="ml-auto hidden px-3 py-2.5 text-[14px] text-ink-3 hover:text-ink-1 sm:block">
            End session
          </button>
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}
