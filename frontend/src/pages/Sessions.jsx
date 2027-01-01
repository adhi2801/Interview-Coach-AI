// Sessions: every past interview in a filterable table, and a replay of any
// one of them — each question, how it scored and why, the answer, the gaps
// it found, and what the live coach said while it was being written.

import { useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowLeft, Search } from "lucide-react";
import api from "../lib/api";
import { useTransitionNavigate } from "../lib/navigation";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import { EmptyState, LoadError } from "../components/app/LoadState";
import StudyPlan from "./StudyPlan";
import { humanize } from "./knowledge/graph";
import Checks from "./interview/Checks";
import { sinceFirstTry } from "./interview/debriefModel";
import { sessionSummary } from "./interview/sessionSummary";
import CodeSheet from "./interview/CodeSheet";
import MarkedScript from "./interview/MarkedScript";
import { Dimensions, ScoreRing } from "./interview/ScorePanel";
import { overallScore } from "./interview/dimensions";
import "../styles/desk.css";

const capitalize = (s = "") => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "–");

function Delta({ value }) {
  if (value == null) return <span className="opacity-60">–</span>;
  const tone = value > 0 ? "text-[#0a7547]" : value < 0 ? "text-[#a83a12]" : "opacity-70";
  return <span className={`font-semibold tabular-nums ${tone}`}>{value > 0 ? "+" : ""}{value}</span>;
}

// ---------------------------------------------------------------- list ----

function SessionsList({ onSelectSession, onExit }) {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState("");
  const navigate = useTransitionNavigate();
  const [deltas, setDeltas] = useState({});
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState("all");
  const [sort, setSort] = useState("recent");

  const load = () => {
    setError("");
    api.get("/user/sessions").then((r) => setSessions(r.data?.sessions || [])).catch((err) => setError(err.message || "Please try again."));
    // Rating changes come from the activity feed, which interleaves coding
    // submissions: diffing consecutive interviews alone was wrong whenever
    // a coding submission moved the rating in between.
    api.get("/user/activity").then((r) => {
      setDeltas(Object.fromEntries((r.data?.activity || []).filter((e) => e.track === "interview").map((e) => [e.id, e.elo_delta])));
    }).catch(() => {});
  };
  useEffect(load, []);

  const companies = useMemo(() => [...new Set((sessions || []).map((s) => (s.company_target || "").toLowerCase()).filter(Boolean))].sort(), [sessions]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sessions || []).filter((s) =>
      (company === "all" || (s.company_target || "").toLowerCase() === company) &&
      (!q || `${s.company_target} ${s.role} ${s.persona}`.toLowerCase().includes(q)));
    if (sort === "highest") list.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    if (sort === "lowest") list.sort((a, b) => (a.score ?? 999) - (b.score ?? 999));
    return list;
  }, [sessions, query, company, sort]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-slate-200">
      <AppHeader back={{ label: "Overview", onClick: onExit }} />
      <PageIntro title="Sessions"
        subtitle="Open any session to go back through it: each question, your answer, how it scored and why, and the gaps it found." />

      <Frame className="flex-1" innerClassName="px-5 pb-20 md:px-8">
        {/* Nothing to search until there are sessions. */}
        {!error && sessions?.length !== 0 && <div className="flex flex-col gap-3 pb-7 md:flex-row md:items-center md:justify-between">
          <label className="relative block w-full md:w-96">
            <span className="sr-only">Search sessions</span>
            <Search size={17} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#cdc9ec]" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search company, role or interviewer"
              className="w-full h-11 rounded-lg border border-white/30 bg-[#120d31] pl-10 pr-3 text-[16px] text-white placeholder:text-[#a49fd0]" />
          </label>
          <div className="flex flex-wrap items-center gap-4 text-[16px] text-[#cdc9ec]">
            <label className="flex items-center gap-2">Company
              <select value={company} onChange={(e) => setCompany(e.target.value)}
                className="h-11 rounded-lg border border-white/30 bg-[#120d31] px-3 text-white">
                <option value="all">All</option>
                {companies.map((c) => <option key={c} value={c}>{capitalize(c)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">Sort
              <select value={sort} onChange={(e) => setSort(e.target.value)}
                className="h-11 rounded-lg border border-white/30 bg-[#120d31] px-3 text-white">
                <option value="recent">Most recent</option>
                <option value="highest">Highest score</option>
                <option value="lowest">Lowest score</option>
              </select>
            </label>
          </div>
        </div>}

        {error ? (
          <LoadError className="py-10" title="Your sessions didn't load" message={error} onRetry={load} />
        ) : sessions === null ? (
          <div aria-busy="true" aria-label="Loading sessions" className="space-y-px p-6">{[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-white/[0.07]" />)}</div>
        ) : sessions.length === 0 ? (
          <EmptyState className="py-10" title="No sessions yet" action="Set up an interview" onAction={() => navigate("/setup")}>
            Your interviews are kept here, so you can go back through every question, your answer and its score.
          </EmptyState>
        ) : (
          <div className="on-desk sheet"><div className="sheet-face overflow-x-auto px-4 py-4 sm:px-9 sm:py-7">
            <table className="w-full text-left text-[17px] md:min-w-[44rem]">
              <thead>
                <tr className="border-b border-[#1b1938]/25 text-[15px] text-[#55537a]">
                  <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell">Date</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Interview</th>
                  <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell">Interviewer</th>
                  <th scope="col" className="hidden py-3 pr-4 text-right font-normal md:table-cell">Questions</th>
                  <th scope="col" className="py-3 pr-4 text-right font-normal">Score</th>
                  <th scope="col" className="py-3 text-right font-normal">Rating</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-[#1b1938]/10 transition-colors last:border-0 hover:bg-[#5a3fd6]/[0.06]">
                    <td className="hidden py-4 pr-4 text-[16px] text-[#55537a] md:table-cell">{fmtDate(s.started_at)}</td>
                    <td className="py-4 pr-4">
                      <button type="button" onClick={() => onSelectSession(s.id)}
                        className="text-left font-headline text-[19px] font-bold tracking-[-0.015em] hover:underline hover:underline-offset-4">
                        {capitalize(s.company_target || "Interview")}<span className="font-sans text-[17px] font-normal tracking-normal text-[#55537a]"> · {s.role}</span>
                      </button>
                      <span className="mt-0.5 block text-[15px] text-[#55537a] md:hidden">
                        {fmtDate(s.started_at)}, {(s.persona || "standard").toLowerCase()} interviewer
                      </span>
                    </td>
                    <td className="hidden py-4 pr-4 md:table-cell">{capitalize(s.persona || "standard")}</td>
                    <td className="hidden py-4 pr-4 text-right font-semibold tabular-nums md:table-cell">{s.question_count}</td>
                    <td className="py-4 pr-4 text-right font-semibold tabular-nums text-[19px]">{s.score != null ? s.score.toFixed(1) : "–"}</td>
                    <td className="py-4 text-right"><Delta value={deltas[s.id]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="py-8 text-[17px] text-[#55537a]">No sessions match these filters.</p>}
          </div></div>
        )}
      </Frame>
    </div>
  );
}

// -------------------------------------------------------------- replay ----

// The session as a whole, above its questions.
function Summary({ summary, onStudy }) {
  const { strongest, weakest, points, study } = summary;
  const facts = [
    strongest && ["Strongest", strongest.label, `${strongest.average.toFixed(1)} on average`],
    weakest && ["Work on", weakest.label, `${weakest.average.toFixed(1)} on average`],
    points && ["Points made", `${points.said} of ${points.of}`, "that strong answers cover"],
    study && ["Study next", humanize(study.gap), study.times > 1 ? `came up in ${study.times} answers` : "a gap in one answer"],
  ].filter(Boolean);
  if (!facts.length) return null;
  return (
    <section aria-label="This session as a whole" className="mb-10">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-6 lg:flex lg:flex-wrap lg:gap-x-14">
        {facts.map(([name, value, note]) => (
          <div key={name} className="min-w-0">
            <dt className="text-[15px] text-[#cdc9ec]">{name}</dt>
            <dd className="mt-1">
              <span className="block break-words font-headline text-[19px] font-bold leading-tight tracking-[-0.02em] text-white md:text-[26px]">{value}</span>
              <span className="mt-0.5 block text-[15px] text-[#cdc9ec]">{note}</span>
              {name === "Study next" && (
                <button type="button" onClick={() => onStudy(study.gap)} className="mt-1 min-h-9 text-[15px] font-medium text-white underline underline-offset-4 hover:text-[#ffe14d]">Open study plan</button>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Later tries at a question, folded: the first answer is the one that counted.
function Retries({ first, tries }) {
  return tries.map((t, i) => {
    const change = sinceFirstTry(first, t.scores);
    return (
      <details key={i} className="group mt-6 rounded-xl bg-white/10 px-5 py-4">
        <summary className="flex cursor-pointer items-baseline justify-between gap-4 text-[17px] font-medium text-white">
          Try {i + 2}, for practice
          <span className="font-headline text-[20px] font-bold tabular-nums">
            {change && <span className="mr-2 font-sans text-[15px] font-normal text-[#cdc9ec]">was {change.before.toFixed(1)}</span>}
            {overallScore(t.scores)?.toFixed(1) ?? "–"}
          </span>
        </summary>
        <p className="mt-4 whitespace-pre-wrap text-[18px] leading-relaxed text-white [font-family:var(--script)]">{t.answer}</p>
        <Checks checks={t.scores?.checks} added={change?.added} className="mt-6" id={`try-${i + 2}`} />
      </details>
    );
  });
}

function Replay({ sessionId, onBack }) {
  const [replay, setReplay] = useState(null);
  const [error, setError] = useState("");
  const [params, setParams] = useSearchParams();
  const [studyTopic, setStudyTopic] = useState(null);

  const load = useCallback(() => {
    setReplay(null);
    setError("");
    api.get(`/replay/${sessionId}`).then((r) => setReplay(r.data)).catch((err) => setError(err.message || "Please try again."));
  }, [sessionId]);
  useEffect(load, [load]);

  const questions = replay?.questions || [];
  // The open question is in the address (?q=2): a refresh stays on it, and it can be linked to.
  const last = Math.max(0, questions.length - 1);
  const index = Math.min(last, Math.max(0, (parseInt(params.get("q"), 10) || 1) - 1));
  const setIndex = useCallback((i) => setParams(i > 0 ? { q: String(i + 1) } : {}, { replace: true }), [setParams]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("input, textarea, select")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return; // the browser's own back and forward
      if (e.key === "ArrowRight" && index < last) setIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) setIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, setIndex]);

  const q = questions[index];
  const summary = sessionSummary(questions);
  const scored = questions.map((x) => overallScore(x.scores)).filter((v) => v != null);
  const average = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-slate-200">
      <AppHeader back={{ label: "Sessions", onClick: onBack }} />
      <Frame>
        <div className="px-5 pb-8 pt-10 md:px-8 md:pt-12">
          <button type="button" onClick={onBack} className="hidden items-center gap-1.5 text-[16px] text-[#cdc9ec] hover:text-white lg:flex">
            <ArrowLeft size={13} aria-hidden="true" /> All sessions
          </button>
          {error ? (
            <LoadError className="mt-6" title="This session didn't load" message={error} onRetry={load} />
          ) : !replay ? (
            <div aria-busy="true" aria-label="Loading the session" className="mt-6 h-12 w-2/3 animate-pulse bg-white/[0.04]" />
          ) : (
            <>
              <h1 className="mt-5 text-balance font-headline text-[40px] font-extrabold leading-[0.98] tracking-[-0.04em] text-white md:text-[60px]">
                {capitalize(replay.company)}, {replay.role}
              </h1>
              <p className="mt-4 text-[18px] text-[#e3dffb]">
                {fmtDate(replay.started_at)}. {questions.length} {questions.length === 1 ? "question" : "questions"}
                {average != null && <>, averaging <span className="font-semibold tabular-nums text-white">{average.toFixed(1)}</span> out of 10</>}.
              </p>
            </>
          )}
        </div>
      </Frame>

      {replay && questions.length > 0 && (
        <Frame className="flex-1">
          <div className="px-5 pb-20 md:px-8">
            {summary && <Summary summary={summary} onStudy={setStudyTopic} />}
            {/* The session as a row of numbered answers, each with its score. */}
            <nav aria-label="Questions in this session">
              <ol className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:px-0" style={{ gridTemplateColumns: `repeat(${Math.max(3, questions.length)}, minmax(0, 1fr))` }}>
                {questions.map((x, i) => {
                  const score = overallScore(x.scores);
                  const active = i === index;
                  return (
                    <li key={i} className="w-[15rem] shrink-0 md:w-auto">
                      <button type="button" onClick={() => setIndex(i)} aria-current={active ? "step" : undefined}
                        className={`flex h-full w-full flex-col rounded-xl px-4 py-3.5 text-left transition-colors ${active ? "bg-[#f4f5fb] text-[#1b1938]" : "bg-white/10 text-white hover:bg-white/[0.17]"}`}>
                        <span className="flex w-full items-baseline justify-between gap-3 text-[15px]">
                          <span>Question {i + 1}</span>
                          <span className="font-headline text-[22px] font-bold leading-none tabular-nums">{score != null ? <><span className="sr-only">Scored </span>{score.toFixed(1)}</> : <span className="font-sans text-[15px] font-normal">Not scored</span>}</span>
                        </span>
                        <span className="mt-2 line-clamp-2 text-[15px] leading-snug">{x.question}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 hidden text-[15px] text-[#cdc9ec] lg:block">Use ← and → to move between questions.</p>
            </nav>

            <article className="on-desk mt-9 min-w-0">
              <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
                <div className="min-w-0">
                  <MarkedScript key={index} question={q.ask || q.question} scenario={q.ask ? q.scenario : ""} questionAs="h2" answer={q.answer} annotations={q.scores?.marks}
                    summary={q.scores?.overall_summary} corner={q.scores ? <ScoreRing overall={overallScore(q.scores)} /> : null} />
                  {q.code && (
                    <section aria-labelledby="replay-code" className="mt-12">
                      <h3 id="replay-code" className="mb-4 font-headline text-[24px] font-bold tracking-[-0.025em] text-white">The code it was about</h3>
                      <CodeSheet code={q.code} />
                    </section>
                  )}
                  {!q.scores && <p className="mt-6 text-[17px] text-[#e3dffb]">This question was asked but not answered.</p>}

                  {q.clarified?.length > 0 && (
                    <section aria-labelledby="replay-asked" className="mt-10">
                      <h3 id="replay-asked" className="font-headline text-[24px] font-bold tracking-[-0.025em] text-white">What you asked first</h3>
                      <dl className="mt-3 grid gap-3 text-[17px] leading-snug">
                        {q.clarified.map((x) => <div key={x.asked + x.reply}><dt className="text-[#cdc9ec]">{x.asked}</dt><dd className="mt-0.5 text-white">{x.reply}</dd></div>)}
                      </dl>
                    </section>
                  )}
                  {q.retries?.length > 0 && <Retries key={`tries-${index}`} first={q.scores} tries={q.retries} />}
                  <Checks checks={q.scores?.checks} className="mt-14" />
                  {q.scores && (
                    <section aria-labelledby="replay-gaps" className="mt-14">
                      <h3 id="replay-gaps" className="font-headline text-[30px] font-bold tracking-[-0.025em] text-white">Gaps found</h3>
                      {q.gaps?.length ? (
                        <ul className="mt-5 grid gap-5 sm:grid-cols-2">
                          {q.gaps.map((g) => (
                            <li key={g.gap} className="index-card flex min-h-[9.5rem] flex-col px-5 pb-4 pt-3">
                              <p className="truncate font-headline text-[19px] font-bold tracking-[-0.01em]">{humanize(g.gap)}</p>
                              <p className="mt-4 text-[16px] leading-snug text-[color:var(--ink-soft)]">
                                {g.prerequisites_to_study_first?.length ? `Study ${g.prerequisites_to_study_first.map(humanize).join(", ")} first.` : "No prerequisites: practise it directly."}
                              </p>
                              <button type="button" onClick={() => setStudyTopic(g.gap)}
                                className="mt-auto self-start rounded-full bg-[#1b1938] px-4 py-2 text-[15px] font-medium text-white transition-colors hover:bg-[#3a3570]">Study plan</button>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="mt-3 text-[17px] text-[#e3dffb]">No gaps found in this answer.</p>}
                    </section>
                  )}

                  {q.coaching_moments?.length > 0 && (
                    <section aria-labelledby="replay-coach" className="mt-14">
                      <h3 id="replay-coach" className="font-headline text-[30px] font-bold tracking-[-0.025em] text-white">What the live coach said</h3>
                      <ol className="mt-4 grid gap-5">
                        {q.coaching_moments.map((m, i) => (
                          <li key={i}>
                            <p className="text-[19px] font-medium leading-snug text-white">{m.intervention || m.suggestion}</p>
                            <p className="mt-1 text-[16px] text-[#cdc9ec]">
                              {m.source === "audio" ? "From your recording" : "While typing"}. Confidence {m.confidence_score ?? "–"}/10
                              {m.filler_count != null && `, ${m.filler_count} filler ${m.filler_count === 1 ? "word" : "words"}`}
                              {m.source === "audio" && m.words_per_minute ? `, ${Math.round(m.words_per_minute)} words a minute` : ""}.
                            </p>
                          </li>
                        ))}
                      </ol>
                    </section>
                  )}
                </div>

                {q.scores && (
                  <section aria-labelledby="replay-scores">
                    <h3 id="replay-scores" className="font-headline text-[24px] font-bold tracking-[-0.02em] text-white">How it scored</h3>
                    <Dimensions scores={q.scores} flagged={q.scores.manipulation_attempt === true} />
                  </section>
                )}
              </div>

              <div className="mt-14 flex items-center justify-between gap-3">
                <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}
                  className="rounded-full border border-white/30 px-6 py-3 text-[16px] font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-40">Previous question</button>
                <button type="button" disabled={index === questions.length - 1} onClick={() => setIndex(index + 1)}
                  className="rounded-full border border-white/30 px-6 py-3 text-[16px] font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-40">Next question</button>
              </div>
            </article>
          </div>
        </Frame>
      )}

      <AnimatePresence>
        {studyTopic && <StudyPlan topicName={studyTopic} company={replay?.company} onClose={() => setStudyTopic(null)} />}
      </AnimatePresence>
    </div>
  );
}

export default function Sessions({ sessionId, onExit, onSelectSession, onBackToList }) {
  if (sessionId) return <Replay sessionId={sessionId} onBack={onBackToList || onExit} />;
  return <SessionsList onSelectSession={onSelectSession} onExit={onExit} />;
}
