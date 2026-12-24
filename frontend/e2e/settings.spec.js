import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

test("Download my data saves everything the account holds as one JSON file", async ({ page, backend, signedIn: _ }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download my data" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("interview-coach-data.json");
  const data = JSON.parse(readFileSync(await download.path(), "utf8"));
  expect(data.format).toBe("interview-coach-export/1");
  expect(data.account.email).toBe("ada@example.com");
  expect(backend.calls.some((c) => c.path === "/user/me/export")).toBe(true);
});

test("a changed switch says it was saved, and deleting offers a copy first", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/settings");
  await page.getByRole("switch", { name: "High-contrast code editor" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByRole("link", { name: "download your data" })).toHaveAttribute("href", "#data");
});
