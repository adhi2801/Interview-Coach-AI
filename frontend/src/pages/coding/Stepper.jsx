// Step through your own code: the line that comes next, what the line before
// it did, and every value at that moment. The run is recorded first, so going
// back is as easy as going on.
import { useEffect, useMemo, useRef, useState } from "react";
import { afterCall, callsAt, outsideOnly, printedAt, readSteps, runsByLine, sentence, short } from "./steps";
import Value from "./Value";
import "../../styles/desk.css";

const CUT = {
  steps: "The program was still going after 10,000 steps, so the recording stops here. If you expected fewer, look for a loop that never ends; otherwise try a smaller input.",
  time: "The recording took too long and stops here. A smaller input will fit.",
  size: "The values got too large to keep, so the recording stops here. A smaller input will fit.",
};

function Variables({ title, scope, step, steps, trace, onGo }) {
  const names = Object.keys(scope);
  if (!names.length) return null;
  return (
    <section>
      {title && <h3 className="mt-5 border-t-2 border-[#1b1938] pt-3 text-[16px] font-semibold">{title}</h3>}
      <ul>
        {names.map((name) => {
          const held = scope[name];
          const by = steps[held.at - 1];
          return <Value key={name} name={name} held={held} trace={trace} scope={scope} justSet={held.at === step && step > 0}
            setBy={by && held.at !== step ? (steps[held.at].kind === "call" ? "passed in" : by.kind === "line" ? `set by line ${by.line}` : "where it was set") : null} onFind={() => onGo(held.at)} />;
        })}
      </ul>
    </section>
  );
}

function Recorded({ trace, code }) {
  const steps = useMemo(() => readSteps(trace), [trace]);
  const counts = useMemo(() => runsByLine(steps), [steps]);
  const lines = useMemo(() => code.replace(/\r\n/g, "\n").trimEnd().split("\n"), [code]);
  // A run that failed opens where it failed: that is what they came to see.
  const [i, setI] = useState(() => (steps.at(-1).kind === "error" ? steps.length - 1 : 0));
  const here = useRef(null), slider = useRef(null);
  const step = steps[i];
  const most = Math.max(...Object.values(counts).map((c) => c.length));
  const calls = callsAt(trace, step);
  const out = afterCall(trace, steps, i);
  const printed = printedAt(trace, step);
  const says = sentence(trace, steps, i);
  const ending = i === steps.length - 1;

  useEffect(() => { slider.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { here.current?.scrollIntoView({ block: "nearest" }); }, [step.line]);

  const press = "min-h-11 rounded-full px-5 text-[16px] font-semibold disabled:opacity-45";
  return (
    <>
      <div className="border-b border-[#1b1938]/20 px-5 pb-4 pt-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={() => setI(i - 1)} disabled={i === 0} className={`${press} border border-[#1b1938]/40 hover:bg-[#1b1938]/[0.07]`}>Back</button>
          <button type="button" onClick={() => setI(i + 1)} disabled={ending} className={`${press} bg-[#1b1938] text-white hover:bg-[#2f2b5c]`}>Next</button>
          {out !== null && <button type="button" onClick={() => setI(out)} className={`${press} hover:bg-[#1b1938]/[0.07]`}>Finish {calls.at(-1)}</button>}
          <span className="ml-auto text-[15px] tabular-nums text-[#55537a]">Step {(i + 1).toLocaleString("en-US")} of {steps.length.toLocaleString("en-US")}</span>
          <input ref={slider} type="range" min={0} max={steps.length - 1} value={i} onChange={(e) => setI(Number(e.target.value))} aria-label="Step" aria-valuetext={`Step ${i + 1} of ${steps.length}. ${says}`}
            className="step-range w-full" />
        </div>
        <p className={`mt-1 min-h-[3.2em] text-pretty text-[17px] leading-relaxed sm:min-h-0 ${step.kind === "error" ? "font-semibold text-[#b3152f]" : ""}`}>{says}</p>
        {ending && trace.cut && <p className="mt-1 text-[15px] text-[#8a3a12]">{CUT[trace.cut]}</p>}
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(8rem,2fr)_minmax(0,3fr)] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:grid-rows-1">
        <div role="group" aria-label="Your code" tabIndex={0} className="min-h-0 overflow-auto bg-[#120d31] py-3 font-mono text-[15px] leading-6 text-[#e9e6ff]">
          <ol className="w-max min-w-full">
            {lines.map((text, n) => {
              const now = n + 1 === step.line, ran = counts[n + 1];
              const nextHere = ran && (ran.find((s) => s > i) ?? ran[0]);
              return (
                <li key={n} ref={now ? here : null} aria-current={now ? "step" : undefined} className={`flex pr-4 ${now ? (step.kind === "error" ? "bg-[#ffb3bf] text-[#1b1938]" : "bg-[#ffe14d] text-[#1b1938]") : ""}`}>
                  {ran ? <button type="button" onClick={() => setI(nextHere)} title={`Go to the next time line ${n + 1} runs`} aria-label={`Line ${n + 1}, ran ${ran.length} ${ran.length === 1 ? "time" : "times"}. Go to the next time.`}
                    className="w-12 shrink-0 pr-3 text-right tabular-nums underline decoration-dotted underline-offset-4 opacity-80 hover:opacity-100">{n + 1}</button>
                    : <span className="w-12 shrink-0 pr-3 text-right tabular-nums opacity-60">{n + 1}</span>}
                  <code className="whitespace-pre">{text || " "}</code>
                  {ran && most > 1 && <span aria-hidden="true" className={`ml-auto pl-6 text-[14px] tabular-nums ${now ? "" : ran.length === most ? "text-[#ffe14d]" : "text-[#b9b3e6]"}`}>{ran.length.toLocaleString("en-US")}×</span>}
                </li>
              );
            })}
          </ol>
        </div>

        <div role="group" aria-label="Values at this step" tabIndex={0} className="min-h-0 overflow-y-auto px-5 pb-8 pt-3 sm:px-8">
          {calls.length > 0 && (
            <p className="break-words text-[16px]"><span className="text-[#55537a]">Inside </span>
              {calls.length > 5 && <span>{calls.length - 5} more calls, then </span>}<span className="font-mono font-medium">{calls.slice(-5).join(" › ")}</span></p>
          )}
          {step.kind === "return" && <p className="mt-2 text-[16px]">It returns <code className="break-all bg-[#ffe14d] px-1.5 font-mono">{short(step.returned, 160)}</code></p>}
          <Variables scope={step.vars} {...{ steps, trace }} step={i} onGo={setI} />
          {!Object.keys(step.vars).length && <p className="py-3 text-[16px] text-[#55537a]">No variables {step.frame ? "in this function " : ""}yet.</p>}
          {step.globals && <Variables title="Outside the function" scope={outsideOnly(step)} {...{ steps, trace }} step={i} onGo={setI} />}
          {printed && <section><h3 className="mt-5 border-t-2 border-[#1b1938] pt-3 text-[16px] font-semibold">Printed so far</h3><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[15px]">{printed.slice(-4000)}</pre></section>}
        </div>
      </div>
    </>
  );
}

/** `job` is { code, input, record } while open; `record()` returns the recorded run or null. */
export default function Stepper({ job, onClose }) {
  const dialog = useRef(null);
  const [state, setState] = useState({ status: "recording" });
  useEffect(() => {
    let alive = true;
    dialog.current.showModal();
    job.record((starting) => alive && setState({ status: starting ? "starting" : "recording" }))
      .then((trace) => alive && setState(!trace ? { status: "failed" } : trace.steps.length ? { status: "ready", trace } : { status: "wrong", stderr: trace.stderr }))
      .catch(() => alive && setState({ status: "failed" }));
    return () => { alive = false; };
  }, [job]);

  return (
    <dialog ref={dialog} aria-labelledby="stepper-title" onCancel={(e) => { e.preventDefault(); onClose(); }} className="desk-dialog stepper on-desk">
      <div className="sheet-face flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 px-5 pt-4 sm:px-8 sm:pt-5">
          <h2 id="stepper-title" className="font-headline text-[24px] font-extrabold leading-none tracking-[-0.03em] sm:text-[30px]">Step through your code</h2>
          <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-full border border-[#1b1938]/35 px-5 text-[16px] font-medium hover:bg-[#1b1938]/[0.07]">Close</button>
        </div>
        {state.status === "ready" ? <Recorded trace={state.trace} code={job.code} /> : (
          <div role="status" className="px-5 py-6 text-[17px] sm:px-8">
            {state.status === "starting" && <p>Starting Python in your browser. Only the first time waits for this…</p>}
            {state.status === "recording" && <p>Recording each step…</p>}
            {state.status === "failed" && <p>This run can't be recorded in the browser. Python may still be loading, or the program uses something only the judge has, such as threads. Run still works.</p>}
            {state.status === "wrong" && <><p>The program doesn't start, so there are no steps yet:</p><pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[15px] text-[#b3152f]">{state.stderr || "It is empty."}</pre></>}
          </div>
        )}
      </div>
    </dialog>
  );
}
