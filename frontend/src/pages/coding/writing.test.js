import { describe, expect, it } from "vitest";
import { codeAt, createWriting, howLong, lineAt, moments, splice } from "./writing";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe("recording", () => {
  it("rebuilds every version exactly, whatever the edits", () => {
    const w = createWriting(memory());
    w.open("p", "python", "start");
    let seed = 7;
    const rand = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const seen = ["start"];
    for (let i = 0; i < 400; i++) {
      const now = seen.at(-1), at = rand(now.length + 1);
      const next = now.slice(0, at) + ["a", "aa", "\n", "", "é😀"][rand(5)] + now.slice(at + rand(4));
      w.change("p", "python", next, i);
      if (next !== now) seen.push(next);
    }
    const rec = w.get("p", "python");
    expect(rec.changes).toHaveLength(seen.length - 1);
    seen.forEach((text, i) => expect(codeAt(rec, i)).toBe(text));
  });

  it("keeps one change small, also inside repeated letters", () => {
    expect(splice("aaa", "aaaa", 5)).toEqual([5, 3, 0, "a"]);
    expect(splice("print(x)", "print(y)", 5)).toEqual([5, 6, 1, "y"]);
  });

  it("survives a reload, and starts again when the code is not the one it knows", () => {
    const store = memory(), w = createWriting(store);
    w.open("p", "java", "a");
    w.change("p", "java", "ab", 1);
    w.save("p", "java");
    expect(createWriting(store).open("p", "java", "ab").changes).toHaveLength(1);
    expect(createWriting(store).open("p", "java", "other").changes).toHaveLength(0);
  });

  it("works when the browser refuses to store anything", () => {
    const refuse = () => { throw new Error("blocked"); };
    const w = createWriting({ getItem: refuse, setItem: refuse });
    w.open("p", "cpp", "a");
    w.change("p", "cpp", "b", 1);
    w.save("p", "cpp");
    expect(w.get("p", "cpp").changes).toHaveLength(1);
  });
});

it("names the pauses, pastes and runs, in order", () => {
  const rec = { start: "", began: 0, changes: [[90_000, 0, 0, "a"], [91_000, 1, 0, "b"], [200_000, 2, 0, "x".repeat(30) + "\n" + "y".repeat(30)]],
    marks: [{ kind: "run", passed: 1, total: 3, when: 95_000 }] };
  expect(moments(rec).map((m) => [m.kind, m.at])).toEqual([["before", 0], ["run", 2], ["pause", 2], ["paste", 3]]);
  expect(moments(rec)[2].ms).toBe(105_000);
});

it("says how long in words", () => {
  expect([4000, 60_000, 250_000, 900_000, 3_900_000].map(howLong)).toEqual(["4 s", "1 min", "4 min 10 s", "15 min", "1 h 5 min"]);
  expect(lineAt("a\nb\nc", 4)).toBe(3);
});
