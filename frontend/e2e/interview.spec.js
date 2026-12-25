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
