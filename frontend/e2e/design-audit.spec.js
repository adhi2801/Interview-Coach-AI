// Measures every page against the rules in docs/upgrade/PAGE_RESEARCH.md at
// phone, laptop and desktop size. Opt-in, prints one JSON line per page:
//   DESIGN_AUDIT=<dir> npx playwright test e2e/design-audit.spec.js
import { mkdirSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, settled } from "./fixtures";

const DIR = process.env.DESIGN_AUDIT;
test.skip(!DIR, "set DESIGN_AUDIT=<output dir> to measure the pages");
test.use({ reducedMotion: "reduce" });
const SIZES = { phone: [390, 844], laptop: [1180, 800], desktop: [1440, 900] };

function measure() {
  const vw = innerWidth, vh = innerHeight;
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[aria-hidden=true],[inert],.monaco-editor,.sr-only"); };
  const name = (el) => (el.getAttribute("aria-label") || el.innerText || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
  const small = {}, long = [];
  let letters = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.data.trim(), el = n.parentElement;
    if (!text || !seen(el)) continue;
    letters += text.length;
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px < 14 && !el.closest("svg")) small[`${px}px ${text.slice(0, 24)}`] = 1;
  }
  for (const p of document.querySelectorAll("p,li,dd")) {
    const text = p.innerText?.trim() || "";
    if (!seen(p) || text.length < 120 || p.querySelector("p,li,button,input")) continue;
    const range = document.createRange(); range.selectNodeContents(p);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom / 6))).size;
    const perLine = Math.round(text.length / Math.max(1, lines));
    if (perLine > 80) long.push(`${perLine}: ${text.slice(0, 30)}`);
  }
  const controls = [...document.querySelectorAll("a[href],button,input,select,textarea,[role=tab]")].filter(seen);
  const inline = (el) => el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement.innerText.length > el.innerText.length + 10;
  const box = (el) => (el.matches("input") && el.closest("label") ? el.closest("label") : el).getBoundingClientRect();
  const under = (px) => controls.filter((el) => !inline(el) && Math.min(box(el).width, box(el).height) < px - 0.5).map((el) => `${Math.round(box(el).width)}x${Math.round(box(el).height)} ${name(el)}`);
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const solid = (el) => { const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number); return m && (m.length < 4 || m[3] > 0.9) ? m : null; };
  // "Loud": a filled button that stands out from what it sits on, first screen only.
  const loud = controls.filter((el) => {
    const r = el.getBoundingClientRect();
    if (!el.matches("button,a") || r.top > vh || r.bottom < 0 || r.height < 36 || r.width < 90 || r.width > vw * 0.9) return false;
    const bg = solid(el); if (!bg) return false;
    let up = el.parentElement; while (up && !solid(up)) up = up.parentElement;
    const a = lum(bg), b = up ? lum(solid(up)) : 0.01;
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) > 4;
  }).map(name);
  const levels = [...document.querySelectorAll("h1,h2,h3,h4")].filter(seen).map((h) => Number(h.tagName[1]));
  return {
    small: Object.keys(small), long, letters, controls: controls.length, under24: under(24), under44: under(44), loud,
    h1: levels.filter((l) => l === 1).length, skips: levels.filter((l, i) => i && l - levels[i - 1] > 1).length,
    screens: +(document.documentElement.scrollHeight / vh).toFixed(1), sideways: document.documentElement.scrollWidth - vw,
    nav: [...document.querySelectorAll('nav[aria-label="App"] li button')].filter(seen).length,
  };
}

for (const [size, [width, height]] of Object.entries(SIZES)) {
  test.describe(size, () => {
    test.use({ viewport: { width, height } });
    async function look(page, name) {
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(700);
      const m = await page.evaluate(measure);
      await settled(page);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".monaco-editor").analyze();
      m.axe = axe.violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes[0].target.join(" ").slice(0, 80)}`);
      mkdirSync(DIR, { recursive: true });
      writeFileSync(`${DIR}/${name}-${size}.json`, JSON.stringify(m));
      await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
    }

    test("signed out", async ({ page, backend: _ }) => {
      test.setTimeout(90_000);
      for (const [path, name] of [["/", "landing"], ["/login", "login"], ["/signup", "signup"], ["/forgot-password", "forgot"], ["/about", "about"], ["/privacy", "privacy"]]) {
        await page.goto(path);
        await look(page, name);
      }
    });
    test.describe("with history", () => {
      test.use({ history: "rich" });
      test("app", async ({ page, backend: _, signedIn: __ }) => {
        test.setTimeout(120_000);
        for (const [path, name] of [["/", "overview"], ["/setup", "setup"], ["/replay", "sessions"], ["/replay/9", "replay"], ["/study-plan", "graph"], ["/settings", "settings"], ["/coding", "coding"]]) {
          await page.goto(path);
          await look(page, name);
        }
      });
      test("interview", async ({ page, backend: _, signedIn: __ }) => {
        test.setTimeout(90_000);
        await page.goto("/setup");
        await page.getByRole("button", { name: "Start interview" }).click();
        await look(page, "preflight");
        await page.getByRole("button", { name: /Skip/ }).click();
        const answer = page.getByRole("textbox", { name: "Your answer" });
        await answer.fill("I'd use a token bucket per API key in Redis, refilled by elapsed time in a Lua script. Um, over the limit returns 429.");
        await look(page, "interview");
        await answer.press("Control+Enter");
        await expect(page.getByText("Retry this question")).toBeVisible();
        await look(page, "debrief");
      });
    });
  });
}
