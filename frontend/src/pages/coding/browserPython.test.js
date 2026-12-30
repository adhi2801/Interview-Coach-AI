import { readFileSync } from "node:fs";
import { loadPyodide, version } from "pyodide";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createBrowserPython, LIMIT_MS, PATIENT_MS, WAIT_MS } from "./browserPython";
import { firstDifference, needsJudge, runExample, sameOutput, SETUP } from "./pyExamples";

describe("the real engine", () => {
  let python;
  beforeAll(async () => { python = await loadPyodide(); python.runPython(SETUP); }, 60_000);
  const run = (code, input = "") => runExample(python, code, input);

  it("is the version the page downloads", () => {
    expect(readFileSync("src/pages/coding/pyWorker.js", "utf8")).toContain(`/v${version}/`);
  });
  it.each([
    ["input()", "print(sum(map(int, input().split())))"],
    ["sys.stdin", "import sys\nprint(sum(int(x) for l in sys.stdin for x in l.split()))"],
    ["the raw buffer", "import sys\nprint(sum(map(int, sys.stdin.buffer.read().split())))"],
    ["file 0", "print(sum(map(int, open(0).read().split())))"],
    ["a main guard", "def main():\n    print(sum(map(int, input().split())))\nif __name__ == '__main__':\n    main()"],
    ["a dataclass", "from dataclasses import dataclass\n@dataclass\nclass P:\n    a: int\nprint(P(sum(map(int, input().split()))).a)"],
  ])("reads the example through %s, twice in a row", (_, code) => {
    for (const [input, sum] of [["1 2", "3"], ["4 5", "9"]]) expect(run(code, input)).toEqual({ stdout: `${sum}\n`, stderr: "", ok: true });
  });
  it("says where it went wrong, in the person's own lines", () => {
    const r = run("x = 1\nprint(y)");
    expect(r.ok).toBe(false);
    expect(r.stderr).toContain('File "main.py", line 2');
    expect(r.stderr).toContain("NameError");
    expect(r.stderr).not.toContain("run_example");
  });
  it("reports a syntax error and an exit code", () => {
    expect(run("def f(:").stderr).toContain("SyntaxError");
    expect(run("import sys\nsys.exit(3)")).toMatchObject({ ok: false, stderr: "Exited with code 3" });
    expect(run("import sys\nprint(1)\nsys.exit()")).toMatchObject({ ok: true, stdout: "1\n" });
  });
  it("nothing is left over for the next example", () => {
    run("import sys\nsys.setrecursionlimit(5000)\nleft_over = 1");
    expect(run("import sys\nprint('left_over' in globals(), sys.getrecursionlimit())").stdout).toBe("False 1000\n");
  });
  it("stops endless printing", () => { expect(run("while True: print('x' * 1000)").stderr).toContain("more than 1 MB"); });
  it("leaves to the judge what a browser can't do", () => {
    expect(needsJudge(run("import threading\nthreading.Thread(target=print).start()").stderr)).toBe(true);
    expect(needsJudge(run("import numpy").stderr)).toBe(true);
    expect(needsJudge(run("print(1 / 0)").stderr)).toBe(false);
  });
});

it("compares output as the judge does", () => {
  expect(sameOutput("1 2 \r\n3\n\n", "1 2\n3")).toBe(true);
  expect(sameOutput("1  2", "1 2")).toBe(false);
  expect(sameOutput("1\n\n2", "1\n2")).toBe(false);
});

it("finds the first line that differs", () => {
  expect(firstDifference("1\n2 \n", "1\n2")).toBeNull();
  expect(firstDifference("1\n5\n9", "1\n2\n9")).toEqual({ line: 2, got: "5", wanted: "2" });
  expect(firstDifference("1", "1\n2")).toEqual({ line: 2, got: null, wanted: "2" });
  expect(firstDifference("", "3")).toEqual({ line: 1, got: null, wanted: "3" });
});

describe("the runner", () => {
  const EXAMPLES = [{ input: "1", expected_output: "1" }, { input: "2", expected_output: "2" }];
  const workers = [];
  const spawn = () => { const w = { postMessage: vi.fn(), terminate: vi.fn() }; workers.push(w); return w; };
  const say = (w, data) => w.onmessage({ data });
  afterEach(() => { vi.useRealTimers(); workers.length = 0; });
  const soon = async () => { for (let i = 0; i < 12; i++) await null; };

  it("gives the same answer as the server's route", async () => {
    const running = createBrowserPython(spawn).run("code", EXAMPLES);
    say(workers[0], { type: "ready" });
    await soon();
    say(workers[0], { type: "ran", stdout: "1\n", stderr: "", ok: true });
    say(workers[0], { type: "ran", stdout: "5\n", stderr: "", ok: true });
    expect(await running).toEqual({ passed_count: 1, total: 2, results: [
      { input: "1", expected: "1", actual: "1", stderr: "", passed: true }, { input: "2", expected: "2", actual: "5", stderr: "", passed: false }] });
  });
  it("runs one at a time, so two runs never take each other's results", async () => {
    const python = createBrowserPython(spawn);
    const first = python.run("a", EXAMPLES.slice(0, 1));
    const second = python.run("b", EXAMPLES.slice(1));
    await soon();
    say(workers[0], { type: "ready" });
    await soon();
    expect(workers[0].postMessage).toHaveBeenCalledTimes(1);
    say(workers[0], { type: "ran", stdout: "1\n", stderr: "", ok: true });
    expect((await first).results[0].actual).toBe("1");
    await vi.waitFor(() => expect(workers[0].postMessage).toHaveBeenCalledTimes(2));
    say(workers[0], { type: "ran", stdout: "2\n", stderr: "", ok: true });
    expect((await second).results[0].actual).toBe("2");
  });
  it("says when Python itself is still starting, and only then", async () => {
    const python = createBrowserPython(spawn);
    const said = vi.fn();
    const first = python.run("code", EXAMPLES.slice(0, 1), said);
    expect(said.mock.calls).toEqual([[true]]);
    say(workers[0], { type: "ready" });
    await soon();
    expect(said.mock.calls).toEqual([[true], [false]]);
    say(workers[0], { type: "ran", stdout: "1\n", stderr: "", ok: true });
    await first;

    said.mockClear();
    const second = python.run("code", EXAMPLES.slice(0, 1), said);
    await soon();
    expect(said).not.toHaveBeenCalledWith(true);
    say(workers[0], { type: "ran", stdout: "1\n", stderr: "", ok: true });
    await second;
  });
  it("isn't downloaded over a very slow connection, or when data is being saved", () => {
    for (const connection of [{ effectiveType: "2g" }, { effectiveType: "slow-2g" }, { saveData: true, effectiveType: "4g" }]) {
      vi.stubGlobal("navigator", { connection });
      createBrowserPython(spawn).warm();
    }
    vi.unstubAllGlobals();
    expect(workers).toHaveLength(0);
  });
  it("waits longer when there is no judge to ask instead", async () => {
    vi.useFakeTimers();
    const running = createBrowserPython(spawn).run("code", EXAMPLES.slice(0, 1), undefined, PATIENT_MS);
    await vi.advanceTimersByTimeAsync(WAIT_MS + 1);
    say(workers[0], { type: "ready" });
    await vi.advanceTimersByTimeAsync(1);
    say(workers[0], { type: "ran", stdout: "1\n", stderr: "", ok: true });
    expect((await running).passed_count).toBe(1);
  });
  it("times one size, without counting the making of the input", async () => {
    vi.useFakeTimers();
    const python = createBrowserPython(spawn);
    const first = python.grow("code", "make", 8);
    say(workers[0], { type: "ready" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    say(workers[0], { type: "made" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    say(workers[0], { type: "grown", ok: true, ms: 12, stderr: "" });
    expect(await first).toEqual({ ms: 12 });

    const second = python.grow("code", "make", 16);
    await vi.advanceTimersByTimeAsync(1);
    say(workers[0], { type: "made" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS + 1); // once may be the computer's doing
    say(workers[1], { type: "ready" });
    await vi.advanceTimersByTimeAsync(1);
    say(workers[1], { type: "made" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS + 1);
    expect(await second).toEqual({ ms: LIMIT_MS, error: "time" });
    expect(workers).toHaveLength(3); // a fresh one, for the next try
  });
  it("doesn't call code slow because the computer stood still", async () => {
    vi.useFakeTimers();
    const python = createBrowserPython(spawn);
    const once = python.grow("code", "make", 8);
    say(workers[0], { type: "ready" });
    await vi.advanceTimersByTimeAsync(1);
    say(workers[0], { type: "made" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS + 1);
    say(workers[1], { type: "ready" });
    await vi.advanceTimersByTimeAsync(1);
    say(workers[1], { type: "made" });
    say(workers[1], { type: "timed", ms: 30 });
    await vi.advanceTimersByTimeAsync(LIMIT_MS + 1); // stuck while running it again, to be surer
    expect(await once).toEqual({ ms: 30 });
  });
  it("stops an endless loop and is ready for another try", async () => {
    vi.useFakeTimers();
    const running = createBrowserPython(spawn).run("code", EXAMPLES);
    say(workers[0], { type: "ready" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS + 1);
    const { results, passed_count } = await running;
    expect(passed_count).toBe(0);
    expect(results.map((r) => r.stderr)).toEqual(["Time limit exceeded", "Not run, because the example before it took too long."]);
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(workers).toHaveLength(2);
  });
  it("hands over to the judge when it can't load, is slow to load, or gives up", async () => {
    let running = createBrowserPython(spawn).run("code", EXAMPLES);
    say(workers[0], { type: "failed" });
    expect(await running).toBeNull();

    running = createBrowserPython(spawn).run("code", EXAMPLES);
    say(workers[1], { type: "ready" });
    await soon();
    say(workers[1], { type: "failed" });
    expect(await running).toBeNull();

    vi.useFakeTimers();
    running = createBrowserPython(spawn).run("code", EXAMPLES);
    await vi.advanceTimersByTimeAsync(WAIT_MS + 1);
    expect(await running).toBeNull();
    expect(workers[2].terminate).not.toHaveBeenCalled(); // it goes on loading for the next run
  });
});
