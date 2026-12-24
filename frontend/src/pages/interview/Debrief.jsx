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
  return <h3 id={id} className="text-[13px] font-medium tracking-[0.01em] text-ink-3">{children}</h3>;
}

const fmt = (n) => Math.round(n).toLocaleString("en-US");

function barTone(v, flagged) {
  if (flagged) return "bg-ink-4/60";
  if (v >= 8) return "bg-good";
  if (v < 6) return "bg-warn";
  return "bg-brand";
}

function RatingLine({ currentElo, newElo, band }) {
  const delta = Math.round(newElo - currentElo);
  const pos = bandPosition(newElo, band);
  return (
    <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
      <p className="text-[14px] text-ink-3">
        <span className="block text-[12px]">Rating</span>
        <span className="mt-1 inline-flex items-baseline gap-1.5 font-mono tabular-nums">
          <span className="text-ink-2">{fmt(currentElo)}</span>
          <ArrowRight size={12} aria-label="to" className="self-center text-ink-4" />
          <span className="text-[16px] text-ink-1">{fmt(newElo)}</span>
          <span className={delta >= 0 ? "text-good" : "text-warn"}>({delta >= 0 ? "+" : "−"}{Math.abs(delta)})</span>
        </span>
      </p>
      {pos && (
        <div className="min-w-[13rem] flex-1 sm:max-w-[20rem]">
          <p className="flex items-baseline justify-between gap-3 text-[12px] text-ink-3">
            <span>{band.label}</span>
            <span className="font-mono tabular-nums">{fmt(band.low)}–{fmt(band.high)}</span>
          </p>
          <div className="relative mt-2 h-[3px] rounded-full bg-line-2" aria-hidden="true">
            <span className="absolute top-1/2 h-[11px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-1" style={{ left: `${pos.pct}%` }} />
          </div>
          <p className="mt-2 text-[12.5px] text-ink-2">
            {pos.where === "inside" ? `Inside the ${band.label} for this role.`
              : pos.where === "above" ? `Above the ${band.label} this role is set at.`
              : `Below the ${band.label} this role is set at.`}
          </p>
        </div>
      )}
    </div>
  );
}

function Dimensions({ scores, flagged, extraNote }) {
  return (
    <ul className="divide-y divide-line-1 border-y border-line-1">
      {DIMENSIONS.map((d, i) => {
        const v = scores?.[d.key];
        const scored = typeof v === "number";
        const note = (d.feedback && scores?.[d.feedback]) || extraNote(d.key) || null;
        return (
          <li key={d.key} className="py-4">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[15px] font-medium text-ink-1">{d.label}</span>
              <span className="font-mono text-[15px] tabular-nums text-ink-1">{scored ? v.toFixed(1) : "–"}<span className="sr-only"> out of 10</span></span>
            </div>
            <div className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-line-1" aria-hidden="true">
              <div className={`debrief-bar h-full rounded-full ${barTone(v, flagged)}`}
                style={{ width: `${Math.max(2, Math.min(100, (scored ? v : 0) * 10))}%`, animationDelay: `${0.25 + i * 0.06}s` }} />
            </div>
            {note && <p className="mt-2.5 max-w-[62ch] text-pretty text-[14.5px] leading-relaxed text-ink-2">{note}</p>}
          </li>
        );
      })}
    </ul>
  );
}

function StudyList({ gaps, gapAnalysisUnavailable, onOpenStudyPlan }) {
  if (gapAnalysisUnavailable) {
    return (
      <p className="mt-4 text-[14.5px] leading-relaxed text-ink-2">
        Gap detection didn&apos;t return a result for this answer. That&apos;s not a clean bill of health, just no analysis this time.
      </p>
    );
  }
  if (!gaps?.length) return <p className="mt-4 text-[14.5px] text-ink-2">No gaps found in this answer.</p>;
  return (
    <ul className="mt-4 divide-y divide-line-1 border-y border-line-1">
      {gaps.map((g) => (
        <li key={g.gap} className="flex items-center justify-between gap-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[15px] text-ink-1">{humanize(g.gap)}</p>
            <p className="mt-0.5 text-[13px] text-ink-3">
              {g.prerequisites_to_study_first?.length
                ? `Study ${g.prerequisites_to_study_first.map(humanize).join(", ")} first.`
                : "No prerequisites: practise it directly."}
            </p>
          </div>
          <button type="button" onClick={() => onOpenStudyPlan(g.gap)}
            className="shrink-0 rounded-full border border-line-2 px-3.5 py-1.5 text-[13px] text-ink-1 transition-colors hover:border-ink-4 hover:bg-white/[0.05]">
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
      <p className="mt-2 font-display text-[34px] leading-[1.1] text-ink-1 md:text-[40px]">
        {best.level ? `Every dimension at ${best.score.toFixed(1)}` : <>{best.label}, <span className="tabular-nums">{best.score.toFixed(1)}</span></>}
      </p>
      {!best.level && best.tiedWith.length > 0 && (
        <p className="mt-1 text-[13px] text-ink-3">Level with {best.tiedWith.join(" and ")}.</p>
      )}
      {!best.level && best.note && (
        <blockquote className="mt-4 max-w-[52ch] border-l border-line-2 pl-4">
          <p className="text-pretty font-display text-[20px] italic leading-snug text-ink-2">“{best.note}”</p>
          <footer className="mt-1.5 text-[12px] text-ink-3">The grader, on {best.label.toLowerCase()}</footer>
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
    <div className="h-full w-full flex-1 overflow-y-auto" data-lenis-prevent>
      <div className="mx-auto w-full max-w-[1120px] px-5 pb-12 pt-8 md:px-8 md:pt-12">

        {/* 1. The verdict. */}
        <Rise aria-labelledby="verdict" i={0}>
          <p className="text-[13px] text-ink-3">
            Question {questionNum} of {TOTAL_NODES} · {personaMeta.label.toLowerCase()} interviewer
          </p>
          <div className="mt-4 grid gap-x-12 gap-y-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-end">
            <p className="flex items-baseline gap-2" aria-label={overall == null ? "Not scored" : `Score ${overall.toFixed(1)} out of 10`}>
              <span className={`font-display text-[96px] leading-[0.9] tabular-nums tracking-[-0.02em] md:text-display-1 ${flagged ? "text-pen" : "text-ink-1"}`}>
                {overall == null ? "–" : overall.toFixed(1)}
              </span>
              {overall != null && <span className="text-[17px] text-ink-3">/10</span>}
            </p>
            <div className="min-w-0 md:pb-2">
              <h2 id="verdict" className="text-balance text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink-1 md:text-[34px]">{verdict}</h2>
              {scores?.overall_summary && (
                <p className="mt-3 max-w-[60ch] text-pretty text-[16px] leading-relaxed text-ink-2">{scores.overall_summary}</p>
              )}
            </div>
          </div>
          {showRating && (
            <div className="mt-8 border-t border-line-1 pt-5">
              <RatingLine currentElo={currentElo} newElo={newElo} band={eloBand} />
            </div>
          )}
        </Rise>

        {flagged && (
          <p role="alert" className="mt-8 max-w-[70ch] border-l-2 border-pen pl-4 text-[14.5px] leading-relaxed text-ink-1">
            {manipulation
              ? "This answer addressed the grader instead of the question, so every dimension scored zero. Answer the question itself to be graded."
              : "The answer contained language an interviewer would treat as disqualifying, so it was scored down. Keep to professional, specific language."}
          </p>
        )}

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-14">
          <div className="grid content-start gap-12">
            {/* 2. How it scored, dimension by dimension. */}
            {scores && (
              <Rise aria-labelledby="how" i={1}>
                <h3 id="how" className="mb-4 text-[17px] font-semibold tracking-[-0.01em] text-ink-1">How it scored</h3>
                <Dimensions scores={scores} flagged={flagged} extraNote={extraNote} />
                {peer?.percentile != null && !flagged && (
                  <p className="mt-4 text-[13.5px] text-ink-3">
                    Better than <span className="text-ink-1">{peer.percentile}%</span> of answers at this difficulty ({peer.total_attempts} compared).
                  </p>
                )}
              </Rise>
            )}

            {/* 3. What to study. */}
            <Rise aria-labelledby="study" i={2}>
              <h3 id="study" className="text-[17px] font-semibold tracking-[-0.01em] text-ink-1">What to study</h3>
              <StudyList gaps={gaps} gapAnalysisUnavailable={gapAnalysisUnavailable} onOpenStudyPlan={onOpenStudyPlan} />
            </Rise>
          </div>

          {/* The answer itself, as a marked script. */}
          <Rise as="div" i={2} className="lg:sticky lg:top-8 lg:self-start">
            <MarkedScript question={question} answer={answer} annotations={annotations} />
          </Rise>
        </div>

        {/* 4. The end: the strongest dimension, and the one next step. */}
        <Rise aria-label="Where to go from here" i={3}
          className="mt-14 grid gap-8 rounded-panel border border-line-2 bg-stage-2 bg-[radial-gradient(70%_120%_at_0%_0%,rgb(99_102_241/0.14),transparent_60%)] p-6 shadow-card md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] md:gap-12 md:p-9">
          {best ? <Strongest best={best} /> : (
            <div>
              <Eyebrow id="strongest">Before the next one</Eyebrow>
              <p className="mt-2 text-pretty font-display text-[28px] leading-[1.15] text-ink-1">
                {flagged ? "Answer the question the way you would to a person across the table." : "There's no score to learn from here. Retry the question, or move on."}
              </p>
            </div>
          )}

          <div className="grid content-start gap-5 md:border-l md:border-line-1 md:pl-10">
            <div>
              <Eyebrow id="next-step">Next</Eyebrow>
              <p className="mt-2 text-pretty text-[15px] leading-relaxed text-ink-1">{next.detail}</p>
            </div>
            {currentAnswerId && (
              <div role="group" aria-label="Was this feedback useful?" className="flex items-center gap-1 whitespace-nowrap text-[13.5px] text-ink-3">
                <span className="mr-1.5">Useful feedback?</span>
                {[["Yes", true], ["No", false]].map(([label, value]) => (
                  <button key={label} type="button" aria-pressed={feedbackRating === value} onClick={() => onRateFeedback(value)}
                    className={`rounded-full px-3 py-1.5 transition-colors ${feedbackRating === value ? "bg-white/[0.12] text-ink-1" : "text-ink-2 hover:bg-white/[0.05] hover:text-ink-1"}`}>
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
      <div className="nav-glass sticky bottom-0 z-20">
        <div className="mx-auto flex w-full max-w-[1120px] items-center gap-2 px-5 py-3.5 sm:gap-3 md:px-8">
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
