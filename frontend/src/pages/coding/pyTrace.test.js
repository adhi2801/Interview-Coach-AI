import { loadPyodide } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { runExample, SETUP } from "./pyExamples";
import { MAX_STEPS, TRACE_SETUP, traceExample } from "./pyTrace";

let python;
beforeAll(async () => { python = await loadPyodide(); python.runPython(SETUP); python.runPython(TRACE_SETUP); }, 60_000);
const trace = (code, input = "") => traceExample(python, code, input);
const last = (t, name) => t.steps.reduce((v, s) => (name in s.c ? s.c[name] : v), undefined);

describe("recording a run", () => {
  it("keeps each line in order with only what changed", () => {
    const t = trace("total = 0\nfor x in map(int, input().split()):\n    total += x\nprint(total)", "2 5");
    expect(t.steps.map((s) => [s.k, s.l])).toEqual([["line", 1], ["line", 2], ["line", 3], ["line", 2], ["line", 3], ["line", 2], ["line", 4], ["end", 4]]);
    expect(t.steps.map((s) => Object.keys(s.c))).toEqual([[], ["total"], ["x"], ["total"], ["x"], ["total"], [], []]);
    expect(t.stdout).toBe("7\n");
    expect(t.steps.map((s) => s.o)).toEqual([0, 0, 0, 0, 0, 0, 0, 2]);
  });
  it("prints what an ordinary run prints", () => {
    const code = "import sys\nfrom functools import lru_cache\n@lru_cache(None)\ndef f(n):\n    return n if n < 2 else f(n-1) + f(n-2)\nfor line in sys.stdin:\n    print(f(int(line)), sorted({3, 1}), [c for c in 'ab'])";
    expect(trace(code, "9\n12").stdout).toBe(runExample(python, code, "9\n12").stdout);
  });
  it("follows calls, returns and the variables a function shares", () => {
    const t = trace("def main():\n    seen = []\n    def go(n):\n        seen.append(n)\n        return n and go(n - 1)\n    go(1)\nmain()");
    expect(t.frames).toEqual([{ name: "", up: null }, { name: "main", up: 0 }, { name: "go", up: 1 }, { name: "go", up: 2 }]);
    expect(t.steps.filter((s) => s.k === "return").map((s) => [s.f, s.v])).toEqual([[3, ["n", "0"]], [2, ["n", "0"]], [1, ["n", "None"]]]);
    const inner = t.steps.findLast((s) => s.f === 3 && s.c.seen);
    expect(inner.c.seen.slice(3)).toEqual([2, [["n", "1"], ["n", "0"]]]);
  });
  it("ends on the line that failed, inside the function that failed", () => {
    const t = trace("def f(a):\n    return a[5]\ntry:\n    int('x')\nexcept ValueError:\n    pass\nf([1])");
    expect(t.steps.at(-1)).toMatchObject({ k: "error", l: 2, f: 1, v: "IndexError: list index out of range" });
    expect(t.steps.filter((s) => s.k === "return")).toEqual([]);
    expect(trace("def f(:")).toMatchObject({ steps: [], cut: null, stderr: expect.stringContaining("SyntaxError") });
  });
  it("stops at the limit and says so, and the next run is not affected", () => {
    const t = trace("n = 0\nwhile True:\n    n += 1");
    expect([t.cut, t.steps.length, t.stderr]).toEqual(["steps", MAX_STEPS, ""]);
    expect(trace("x = 1").steps).toHaveLength(2);
    expect(runExample(python, "import sys\nprint(sys.gettrace(), sys.getrecursionlimit())", "").stdout).toBe("None 1000\n");
  });
  it("draws objects without calling the person's code", () => {
    const t = trace("class Node:\n    def __init__(self, v, next=None):\n        self.v, self.next = v, next\n    def __repr__(self):\n        print('called')\n        return 'N'\na = Node(1, Node(2))\na.next.next = a");
    expect(t.stdout).toBe("");
    const [, cls, id, fields] = last(t, "a");
    expect([cls, fields[0]]).toEqual(["Node", ["v", ["n", "1"]]]);
    expect(fields[1][1][3][1][1].slice(0, 3)).toEqual(["r", "Node", id]); // round to the start again
  });
  it("shows that rows are one and the same list", () => {
    const [, , , , rows] = last(trace("grid = [[0] * 2] * 2\ngrid[0][0] = 1"), "grid");
    expect(rows[0][2]).toBe(rows[1][2]);
    const apart = last(trace("grid = [[0] * 2 for _ in range(2)]"), "grid")[4];
    expect(apart[0][2]).not.toBe(apart[1][2]);
  });
  it("copies the start of something large, and its real size", () => {
    const v = last(trace("big = list(range(100000))\nhuge = 10 ** 9000\nname = 'x' * 5000"), "big");
    expect([v[3], v[4].length]).toEqual([100000, 80]);
  });
  it("knows which names are positions", () => {
    expect(trace("a = [1, 2]\ng = [[1]]\ni = r = c = 0\nx = a[i + 1], g[r][c], a[i:], a[x if 0 else 0]").indexes).toEqual({ a: [["i"], []], g: [["r"], ["c"]] });
  });
  it("handles deep recursion as an ordinary run does", () => {
    const code = (n) => `def f(n):\n    return 0 if n == 0 else 1 + f(n - 1)\nprint(f(${n}))`;
    expect(trace(code(900)).stdout).toBe("900\n");
    expect(trace(code(5000)).stderr).toContain("RecursionError");
  });
});
