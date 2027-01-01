import AxeBuilder from "@axe-core/playwright";
import { expect, test, SESSION } from "./fixtures";

test.describe("login", () => {
  test("a wrong password shows the server's message; the right one opens the dashboard", async ({ page, backend }) => {
    await page.goto("/login");
    await page.getByPlaceholder(/@/).fill("ada@example.com");
    await page.getByPlaceholder("••••••••").fill("wrong-password");
    await page.getByRole("button", { name: /log in|sign in/i }).first().click();
    await expect(page.getByText("Invalid email or password")).toBeVisible();

    await page.getByPlaceholder("••••••••").fill("correct-horse");
    await page.getByRole("button", { name: /log in|sign in/i }).first().click();
    await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening|night), Ada/ })).toBeVisible();
    expect(backend.calls.filter((c) => c.path === "/auth/login")).toHaveLength(2);
  });

  test("the password toggle is labelled and reveals the password", async ({ page, backend: _ }) => {
    await page.goto("/login");
    const password = page.getByPlaceholder("••••••••");
    await password.fill("secret-value");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("interview room", () => {
  test("live coaching, keyboard submit, debrief, and retry", async ({ page, backend, signedIn: _ }) => {
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    await expect(page).toHaveURL(/\/interview$/);
    await expect(page.getByRole("region", { name: "Interview question" })).toContainText(SESSION.scenario);

    // The socket connects with a short-lived ticket, never the login.
    await expect.poll(() => backend.socket.urls.length).toBe(1);
    expect(backend.socket.urls[0]).toContain("ticket=short-lived-ticket");

    // Typing streams the answer to the coach; the filler count is a number.
    const answerBox = page.getByRole("textbox", { name: "Your answer" });
    await answerBox.fill("Um, I would use a token bucket, uh, per user in Redis.");
    await expect(page.getByText("Filler words2")).toBeVisible();

    // Ctrl/Cmd+Enter submits while answering.
    await answerBox.press("Control+Enter");
    await expect(page.getByText("Retry this question")).toBeVisible();
    const submit = backend.calls.find((c) => c.path === "/answer/submit");
    expect(submit.body.question).toBe(SESSION.question);

    // Retry: empty, enabled answer box, a running clock, and a fresh coach.
    await page.getByRole("button", { name: /Retry this question/ }).first().click();
    await expect(answerBox).toBeEnabled();
    await expect(answerBox).toHaveValue("");
    await expect(page.getByText("Filler words0")).toBeVisible();
    await expect.poll(() => backend.socket.received.some((m) => m.type === "reset")).toBe(true);

    // The second try is compared with the first and doesn't move the rating.
    await answerBox.fill("A token bucket per user in Redis, and callers get a 429 when it is down.");
    await answerBox.press("Control+Enter");
    await expect(page.getByText("Since your first try")).toBeVisible();
    await expect(page.getByText("(+0.4)")).toBeVisible();
    await expect(page.getByText("Only your first answer to a question moves your rating.")).toBeVisible();
    await expect(page.getByText("was 7.0")).toHaveCount(3);
    await expect(page.getByText("New this time")).toHaveCount(2);
  });

  test("a refresh carries on: the draft and clock, the answer being scored, the results", async ({ page, backend, signedIn: _ }) => {
    let scoring = true;
    const keys = [];
    await page.route("**/answer/submit", (route) => { keys.push(route.request().headers()["idempotency-key"]); return route.fallback(); });
    await page.route("**/answer/status/7", (route) => scoring ? route.fulfill({ status: 200, json: { status: "processing", stage: null } }) : route.fallback());
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    const box = page.getByRole("textbox", { name: "Your answer" });
    await box.fill("A token bucket per key");
    await page.getByRole("button", { name: "Ask the interviewer" }).click();
    const strip = page.getByRole("region", { name: "Questions to the interviewer" });
    await strip.getByRole("textbox").fill("How much traffic is there?");
    await strip.getByRole("textbox").press("Enter");
    await expect(strip.getByRole("definition")).toHaveCount(1);
    const seconds = async () => {
      const [, m, s] = (await page.locator("header").first().innerText()).match(/(\d+):(\d\d)/);
      return Number(m) * 60 + Number(s);
    };
    const full = await seconds();
    await expect.poll(seconds).toBeLessThan(full - 1);
    const before = await seconds();
    await page.reload();
    await expect(box).toHaveValue("A token bucket per key");
    await expect(strip.getByRole("definition")).toHaveCount(1);
    expect(await seconds()).toBeLessThanOrEqual(before);

    // Refreshed while it is scored: the same submission, not a second one.
    await box.press("Control+Enter");
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("ic_room")).room.pending?.jobId)).toBe(7);
    await page.reload();
    await expect(page.getByText("Reading your answer…")).toBeVisible();
    scoring = false;
    const next = page.getByRole("button", { name: /Next question/ });
    await expect(next).toBeVisible();
    expect(backend.calls.filter((c) => c.path === "/answer/submit")).toHaveLength(1);

    await page.reload();
    await expect(next).toBeVisible();
    await next.click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Now make it multi-region.");
    await expect(box).toHaveValue("");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Now make it multi-region.");

    // Refreshed before the server's reply arrived: sent again under the same key.
    await page.route("**/answer/submit", (route) => { keys.push(route.request().headers()["idempotency-key"]); }, { times: 1 });
    await box.fill("Replicate the counters.");
    await box.press("Control+Enter");
    await expect.poll(() => keys.length).toBe(2);
    await page.reload();
    await expect(next).toBeVisible();
    expect(keys).toHaveLength(3);
    expect(keys[2]).toBe(keys[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  test("the review shows while the next question is still being written, and an early press is kept", async ({ page, backend: _b, signedIn: _ }) => {
    let writing = true;
    const scores = { score_technical: 8, score_communication: 8, score_problem_solving: 8, score_cultural_fit: 8, score_confidence: 8, overall_summary: "Clear and specific." };
    await page.route("**/answer/status/7", (route) => writing
      ? route.fulfill({ status: 200, json: { status: "processing", stage: "reviewed", overall_score: 8, summary: "Clear and specific.", scores, gaps: [], gap_analysis_unavailable: false, peer_comparison: null, attempt: 1 } })
      : route.fallback());
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    const box = page.getByRole("textbox", { name: "Your answer" });
    await box.fill("A token bucket per key");
    await box.press("Control+Enter");
    await expect(page.getByText("Clear and specific.")).toBeVisible();
    await expect(page.getByText("is being written while you read.")).toBeVisible();
    await page.getByRole("button", { name: /Next question/ }).click();
    await expect(page.getByRole("button", { name: /Writing the next question/ })).toBeVisible();
    writing = false;
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Now make it multi-region.");
    await expect(box).toHaveValue("");
  });

  test("the whole question is readable on a short laptop screen", async ({ page, backend: _b, signedIn: _ }) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    const region = page.getByRole("region", { name: "Interview question" });
    await expect(region).toContainText(SESSION.scenario);
    expect(await region.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

    // With the interviewer's reply open too, sending the answer stays in reach.
    await page.getByRole("button", { name: "Hint" }).click();
    await page.getByRole("button", { name: "Ask the interviewer" }).click();
    await expect(page.getByRole("button", { name: /Submit answer/ })).toBeInViewport({ ratio: 1 });
  });

  test("asking the interviewer first: the replies stay on the sheet, up to a limit", async ({ page, backend, signedIn: _ }) => {
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    const strip = page.getByRole("region", { name: "Questions to the interviewer" });
    await expect(strip).toHaveCount(0);
    await page.getByRole("button", { name: "Ask the interviewer" }).click();
    const box = strip.getByRole("textbox");
    await expect(box).toBeFocused();
    await box.fill("How much traffic does each customer send?");
    await box.press("Enter");
    await expect(strip.getByRole("definition")).toHaveText("About 100 requests a second per customer.");
    expect(backend.calls.filter((c) => c.path === "/answer/submit")).toHaveLength(0); // Enter asked, it didn't submit
    const [sent] = backend.calls.filter((c) => c.path === "/question/clarify");
    expect(sent.body).toMatchObject({ session_id: 42, question: SESSION.question, asked: "How much traffic does each customer send?" });

    await page.waitForTimeout(400);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
    for (const [w, h] of [[1536, 730], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
      if (process.env.SHOTS) { await strip.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/ask-${w}.png` }); }
    }
    for (const n of [2, 3, 4]) {
      await box.fill(`Something else, number ${n}?`);
      await box.press("Enter");
      await expect(strip.getByRole("definition")).toHaveCount(n);
    }
    await expect(strip).toContainText("That's all they'll answer.");
    await expect(box).toHaveCount(0);

    // A new question starts with nothing asked.
    const answerBox = page.getByRole("textbox", { name: "Your answer" });
    await answerBox.fill("A token bucket per key in Redis.");
    await answerBox.press("Control+Enter");
    await page.getByRole("button", { name: /Next question/ }).click();
    await expect(page.getByRole("button", { name: "Ask the interviewer" })).toBeVisible();
    await expect(strip).toHaveCount(0);
  });

  test("the debrief ends on the strongest dimension; feedback and Ctrl+Enter next work", async ({ page, backend, signedIn: _ }) => {
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();
    const answerBox = page.getByRole("textbox", { name: "Your answer" });
    await answerBox.fill("A token bucket per key in Redis, refilled by elapsed time.");
    await answerBox.press("Control+Enter");

    // Verdict first, the question and answer as a script, and the end names
    // the top-scoring dimension (Communication 8, tied with Confidence but
    // the one with a sentence) and the one next step.
    await expect(page.getByRole("heading", { name: "A strong answer." })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your answer, full text" })).toHaveText("A token bucket per key in Redis, refilled by elapsed time.");
    const end = page.getByRole("region", { name: "Where to go from here" });
    await expect(end).toContainText("Where you were strongest");
    await expect(end).toContainText("Communication, 8.0");
    await expect(end).toContainText("Question 2 of 5 follows up on this answer.");
    // Each point of a strong answer, with the words that show it.
    const checks = page.getByRole("region", { name: "What a strong answer does" });
    await expect(checks).toContainText("You said 1 of these 3.");
    await expect(checks.getByRole("listitem").first()).toContainText("a token bucket per key in Redis");
    await expect(checks.getByRole("listitem").last()).toContainText("Missing");
    // No percentile today, so no peer line.
    await expect(page.getByText(/of answers at this difficulty/)).toHaveCount(0);

    await end.getByRole("button", { name: "Yes" }).click();
    await expect(end.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => backend.calls.find((c) => c.path === "/feedback/rate")?.body).toEqual({ answer_id: 99, helpful: true });

    // Ctrl/Cmd+Enter moves on to the follow-up.
    await page.keyboard.press("Control+Enter");
    await expect(page.getByRole("region", { name: "Interview question" })).toContainText("Now make it multi-region.");
  });

  test("the end-early dialog is accessible and closes on Escape", async ({ page, backend: _, signedIn: __ }) => {
    await page.goto("/setup");
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: /Skip/ }).click();

    await page.getByRole("button", { name: "End early" }).click();
    const dialog = page.getByRole("alertdialog", { name: "End the interview now?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Answers you already submitted stay scored");
    await expect(dialog.getByRole("button", { name: "Keep going" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});
