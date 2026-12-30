// Runs the examples in the browser's own Python. `run` returns what
// POST /coding/run returns, or null when the judge should do it instead.

import { needsJudge, sameOutput } from "./pyExamples";

export const LIMIT_MS = 10_000; // for one example, as on the judge
// From Run until the judge is asked instead. Measured 25 Dec 2026 on a laptop:
// 4 s to start with the files already here, 6 to 14 s on a first visit.
export const WAIT_MS = 15_000;
// For what only the browser can do, so giving up early would gain nothing.
export const PATIENT_MS = 90_000;

const spawnWorker = () => new Worker(new URL("./pyWorker.js", import.meta.url), { type: "module" });

export function createBrowserPython(spawn = spawnWorker) {
  let worker = null, ready = null, started = false, listen = null;

  function stop() {
    worker?.terminate();
    worker = null;
    listen?.({ type: "failed" });
  }

  function warm() {
    const { saveData, effectiveType = "" } = navigator.connection || {};
    if (worker || saveData || effectiveType.endsWith("2g")) return;
    const w = spawn();
    worker = w;
    started = false;
    ready = new Promise((resolve) => {
      const hear = (message) => {
        if (w !== worker) return;
        if (message.type === "ready") { started = true; resolve(true); }
        else if (message.type === "failed") { resolve(false); stop(); }
        else listen?.(message);
      };
      w.onmessage = ({ data }) => hear(data);
      w.onerror = () => hear({ type: "failed" });
    });
  }

  // `onStarting(true)` when the person has to wait for Python itself.
  async function begin(onStarting = () => {}, wait = WAIT_MS) {
    warm();
    if (!worker) return false;
    if (!started) onStarting(true);
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(false), wait); });
    const loaded = await Promise.race([ready, late]);
    clearTimeout(timer);
    onStarting(false);
    return Boolean(loaded && worker);
  }

  async function runNow(code, examples, onStarting, wait) {
    if (!examples.length || !(await begin(onStarting, wait))) return null;
    let timer;
    const results = [];
    const add = (r) => {
      const { input, expected_output: expected } = examples[results.length];
      results.push({ input, expected: expected.trim(), actual: r.stdout.trim(), stderr: r.stderr, passed: r.ok && sameOutput(r.stdout, expected), ...(r.ms != null && { ms: r.ms }) });
    };
    const finished = await new Promise((resolve) => {
      const tooSlow = () => {
        listen = null;
        stop();
        add({ stdout: "", ok: false, stderr: "Time limit exceeded" });
        while (results.length < examples.length) add({ stdout: "", ok: false, stderr: "Not run, because the example before it took too long." });
        warm(); // ready for the next try
        resolve(true);
      };
      timer = setTimeout(tooSlow, LIMIT_MS);
      listen = (message) => {
        clearTimeout(timer);
        if (message.type !== "ran" || needsJudge(message.stderr)) { listen = null; resolve(false); return; }
        add(message);
        if (results.length === examples.length) { listen = null; resolve(true); } else timer = setTimeout(tooSlow, LIMIT_MS);
      };
      worker.postMessage({ code, inputs: examples.map((e) => e.input) });
    });
    if (!finished) { stop(); return null; } // it may still be busy with the rest
    return { results, passed_count: results.filter((r) => r.passed).length, total: results.length };
  }

  // The run line by line (pyTrace.js), or null when this browser can't do it.
  async function traceNow(code, input, onStarting) {
    if (!(await begin(onStarting, PATIENT_MS))) return null;
    const traced = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), LIMIT_MS);
      listen = (message) => { clearTimeout(timer); resolve(message.type === "traced" ? message.trace : null); };
      worker.postMessage({ code, inputs: [input], trace: true });
    });
    listen = null;
    if (!traced) { stop(); warm(); }
    return traced && !needsJudge(traced.stderr) ? traced : null;
  }

  // One size, once: { ms }, with an `error` when the code failed or ran out of
  // time, or null when it can't be done.
  async function growOnce(code, make, n) {
    if (!(await begin(undefined, PATIENT_MS))) return null;
    let timer, best = null;
    const point = await new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), LIMIT_MS);
      listen = (message) => {
        if (message.type === "timed") { best = { ms: message.ms }; return; } // one whole run; more may follow
        clearTimeout(timer);
        if (message.type === "made") timer = setTimeout(() => resolve(best ?? { ms: LIMIT_MS, error: "time" }), LIMIT_MS);
        else if (message.type !== "grown" || needsJudge(message.stderr)) resolve(null);
        else resolve({ ms: message.ms, ...(!message.ok && { error: "stopped", stderr: message.stderr }) });
      };
      worker.postMessage({ code, grow: { make, n } });
    });
    listen = null;
    if (!point || point === best || point.error === "time") { stop(); warm(); }
    return point;
  }

  // Sizes are only tried when the code should manage them (goOn in growth.js),
  // so running out of time may be the computer's doing: it has to happen twice.
  async function growNow(code, make, n) {
    const first = await growOnce(code, make, n);
    return first?.error === "time" ? growOnce(code, make, n) : first;
  }

  // One at a time: the examples and the person's own input share the worker.
  let last = null; // null when nothing is running
  const inTurn = (work) => (...args) => {
    const mine = last ? last.then(() => work(...args)) : work(...args);
    const settled = mine.catch(() => {}).then(() => { if (last === settled) last = null; });
    last = settled;
    return mine;
  };

  return { warm, run: inTurn(runNow), trace: inTurn(traceNow), grow: inTurn(growNow), stop };
}
