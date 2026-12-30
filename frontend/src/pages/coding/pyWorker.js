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

onmessage = async ({ data: { code, inputs, trace } }) => {
  const python = await engine;
  try {
    if (trace) {
      if (!canTrace) python.runPython(TRACE_SETUP);
      canTrace = true;
      postMessage({ type: "traced", trace: traceExample(python, code, inputs[0]) });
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
