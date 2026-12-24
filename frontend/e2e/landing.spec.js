// The landing page paints its hero first and loads everything below it as a
// separate chunk. These tests guard what a visitor can do either way: the
// sections arrive without any interaction, a nav link works even when it is
// clicked before they have loaded, and the footer's links still navigate.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 1440, height: 900 } });

test("the hero shows at once and the rest of the page loads by itself", async ({ page, backend: _ }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("A real interview.");
  await expect(page.getByRole("button", { name: /Try your first question/ })).toBeVisible();
  // No scrolling or clicking: the lower sections still mount.
  for (const id of ["film", "demo", "features", "proof", "graph"]) {
    await expect(page.locator(`#${id}`)).toHaveCount(1, { timeout: 8000 });
  }
});

test("a nav link clicked straight away scrolls to its section", async ({ page, backend: _ }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Features" }).click();
  await expect(page.locator("#features")).toBeInViewport({ timeout: 8000 });
});

test("the footer's privacy link opens the privacy policy", async ({ page, backend: _ }) => {
  await page.goto("/");
  const privacy = page.locator("footer").getByRole("button", { name: "Privacy" });
  await privacy.scrollIntoViewIfNeeded({ timeout: 8000 });
  await privacy.click();
  await expect(page).toHaveURL(/\/privacy$/);
});
