import { loadPyodide } from "pyodide";
import { beforeAll, expect, it } from "vitest";
import { SETUP } from "./pyExamples";
import { TRACE_SETUP, traceExample } from "./pyTrace";
import { afterCall, callsAt, chainOf, changedItems, outsideOnly, pointers, printedAt, readSteps, repeatedRows, runsByLine, sentence, sharedWith, short, treeOf } from "./steps";

let python;
beforeAll(async () => { python = await loadPyodide(); python.runPython(SETUP); python.runPython(TRACE_SETUP); }, 60_000);
function run(code, input = "") {
  const trace = traceExample(python, code, input);
  const steps = readSteps(trace);
  return { trace, steps, says: steps.map((_, i) => sentence(trace, steps, i)), end: steps.at(-1).vars };
}

it("says what each line did", () => {
  const { says } = run("n = int(input())\nn += 1\nprint(n)", "4");
  expect(says).toEqual(["Line 1 runs first.", "Line 1 ran: n is 4. Line 2 is next.", "Line 2 ran: n is now 5. Line 3 is next.", "Line 3 ran. The program ends."]);
});
it("says what a call was given, what it returned and where it failed", () => {
  const { says, trace, steps } = run("def half(x):\n    return x // 2\na = half(9)\n[][a]");
  expect(says).toContain("half is called with x = 9.");
  expect(says).toContain("half returns 4.");
  expect(says).toContain("Back from half: a is 4. Line 4 is next.");
  expect(says.at(-1)).toBe("Line 4 stops the program. IndexError: list index out of range");
  const inside = steps.findIndex((s) => s.kind === "call");
  expect(callsAt(trace, steps[inside])).toEqual(["half"]);
  expect(steps[afterCall(trace, steps, inside)].line).toBe(4);
  expect(afterCall(trace, steps, 0)).toBeNull();
});
it("remembers where each value was last set", () => {
  const { steps } = run("a = 1\nb = 2\na = 3\nc = 4");
  const { a, b } = steps.at(-1).vars;
  expect([a, b].map((v) => steps[v.at - 1].line)).toEqual([3, 2]);
  expect(a.was).toEqual(["n", "1"]);
});
it("writes values as Python does", () => {
  const { end } = run("from collections import deque, Counter\na = [1, 'it\\'s', None]\nb = (1,)\nc = {'k': [1]}\nd = set()\ne = deque([1])\nf = Counter('aa')\ng = list(range(500))\nh = [[1, 2], []]");
  expect(["a", "b", "c", "d", "e", "f", "h"].map((k) => short(end[k].value))).toEqual(["[1, 'it\\'s', None]", "(1,)", "{'k': [1]}", "set()", "deque([1])", "Counter({'a': 2})", "[[1, 2], []]"]);
  expect(short(end.g.value, 20)).toHaveLength(20);
});
it("marks only the items that changed", () => {
  const { steps } = run("g = [[0, 0], [0, 0]]\ng[1][0] = 5\na = [1]\na.append(2)\nd = {1: 2}\nd[3] = 4\nx = 1");
  const change = (name) => { const v = steps.flatMap((s) => s.changed).findLast((c) => c.name === name); return [...changedItems(v.value, v.was)]; };
  expect(["g", "a", "d"].map(change)).toEqual([["1,0"], ["1"], ["1"]]);
});
it("points index variables at their list", () => {
  const { trace, end } = run("a = [3, 4]\ng = [[1]]\nlo, hi, r, c = 0, 2, 0, 0\nx = a[lo], a[hi - 1], g[r][c]");
  expect(pointers(trace, "a", end)).toEqual({ rows: [["lo", 0], ["hi", 2]], columns: [] });
  expect(pointers(trace, "g", end)).toEqual({ rows: [["r", 0]], columns: [["c", 0]] });
});
it("notices two names for one list, and a grid made of one row", () => {
  const { end } = run("a = []\nb = a\nc = []\ng = [[0] * 2] * 3\nok = [[0] * 2 for _ in range(3)]");
  expect([sharedWith("a", end), sharedWith("c", end)]).toEqual([["b"], []]);
  expect([repeatedRows(end.g.value), repeatedRows(end.ok.value)]).toEqual([true, false]);
});
it("puts both ends of a midpoint on the list", () => {
  for (const half of ["(lo + hi) // 2", "lo + (hi - lo) // 2", "(lo + hi) >> 1"]) expect(run(`a = [1]\nlo = hi = 0\nmid = ${half}\nx = a[mid]`).trace.indexes.a[0]).toEqual(["mid", "hi", "lo"]);
  expect(run("a = [1, 2]\nn = k = 1\nm = n * k // 2\nx = a[m]").trace.indexes.a[0]).toEqual(["m"]);
});
it("shows an argument once, not again as the variable it came from", () => {
  const { steps } = run("a = [1]\nb = 2\nn = 5\ndef f(a, n):\n    return n\nf(a, 6)");
  expect(Object.keys(outsideOnly(steps.find((s) => s.kind === "call")))).toEqual(["b", "n"]);
});
it("counts lines and shows only what was printed so far", () => {
  const { trace, steps } = run("for i in range(3):\n    print('é', i)");
  expect(Object.fromEntries(Object.entries(runsByLine(steps)).map(([l, at]) => [l, at.length]))).toEqual({ 1: 4, 2: 3 });
  expect(printedAt(trace, steps.filter((s) => s.line === 1)[1])).toBe("é 0\n");
});
it("lays out trees and linked lists", () => {
  const { end } = run(`class T:
    def __init__(self, v, left=None, right=None):
        self.val, self.left, self.right = v, left, right
class N:
    def __init__(self, v): self.val, self.next = v, None
t = T(2, T(1), T(3))
a, b = N(7), N(8)
a.next = b
c = N(9); c.next = c`);
  const tree = treeOf(end.t.value);
  expect(tree.nodes.map((n) => [n.label, n.x, n.y])).toEqual([["1", 0, 1], ["2", 1, 0], ["3", 2, 1]]);
  expect(tree.edges).toHaveLength(2);
  expect(chainOf(end.a.value)).toMatchObject({ items: [{ label: "7" }, { label: "8" }], loop: null, more: false });
  expect(chainOf(end.c.value).loop).toBe("9");
  expect([treeOf(end.a.value), chainOf(end.t.value)]).toEqual([null, null]);
});
