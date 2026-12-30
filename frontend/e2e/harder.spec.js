// Testing a solution beyond the examples, and playing back how it was
// written, on the real Python engine and a real problem's inputs.
import AxeBuilder from "@axe-core/playwright";
import { expect, servePython, test } from "./fixtures";

// The largest sum of a run of numbers, which has to hold at least one.
const FORGETS_NEGATIVES = `n = int(input())
best = now = 0
for x in map(int, input().split()):
    now = max(0, now + x)
    best = max(best, now)
print(best)`;
const TOO_SLOW = `n = int(input())
a = list(map(int, input().split()))
best = a[0]
for i in range(n):
    total = 0
    for j in range(i, n):
        total += a[j]
        best = max(best, total)
print(best)`;
const RIGHT = `n = int(input())
best = now = -10**9
for x in map(int, input().split()):
    now = max(x, now + x)
    best = max(best, now)
print(best)`;

const setCode = (page, code) => page.evaluate((text) => window.monaco.editor.getEditors()[0].setValue(text), code);

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`finds the input that breaks it, then how it slows down, at ${viewport.width}px`, async ({ page, backend, signedIn: _ }) => {
    test.slow();
    const phone = viewport.width < 768;
    const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}-${viewport.width}.png` });
    const pane = (name) => (phone ? page.getByRole("button", { name, exact: true }).click() : null);
    const clean = async (where) => expect((await new AxeBuilder({ page }).include(where).analyze()).violations).toEqual([]);
    await page.setViewportSize(viewport);
    await servePython(page);
    await page.goto("/coding");
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText("two_sum in Python", { timeout: 20_000 });
    await setCode(page, FORGETS_NEGATIVES);
    await pane("Output");
    const panel = page.getByRole("tabpanel");
    await panel.getByRole("button", { name: "Test my code" }).click();
    await expect(panel.getByRole("heading", { name: "This input breaks it" })).toBeVisible({ timeout: 100_000 });
    await expect(panel.getByText(/Your code is right on \d+ of 100 small inputs/)).toBeVisible();
    await expect(panel.locator("dl dd").first()).toHaveText(/^1\s+-\d$/); // one negative number: nothing smaller could break it
    await panel.getByRole("heading", { name: "Test it harder" }).scrollIntoViewIfNeeded();
    await shot("breaks");
    await clean("#coding-results");

    // From the failure straight into the step-through, on that input.
    await panel.getByRole("button", { name: "Step through it" }).first().click();
    await expect(page.getByRole("dialog").getByRole("slider", { name: "Step" })).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press("Escape");

    await setCode(page, TOO_SLOW);
    await expect(panel.getByText("You've changed your code since this test.")).toBeVisible();
    await panel.getByRole("button", { name: "Test it again" }).click();
    await expect(panel.getByRole("heading", { name: "Right, but too slow for large inputs" })).toBeVisible({ timeout: 60_000 });
    await expect(panel.getByText(/With 50,000 values it would need/)).toBeVisible();
    const took = Number((await panel.getByText(/yours takes/).textContent()).match(/yours takes about ([\d.]+) times/)[1]);
    expect(took).toBeGreaterThan(3); // two nested loops: 4 in theory
    expect(took).toBeLessThan(8); // wide, because the other tests are using the computer too
    await panel.getByRole("heading", { name: "Test it harder" }).scrollIntoViewIfNeeded();
    await shot("slow");
    await clean("#coding-results");

    await setCode(page, RIGHT);
    await panel.getByRole("button", { name: "Test it again" }).click();
    await expect(panel.getByRole("heading", { name: "Right, and fast enough" })).toBeVisible({ timeout: 60_000 });
    await expect(panel.getByRole("rowheader", { name: "50,000" })).toBeVisible();
    await shot("fast");
    expect(backend.calls.filter((c) => /coding\/(run|try|submit)/.test(c.path))).toEqual([]); // nothing left the browser

    // And the whole way there, played back.
    await page.getByRole("button", { name: /^Run/ }).or(page.getByRole("button", { name: "Code", exact: true })).first().click();
    if (phone) await page.getByRole("button", { name: /^Run/ }).click();
    await expect(panel.getByText(/of 1 examples passed/)).toBeVisible({ timeout: 30_000 });
    await panel.getByRole("button", { name: "Replay how you wrote it" }).click();
    const replay = page.getByRole("dialog", { name: "How you wrote it" });
    const slider = replay.getByRole("slider");
    const code = replay.getByRole("group", { name: "Your code at this point" });
    await expect(code).toContainText("now = max(x, now + x)");
    await expect(replay.getByText(/1 run, /)).toBeVisible();
    await shot("replay");
    await clean("dialog");
    await slider.focus();
    await page.keyboard.press("Home");
    await expect(code).toContainText("two_sum in Python");
    await page.keyboard.press("ArrowRight");
    await expect(code).toContainText("now = max(0, now + x)");
    await replay.getByRole("button", { name: "Play" }).click();
    await expect(code).toContainText("now = max(x, now + x)", { timeout: 15_000 });
    await expect(replay.getByRole("button", { name: "Play" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.keyboard.press("Escape");
    await expect(replay).toBeHidden();
  });
}
