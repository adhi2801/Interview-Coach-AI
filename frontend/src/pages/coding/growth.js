// How a program's time grows with its input, from a few measured sizes.

export const LIMIT_S = 10; // what the judge allows one run
const STEADY_MS = 4; // shorter runs are mostly start-up and noise
const ENOUGH_MS = 6000; // a size expected to take this long is worked out, not waited for

/** Sizes to try: up to `top`, each double the one before. They start small
 * so that slow code is measured at several sizes before it gets too slow. */
export function sizesFor(top) {
  const sizes = [];
  for (let n = top; n >= 2 && sizes.length < 11; n = Math.floor(n / 2)) sizes.unshift(n);
  return sizes;
}

/** A time far above the size before it: real for some code, but also what a
 * computer standing still for a moment looks like. Worth measuring again. */
export function jumped(points, point) {
  const last = points.at(-1);
  return Boolean(last && !last.error && !point.error && point.ms > 100 && point.ms > 5 * Math.max(last.ms, 1));
}

/** Whether to go on to the next size after these. */
export function goOn(points) {
  const last = points.at(-1);
  return !last.error && last.ms * (doubling(points) ?? 2) < ENOUGH_MS;
}

/** How many times slower when the size doubles, over the largest sizes; null when the runs are too short to say. */
export function doubling(points) {
  const steady = points.filter((p) => !p.error && p.ms >= STEADY_MS).slice(-5);
  if (steady.length < 2) return null;
  // The straight line that fits best on log scales, so one slow run doesn't decide.
  const x = steady.map((p) => Math.log2(p.n)), y = steady.map((p) => Math.log2(p.ms));
  const mid = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const mx = mid(x), my = mid(y);
  const slope = x.reduce((sum, v, i) => sum + (v - mx) * (y[i] - my), 0) / x.reduce((sum, v) => sum + (v - mx) ** 2, 0);
  return Math.max(1, 2 ** slope);
}

/**
 * What the measurements mean for this problem. `growth` is the problem's own:
 * { top, unit, doubling } with the reference solution's figure.
 *   failed   it stopped with an error at a size
 *   slow     the largest size would pass the time limit
 *   steeper  it fits, but slows down clearly faster than the reference does
 *   good     nothing to fix
 */
export function verdict(points, growth) {
  const failed = points.find((p) => p.error);
  if (failed) return { kind: failed.error === "time" ? "slow" : "failed", n: failed.n, seconds: null };
  const last = points.at(-1);
  const times = doubling(points);
  const measured = last.n >= growth.top;
  const seconds = (last.ms / 1000) * (measured ? 1 : (times ?? 2) ** Math.log2(growth.top / last.n));
  if (seconds > LIMIT_S) return { kind: "slow", n: growth.top, seconds, times, measured };
  // A ratio needs runs long enough to trust, and a gap no noise explains.
  const steeper = times !== null && last.ms >= 150 && times > growth.doubling * 1.45;
  return { kind: steeper ? "steeper" : "good", n: growth.top, seconds, times, measured };
}

export function inWords(seconds) {
  if (seconds < 0.01) return "under 0.01 s";
  if (seconds < 1) return `${seconds.toFixed(2)} s`;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
}
