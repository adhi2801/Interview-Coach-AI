// Right pane while answering: live coaching from the socket (confidence,
// pace, filler words, and any prompt from the coach) and where the role's
// rating band sits. Scores aren't shown here: they only exist once graded.

import { AnimatePresence, motion } from "motion/react";

function Meter({ label, value, suffix, fraction, note, warn }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-[16px] font-medium text-[#e3dffb]">{label}</span>
        <span className={`font-headline text-[24px] font-bold leading-none tabular-nums ${warn ? "text-[#ffe14d]" : "text-white"}`}>
          {value ?? "–"}{value != null && suffix}
        </span>
      </div>
      {fraction != null && (
        <div className="mt-1.5 h-[5px] rounded-full bg-white/15">
          <motion.div className="h-full rounded-full bg-[#ffe14d]"
            animate={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
      )}
      {note && <p className="mt-1.5 text-[14px] leading-snug text-[#cdc9ec]">{note}</p>}
    </div>
  );
}

// Confidence from a sentence or two is noise; it's shown once there's
// enough of an answer to judge.
const CONFIDENCE_MIN_WORDS = 40;

export default function TelemetryPane({ personaMeta, liveCoaching, wsConnected, intervention, eloBand, currentElo, wordCount = 0, showCoaching = true, coachingKnown = true }) {
  const fillers = liveCoaching?.filler_count ?? 0;
  const wpm = liveCoaching?.words_per_minute;
  const status = !wsConnected
    ? "Live coach offline, reconnecting…"
    : liveCoaching ? "Updates as you type or speak" : "Starts when you type or record";
  const enough = wordCount >= CONFIDENCE_MIN_WORDS || liveCoaching?.pace_source === "speech";
  const confidence = enough ? liveCoaching?.confidence_score : null;

  return (
    <aside aria-label="Live coaching" className="flex w-full shrink-0 flex-col gap-7 lg:w-[17.5rem] lg:overflow-y-auto lg:px-2">
      <p className="text-[15px] leading-relaxed text-[#cdc9ec]">{personaMeta.moodDesc}</p>

      {!coachingKnown ? (
        <div aria-busy="true" aria-label="Loading your coaching setting" className="space-y-3">
          <div className="h-3 w-24 animate-pulse bg-white/[0.06] motion-reduce:animate-none" />
          <div className="h-3 w-40 animate-pulse bg-white/[0.04] motion-reduce:animate-none" />
        </div>
      ) : !showCoaching ? (
        <p className="text-[15px] leading-relaxed text-[#cdc9ec]">Live coaching is off. Turn it on in Settings to see confidence, pace and filler words while you answer.</p>
      ) : (
      <div className="space-y-6">
        <h3 className="font-headline text-[21px] font-bold tracking-[-0.02em] text-white">Live coaching</h3>
        <Meter label="Confidence" value={confidence} suffix="/10"
          fraction={confidence != null ? confidence / 10 : 0}
          note={!wsConnected || enough ? status : `Shown after about ${CONFIDENCE_MIN_WORDS} words (${wordCount} so far)`} />
        <Meter label="Pace" value={wpm ? Math.round(wpm) : null} suffix=" wpm"
          note={liveCoaching?.pace_source === "speech" ? "Speaking pace from your recording" : wpm ? "Typing speed; only speech is judged on pace" : "Measured as you type or speak"} />
        <Meter label="Filler words" value={fillers} warn={fillers > 3} note={'"um", "uh", "like", "basically", "actually"'} />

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

      {eloBand && (
        <div className="mt-auto border-t border-white/20 pt-5">
          <div className="flex items-baseline justify-between text-[15px]">
            <span className="text-[#e3dffb]">{eloBand.label}</span>
            <span className="tabular-nums text-white">{eloBand.low}–{eloBand.high}</span>
          </div>
          <div className="relative mt-2 h-[5px] rounded-full bg-white/15">
            <span aria-hidden="true" className="absolute top-1/2 h-[15px] w-[5px] -translate-y-1/2 rounded-full bg-[#ffe14d]"
              style={{ left: `${Math.max(0, Math.min(100, ((currentElo - eloBand.low) / (eloBand.high - eloBand.low)) * 100))}%` }} />
          </div>
          <p className="mt-1.5 text-[14px] text-[#cdc9ec]">Your rating: {Math.round(currentElo)}</p>
        </div>
      )}
    </aside>
  );
}
