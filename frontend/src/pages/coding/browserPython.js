// Runs the examples in the browser's own Python. `run` returns what
// POST /coding/run returns, or null when the judge should do it instead.

import { needsJudge, sameOutput } from "./pyExamples";

export const LIMIT_MS = 10_000; // for one example, as on the judge
export const WAIT_MS = 6_000; // for the download, before the judge is asked

const spawnWorker = () => new Worker(new URL("./pyWorker.js", import.meta.url), { type: "module" });

export function createBrowserPython(spawn = spawnWorker) {
  let worker = null, ready = null, listen = null;

  function stop() {
    worker?.terminate();
    worker = null;
    listen?.({ type: "failed" });
  }

  function warm() {
    if (worker || navigator.connection?.saveData) return;
    const w = spawn();
    worker = w;
    ready = new Promise((resolve) => {
      const hear = (message) => {
        if (w !== worker) return;
        if (message.type === "ready") resolve(true);
        else if (message.type === "failed") { resolve(false); stop(); }
        else listen?.(message);
      };
      w.onmessage = ({ data }) => hear(data);
      w.onerror = () => hear({ type: "failed" });
    });
  }

  async function run(code, examples) {
    warm();
    if (!worker || !examples.length) return null;
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(false), WAIT_MS); });
    const loaded = await Promise.race([ready, late]);
    clearTimeout(timer);
    if (!loaded || !worker) return null;

    const results = [];
    const add = (r) => {
      const { input, expected_output: expected } = examples[results.length];
      results.push({ input, expected: expected.trim(), actual: r.stdout.trim(), stderr: r.stderr, passed: r.ok && sameOutput(r.stdout, expected) });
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

  return { warm, run, stop };
}
