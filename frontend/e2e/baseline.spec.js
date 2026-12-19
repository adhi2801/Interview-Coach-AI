// Before/after baseline for the UI upgrade. Opt-in:
//   BASELINE=<dir> npx playwright test e2e/baseline.spec.js --workers=1
// For every page, on a desktop and on a throttled mid-range phone, it saves a screenshot
// and the page's load and interaction numbers to <dir>/metrics.json. The upgrade is held to these:
// no page may get slower, shift more or lose a feature.
//
// What is measured (Chromium's own performance entries, read in the page):
//   fcp, lcp            first / largest contentful paint, ms from navigation start
//   cls                 sum of layout shifts not caused by input (an upper bound on the CLS score)
//   tbt                 total blocking time: sum of (long task - 50 ms) up to the end of the capture
//   longest_task        the longest main-thread task, ms
//   inp                 the slowest scripted interaction (event duration, ms): a proxy for INP
//   js_kb               JavaScript decoded body size fetched by the page
//   frames_over_33ms    share of animation frames slower than 30 fps while the page scrolls
// The phone profile follows Lighthouse's mobile defaults: 4x CPU slowdown, 150 ms RTT, 1.6 Mbps.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const DIR = process.env.BASELINE;
test.skip(!DIR, "set BASELINE=<output dir> to capture the baseline");
test.describe.configure({ mode: "serial" });

const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, cpu: 1, net: null },
  phone: { viewport: { width: 412, height: 915 }, cpu: 4, net: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 } },
};

const results = [];

const OBSERVE = () => {
  const m = (window.__m = { lcp: 0, cls: 0, tasks: [], events: [] });
  const on = (type, fn, extra = {}) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* unsupported */ }
  };
  on("largest-contentful-paint", (e) => {
    m.lcp = e.startTime;
    const el = e.element;
    m.lcpEl = el ? `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className || "").slice(0, 60)} "${(el.textContent || "").trim().slice(0, 40)}"` : null;
  });
  on("layout-shift", (e) => { if (!e.hadRecentInput) m.cls += e.value; });
  on("longtask", (e) => { m.tasks.push(e.duration); });
  on("event", (e) => { if (e.interactionId) m.events.push({ name: e.name, duration: e.duration }); }, { durationThreshold: 16 });
};

async function throttle(page, profile) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  if (profile.net) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, ...profile.net });
  }
}

async function scrollJank(page) {
  return page.evaluate(async () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max < 200) return null;
    const gaps = [];
    let last = performance.now();
    let running = true;
    const tick = (t) => { gaps.push(t - last); last = t; if (running) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    for (let y = 0; y <= Math.min(max, 6000); y += 120) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 32));
    }
    running = false;
    scrollTo(0, 0);
    const slow = gaps.filter((g) => g > 33.4).length;
    return gaps.length ? +(slow / gaps.length).toFixed(3) : null;
  });
}

async function measure(page, profileName, name, interact) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(profileName === "phone" ? 2500 : 1200);
  if (interact) await interact(page);
  await page.waitForTimeout(500);
  const shotDir = `${DIR}/screens/${profileName}`;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: `${shotDir}/${name}.png` });
  const jank = await scrollJank(page);
  const m = await page.evaluate(() => {
    const w = window.__m;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const js = performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
      .reduce((s, r) => s + (r.decodedBodySize || 0), 0);
    return {
      fcp, lcp: w.lcp || null, lcp_element: w.lcpEl || null, cls: +w.cls.toFixed(4),
      tbt: Math.round(w.tasks.reduce((s, d) => s + Math.max(0, d - 50), 0)),
      longest_task: Math.round(Math.max(0, ...w.tasks)),
      inp: w.events.length ? Math.round(Math.max(...w.events.map((e) => e.duration))) : null,
      js_kb: Math.round(js / 1024),
    };
  });
  const row = { page: name, profile: profileName, ...m, frames_over_33ms: jank };
  for (const k of ["fcp", "lcp"]) if (row[k] != null) row[k] = Math.round(row[k]);
  results.push(row);
}

const SIGNED_OUT = [
  ["/", "landing"], ["/login", "login"], ["/signup", "signup"], ["/forgot-password", "forgot-password"],
  ["/about", "about"], ["/privacy", "privacy"], ["/terms", "terms"],
];

const SIGNED_IN = [
  ["/", "overview", null],
  ["/setup", "setup", null],
  ["/replay", "sessions", null],
  ["/replay/9", "replay", null],
  ["/study-plan", "knowledge-graph", null],
  ["/settings", "settings", null],
  ["/coding", "coding", async (page) => {
    const editor = page.locator(".monaco-editor").first();
    if (await editor.isVisible().catch(() => false)) {
      await editor.click();
      await page.keyboard.type("print(1)\n", { delay: 30 });
    }
  }],
];

for (const [profileName, profile] of Object.entries(PROFILES)) {
  test.describe(profileName, () => {
    test.use({ viewport: profile.viewport, history: "rich" });

    test("signed out pages", async ({ page, backend: _ }) => {
      test.setTimeout(240_000);
      await page.addInitScript(OBSERVE);
      await throttle(page, profile);
      for (const [path, name] of SIGNED_OUT) {
        await page.goto(path);
        await measure(page, profileName, name, null);
      }
    });

    test.describe("new account", () => {
      test.use({ history: "empty" });
      test("overview", async ({ page, backend: _, signedIn: __ }) => {
        test.setTimeout(120_000);
        await page.addInitScript(OBSERVE);
        await throttle(page, profile);
        await page.goto("/");
        await measure(page, profileName, "overview-new-account", null);
      });
    });

    test("signed in pages", async ({ page, backend: _, signedIn: __ }) => {
      test.setTimeout(300_000);
      await page.addInitScript(OBSERVE);
      await throttle(page, profile);
      for (const [path, name, interact] of SIGNED_IN) {
        await page.goto(path);
        await measure(page, profileName, name, interact);
      }
    });

    test("interview flow", async ({ page, backend: _, signedIn: __ }) => {
      test.setTimeout(180_000);
      await page.addInitScript(OBSERVE);
      await throttle(page, profile);
      await page.goto("/setup");
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Start interview" }).click();
      await measure(page, profileName, "preflight", null);
      await page.getByRole("button", { name: /Skip/ }).click();
      const answer = page.getByRole("textbox", { name: "Your answer" });
      await measure(page, profileName, "interview-room", async () => {
        await answer.click();
        await page.keyboard.type("I'd use a token bucket per API key in Redis.", { delay: 25 });
      });
      await answer.press("Control+Enter");
      await expect(page.getByText("Retry this question")).toBeVisible({ timeout: 60_000 });
      await measure(page, profileName, "debrief", null);
    });
  });
}

test.afterAll(() => {
  if (!DIR || !results.length) return;
  mkdirSync(DIR, { recursive: true });
  const path = `${DIR}/metrics.json`;
  let prior = [];
  try { prior = JSON.parse(readFileSync(path, "utf8")); } catch { /* first write */ }
  const key = (r) => `${r.profile}/${r.page}`;
  const merged = new Map([...prior, ...results].map((r) => [key(r), r]));
  writeFileSync(path, JSON.stringify([...merged.values()], null, 2));
});
