// The interview room's top bar: who you're interviewing with, time left on
// this question, where you are in the session, and the way out; then a
// progress strip with one segment per question.
import { CheckCircle2 } from "lucide-react";
import LogoMark from "../../components/app/LogoMark";
import { TOTAL_NODES, formatTime } from "./constants";

export default function InterviewHeader({
  company, companyMeta, role, personaMeta, phase, timeLeft, questionNum, sessionElapsed, currentElo, onEndEarly,
}) {
  const PersonaIcon = personaMeta.icon;
  return (
    <>
    <header className="bg-[#17103d] h-16 flex items-center justify-between px-4 md:px-6 z-50 shrink-0 sticky top-0">
      <div className="flex items-center gap-3 md:gap-4 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <LogoMark size={26} />
          <span className="hidden font-headline text-[17px] font-bold tracking-[-0.02em] text-white lg:block">InterviewCoach</span>
        </div>
        <div className="w-px h-4 bg-white/10 hidden sm:block" />
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-white text-[15px] font-medium flex items-center gap-1.5 shrink-0">
            {companyMeta ? <span className="shrink-0">{companyMeta.logo}</span> : <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--accent)" }} />}
            {company?.name || "Target"}
          </span>
          <span className="text-[#cdc9ec] text-[15px] hidden md:inline truncate">
            {role || "Software Engineer"}
          </span>
          <span
            className="text-[15px] ml-1 hidden sm:flex items-center gap-1.5 shrink-0"
            style={{ color: "color-mix(in oklab, var(--accent) 60%, white)" }}
          >
            <PersonaIcon size={15} />
            {personaMeta.label}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-6 shrink-0">
        {phase === "answering" ? (
          <>
            <div className="flex items-center gap-2">
              <span className="text-[#cdc9ec] text-[15px] hidden sm:block">Time left</span>
              <span className={`font-headline text-[26px] font-bold leading-none tabular-nums ${timeLeft <= 20 ? "text-[#ff9f8a] motion-safe:animate-pulse" : timeLeft <= 60 ? "text-[#ffe14d]" : "text-white"}`}>
                {formatTime(timeLeft)}
              </span>
            </div>
            <div className="w-px h-4 bg-white/10 hidden sm:block" />
            <div className="flex items-center gap-2 hidden sm:flex">
              <span className="text-[#cdc9ec] text-[15px]">Question</span>
              <span className="text-[16px] font-semibold tabular-nums text-white">{questionNum} of {TOTAL_NODES}</span>
            </div>
            <div className="w-px h-4 bg-white/10 hidden xl:block" />
            <div className="items-center gap-2 hidden xl:flex" title="Real time elapsed since this session started">
              <span className="text-[#cdc9ec] text-[15px]">Session</span>
              <span className="text-[16px] font-semibold tabular-nums text-[#e3dffb] tabular-nums">{formatTime(sessionElapsed)}</span>
            </div>
            <div className="w-px h-4 bg-white/10 hidden lg:block" />
            <div className="items-center gap-2 hidden lg:flex">
              <span className="text-[#cdc9ec] text-[15px]">Rating</span>
              <span className="text-[16px] font-semibold tabular-nums text-slate-100 tabular-nums">{Math.round(currentElo)}</span>
            </div>
            <div className="w-px h-4 bg-white/10" />
            <button onClick={onEndEarly} className="text-[15px] text-[#e3dffb] hover:text-white rounded-full border border-white/30 px-4 py-1.5 hover:bg-white/10 transition-colors">
              End early
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 size={16} />
              <span className="text-[15px] hidden sm:inline">Answer scored</span>
            </div>
          </>
        )}
      </div>
    </header>

    {/* One segment per question; the current one glows. */}
    <div className="h-1 w-full flex gap-1 shrink-0 z-40 bg-[#17103d]">
      {Array.from({ length: TOTAL_NODES }).map((_, i) => (
        <div key={i} className="flex-1 h-full transition-colors duration-500"
          style={{
            background: i < questionNum - 1 ? `rgba(var(--accent-rgb), 0.6)`
              : i === questionNum - 1 ? "var(--accent)"
              : "rgba(255,255,255,0.16)",
            boxShadow: i === questionNum - 1 ? `0 0 6px var(--accent)` : "none"
          }}
        />
      ))}
    </div>
    </>
  );
}
