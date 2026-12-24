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
  // Opening the tab is enough: the code runs.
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

// The interviewer's side of the conversation, or an outage.
async function interviewer(page, reply) {
  const sent = [];
  await page.route("**/landing/pushback", (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    sent.push(route.request().postDataJSON());
    return reply ? route.fulfill({ json: reply(sent.length) }) : route.fulfill({ status: 503, json: { error: "The AI is unavailable.", code: "ai_unavailable" } });
  });
  return sent;
}

test("the interviewer answers the visitor's own words, for three rounds", async ({ page, backend }) => {
  const sent = await interviewer(page, (n) => ({ hit: n === 1 ? "one shared counter" : "", back: `Pushback ${n}?` }));
  const demo = await openTab(page, "Adaptive interviewer");
  await demo.getByRole("button", { name: "Google" }).click();
  expect(backend.calls.some((c) => c.path === "/auth/guest")).toBe(false); // nothing is sent before they speak
  await demo.getByRole("textbox", { name: "Your answer" }).fill("I'd keep one shared counter in Virginia.");
  await demo.getByRole("button", { name: "Say it" }).click();
  await expect(demo.getByText("Pushback 1?")).toBeVisible();
  await expect(demo.locator("mark")).toHaveText("one shared counter");
  if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/feat-interviewer.png` }); }
  for (const n of [2, 3]) {
    await demo.getByRole("textbox", { name: "Your reply" }).fill(`Reply ${n}`);
    await page.keyboard.press("Enter");
    await expect(demo.getByText(`Pushback ${n}?`)).toBeVisible();
  }
  await expect(demo.getByText(/three rounds/)).toBeVisible();
  expect(sent[0]).toEqual({ company: "google", answer: "I'd keep one shared counter in Virginia.", earlier: [] });
  expect(sent[2].earlier).toHaveLength(2);
  expect(backend.calls.filter((c) => c.path === "/auth/guest" && c.method === "POST")).toHaveLength(1);
});

test("without the AI, a suggestion gets its written reply and says so; your own words are kept", async ({ page, backend: _ }) => {
  await interviewer(page, null);
  const demo = await openTab(page, "Adaptive interviewer");
  await demo.getByRole("button", { name: "Google" }).click();
  await demo.getByRole("button", { name: /One central Redis/ }).click();
  await demo.getByRole("button", { name: "Say it" }).click();
  await expect(demo.getByText(/Sydney to Virginia/)).toBeVisible();
  await expect(demo.getByText("This reply was written in advance.", { exact: false })).toBeVisible();
  await demo.getByRole("textbox").fill("My own idea");
  await demo.getByRole("button", { name: "Say it" }).click();
  await expect(demo.getByRole("alert")).toContainText("The AI is unavailable.");
  await expect(demo.getByRole("textbox")).toHaveValue("My own idea");
});

test("the tabs never change by themselves, work from the keyboard and fit a laptop screen", async ({ page, backend: _ }) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.goto("/");
  await page.mouse.wheel(0, 400);
  const demo = page.locator("#features");
  const tabs = demo.getByRole("tab");
  await tabs.first().waitFor({ state: "attached" });
  await tabs.first().focus();
  await tabs.first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 72));
  await page.waitForTimeout(8000);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  for (const name of ["Adaptive interviewer", "Live coding", "Voice coaching", "Knowledge graph"]) {
    await expect(demo.getByRole("tab", { name })).toBeFocused();
    await expect(demo.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    const panel = await demo.getByRole("tabpanel").boundingBox();
    const strip = await demo.getByRole("tablist").boundingBox();
    expect(panel.y + panel.height - strip.y, name).toBeLessThanOrEqual(730 - 64);
    if (process.env.SHOTS) { await page.waitForTimeout(2200); await page.screenshot({ path: `${process.env.SHOTS}/feat-${name.split(" ")[0]}.png` }); }
    await page.keyboard.press("ArrowRight");
  }
  await expect(tabs.first()).toBeFocused(); // round again
});

test("any topic in the graph can be traced", async ({ page, backend: _ }) => {
  const demo = await openTab(page, "Knowledge graph");
  await demo.getByRole("button", { name: /\. Caching$/ }).click();
  await expect(demo.getByRole("list", { name: "What to study for Caching, in order" })).toHaveCount(1);
  await demo.getByRole("button", { name: "1. Hash Maps" }).click();
  await expect(demo.getByText("Nothing comes before this one.")).toBeVisible();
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
  await expect(demo.locator("mark")).toHaveText(["Um", "so"]); // already marked while talking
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
