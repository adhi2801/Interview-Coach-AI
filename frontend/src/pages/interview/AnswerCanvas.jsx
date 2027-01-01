// The sheet you answer on: the same paper the debrief marks, with the
// interviewer named at the top, any error or hint pinned above the text, and
// the controls to speak, ask for a hint or submit along its bottom edge.
import { useState } from "react";
import { Lightbulb, MessageCircleQuestion, Mic, Send, Square } from "lucide-react";
import { MOD_KEY } from "../../lib/utils";
import AskInterviewer from "./AskInterviewer";

export default function AnswerCanvas({
  personaMeta, answer, onAnswerChange, timeUp, isBehavioral, constraints,
  isRecording, waveLevels, onStartRecording, onStopRecording, micError, hearing, sendingSoon,
  scoringError, onDismissError, showHint, onToggleHint, loading, scored, onSubmit,
  exchanges, asksLeft, onAsk,
}) {
  const [asking, setAsking] = useState(false);
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const notice = "mx-5 mt-4 rounded-lg px-4 py-3 text-[15px] leading-snug md:mx-9";
  return (
    <div className="sheet flex min-h-[440px] flex-1 flex-col lg:min-h-min">
      <div className="sheet-face flex min-h-min flex-1 flex-col">
        {/* Who's across the table, and the live voice level while recording. */}
        <div className="flex shrink-0 items-center gap-3 px-5 pt-5 md:px-9 md:pt-6">
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: "var(--accent)", animation: "evalPulse 2s ease-in-out infinite" }} />
          <p className="min-w-0 truncate text-[15px] text-[color:var(--ink-soft)]">
            <span className="font-semibold text-[color:var(--ink)]">{personaMeta.name}</span>
            <span className="ml-2 hidden sm:inline">“{personaMeta.quote}”</span>
          </p>
          {isRecording && (
            <div aria-hidden="true" className="ml-auto flex h-4 shrink-0 items-end gap-[2px]">
              {waveLevels.map((h, i) => (
                <div key={i} className="w-[3px] rounded-full bg-[#5a3fd6] transition-[height] duration-75" style={{ height: `${h}px` }} />
              ))}
            </div>
          )}
        </div>

        {scoringError && (
          <div role="alert" className={`${notice} flex items-center justify-between gap-3 bg-[#ffe3dc] text-[#7a1f0d]`}>
            <span>{scoringError}</span>
            <button onClick={onDismissError} aria-label="Dismiss error" className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-black/10">✕</button>
          </div>
        )}
        {micError && !scoringError && (
          <div role="alert" className={`${notice} bg-[#fff0b8] text-[#4f3c00]`}>{micError}</div>
        )}
        {showHint && constraints?.length > 0 && (
          <div className={`${notice} bg-[#fff0b8] text-[#4f3c00]`}>
            <strong>Tip:</strong> Make sure your answer directly addresses: "{constraints[0]}"
          </div>
        )}

        {(asking || exchanges.length > 0) && <AskInterviewer exchanges={exchanges} left={asksLeft} onAsk={onAsk} />}

        <textarea
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value)}
          disabled={timeUp}
          aria-label="Your answer"
          placeholder={isBehavioral
            ? "Set the scene, say what you did and why, then the result and what you'd do differently."
            : "Start with what you'd clarify, then your approach, then the trade-offs and limits."}
          className="answer-text min-h-[240px] w-full flex-1 resize-none bg-transparent px-5 py-4 outline-none placeholder:text-[#6b6990] md:px-9 lg:min-h-[6.5rem]"
          style={{ caretColor: "#5a3fd6" }}
        />

        <p role="status" className="shrink-0 px-5 text-[15px] font-medium text-[color:var(--ink)] md:px-9 [&:not(:empty)]:pb-3">
          {hearing && !loading && (sendingSoon ? "Turning your recording into text, then sending your answer…" : "Turning your recording into text…")}
          {loading && !scored && "Reading your answer…"}
          {loading && scored && (
            <>
              {typeof scored.overall === "number" ? <span className="font-headline text-[20px] font-bold">You scored {scored.overall.toFixed(1)} out of 10. </span> : "Your answer is scored. "}
              {scored.summary && <span className="block max-w-[70ch] py-1 text-[16px] font-normal leading-relaxed">{scored.summary}</span>}
              <span className="text-[#55537a]">Writing the full review and choosing the next question…</span>
            </>
          )}
        </p>

        {/* Always in reach, also when a hint and the interviewer's replies make the sheet taller than the screen. */}
        <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-b-[inherit] border-t border-[#1b1938]/12 bg-[#f4f5fc] px-4 py-3.5 md:px-8 lg:-bottom-8">
          <div className="flex items-center gap-2">
            <button
              onClick={isRecording ? onStopRecording : onStartRecording}
              aria-pressed={isRecording}
              disabled={hearing}
              aria-label={isRecording ? "Stop recording" : "Answer by voice"}
              className={`flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 sm:px-5 ${
                isRecording ? "bg-[#5a3fd6] text-white" : "bg-[#1b1938]/8 text-[color:var(--ink)] hover:bg-[#1b1938]/15"
              }`}
            >
              {isRecording ? <Square fill="currentColor" size={15} /> : <Mic size={17} />}
              <span className="hidden sm:inline">{isRecording ? "Stop" : "Speak"}</span>
            </button>
            <button onClick={onToggleHint} aria-expanded={showHint}
              className="flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-[color:var(--ink)] transition-colors hover:bg-[#1b1938]/10">
              <Lightbulb size={16} aria-hidden="true" /> Hint
            </button>
            {exchanges.length === 0 && (
              <button onClick={() => setAsking((v) => !v)} aria-expanded={asking} aria-label="Ask the interviewer"
                className="flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-[color:var(--ink)] transition-colors hover:bg-[#1b1938]/10">
                <MessageCircleQuestion size={16} aria-hidden="true" /> Ask
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden text-[15px] tabular-nums text-[color:var(--ink-soft)] md:block">{words} {words === 1 ? "word" : "words"}</span>
            <button
              onClick={onSubmit}
              disabled={loading || sendingSoon}
              className={`flex h-11 items-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-[background-color,transform] active:scale-[0.97] sm:px-6 ${
                loading || sendingSoon ? "cursor-wait bg-[#1b1938]/12 text-[color:var(--ink-soft)]" : "bg-[#1b1938] text-white hover:bg-[#3a3570]"
              }`}
            >
              {loading ? (
                <><span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#1b1938]/25 border-t-[#1b1938]" /> Scoring…</>
              ) : (
                <><Send size={15} aria-hidden="true" /> Submit answer <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 py-0.5 font-sans text-[14px] sm:inline">{MOD_KEY}+Enter</kbd></>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
