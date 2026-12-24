// What each page says when its data doesn't load, and when there is none yet.
// A failed request must never look like an empty account, and every failure
// has to offer a way to try again that works.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, settled } from "./fixtures";

const SHOTS = process.env.SHOTS;

// Fails every matching call until up() is called.
async function takeDown(page, pattern) {
  let down = true;
  await page.route(pattern, (route) => (down && route.request().method() !== "OPTIONS"
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The database is not responding." }) })
    : route.fallback()));
  return () => { down = false; };
}

async function check(page, name) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide, "page scrolls sideways").toBeLessThanOrEqual(0);
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize().width}.png` });
}

const FAILURES = [
  { name: "overview-history", url: "/", api: /\/api\/user\/activity/, title: "Your history didn't load", back: (p) => p.getByRole("heading", { name: "Work on next" }), never: "How it works" },
  { name: "overview-gaps", url: "/", api: /\/api\/user\/gap-queue/, title: "Your gaps didn't load", back: (p) => p.getByRole("button", { name: /Recursion Seen in 4 answers/ }), never: /No gaps recorded/ },
  { name: "sessions", url: "/replay", api: /\/api\/user\/sessions/, title: "Your sessions didn't load", back: (p) => p.getByRole("table"), never: "No sessions yet" },
  { name: "replay", url: "/replay/8", api: /\/api\/replay\/8/, title: "This session didn't load", back: (p) => p.getByRole("navigation", { name: "Questions in this session" }) },
  { name: "setup-profile", url: "/setup", api: /\/api\/companies\/[^/]+\/profile/, title: /profile didn't load/ },
  { name: "knowledge", url: "/study-plan", api: /\/api\/topics\/status/, title: "The database is not responding." },
  { name: "settings", url: "/settings", api: /\/api\/user\/profile-summary/, title: "The database is not responding.", back: (p) => p.getByRole("heading", { name: "Profile", exact: true }) },
  { name: "coding", url: "/coding", api: /\/api\/coding\/(problems|next)/, title: "Couldn't load a problem" },
];

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport, reducedMotion: "reduce" });

    test.describe("a failed load", () => {
      test.use({ history: "rich" });
      for (const f of FAILURES) {
        test(`${f.name} says so and recovers`, async ({ page, backend: _, signedIn: __ }) => {
          const up = await takeDown(page, f.api);
          await page.goto(f.url);
          const message = page.getByText(f.title).first();
          await expect(message).toBeVisible();
          if (f.never) await expect(page.getByText(f.never)).toHaveCount(0);
          await check(page, `error-${f.name}`);
          up();
          await page.getByRole("button", { name: "Try again" }).click();
          await expect(message).toBeHidden();
          if (f.back) await expect(f.back(page)).toBeVisible();
        });
      }
    });

    test("no sessions yet leads to an interview", async ({ page, backend: _, signedIn: __ }) => {
      await page.goto("/replay");
      await expect(page.getByText("No sessions yet")).toBeVisible();
      await expect(page.getByRole("searchbox")).toHaveCount(0);
      await check(page, "empty-sessions");
      await page.getByRole("button", { name: "Set up an interview" }).click();
      await expect(page).toHaveURL(/\/setup$/);
    });
  });
}
