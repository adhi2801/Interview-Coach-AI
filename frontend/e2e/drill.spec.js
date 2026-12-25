// Five-minute drills: from a gap to a checked answer, without losing a word.
import { expect, test } from "./fixtures";

const answerBox = (page) => page.getByRole("textbox", { name: "Your answer" });

test.describe("from the overview", () => {
  test.use({ history: "rich" });
  test("a gap leads to a drill on that topic", async ({ page, backend, signedIn: _ }) => {
    await page.goto("/");
    await page.locator("li button", { hasText: /Seen in/ }).first().click();
    const plan = page.getByRole("dialog");
    const topic = await plan.getByRole("heading", { level: 2 }).textContent();
    await plan.getByRole("link", { name: "5-minute drill" }).click();
    await expect(page.getByRole("heading", { level: 1, name: topic })).toBeVisible();
    await expect(answerBox(page)).toBeFocused();
    expect(backend.calls.filter((c) => c.path === "/drills").length).toBeGreaterThan(0);
  });
});

test("the topic map opens a drill, and the answer comes back point by point", async ({ page, backend, signedIn: _ }) => {
  await page.goto("/study-plan?topic=dijkstra");
  await page.getByRole("button", { name: "5-minute drill" }).click();
  await expect(page.getByText("How do you stop it selling the last item twice?")).toBeVisible();
  await expect(page.getByText("Your first drill on this topic.")).toBeVisible();

  const check = page.getByRole("button", { name: "Check my answer" });
  await answerBox(page).fill("Use the primary");
  await expect(check).toBeDisabled();
  await answerBox(page).fill("The primary decides with a conditional update.");
  await check.click();
  await expect(page.getByText("You said 1 of these 3.")).toBeVisible();
  await expect(page.getByText("Let the primary decide with a conditional update")).toBeVisible();
  expect(backend.calls.filter((c) => /answer$/.test(c.path))).toHaveLength(1);

  await page.getByRole("button", { name: /^Another on/ }).click();
  await expect(page.getByText("Last drill, in the last day: 1 of 3 points.")).toBeVisible();
  await expect(answerBox(page)).toHaveValue("");
});

test("a failed check keeps the answer, and so does a refresh", async ({ page, backend: _, signedIn: __ }) => {
  let id;
  await page.route("**/api/drills", (route) => { id = 5; return route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ id, topic: "caching", situation: "A cache is cold.", ask: "What breaks first?", before: [] }) }); });
  await page.route("**/api/drills/5/answer", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Scoring is unavailable." }) }));
  await page.goto("/drill/caching");
  await answerBox(page).fill("The database takes every read at once.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByRole("alert")).toContainText("Your answer is still here.");
  await expect(answerBox(page)).toHaveValue("The database takes every read at once.");
  await page.reload();
  await expect(answerBox(page)).toHaveValue("The database takes every read at once.");
});

test("a drill that can't be written says so and can be tried again", async ({ page, backend: _, signedIn: __ }) => {
  let down = true;
  await page.route("**/api/drills", (route) => (down
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The AI is unavailable." }) })
    : route.fallback()));
  await page.goto("/drill/caching");
  await expect(page.getByRole("alert")).toContainText("The AI is unavailable.");
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(answerBox(page)).toBeVisible();
});
