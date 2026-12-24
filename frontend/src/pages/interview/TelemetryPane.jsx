// Right pane while answering: how you are saying it (filler words, and pace
// after a voice answer) and any prompt from the coach. Kept to what can be
// acted on mid-answer, and it can be put away on the spot: some people do
// better without being measured. Rating and scores wait for the results.

import { AnimatePresence, motion } from "motion/react";
import { EyeOff } from "lucide-react";

function Reading({ label, value, note, warn }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-[16px] font-medium text-[#e3dffb]">{label}</span>
        <span className={`font-headline text-[24px] font-bold leading-none tabular-nums ${warn ? "text-[#ffe14d]" : "text-white"}`}>{value}</span>
      </div>
      <p className="mt-1.5 text-[14px] leading-snug text-[#cdc9ec]">{note}</p>
    </div>
  );
}

export default function TelemetryPane({ liveCoaching, wsConnected, intervention, showCoaching = true, coachingKnown = true, onShowCoaching }) {
  const fillers = liveCoaching?.filler_count ?? 0;
  const spoken = liveCoaching?.pace_source === "speech" ? liveCoaching.words_per_minute : null;

  if (coachingKnown && !showCoaching) {
    return (
      <aside aria-label="Live coaching" className="shrink-0">
        <button type="button" onClick={() => onShowCoaching(true)} className="min-h-11 rounded-full border border-white/30 px-4 text-[15px] text-[#e3dffb] transition-colors hover:bg-white/10 hover:text-white">Show live coaching</button>
      </aside>
    );
  }

  return (
    <aside aria-label="Live coaching" className="flex w-full shrink-0 flex-col lg:w-[15.5rem] lg:overflow-y-auto lg:px-2">
      {!coachingKnown ? (
        <div aria-busy="true" aria-label="Loading your coaching setting" className="space-y-3">
          <div className="h-3 w-24 animate-pulse bg-white/[0.06] motion-reduce:animate-none" />
          <div className="h-3 w-40 animate-pulse bg-white/[0.04] motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-[21px] font-bold tracking-[-0.02em] text-white">Live coaching</h2>
            <button type="button" onClick={() => onShowCoaching(false)} aria-label="Hide live coaching" title="Hide live coaching" className="-mr-3 grid h-11 w-11 place-items-center rounded-lg text-[#cdc9ec] hover:bg-white/10 hover:text-white">
              <EyeOff size={17} aria-hidden="true" />
            </button>
          </div>
          <Reading label="Filler words" value={fillers} warn={fillers > 3} note={wsConnected ? "Um, uh, like, basically, actually" : "Live coach offline, reconnecting…"} />
          {spoken ? <Reading label="Pace" value={`${Math.round(spoken)} wpm`} note="Words a minute, from your recording" /> : null}

          <AnimatePresence>
            {intervention && (
              <motion.p role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="rounded-lg bg-[#ffe14d] px-4 py-3 text-[15px] font-medium leading-snug text-[#1b1938]">
                {intervention}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}
    </aside>
  );
}
