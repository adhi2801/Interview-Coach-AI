// WCAG 2 A/AA regression guard: axe must find no violations on these views.
// (The landing page is audited manually: its scroll-driven animations leave
// text mid-fade until played, which axe reports as transient contrast.)
import AxeBuilder from "@axe-core/playwright";
import { expect, test, settled } from "./fixtures";

test.use({ reducedMotion: "reduce" });

// Entrance animations fade content in; auditing mid-fade reports transient
// contrast failures. Wait until every finite animation has finished (plus a
// beat for JS-driven tweens) so only the settled page is judged.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => {
    const timing = a.effect?.getComputedTiming?.();
    return !timing || timing.endTime === Infinity || a.playState !== "running";
  }), null, { timeout: 10_000 });
  await page.waitForTimeout(400);
}

async function violations(page) {
  await settle(page);
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("login, signup, forgot and reset password", async ({ page, backend: _ }) => {
  test.slow(); // five pages, each settled before auditing
  for (const path of ["/login", "/signup", "/forgot-password", "/reset-password#token=t", "/reset-password"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await violations(page), path).toEqual([]);
  }
});

test("settings, including the security tab", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  expect(await violations(page)).toEqual([]);
  await expect(page.getByRole("heading", { name: "Password and sign-in" })).toBeVisible();
});

test("interview room", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByRole("heading", { name: "Check your microphone" })).toBeVisible();
  expect(await violations(page), "mic check").toEqual([]);
  await page.getByRole("button", { name: /Skip/ }).click();
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // …and the debrief after the answer is scored.
  await page.getByRole("textbox", { name: "Your answer" }).fill("A token bucket per key in Redis, refilled by elapsed time.");
  await page.getByRole("textbox", { name: "Your answer" }).press("Control+Enter");
  await expect(page.getByRole("heading", { name: "How it scored" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  // The debrief is laid out separately for phones; check that layout too.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await violations(page), "debrief at 390 px").toEqual([]);
});

test("knowledge graph, idle and with a topic selected", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/study-plan");
  await expect(page.getByRole("button", { name: /^Arrays,/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.getByRole("button", { name: /^Dijkstra,/ }).click();
  expect(await violations(page)).toEqual([]);
});

test("a drill, before and after the answer", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/drill/read_replicas");
  const answer = page.getByRole("textbox", { name: "Your answer" });
  await answer.fill("The primary decides with a conditional update.");
  expect(await violations(page)).toEqual([]);
  await answer.press("Control+Enter");
  await expect(page.getByRole("heading", { name: "One strong answer" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await violations(page), "at 390 px").toEqual([]);
});

test("coding room, with results and the review", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/coding");
  await expect(page.getByRole("heading", { name: "Two Sum" })).toBeVisible();
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 20_000 });
  expect(await violations(page)).toEqual([]);

  await page.getByRole("button", { name: /^Run/ }).click();
  await expect(page.getByText("1 of 1 examples passed")).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await page.getByRole("button", { name: /^Submit/ }).click();
  await expect(page.getByText("Clean and direct.")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
