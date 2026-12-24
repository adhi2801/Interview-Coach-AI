// Runs a visitor's Python in this browser, off the main thread. A worker so
// an endless loop can be stopped (the page terminates it) and never freezes
// the page. MicroPython is about 230 KB and is fetched on the first run only.

import { loadMicroPython } from "@micropython/micropython-webassembly-pyscript/micropython.mjs";
import wasmUrl from "@micropython/micropython-webassembly-pyscript/micropython.wasm?url";
import { harness } from "./pyHarness";

let lines = [];
const engine = loadMicroPython({ url: wasmUrl, stdout: (line) => lines.push(line) });
engine.then(() => postMessage({ type: "ready" }), () => postMessage({ type: "failed" }));

onmessage = async ({ data: { code, cases } }) => {
  const python = await engine;
  const results = cases.map((args) => {
    lines = [];
    try {
      python.runPython(harness(code, args));
      return { value: lines.at(-1) };
    } catch (e) {
      // The last line of a traceback says what went wrong.
      const text = String(e.message).trim().split("\n");
      const at = [...text].reverse().find((l) => /line \d+/.test(l))?.match(/line (\d+)/)?.[1];
      return { error: text.at(-1), line: at ? Number(at) : null };
    }
  });
  postMessage({ type: "done", results });
};
