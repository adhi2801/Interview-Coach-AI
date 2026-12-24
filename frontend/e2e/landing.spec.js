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

test("picking a missed topic lists what to study first, in the graph's own order", async ({ page, backend: _ }) => {
  await page.goto("/");
  const features = page.locator("#features");
  await features.getByRole("tab", { name: "Knowledge graph" }).click({ timeout: 8000 });
  await features.getByRole("button", { name: "Rate Limiting" }).click();
  await expect(features.getByRole("list", { name: /What to study for Rate Limiting/ }).getByRole("listitem")).toHaveCount(3);
  await expect(features.getByText("3 topics, in this order.")).toBeVisible();
});

test("a film chapter button moves the film to that chapter", async ({ page, backend: _ }) => {
  await page.goto("/");
  const chapters = page.getByRole("navigation", { name: "Film chapters" });
  await chapters.getByRole("button", { name: "Marks" }).click({ timeout: 8000 });
  await expect(chapters.getByRole("button", { name: "Marks" })).toHaveAttribute("aria-current", "step", { timeout: 5000 });
});
