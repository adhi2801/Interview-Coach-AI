// The landing page's free question: a visitor's own answer goes through a
// guest account to the real scoring routes and comes back marked.
import AxeBuilder from "@axe-core/playwright";
import { expect, settled, test } from "./fixtures";
import { STARTER } from "../src/pages/landing/starter.js";

const ANSWER = "I'd put a unique index on the email, so the second insert fails, then return the account that already exists.";
const at = (words) => ({ start: ANSWER.indexOf(words), end: ANSWER.indexOf(words) + words.length });
const DONE = {
  status: "done", overall_score: 7.4, gaps: [{ gap: "idempotency_keys" }], new_elo: 1212, next_question: "Now the two requests land in different regions. What changes?",
  scores: {
    score_technical: 7, score_communication: 8, score_problem_solving: 7, score_cultural_fit: 7, score_confidence: 8, overall_summary: "Right fix, clearly put.",
    marks: [{ ...at("unique index on the email"), kind: "good", note: "The database decides." }, { ...at("return the account"), kind: "query", note: "Which status code?" }],
  },
};

// `jobs` is what each marking attempt comes back with.
async function open(page, { question = STARTER.question, jobs = [DONE] } = {}) {
  const sent = [];
  let job = 0;
  await page.route("**/session/start", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    sent.push({ path: "start", ...route.request().postDataJSON() });
    return route.fulfill({ json: { session_id: 5, question, difficulty: 4 } });
  });
  await page.route("**/answer/submit", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    sent.push({ path: "submit", ...route.request().postDataJSON() });
    return route.fulfill({ json: { job_id: 7, status: "processing" } });
  });
  await page.route("**/answer/status/7", (route) => (route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ json: jobs[Math.min(job++, jobs.length - 1)] })));
  await page.goto("/");
  await page.getByRole("button", { name: "Try your first question" }).click();
  const box = page.getByRole("textbox", { name: STARTER.ask });
  await expect(box).toBeInViewport({ timeout: 10000 });
  return { box, sent, send: page.getByRole("button", { name: "Mark my answer" }) };
}

test("the marked answer comes into view wherever the visitor has scrolled to", async ({ page, backend: _ }) => {
  const { box, send } = await open(page, { jobs: [{ status: "processing" }, { status: "processing" }, DONE] });
  await box.fill(ANSWER);
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "Reading it now" })).toBeVisible();
  await page.mouse.wheel(0, 1600);
  await expect(box).not.toBeInViewport();
  await expect(page.getByLabel("Score 7.4 out of 10")).toBeInViewport({ timeout: 10000 });
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1536, height: 730 }]) {
  test(`a visitor's answer comes back marked at ${viewport.width}px, and they can carry on`, async ({ page, backend }) => {
    await page.setViewportSize(viewport);
    const { box, sent, send } = await open(page, { jobs: [{ status: "processing" }, { status: "processing", stage: "scored" }, DONE] });
    expect(backend.calls.some((c) => c.path === "/auth/guest")).toBe(false); // nothing is sent before they ask
    await box.fill(ANSWER);
    if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/try-write-${viewport.width}.png` }); }
    await send.click();
    await expect(page.getByRole("status").filter({ hasText: "Reading it now" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Your answer is scored" })).toBeVisible();

    const marked = page.getByRole("region", { name: "Your marked answer" });
    await expect(marked).toBeVisible({ timeout: 10000 });
    await expect(marked.locator("mark")).toHaveCount(2);
    await expect(marked.getByText("The database decides.")).toBeVisible();
    await expect(marked.getByLabel("Score 7.4 out of 10")).toBeInViewport();
    await expect(marked.getByText("Now the two requests land in different regions.")).toBeVisible();
    expect(sent.map((s) => s.path)).toEqual(["start", "submit"]);
    expect(sent[0].starter).toBe(true);
    expect(sent[1]).toMatchObject({ session_id: 5, question: STARTER.question, answer: ANSWER });
    if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/try-marked-${viewport.width}.png` }); }
    await settled(page);
    const { violations } = await new AxeBuilder({ page }).include("#demo").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);

    await marked.getByRole("button", { name: "Keep practising" }).click();
    await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
  });
}

test("too short an answer is not sent", async ({ page, backend }) => {
  const { box, send } = await open(page);
  await box.fill("Use a lock.");
  await send.click();
  await expect(page.getByRole("alert")).toHaveText("Write a sentence or two first, so there is something to mark.");
  expect(backend.calls.some((c) => c.path === "/auth/guest")).toBe(false);
});

test("a failed marking keeps the answer, and trying again uses the same guest", async ({ page, backend }) => {
  const { box, sent, send } = await open(page, { jobs: [{ status: "failed", error: "Scoring failed" }, DONE] });
  await box.fill(ANSWER);
  await send.click();
  await expect(page.getByRole("alert")).toHaveText("Scoring failed", { timeout: 10000 });
  await expect(box).toHaveValue(ANSWER);
  await send.click();
  await expect(page.getByRole("region", { name: "Your marked answer" })).toBeVisible({ timeout: 10000 });
  expect(backend.calls.filter((c) => c.path === "/auth/guest" && c.method === "POST")).toHaveLength(1);
  expect(sent.map((s) => s.path)).toEqual(["start", "submit", "submit"]);
});

test("a server that asks a different question never marks the answer", async ({ page, backend: _ }) => {
  const { box, sent, send } = await open(page, { question: "Design a chat app." });
  await box.fill(ANSWER);
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Marking isn't available right now");
  expect(sent.map((s) => s.path)).toEqual(["start"]);
});

test("looking at the example keeps a half-written answer", async ({ page, backend: _ }) => {
  const { box } = await open(page);
  await box.fill("Half an answer");
  await page.getByRole("button", { name: "See an example first" }).click();
  await expect(page.getByRole("heading", { name: "Walk through one question." })).toBeVisible();
  await page.getByRole("button", { name: "Answer one yourself" }).click();
  await expect(box).toHaveValue("Half an answer");
});
