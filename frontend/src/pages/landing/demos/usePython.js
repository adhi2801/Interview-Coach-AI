import { useCallback, useEffect, useRef, useState } from "react";

const LIMIT_MS = 3000; // for the code itself; the download is not counted

// status: idle | loading | running | done | slow (stopped at the limit) | failed
export function usePython(cases) {
  const worker = useRef(null);
  const ready = useRef(null);
  const timer = useRef(0);
  const [state, setState] = useState({ status: "idle", results: null });

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const warm = useCallback(() => {
    if (worker.current) return;
    const w = new Worker(new URL("./pyWorker.js", import.meta.url), { type: "module" });
    worker.current = w;
    ready.current = new Promise((resolve, reject) => {
      w.onerror = reject;
      w.onmessage = ({ data }) => {
        if (data.type === "ready") resolve();
        else if (data.type === "failed") reject(new Error("engine"));
        else {
          clearTimeout(timer.current);
          setState({ status: "done", results: data.results });
        }
      };
    });
    ready.current.catch(() => {}); // reported by run()
  }, []);

  const run = useCallback(async (code) => {
    warm();
    setState({ status: "loading", results: null });
    const w = worker.current;
    try {
      await ready.current;
    } catch {
      stop();
      setState({ status: "failed", results: null });
      return;
    }
    if (worker.current !== w) return; // left the tab meanwhile
    setState({ status: "running", results: null });
    timer.current = setTimeout(() => {
      stop();
      setState({ status: "slow", results: null });
    }, LIMIT_MS);
    w.postMessage({ code, cases: cases.map((c) => c.args) });
  }, [cases, stop, warm]);

  const reset = useCallback(() => setState({ status: "idle", results: null }), []);
  return { ...state, run, warm, reset };
}
