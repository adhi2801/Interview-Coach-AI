import { expect, it } from "vitest";
import { doubling, goOn, inWords, jumped, sizesFor, verdict } from "./growth";

const curve = (f, sizes) => sizes.map((n) => ({ n, ms: f(n) }));
const linear = { top: 50_000, unit: "values", doubling: 2.1 };

it("doubles up to the top size", () => {
  expect(sizesFor(50_000)).toEqual([48, 97, 195, 390, 781, 1562, 3125, 6250, 12_500, 25_000, 50_000]);
  expect(sizesFor(20)).toEqual([2, 5, 10, 20]);
});

it("reads the growth off the curve", () => {
  expect(doubling(curve((n) => n / 100, sizesFor(50_000)))).toBeCloseTo(2, 1);
  expect(doubling(curve((n) => n * n / 1e5, sizesFor(50_000)))).toBeCloseTo(4, 1);
  expect(doubling(curve(() => 0.5, sizesFor(500)))).toBeNull();
});

it("judges by the limit first, then by the reference", () => {
  expect(verdict(curve((n) => n / 100, sizesFor(50_000)), linear).kind).toBe("good");
  // n squared: 2 s at 6,250, so the largest was never run: 128 s.
  const slow = verdict(curve((n) => n * n / 19_531, [1562, 3125, 6250]), linear);
  expect(slow).toMatchObject({ kind: "slow", measured: false });
  expect(slow.seconds).toBeCloseTo(128, 0);
  expect(verdict(curve((n) => n * n / 1e6, sizesFor(50_000)), linear)).toMatchObject({ kind: "steeper", measured: true });
  // n squared is what this one takes.
  expect(verdict(curve((n) => n * n / 1000, sizesFor(1000)), { top: 1000, unit: "letters", doubling: 4.4 }).kind).toBe("good");
  // Too fast for a ratio to mean anything.
  expect(verdict(curve((n) => (n / 500) ** 2 * 20, sizesFor(500)), { top: 500, unit: "nodes", doubling: 1.9 }).kind).toBe("good");
});

it("stops at an error or a long run", () => {
  expect(goOn([{ n: 1, ms: 3 }])).toBe(true);
  expect(goOn([{ n: 1, ms: 3500 }])).toBe(false);
  expect(goOn([{ n: 1, ms: 500 }, { n: 2, ms: 2000 }])).toBe(false); // the next one would take 8 s
  expect(verdict([{ n: 2, ms: 1 }, { n: 4, ms: 9, error: "RecursionError" }], linear)).toMatchObject({ kind: "failed", n: 4 });
  expect(verdict([{ n: 2, ms: 1 }, { n: 4, ms: 10_000, error: "time" }], linear).kind).toBe("slow");
});

it("says times in words", () => {
  expect([0.001, 0.34, 4.21, 42].map(inWords)).toEqual(["under 0.01 s", "0.34 s", "4.2 s", "42 s"]);
});

it("measures a sudden jump again, not a steady climb", () => {
  expect(jumped([{ n: 100, ms: 2 }], { ms: 900 })).toBe(true);
  expect(jumped([{ n: 100, ms: 100 }], { ms: 410 })).toBe(false); // two nested loops
  expect(jumped([{ n: 100, ms: 1 }], { ms: 60 })).toBe(false); // too short to matter
  expect(jumped([], { ms: 900 })).toBe(false);
});
