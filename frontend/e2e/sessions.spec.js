import AxeBuilder from "@axe-core/playwright";
import { expect, test, settled } from "./fixtures";

const axe = async (page) => {
  await settled(page);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
    .violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
};

test.describe("sessions and replay", () => {
  test.use({ history: "rich", reducedMotion: "reduce" });

  test("list filters and sorts; rating change comes from the activity feed", async ({ page, backend: _, signedIn: __ }) => {
    await page.goto("/replay");
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(9);
    // Meta session 8: activity says -3 (a coding submission sat between interviews).
    await expect(rows.filter({ hasText: "Meta" })).toContainText("-3");

    await page.getByLabel("Company").selectOption("google");
    await expect(rows).toHaveCount(4);
    await page.getByLabel("Sort").selectOption("highest");
    await expect(rows.first()).toContainText("7.8");
    expect(await axe(page)).toEqual([]);
  });

  test("a replay steps through questions and links back to the list", async ({ page, backend: _, signedIn: __ }) => {
    await page.goto("/replay");
    await page.getByRole("button", { name: /^Google · Senior Engineer — L4/ }).first().click();
    await expect(page).toHaveURL(/\/replay\/9$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Google, Senior Engineer — L4");
    await expect(page.getByRole("heading", { level: 2 })).toContainText("Design a rate limiter");

    // The whole session first, from its own answers.
    const summary = page.getByRole("region", { name: "This session as a whole" });
    await expect(summary).toContainText("StrongestCommunication8.0 on average");
    await expect(summary).toContainText("Work onProblem solving6.7 on average");
    await expect(summary).toContainText("Study nextConsistency models");

    // A later try is kept with its question, folded.
    await page.getByText("Try 2, for practice").click();
    await expect(page.getByText("The second go at it.")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    if (process.env.SHOTS) for (const [w, h] of [[1536, 730], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${process.env.SHOTS}/replay-top-${w}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("heading", { level: 2 })).toContainText("three regions");
    await expect(page.getByRole("region", { name: "Gaps found" })).toContainText("Consistency models");
    await expect(page.getByText("What the live coach said")).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // The address holds the open question, so a refresh stays on it.
    await expect(page).toHaveURL(/\/replay\/9\?q=2$/);
    await page.reload();
    await expect(page.getByRole("heading", { level: 2 })).toContainText("three regions");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/replay.png` });

    await page.getByRole("button", { name: "All sessions" }).click();
    await expect(page).toHaveURL(/\/replay$/);
  });
});
