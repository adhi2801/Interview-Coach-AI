// The calm rules from docs/upgrade/PAGE_RESEARCH.md: nothing moves by itself
// on working pages, the menu shows on laptops, the landing demo goes at the
// visitor's pace, and the topic wall opens folded.
import { test, expect } from "./fixtures";

// Endless animations that are running on something visible.
const endless = (page) => page.evaluate(() => document.getAnimations()
  .filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations === Infinity)
  .filter((a) => { const b = a.effect.target.getBoundingClientRect(); return b.width > 0 && b.bottom > 0 && b.top < innerHeight; })
  .map((a) => a.animationName || "script"));

test.describe("signed in", () => {
  test.use({ history: "rich", viewport: { width: 1180, height: 800 } });

  for (const path of ["/", "/setup", "/replay", "/study-plan", "/settings"]) {
    test(`${path} stays still, with its menu visible on a laptop`, async ({ page, backend: _, signedIn: __ }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Knowledge graph", exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeHidden();
      await expect.poll(() => endless(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1180);
    });
  }
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1536, height: 730 }]) {
  test(`the landing demo goes at the visitor's pace at ${viewport.width}px`, async ({ page, backend: _ }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.mouse.wheel(0, 300);
    const demo = page.locator("#demo");
    await demo.waitFor({ state: "attached" });
    await demo.getByRole("button", { name: "See an example first" }).click();
    await page.mouse.wheel(0, 300); // still gliding when Next is pressed
    const next = demo.getByRole("button", { name: "Next", exact: true });
    for (const part of ["answer", "answer", "scores", "push"]) {
      await next.click();
      await expect(demo.locator(`[data-part="${part}"]`)).toBeInViewport({ ratio: 0.95 });
    }
    await expect(demo.getByText("7.5", { exact: true })).toBeVisible();
    await expect(demo.getByRole("button", { name: "Start again" })).toBeVisible();
  });
}

test("pressing Next before the demo has arrived is not undone by its arrival", async ({ page, backend: _ }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.mouse.wheel(0, 300);
  const demo = page.locator("#demo");
  await demo.waitFor({ state: "attached" });
  await demo.getByRole("button", { name: "See an example first" }).click();
  // Out of view, then pressed: the arrival comes second, every time.
  const resting = () => page.waitForFunction(() => {
    const still = window.wasAt === window.scrollY;
    window.wasAt = window.scrollY;
    return still;
  }, null, { polling: 250 });
  await resting();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await resting();
  await demo.getByRole("button", { name: "Next", exact: true }).evaluate((button) => button.click());
  await expect(demo.getByText("Step 2 of 5")).toBeVisible();
  await expect(demo.locator('[data-part="answer"]')).toBeInViewport({ ratio: 0.95 });
  await expect(demo.getByText("Step 2 of 5")).toBeVisible();
});

test("the topic map opens folded and unfolds on request", async ({ page, backend: _ }) => {
  await page.goto("/");
  await page.mouse.wheel(0, 300);
  const topics = page.locator("#graph button[data-topic]");
  await page.locator("#graph").waitFor({ state: "attached" });
  expect(await topics.count()).toBeLessThan(40);
  await page.getByRole("button", { name: "Show all 93 topics" }).click();
  await expect(topics).toHaveCount(93);
});

test("the interview room shows the time, the question and nothing about your rating", async ({ page, backend: _, signedIn: __ }) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.goto("/setup");
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: /Skip/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Time left")).toBeVisible();
  await expect(page.getByText("1 of 5")).toBeVisible();
  await expect(page.getByText(/Rating|L4 Band/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Submit answer/ })).toBeInViewport();
  if (process.env.SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOTS}/room.png` }); }
});

test("the coding room keeps your rating for after you submit", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/coding");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
  await expect(page.getByText("Rating", { exact: true })).toHaveCount(0);
});

test("the knowledge graph lines up with the menu above it", async ({ page, backend: _, signedIn: __ }) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.goto("/study-plan");
  const left = async (locator) => (await locator.boundingBox()).x;
  const title = await left(page.getByRole("heading", { level: 1 }));
  expect(Math.abs(title - await left(page.getByRole("button", { name: /go to Overview/ })))).toBeLessThanOrEqual(8);
});

test("while an answer is scored, the room says how far it is", async ({ page, backend: _, signedIn: __ }) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  const waiting = [{ status: "processing" }, { status: "processing", stage: "scored", overall_score: 5.2, summary: "Right index, but nothing about the retry." }];
  await page.route("**/answer/status/7", (route) => (route.request().method() !== "OPTIONS" && waiting.length ? route.fulfill({ json: waiting.shift() }) : route.fallback()));
  await page.goto("/setup");
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: /Skip/ }).click();
  await page.getByRole("textbox", { name: "Your answer" }).fill("A unique index on the email settles it, and the second request gets the first account back.");
  await page.getByRole("button", { name: /Submit answer/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Reading your answer" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "You scored 5.2 out of 10. Right index, but nothing about the retry." })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/room-scoring.png` });
  await expect(page.getByRole("button", { name: /Submit answer/ })).toHaveCount(0, { timeout: 10000 });
});

test("the architecture diagram is still until the visitor sends something through", async ({ page, backend: _ }) => {
  await page.goto("/about");
  const dot = page.locator("svg[data-diagram=wide] [data-dot]");
  await expect(dot).toHaveAttribute("opacity", "0");
  await expect(page.locator("animateMotion")).toHaveCount(0);
  // On a laptop the button and the whole diagram are on screen together.
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.getByText("These are the real request paths.").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 84));
  await page.getByRole("button", { name: "Run code" }).click();
  await expect(page.locator("svg[data-diagram=wide]")).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("button", { name: "Run code" })).toBeInViewport();
  await expect(dot).toHaveAttribute("opacity", "1");
  await expect(page.getByRole("status").filter({ hasText: "A sandbox runs the code" })).toBeVisible();
  if (process.env.SHOTS) { await page.waitForTimeout(1300); await page.screenshot({ path: `${process.env.SHOTS}/about.png` }); }
  await expect(dot).toHaveAttribute("opacity", "0", { timeout: 8000 }); // it stops by itself
});
