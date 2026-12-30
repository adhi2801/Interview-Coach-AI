// Python 3.14 in this browser, off the main thread, so an endless loop can be
// stopped and never freezes the page. About 6 MB, kept by the browser's cache.

import { runExample, SETUP } from "./pyExamples";
import { TRACE_SETUP, traceExample } from "./pyTrace";

// The same version as the pyodide package the tests run on.
const HOME = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";

const engine = import(/* @vite-ignore */ `${HOME}pyodide.mjs`)
  .then(({ loadPyodide }) => loadPyodide({ indexURL: HOME }))
  .then((python) => { python.runPython(SETUP); return python; });
engine.then(() => postMessage({ type: "ready" }), () => postMessage({ type: "failed" }));

let canTrace = false;

onmessage = async ({ data: { code, inputs, trace, grow } }) => {
  const python = await engine;
  try {
    if (trace) {
      if (!canTrace) python.runPython(TRACE_SETUP);
      canTrace = true;
      postMessage({ type: "traced", trace: traceExample(python, code, inputs[0]) });
      return;
    }
    if (grow) {
      const input = python.globals.get("make_input")(grow.make, grow.n);
      postMessage({ type: "made" }); // the clock starts here, not while the input is being built
      const once = () => { const from = performance.now(); return { ...runExample(python, code, input), ms: performance.now() - from }; };
      let best = once();
      if (best.ok) postMessage({ type: "timed", ms: best.ms });
      // The quickest of a few: whatever else the computer is doing only adds time.
      for (let more = best.ms < 200 ? 3 : best.ms < 800 ? 1 : 0; best.ok && more; more--) {
        const again = once();
        if (again.ok && again.ms < best.ms) postMessage({ type: "timed", ms: (best = again).ms });
      }
      postMessage({ type: "grown", ok: best.ok, ms: best.ms, stderr: best.stderr });
      return;
    }
    for (const input of inputs) {
      const from = performance.now();
      const ran = runExample(python, code, input);
      postMessage({ type: "ran", ...ran, ms: performance.now() - from });
    }
  } catch {
    postMessage({ type: "failed" }); // the engine itself gave up, for example on very deep recursion
  }
};
