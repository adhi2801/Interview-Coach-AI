// Overview: what to do next, and whether it's working. Actions first, then
// the rating over time beside a ranked list of gaps to fix, then scores by
// dimension, practice rhythm, and recent activity. Everything shown comes
// from real endpoints; anything the data can't support is left out.

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowUpRight, Code2, Play } from "lucide-react";
import api from "../lib/api";
import { useTransitionNavigate } from "../lib/navigation";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import { LoadError } from "../components/app/LoadState";
import StudyPlan from "./StudyPlan";
import { humanize } from "./knowledge/graph";
import RatingChart from "./overview/RatingChart";
import {
  capitalize, lastTwoWeeks, mostPractisedCompany, personaInsight, personalBest, practiceWeeks, ratingSeries, recentChange,
  streak, summarySentence, toRows,
} from "./overview/data";

const URGENCY_TONE = {
  critical: "bg-[#1b1938] text-white", high: "bg-[#ffe14d] text-[#1b1938]",
  medium: "bg-[#1b1938]/10 text-[#1b1938]", low: "text-[#55537a]",
};
const fmtDate = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function SectionHead({ title, meta, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-headline text-[26px] font-bold leading-tight tracking-[-0.025em]">{title}</h2>
        {meta && <p className="mt-1 text-[15px] opacity-80">{meta}</p>}
      </div>
      {children}
    </div>
  );
}

function Delta({ value }) {
  if (value == null) return <span className="text-white/40">–</span>;
  const tone = value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-white/55";
  return <span className={`font-semibold tabular-nums ${tone}`}>{value > 0 ? "+" : ""}{value}</span>;
}

function Actions({ onStartNew, onStartCoding }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <button type="button" onClick={onStartNew}
        className="btn-liquid flex items-center gap-2 rounded-full px-7 py-4 text-[16px] font-semibold">
        <Play size={14} aria-hidden="true" /> Start an interview
      </button>
      <button type="button" onClick={onStartCoding}
        className="flex items-center gap-2 rounded-full border border-white/30 px-6 py-4 text-[16px] font-semibold text-white transition-colors hover:bg-white/10">
        <Code2 size={14} aria-hidden="true" /> Solve a coding problem
      </button>
    </div>
  );
}

function WorkOnNext({ gaps, loading, error, onRetry, company, companies, onCompany, onStudy }) {
  return (
    <div>
      <SectionHead title="Work on next" meta="Gaps found in your answers, most urgent first">
        <label className="flex items-center gap-2 text-[15px] text-[#55537a]">
          For
          <select value={company} onChange={(e) => onCompany(e.target.value)}
            className="h-10 rounded-lg border border-[#1b1938]/30 bg-white px-3 text-[15px] font-medium text-[#1b1938]">
            {companies.map((c) => <option key={c} value={c}>{capitalize(c)}</option>)}
          </select>
        </label>
      </SectionHead>
      {loading ? (
        // As tall as the list that replaces it, so the page below doesn't jump.
        <div aria-busy="true" aria-label="Loading your gaps">
          {["h-[8.75rem] md:h-[7rem]", "h-[4.75rem]", "h-[4.75rem]", "h-[4.75rem]"].map((h, i) => (
            <div key={i} className={`${h} py-2`}><div className="h-full animate-pulse rounded-lg bg-[#1b1938]/[0.06]" /></div>
          ))}
        </div>
      ) : error ? (
        <LoadError tone="paper" title="Your gaps didn't load" message={error} onRetry={onRetry} />
      ) : gaps.length === 0 ? (
        <p className="max-w-[46ch] text-[17px] leading-relaxed text-[#55537a]">
          No gaps recorded for {capitalize(company)} interviews yet. They appear here after your answers are scored.
        </p>
      ) : (
        <ol className="-mx-3">
          {gaps.slice(0, 5).map((g, i) => (
            <li key={g.gap} className={i > 0 ? "border-t border-[#1b1938]/12" : ""}>
              <button type="button" onClick={() => onStudy(g.gap)}
                className={`group flex w-full items-start gap-4 rounded-lg px-3 text-left transition-colors hover:bg-[#5a3fd6]/[0.08] ${i === 0 ? "py-5" : "py-3.5"}`}>
                <span className="min-w-0 flex-1">
                  <span className={`block font-headline font-bold tracking-[-0.02em] ${i === 0 ? "text-[34px] leading-none md:text-[44px]" : "text-[19px] leading-tight"}`}>{humanize(g.gap)}</span>{" "}
                  <span className={`block text-[#55537a] ${i === 0 ? "mt-2 text-[17px]" : "mt-0.5 text-[15px]"}`}>
                    Seen in {g.occurrences} {g.occurrences === 1 ? "answer" : "answers"}
                    {g.prerequisites_to_study_first?.length > 0 && `. Study ${g.prerequisites_to_study_first.map(humanize).join(", ")} first`}
                  </span>
                </span>
                <span className={`mt-1 shrink-0 rounded-full px-3 py-1 text-[14px] font-semibold ${URGENCY_TONE[g.urgency] || URGENCY_TONE.low}`}>{capitalize(g.urgency || "low")}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function DimensionBars({ radar, sampleSize, company, loading, error }) {
  // Never "no scored answers" while loading or after a failed request.
  if (loading && !radar?.length) {
    return (
      <div aria-busy="true" aria-label="Loading your scores">
        <SectionHead title="Scores by dimension" />
        <div className="h-48 animate-pulse rounded-2xl bg-white/[0.06]" />
      </div>
    );
  }
  if (error) {
    return (
      <div>
        <SectionHead title="Scores by dimension" />
        <p className="text-[16px] text-[#cdc9ec]">These scores didn't load. Use Try again under Work on next.</p>
      </div>
    );
  }
  if (!radar?.length) {
    return (
      <div>
        <SectionHead title="Scores by dimension" />
        <p className="text-[16px] text-[#cdc9ec]">No scored {capitalize(company)} answers yet.</p>
      </div>
    );
  }
  const sorted = [...radar].sort((a, b) => b.value - a.value);
  const best = sorted[0], worst = sorted[sorted.length - 1];
  return (
    <div>
      <SectionHead title="Scores by dimension" meta={`Average of ${sampleSize} scored ${capitalize(company)} ${sampleSize === 1 ? "answer" : "answers"}`} />
      <ul className="space-y-3">
        {radar.map((d) => (
          <li key={d.dim}>
            <div className="mb-1.5 flex justify-between text-[16px]">
              <span className="text-white">{d.dim}</span>
              <span className="font-semibold tabular-nums text-[#cdc9ec]">{d.value.toFixed(1)}</span>
            </div>
            <div className="h-[6px] overflow-hidden rounded-full bg-white/15">
              <div className={`h-full rounded-full ${d === worst ? "bg-[#ff8a70]" : d === best ? "bg-emerald-300" : "bg-[#b9b0f5]"}`} style={{ width: `${Math.max(2, Math.min(100, d.value * 10))}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[16px] leading-relaxed text-[#cdc9ec]">
        Strongest in {best.dim.toLowerCase()}; {worst.dim.toLowerCase()} needs the most work.
      </p>
    </div>
  );
}

function Rhythm({ dates }) {
  const weeks = useMemo(() => practiceWeeks(dates), [dates]);
  const days = streak(dates);
  const active = weeks.flat().filter((d) => d.count > 0).length;
  const { recent, before } = lastTwoWeeks(dates);
  const tone = (n) => (n === 0 ? "bg-white/10" : n === 1 ? "bg-[#ffe14d]/45" : n === 2 ? "bg-[#ffe14d]/75" : "bg-[#ffe14d]");
  const cell = "aspect-square w-full rounded-[3px]";
  return (
    <div>
      <SectionHead title="Practice rhythm" meta={days > 1 ? `${days}-day streak` : `${active} active ${active === 1 ? "day" : "days"} in ${weeks.length} weeks`} />
      <div className="flex items-stretch gap-[3px]" role="img" aria-label={`Practice on ${active} of the last ${weeks.length * 7} days`}>
        <div className="mr-1.5 grid grid-rows-7 gap-[3px] text-[14px] leading-none text-[#cdc9ec]">
          {["Mon", "", "Wed", "", "Fri", "", ""].map((l, i) => <span key={i} className="flex items-center">{l}</span>)}
        </div>
        {weeks.map((week, w) => (
          <div key={w} className="grid min-w-0 max-w-[22px] flex-1 grid-rows-7 gap-[3px]">
            {week.map((d) => (
              <span key={d.date.toISOString()} title={`${fmtDate(d.date)}: ${d.count} ${d.count === 1 ? "session" : "sessions"}`}
                className={`${cell} ${d.future ? "bg-transparent" : tone(d.count)}`} />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-5 text-[16px] leading-relaxed text-white">
        {recent} {recent === 1 ? "session" : "sessions"} in the last 7 days
        {before > 0 || recent > 0 ? <span className="text-[#cdc9ec]">, {before} the week before.</span> : "."}
      </p>
    </div>
  );
}

function ActivityTable({ rows, onOpen, onAll }) {
  return (
    <div>
      <SectionHead title="Recent activity" meta="Interviews and coding submissions; both move one rating">
        <button type="button" onClick={onAll} className="flex items-center gap-1 text-[16px] font-medium text-white hover:text-white">
          All sessions <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      </SectionHead>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[16px] md:min-w-[40rem]">
          <thead>
            <tr className="border-b border-white/20 text-[14px] text-[#cdc9ec]">
              <th scope="col" className="hidden py-2 pr-4 font-normal md:table-cell">Date</th>
              <th scope="col" className="py-2 pr-4 font-normal">Practice</th>
              <th scope="col" className="hidden py-2 pr-4 font-normal md:table-cell">Mode</th>
              <th scope="col" className="py-2 pr-4 text-right font-normal">Score</th>
              <th scope="col" className="py-2 text-right font-normal">Rating</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const open = r.track === "interview" ? () => onOpen(r.id) : null;
              return (
                <tr key={r.key} className="border-b border-white/10">
                  <td className="hidden py-4 pr-4 text-[15px] text-[#cdc9ec] md:table-cell">{r.when ? fmtDate(r.when) : "–"}</td>
                  <td className="py-4 pr-4">
                    {open ? (
                      <button type="button" onClick={open} className="text-left text-white hover:underline hover:decoration-white/40 hover:underline-offset-4">
                        {r.title}<span className="text-[#cdc9ec]"> · {r.detail}</span>
                      </button>
                    ) : (
                      <span className="text-white">{r.title}<span className="text-[#cdc9ec]"> · {r.detail}</span></span>
                    )}
                    <span className="mt-0.5 block text-[15px] text-[#cdc9ec] md:hidden">{r.when ? fmtDate(r.when) : ""}{r.mode ? `, ${r.mode}` : ""}</span>
                  </td>
                  <td className="hidden py-4 pr-4 text-[#cdc9ec] md:table-cell">{r.mode}</td>
                  <td className="py-4 pr-4 text-right font-semibold tabular-nums text-white">{r.score != null ? r.score.toFixed(1) : r.tests ?? "–"}</td>
                  <td className="py-3 text-right"><Delta value={r.delta} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Overview({ user, onStartNew, onStartCoding, onNavigateHistory, onEloUpdate }) {
  const navigate = useTransitionNavigate();
  const [rows, setRows] = useState(null);
  const [companies, setCompanies] = useState(["google", "amazon", "meta", "microsoft", "apple", "netflix", "startup"]);
  const [company, setCompany] = useState(null);
  const [radar, setRadar] = useState({ radar: null, sample_size: 0 });
  const [gaps, setGaps] = useState({ queue: [], loading: true, error: "" });
  const [historyError, setHistoryError] = useState("");
  const [gapsAttempt, setGapsAttempt] = useState(0);
  const [degraded, setDegraded] = useState(false);
  const [studyTopic, setStudyTopic] = useState(null);

  const loadHistory = () => {
    setHistoryError("");
    // The company defaults to the one practised for most. Set together with
    // the rows, so the "Work on next" sheet is never drawn empty first.
    api.get("/user/activity").then((res) => {
      const list = toRows(res.data?.activity || []);
      setRows(list);
      setCompany((c) => c || mostPractisedCompany(list) || companies[0]);
    }).catch((err) => setHistoryError(err.message || "Please try again."));
  };

  useEffect(() => {
    api.get("/health", { timeout: 5000 }).then((r) => setDegraded(r.data?.status !== "ok")).catch(() => setDegraded(true));
    api.get("/user/profile-summary").then((res) => {
      const elo = res.data?.elo_rating;
      if (typeof elo === "number" && Math.round(elo) !== Math.round(user?.elo_rating || 1200)) onEloUpdate?.(elo);
    }).catch(() => {});
    api.get("/companies").then((res) => {
      if (Array.isArray(res.data?.companies) && res.data.companies.length) setCompanies(res.data.companies);
    }).catch(() => {});
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!company) return;
    let cancelled = false;
    setGaps((g) => ({ ...g, loading: true, error: "" }));
    Promise.all([
      api.get("/user/skill-radar", { params: { company } }),
      api.get("/user/gap-queue", { params: { company } }),
    ]).then(([r, g]) => {
      if (cancelled) return;
      setRadar(r.data);
      setGaps({ queue: g.data?.queue || [], loading: false, error: "" });
    }).catch((err) => {
      if (cancelled) return;
      // The last company's scores must not stay up under the new one's name.
      setRadar({ radar: null, sample_size: 0 });
      setGaps({ queue: [], loading: false, error: err.message || "Please try again." });
    });
    return () => { cancelled = true; };
  }, [company, gapsAttempt]);

  const series = useMemo(() => ratingSeries(rows || []), [rows]);
  const dates = useMemo(() => (rows || []).filter((r) => r.when).map((r) => r.when), [rows]);
  const elo = Math.round(user?.elo_rating ?? 1200);
  const change = recentChange(series);
  const best = personalBest(series);
  const insight = useMemo(() => personaInsight(rows || []), [rows]);
  const weakest = radar.radar?.length ? [...radar.radar].sort((a, b) => a.value - b.value)[0].dim.toLowerCase() : null;
  const hasHistory = (rows || []).length > 0;
  const companyOptions = company && !companies.includes(company) ? [company, ...companies] : companies;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-transparent font-sans text-slate-200 selection:bg-indigo-500/40">
      <AppHeader />

      <PageIntro
        title={`${greeting()}, ${user?.name?.split(" ")[0] || "there"}.`}
        subtitle={<span className="block min-h-[5.1em] md:min-h-[1.7em]">{rows ? summarySentence({ elo, change, topGap: gaps.queue[0] ? humanize(gaps.queue[0].gap) : null, weakest: weakest && capitalize(weakest), hasHistory }) : "\u00a0"}</span>}
        aside={<Actions onStartNew={onStartNew} onStartCoding={onStartCoding} />}
      />

      {degraded && (
        <Frame>
          <p role="status" className="px-5 py-3 text-[16px] text-[#ffe14d] md:px-8">
            Scoring is having trouble right now, so new answers may take longer to grade. Your history is safe.
          </p>
        </Frame>
      )}

      {historyError ? (
        <Frame>
          <LoadError className="px-5 pb-24 pt-4 md:px-8" title="Your history didn't load" message={historyError} onRetry={loadHistory} />
        </Frame>
      ) : rows === null ? (
        <Frame>
          <div aria-busy="true" aria-label="Loading your overview" className="grid gap-px p-6 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white/[0.06]" />)}
          </div>
        </Frame>
      ) : (
        <>
          {/* The one next step on paper, and beside it whether it is working. */}
          <Frame>
            <div className="grid gap-x-14 gap-y-14 px-5 pb-16 pt-2 md:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <section className="on-desk sheet min-w-0">
                <div className="sheet-face h-full px-5 py-7 sm:px-9 sm:py-9">
                {company && (
                  <WorkOnNext gaps={gaps.queue} loading={gaps.loading} error={gaps.error} onRetry={() => setGapsAttempt((n) => n + 1)}
                    company={company} companies={companyOptions}
                    onCompany={setCompany} onStudy={setStudyTopic} />
                )}
                </div>
              </section>
              <section aria-labelledby="rating-title" className="min-w-0 lg:pt-3">
                <div className="mb-7 flex flex-wrap items-end gap-x-4 gap-y-1">
                  <h2 id="rating-title" className="sr-only">Rating</h2>
                  <p className="font-headline text-[76px] font-extrabold leading-[0.85] tracking-[-0.05em] text-white tabular-nums md:text-[104px]">{elo.toLocaleString("en-US")}</p>
                  <p className="text-[16px] text-[#cdc9ec]">
                    {change != null ? <><Delta value={change} /> in the last 30 days</> : "Rating"}
                    {best && best.elo > elo && <>, best {best.elo.toLocaleString("en-US")}</>}
                  </p>
                </div>
                {series.length >= 2 ? (
                  <>
                    <RatingChart series={series} />
                    <p className="mt-3 flex gap-4 text-[14px] text-[#cdc9ec]">
                      <span className="flex items-center gap-1.5"><span className="h-[9px] w-[9px] rounded-full bg-[#ffe14d]" />Interview</span>
                      <span className="flex items-center gap-1.5"><span className="h-[9px] w-[9px] rounded-full bg-emerald-300" />Coding</span>
                    </p>
                  </>
                ) : (
                  <p className="max-w-md py-10 text-[14px] leading-relaxed text-[#cdc9ec]">
                    Your rating history draws itself here after two scored sessions. Every interview answer and coding submission moves it.
                  </p>
                )}
              </section>
            </div>
          </Frame>

          {!hasHistory && (
            <Frame>
              <section aria-labelledby="how-title" className="px-5 py-8 md:px-8">
                <h2 id="how-title" className="font-headline text-[30px] font-bold tracking-[-0.025em] text-white">How it works</h2>
                <ol className="mt-6 grid gap-10 md:grid-cols-3">
                  {[
                    ["Answer real questions", "An interview is five questions in the style of the company you pick. Each answer is scored on technical depth, communication, problem solving, culture fit and confidence."],
                    ["See what's missing", "Topics you miss become gaps on your knowledge graph, with the prerequisites to study first."],
                    ["Get harder questions", "Every scored answer and coding submission moves your rating, and the next questions adapt to it."],
                  ].map(([title, body], i) => (
                    <li key={title} className="flex gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#ffe14d] font-headline text-[17px] font-bold text-[#1b1938]">{i + 1}</span>
                      <div>
                        <h3 className="font-headline text-[21px] font-bold text-white">{title}</h3>
                        <p className="mt-1 text-[16px] leading-relaxed text-[#cdc9ec]">{body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </Frame>
          )}

          {hasHistory && (
            <Frame>
              <div className={`grid gap-x-14 gap-y-12 px-5 pb-14 md:grid-cols-2 md:px-8 ${insight ? "lg:grid-cols-[1fr_1fr_1.1fr]" : ""}`}>
                <section>
                  {company && <DimensionBars radar={radar.radar} sampleSize={radar.sample_size} company={company} loading={gaps.loading} error={gaps.error} />}
                </section>
                <section>
                  <Rhythm dates={dates} />
                </section>
                {insight && (
                  <section className="rounded-[1.5rem] bg-[linear-gradient(120deg,#5a3fd6,#7a3fc4_55%,#b13f8f)] p-7 md:col-span-2 md:p-9 lg:col-span-1">
                    <SectionHead title="Pattern in your results" />
                    <p className="font-headline text-[24px] font-bold leading-[1.15] tracking-[-0.02em] text-white">{insight.text}.</p>
                    <p className="mt-3 text-[16px] text-white">{insight.detail}</p>
                  </section>
                )}
              </div>
            </Frame>
          )}

          {hasHistory && (
            <Frame>
              <section className="px-5 py-8 md:px-8">
                <ActivityTable rows={rows.slice(0, 8)} onOpen={(id) => navigate(`/replay/${id}`)} onAll={onNavigateHistory} />
              </section>
            </Frame>
          )}
        </>
      )}

      <AnimatePresence>
        {studyTopic && <StudyPlan topicName={studyTopic} company={company} onClose={() => setStudyTopic(null)} />}
      </AnimatePresence>
    </div>
  );
}
