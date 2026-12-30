// Tests the person's Python beyond the examples, in their own browser: first
// for the smallest input it gets wrong, then for how it slows down as the
// input grows. One button, because speed only matters once the answer is right.
import { useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";
import api from "../../lib/api";
import { parseErrorLine } from "./constants";
import { PATIENT_MS } from "./browserPython";
import { goOn, inWords, jumped, LIMIT_S, sizesFor, verdict } from "./growth";
import { Difference, StepButton } from "./parts";

const lastLine = (text) => text.trim().split("\n").at(-1);
// To the nearest half: runs on a busy computer differ more than that.
const times = (x) => `${Math.round(x * 2) / 2} times`;

function Broken({ found, right, total, onStep, onGoToLine }) {
  const line = parseErrorLine(found.stderr);
  const row = "whitespace-pre-wrap break-all font-mono";
  return (
    <div>
      <h3 className="font-headline text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-rose-300">This input breaks it</h3>
      <p className="mt-1 leading-relaxed text-[#cdc9ec]">Your code is right on {right} of {total} small inputs. This is the smallest one it gets wrong.</p>
      <dl className="mt-3 space-y-2 border-l-2 border-rose-400 pl-3 text-[15px]">
        <div><dt className="text-[#cdc9ec]">Input</dt><dd className={`${row} text-white`}>{found.input}</dd></div>
        <div><dt className="text-[#cdc9ec]">Right answer</dt><dd className={`${row} text-emerald-300`}>{found.expected || "(nothing)"}</dd></div>
        <div><dt className="text-[#cdc9ec]">Your output</dt><dd className={`${row} text-rose-200`}>{found.actual || "(nothing printed)"}</dd></div>
      </dl>
      {!found.stderr && <Difference actual={found.actual} expected={found.expected} />}
      {found.stderr && <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[14px] text-rose-200">{found.stderr}</pre>}
      <div className="mt-2 flex flex-wrap gap-x-4">
        <StepButton onClick={() => onStep(found.input)} />
        {line && <button type="button" onClick={() => onGoToLine(line)} className="min-h-8 text-[15px] text-[#c9bcff] hover:text-white">Go to line {line}</button>}
      </div>
    </div>
  );
}

const TITLE = { good: "Right, and fast enough", steeper: "Right, but it slows down quickly", slow: "Right, but too slow for large inputs", failed: "Right on small inputs, but it stops on large ones" };

function Meaning({ v, points, growth }) {
  const size = `${v.n.toLocaleString("en-US")} ${growth.unit}`;
  if (v.kind === "failed") return <>With {size} it ends with <code className="break-words font-mono text-[15px] text-rose-200">{points.at(-1).says}</code></>;
  if (v.kind === "slow" && v.seconds === null) return <>With {size} it was still running after {LIMIT_S} seconds, which is the limit.</>;
  const each = v.times !== null && <> Each time the input doubles, yours takes about {times(v.times)} as long and our solution {times(growth.doubling)}.</>;
  if (v.kind === "slow") return <>With {size} it would need {v.seconds > 90 ? "well over a minute" : `about ${inWords(v.seconds)}`}. The limit is {LIMIT_S} s.{each}</>;
  return <>{size} took {v.measured ? "" : "about "}{inWords(v.seconds)}. The limit is {LIMIT_S} s.{v.kind === "steeper" && each}</>;
}

// One series and at most six sizes, each with its number beside it: a table
// whose bars show the shape.
function Growth({ points: measured, growth, finished }) {
  const v = finished && verdict(measured, growth);
  const points = measured.slice(-6); // the smallest are only there to steady the figure
  const most = Math.max(...points.map((p) => p.ms), 1);
  return (
    <div>
      {v && (
        <>
          <h3 className={`font-headline text-[22px] font-extrabold leading-tight tracking-[-0.02em] ${v.kind === "good" ? "text-emerald-300" : "text-amber-200"}`}>{TITLE[v.kind]}</h3>
          <p className="mt-1 leading-relaxed text-white"><Meaning {...{ v, points: measured, growth }} /></p>
        </>
      )}
      <table className="mt-3 w-full text-[15px] tabular-nums">
        <caption className="sr-only">Time your code took at each input size</caption>
        <thead><tr className="text-[#cdc9ec]"><th scope="col" className="pb-1 pr-3 text-right font-normal first-letter:uppercase">{growth.unit}</th><td /><th scope="col" className="pb-1 text-right font-normal">Time</th></tr></thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.n}>
              <th scope="row" className="w-px whitespace-nowrap py-1 pr-3 text-right font-normal text-white">{p.n.toLocaleString("en-US")}</th>
              <td className="py-1"><span aria-hidden="true" className={`block h-3 min-w-[2px] rounded-r-[4px] ${p.error ? "bg-rose-400" : "bg-[#c9bcff]"}`} style={{ width: `${(100 * p.ms) / most}%` }} /></td>
              <td className="w-px whitespace-nowrap py-1 pl-3 text-right text-white">{p.error ? (p.error === "time" ? `over ${LIMIT_S} s` : "stopped") : inWords(p.ms / 1000)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {v && <p className="mt-2 text-[14px] leading-relaxed text-[#cdc9ec]">Measured on this computer, so the judge's times will differ. A busy computer makes them rougher.</p>}
    </div>
  );
}

export default function Harder({ slug, code, python, busy, onStep, onGoToLine }) {
  const [state, setState] = useState({ status: "idle" });
  const checks = useRef(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const show = (next) => here.current && setState(next);

  async function go() {
    const tested = code;
    show({ status: "small", tested });
    try {
      checks.current ??= (await api.get(`/coding/problems/${slug}/checks`)).data;
      const { small, growth } = checks.current;
      const ran = await python.run(tested, small, (starting) => show({ status: "small", tested, starting }), PATIENT_MS);
      if (!ran) { show({ status: "cannot", tested }); return; }
      const found = ran.results.find((r) => !r.passed);
      if (found) { show({ status: "broken", tested, found, right: ran.passed_count, total: ran.total }); return; }
      if (!growth) { show({ status: "right", tested, total: ran.total }); return; }
      const points = [];
      for (const n of sizesFor(growth.top)) {
        show({ status: "growing", tested, points: [...points], growth });
        let p = await python.grow(tested, growth.make, n);
        for (let more = 2; p && more && jumped(points, p); more--) {
          const again = await python.grow(tested, growth.make, n);
          if (!again || again.error) break;
          if (again.ms < p.ms) p = again;
        }
        if (!p) { show({ status: "cannot", tested }); return; }
        points.push({ n, ms: p.ms, ...(p.error && { error: p.error, says: lastLine(p.stderr || p.error) }) });
        if (!here.current || !goOn(points)) break;
      }
      show({ status: "grown", tested, points, growth, total: ran.total });
    } catch (err) {
      show({ status: "error", tested, message: err.message });
    }
  }

  const { status } = state;
  const testing = status === "small" || status === "growing";
  const old = !testing && status !== "idle" && state.tested !== code;
  return (
    <section aria-labelledby="harder" className="border-t border-white/[0.08] pt-4">
      <h2 id="harder" className="text-[16px] font-medium text-white">Test it harder</h2>
      {status === "idle" && <p className="mt-1 leading-relaxed text-[#cdc9ec]">Looks for the smallest input your code gets wrong. If there is none, it measures how much slower your code gets as the input grows.</p>}
      <button type="button" onClick={go} disabled={busy || testing}
        className="mt-3 flex min-h-10 items-center gap-2 rounded-full border border-white/30 px-4 text-[15px] font-medium text-white hover:bg-white/10 disabled:opacity-60">
        {testing && <Activity size={13} aria-hidden="true" className="animate-spin" />}
        {state.starting ? "Starting Python in your browser…" : status === "small" ? "Trying small inputs…" : status === "growing" ? "Measuring larger inputs…" : status === "idle" ? "Test my code" : "Test it again"}
      </button>
      <div aria-live="polite" className="mt-4">
        {old && <p className="mb-3 text-amber-200">You've changed your code since this test.</p>}
        {status === "broken" && <Broken {...state} onStep={onStep} onGoToLine={onGoToLine} />}
        {status === "right" && <p className="leading-relaxed text-emerald-300">Right on all {state.total} small inputs. This problem has no larger ones to time.</p>}
        {status === "cannot" && <p className="leading-relaxed text-[#cdc9ec]">This test runs in your browser's Python, which isn't ready or can't run this program. Run and Submit still work.</p>}
        {status === "error" && <p className="text-rose-200">The test didn't start. {state.message}</p>}
      </div>
      {(status === "grown" || (status === "growing" && state.points.length > 0)) && <Growth points={state.points} growth={state.growth} finished={status === "grown"} />}
    </section>
  );
}
