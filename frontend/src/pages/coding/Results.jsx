// The coding room's right panel: what the last run or submit returned, the
// attempts on this problem, the review of the last submission, and (once
// you've submitted) a reference solution.
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Activity, BookOpenCheck, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import api from "../../lib/api";
import { formatClock, parseErrorLine } from "./constants";
import { firstDifference } from "./pyExamples";

const took = (ms) => (ms < 1 ? "under 1 ms" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

// Where to look, once there is more than one line to compare.
function Difference({ actual, expected }) {
  const found = !!actual && /\n/.test(expected.trim()) && firstDifference(actual, expected);
  if (!found) return null;
  return (
    <p className="mt-1.5 break-words text-[15px] text-white">
      First difference on line {found.line}: {found.wanted === null ? "nothing more was expected" : <>expected <code className="font-mono text-emerald-300">{found.wanted || "an empty line"}</code></>},{" "}
      {found.got === null ? "but your output ends there." : <>got <code className="font-mono text-rose-200">{found.got || "an empty line"}</code>.</>}
    </p>
  );
}

const StepButton = ({ className = "", ...props }) => (
  <button type="button" {...props} className={`min-h-8 text-[15px] text-[#c9bcff] underline decoration-[#c9bcff]/40 underline-offset-4 hover:text-white disabled:opacity-60 ${className}`}>Step through it</button>
);

// Runs the code on input of their own. Shows what it prints; nothing says
// whether that is right.
function OwnInput({ onTry, onStep, busy, start }) {
  const [input, setInput] = useState(start);
  const [state, setState] = useState({ status: "idle" });
  async function go() {
    setState({ status: "running" });
    try {
      setState({ status: "done", ran: await onTry(input) });
    } catch (err) {
      setState({ status: "error", message: err.message });
    }
  }
  const { status, ran } = state;
  return (
    <details className="border-t border-white/[0.08] pt-4">
      <summary className="min-h-8 cursor-pointer text-[16px] font-medium text-white">Try your own input</summary>
      <textarea value={input} onChange={(e) => setInput(e.target.value)} maxLength={10000} rows={4} spellCheck={false} aria-label="Your own input"
        className="mt-3 w-full resize-y rounded-lg border border-white/30 bg-[#120d31] p-3 font-mono text-[14px] text-white" />
      <button type="button" onClick={go} disabled={busy || status === "running"}
        className="mt-2 min-h-10 rounded-full border border-white/30 px-4 text-[15px] font-medium text-white hover:bg-white/10 disabled:opacity-60">
        {status === "running" ? "Running…" : "Run on this input"}
      </button>
      {onStep && <StepButton onClick={() => onStep(input)} disabled={busy || status === "running"} className="ml-3" />}
      <div aria-live="polite" className="mt-3">
        {status === "error" && <p className="text-rose-200">It didn't run. {state.message}</p>}
        {status === "done" && ran && (
          <>
            <p className="text-[15px] text-[#cdc9ec]">Printed{ran.ms != null && ` in ${took(ran.ms)}`}</p>
            <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono text-[14px] text-white">{ran.actual || "(nothing printed)"}</pre>
            {ran.stderr && <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[14px] text-rose-200">{ran.stderr}</pre>}
          </>
        )}
      </div>
    </details>
  );
}

export function OutputTab({ ownInput, onTry, onStep, runState, resultsSource, pythonStarting, runError, runResults, runHistory, onRetry, onGoToLine, onOpenReview }) {
  const running = runState === "running";
  return (
    <div className="space-y-5">
      <div aria-live="polite">
        {runState === "idle" && (
          <p className="text-[#cdc9ec] leading-relaxed">
            Run checks your code against the examples. Submit runs every test, including hidden ones, and moves your rating.
          </p>
        )}
        {running && (
          <p className="flex items-center gap-2 text-white">
            <Activity size={14} aria-hidden="true" className="animate-spin text-[#c9bcff]" />
            {resultsSource === "submit" ? "Running every test and reviewing your code…"
              : pythonStarting ? "Starting Python in your browser. Only the first run waits for this…"
                : "Running your code on the examples…"}
          </p>
        )}
        {runState === "error" && (
          <div role="alert" className="space-y-2.5">
            <p className="flex items-center gap-2 text-rose-300 font-semibold"><XCircle size={15} aria-hidden="true" /> Your code wasn't {resultsSource === "submit" ? "submitted" : "run"}</p>
            <p className="text-[#cdc9ec] leading-relaxed">Nothing was scored. The server said:</p>
            <p className="font-mono text-[14px] text-rose-200 bg-black/40 border border-white/[0.07] rounded-md p-2.5 break-words">{runError}</p>
            <button type="button" onClick={onRetry}
              className="flex items-center gap-1.5 text-rose-200 hover:text-white">
              <RotateCcw size={12} aria-hidden="true" /> Try again
            </button>
          </div>
        )}
        {runState === "output" && runResults && (
          <ResultSummary source={resultsSource} results={runResults} />
        )}
      </div>

      {runState === "output" && runResults && (resultsSource === "run" ? (
        <ol className="space-y-2">
          {(runResults.results || []).map((r, idx) => {
            const line = !r.passed && parseErrorLine(r.stderr);
            return (
              <li key={idx} className={`border-l-2 py-2 pl-3 ${r.passed ? "border-emerald-400" : "border-rose-400"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    {r.passed ? <CheckCircle2 size={13} aria-hidden="true" className="text-emerald-400" /> : <XCircle size={13} aria-hidden="true" className="text-rose-400" />}
                    <span className="text-white">Example {idx + 1}</span>
                    <span className={r.passed ? "text-emerald-300" : "text-rose-300"}>{r.passed ? "passed" : "failed"}</span>
                    {r.ms != null && <span className="text-[14px] text-[#cdc9ec]">{took(r.ms)}</span>}
                  </span>
                  {line && (
                    <button type="button" onClick={() => onGoToLine(line)} className="text-[15px] text-[#c9bcff] hover:text-white">
                      Go to line {line}
                    </button>
                  )}
                </div>
                {!r.passed && (
                  <dl className="mt-1.5 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[14px]">
                    <dt className="text-[#cdc9ec]">Input</dt><dd className="font-mono whitespace-pre-wrap break-all text-[#e3dffb]">{r.input}</dd>
                    <dt className="text-[#cdc9ec]">Expected</dt><dd className="font-mono whitespace-pre-wrap break-all text-[#e3dffb]">{r.expected}</dd>
                    <dt className="text-[#cdc9ec]">Your output</dt><dd className="font-mono whitespace-pre-wrap break-all text-rose-200">{r.actual || "(nothing printed)"}</dd>
                  </dl>
                )}
                {!r.passed && !r.stderr && <Difference actual={r.actual} expected={r.expected} />}
                {r.stderr && <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap text-[14px] text-rose-200/90">{r.stderr}</pre>}
                {onStep && <StepButton onClick={() => onStep(r.input)} aria-label={`Step through example ${idx + 1}`} />}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-[#cdc9ec] leading-relaxed">
          Hidden tests stay hidden, so only the total is shown.{" "}
          <button type="button" onClick={onOpenReview} className="text-[#c9bcff] hover:text-white underline underline-offset-2">Read the review</button>
        </p>
      ))}

      {onTry && <OwnInput key={ownInput.key} start={ownInput.start} onTry={onTry} onStep={onStep} busy={running} />}

      {runHistory.length > 0 && (
        <section aria-labelledby="coding-attempts" className="pt-4 border-t border-white/[0.08]">
          <h2 id="coding-attempts" className="text-[15px] text-[#cdc9ec] mb-2">Attempts on this problem</h2>
          <ol className="space-y-1">
            {[...runHistory].reverse().map((h, i) => (
              <li key={runHistory.length - i} className="flex items-center gap-3 tabular-nums">
                <span className="w-12 text-[#e3dffb]">{h.type === "submit" ? "Submit" : "Run"}</span>
                <span className={h.passed === h.total ? "text-emerald-300" : "text-rose-300"}>{h.passed} of {h.total} passed</span>
                <span className="ml-auto text-[#cdc9ec]">{formatClock(h.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function ResultSummary({ source, results }) {
  const submit = source === "submit";
  const passed = submit ? results.tests_passed : results.passed_count;
  const total = submit ? results.tests_total : results.total;
  if (!total) return <p className="text-[#cdc9ec]">{submit ? "This problem has no tests to run." : "This problem has no examples to run. Submit to run the full tests."}</p>;
  const allPassed = passed === total;
  return (
    <p className={`font-headline text-[28px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums ${allPassed ? "text-emerald-300" : "text-rose-300"}`}>
      {passed} of {total} {submit ? "tests" : "examples"} passed
    </p>
  );
}

// Opens only after a submission of your own (the server checks too), so
// it's a comparison, not a shortcut.
function ReferenceSolution({ problem, unlocked }) {
  const [state, setState] = useState({ status: "idle", code: "", error: "" });
  if (!problem?.has_reference_solution) return null;
  if (!unlocked) {
    return (
      <p className="text-[15px] text-[#cdc9ec] leading-relaxed">
        Once you've submitted, a reference solution opens up here to compare with yours.
      </p>
    );
  }

  async function load() {
    setState({ status: "loading", code: "", error: "" });
    try {
      const res = await api.get(`/coding/problems/${problem.slug}/solution`);
      setState({ status: "shown", code: res.data.code, error: "" });
    } catch (err) {
      setState({ status: "error", code: "", error: err.message });
    }
  }

  return (
    <section aria-labelledby="reference-solution" className="border-t border-white/[0.08] pt-5">
      {state.status === "shown" ? (
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 id="reference-solution" className="text-[15px] text-[#cdc9ec]">Reference solution · Python</h2>
          <button type="button" onClick={() => setState({ status: "idle", code: "", error: "" })}
            className="text-[15px] text-[#cdc9ec] hover:text-white transition-colors">Hide</button>
        </div>
      ) : (
        <h2 id="reference-solution" className="sr-only">Reference solution</h2>
      )}
      <AnimatePresence initial={false} mode="wait">
        {state.status === "shown" ? (
          <motion.div key="code" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
            <pre tabIndex={0} aria-label="Reference solution code"
              className="rounded-xl border border-white/[0.08] bg-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 overflow-x-auto font-mono text-[15px] leading-relaxed text-white outline-none focus-visible:ring-1 focus-visible:ring-white/25">
              <code>{state.code}</code>
            </pre>
            <p className="mt-2 text-[15px] text-[#cdc9ec] leading-relaxed">
              One verified approach: it passes every test, hidden ones included. Yours can differ and still be right.
            </p>
          </motion.div>
        ) : (
          <motion.div key="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <button type="button" onClick={load} disabled={state.status === "loading"}
              className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-2.5 hover:bg-white/10 text-[15px] text-white hover:text-white disabled:opacity-60 transition-colors">
              <BookOpenCheck className="w-4 h-4" aria-hidden="true" />
              {state.status === "loading" ? "Opening…" : "See a reference solution"}
            </button>
            {state.status === "error" && <p role="alert" className="mt-2 text-[15px] text-rose-300">{state.error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export function Review({ review, problem }) {
  const unlocked = Boolean(review) || Boolean(problem?.reference_solution_unlocked);
  if (!review) {
    return (
      <div className="space-y-5">
        <p className="text-[#cdc9ec] leading-relaxed">
          Submit to get a review: how many tests pass, the complexity of your approach, and notes on clarity and naming. Submitting also updates your rating.
        </p>
        <ReferenceSolution key={problem?.slug} problem={problem} unlocked={unlocked} />
      </div>
    );
  }
  const change = typeof review.new_elo === "number" && typeof review.previous_elo === "number"
    ? Math.round(review.new_elo) - Math.round(review.previous_elo) : null;
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <div><dt className="text-[15px] text-[#cdc9ec]">Tests passed</dt><dd className="font-headline text-[26px] font-bold leading-tight text-white tabular-nums">{review.tests_passed} of {review.tests_total}</dd></div>
        {typeof review.new_elo === "number" && (
          <div>
            <dt className="text-[15px] text-[#cdc9ec]">Rating</dt>
            <dd className="font-headline text-[26px] font-bold leading-tight text-white tabular-nums">
              {Math.round(review.new_elo).toLocaleString()}
              {change != null && (
                <span className={`ml-1.5 text-[15px] font-medium ${change > 0 ? "text-emerald-300" : change < 0 ? "text-rose-300" : "text-[#cdc9ec]"}`}>
                  {change > 0 ? `+${change}` : change === 0 ? "no change" : `−${Math.abs(change)}`}
                </span>
              )}
            </dd>
          </div>
        )}
        {review.cleanliness_score != null && (
          <div><dt className="text-[15px] text-[#cdc9ec]">Cleanliness</dt><dd className="font-headline text-[26px] font-bold leading-tight text-white tabular-nums">{review.cleanliness_score}<span className="text-[15px] font-normal text-[#cdc9ec]"> / 10</span></dd></div>
        )}
        {review.naming_score != null && (
          <div><dt className="text-[15px] text-[#cdc9ec]">Naming</dt><dd className="font-headline text-[26px] font-bold leading-tight text-white tabular-nums">{review.naming_score}<span className="text-[15px] font-normal text-[#cdc9ec]"> / 10</span></dd></div>
        )}
      </dl>
      {review.complexity_estimate && (
        <div>
          <h2 className="text-[15px] text-[#cdc9ec] mb-1">Complexity</h2>
          <p className="font-mono text-white leading-relaxed">{review.complexity_estimate}</p>
        </div>
      )}
      {review.feedback && (
        <div>
          <h2 className="text-[15px] text-[#cdc9ec] mb-1">Feedback</h2>
          <p className="text-[17px] text-white leading-relaxed whitespace-pre-line">{review.feedback}</p>
        </div>
      )}
      {review.quality_review_unavailable && (
        <p className="text-[15px] text-amber-200 leading-relaxed">
          The code-quality review wasn't available this time, so this submission was scored on its test results alone.
        </p>
      )}
      <ReferenceSolution key={problem?.slug} problem={problem} unlocked={unlocked} />
    </div>
  );
}
