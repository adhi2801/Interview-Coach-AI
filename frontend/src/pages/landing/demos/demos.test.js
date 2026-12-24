import { describe, expect, it } from "vitest";
import { loadMicroPython } from "@micropython/micropython-webassembly-pyscript/micropython.mjs";
import { COMPANY_SIM_DATA, DEMO_KEYS } from "../content";
import { PUSHBACK } from "./pushback";
import { BUG_LINE, CASES, FIXED, STARTER, harness } from "./pyHarness";
import { countWords, findFillers, markFillers, paceOf } from "./speech";

const said = (text) => findFillers(text).map(([a, b]) => text.slice(a, b).toLowerCase());

// The sentences of backend/tests/test_confidence_coach.py: same input, same count.
describe("filler rules match the backend's", () => {
  it("leaves ordinary uses alone", () => {
    expect(said("So the cache sits in front of the database, and structures like a trie help. The right index matters. What kind of lock? I actually measured it.")).toEqual([]);
  });
  it("counts real fillers", () => {
    expect(said("Um, so, I'd, like, use a queue, you know, and uh, it's kind of fast, right?").sort()).toEqual(["kind of", "like", "right", "so", "uh", "um", "you know"]);
  });
  it("counts stretched ones", () => {
    expect(said("Ummm, uhh, hmm, erm")).toHaveLength(4);
    expect(said("uhm")).toHaveLength(1);
  });
  it("marking loses no text", () => {
    const text = "Um, so, it's sort of done, you know.";
    expect(markFillers(text).map((p) => p.text).join("")).toBe(text);
  });
  it("works out pace", () => {
    expect(countWords(" a  b c ")).toBe(3);
    expect(paceOf(50, 30)).toBe(100);
  });
});

describe("the coding demo's bug is real", () => {
  const run = async (code) => {
    const out = [];
    const python = await loadMicroPython({ stdout: (l) => out.push(l) });
    return CASES.map((c) => { python.runPython(harness(code, c.args)); return out.at(-1) === c.want; });
  };
  it("the starting code passes the samples and fails one hidden test", async () => {
    expect(STARTER.split("\n")[BUG_LINE - 1]).toContain("seen.get");
    expect(await run(STARTER)).toEqual([true, true, false, true]);
  });
  it("the fix passes everything", async () => {
    expect(await run(FIXED)).toEqual([true, true, true, true]);
  });
});

it("every company has three answers, and each reply quotes words that were said", () => {
  for (const k of DEMO_KEYS) {
    expect(COMPANY_SIM_DATA[k].ask).toBeTruthy();
    expect(PUSHBACK[k]).toHaveLength(3);
    for (const o of PUSHBACK[k]) expect(o.say).toContain(o.hit);
  }
});
