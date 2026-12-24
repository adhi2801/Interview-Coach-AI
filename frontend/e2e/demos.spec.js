// The landing page's feature demos do what they say: Python really runs, the
// reply answers what you picked, and speech is counted.
import { expect, test } from "./fixtures";

async function openTab(page, name) {
  await page.goto("/");
  const features = page.locator("#features");
  await features.getByRole("tab", { name }).click({ timeout: 8000 });
  return features;
}

test("the coding demo runs the visitor's Python and its hidden test catches the bug", async ({ page, backend: _ }) => {
  const seen = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) seen.push(m.text()); });
  const demo = await openTab(page, "Live coding");
  await demo.getByRole("button", { name: "Run it" }).click();
  await expect(demo.getByText("Both samples pass. A hidden test doesn't.")).toBeVisible({ timeout: 10_000 });
  await expect(demo.getByText("returned None, expected [0, 1]")).toBeVisible();
  await demo.getByRole("button", { name: "Give me a hint" }).click();
  await demo.getByRole("button", { name: "Fix it for me" }).click();
  await expect(demo.getByText(/All four pass/)).toBeVisible();
  expect(seen).toEqual([]);
});

test("the coding demo reports errors by line and stops an endless loop", async ({ page, backend: _ }) => {
  const demo = await openTab(page, "Live coding");
  const editor = demo.getByRole("textbox", { name: /Two Sum/ });
  await editor.fill("def two_sum(nums, target):\n    return nope");
  await demo.getByRole("button", { name: "Run it" }).click();
  await expect(demo.getByRole("status")).toContainText("NameError: name 'nope' isn't defined, line 2", { timeout: 10_000 });
  await editor.fill("def two_sum(nums, target):\n    while True: pass");
  await demo.getByRole("button", { name: "Run it" }).click();
  await expect(demo.getByRole("status")).toContainText("Stopped after 3 seconds", { timeout: 10_000 });
  await editor.fill("def two_sum(nums, target):\n    return 1");
  await demo.getByRole("button", { name: "Run it" }).click();
  await expect(demo.getByRole("status")).toContainText("A sample fails now", { timeout: 10_000 });
});

test("the interviewer pushes back on the answer you gave", async ({ page, backend: _ }) => {
  const demo = await openTab(page, "Adaptive interviewer");
  await demo.getByRole("button", { name: "Google" }).click();
  await demo.getByRole("button", { name: /One central Redis/ }).click();
  await expect(demo.getByText(/Sydney to Virginia/)).toBeVisible();
  await demo.getByRole("button", { name: "Try a different answer" }).click();
  await expect(demo.getByRole("button", { name: /Count locally/ })).toBeVisible();
});

test("tabs stop advancing by themselves once the visitor has used one", async ({ page, backend: _ }) => {
  const demo = await openTab(page, "Voice coaching");
  await page.mouse.move(5, 5);
  await page.waitForTimeout(8000);
  await expect(demo.getByRole("tab", { name: "Voice coaching" })).toHaveAttribute("aria-selected", "true");
});

test("speech is counted by the app's rules", async ({ page, backend: _ }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() {
        setTimeout(() => { this.onstart?.(); this.onspeechstart?.(); }, 20);
        setTimeout(() => this.onresult?.({ results: [[{ transcript: "Um, so, I added a request ID to every call and found two retries racing" }]] }), 1500);
      }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    };
  });
  const demo = await openTab(page, "Voice coaching");
  await demo.getByRole("button", { name: "Answer out loud" }).click();
  await expect(demo.getByText(/found two retries racing/)).toBeVisible();
  await demo.getByRole("button", { name: "Stop and count" }).click();
  await expect(demo.getByText(/words a minute, 2 fillers\./)).toBeVisible();
  await expect(demo.locator("mark")).toHaveText(["Um", "so"]);
});

test("a blocked microphone says so, and the sample still works", async ({ page, backend: _ }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { setTimeout(() => { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }, 20); }
      stop() {}
      abort() {}
    };
  });
  const demo = await openTab(page, "Voice coaching");
  await demo.getByRole("button", { name: "Answer out loud" }).click();
  await expect(demo.getByText(/The microphone is blocked/)).toBeVisible();
  await demo.getByRole("button", { name: "Use a sample answer" }).click();
  await expect(demo.getByText(/words a minute, \d fillers\./)).toBeVisible();
});
