import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetAwake, isWaking, whenAwake } from "./wake";

beforeEach(() => { forgetAwake(); vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

it("asks an awake server once and says nothing", async () => {
  const probe = vi.fn(async () => ({ status: "ok" }));
  await Promise.all([whenAwake(probe), whenAwake(probe)]);
  await whenAwake(probe);
  expect(probe).toHaveBeenCalledTimes(1);
  expect(isWaking()).toBe(false);
});

it("waits for a sleeping server, and says so while it does", async () => {
  let up = false;
  let through = false;
  const probe = vi.fn(async () => { if (!up) throw new Error("502"); return { status: "ok" }; });
  const waiting = whenAwake(probe).then(() => { through = true; });
  await vi.advanceTimersByTimeAsync(1000);
  expect(isWaking()).toBe(false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([through, isWaking()]).toEqual([false, true]);
  up = true;
  await vi.advanceTimersByTimeAsync(3000);
  await waiting;
  expect([through, isWaking()]).toEqual([true, false]);
});

it("does not take the host's own page for an answer, and gives up in the end", async () => {
  const waiting = whenAwake(async () => "<html>starting</html>");
  await vi.advanceTimersByTimeAsync(160_000);
  await waiting;
  expect(isWaking()).toBe(false);
});
