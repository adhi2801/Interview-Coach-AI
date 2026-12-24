// The small surfaces around the pages: the go-to box and the account menu.
import { expect, test } from "./fixtures";

test.use({ history: "rich" });

test("the go-to box works from the keyboard and gives focus back", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Search/ }).click();
  const box = page.getByRole("combobox", { name: "Search pages and actions" });
  await expect(box).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Solve a coding problem" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(page.getByRole("button", { name: /^Search/ })).toBeFocused();
});

test("the account menu closes on Escape and on a click elsewhere", async ({ page, backend: _, signedIn: __ }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Account menu" });
  const logOut = page.getByRole("button", { name: "Log out" });
  await button.click();
  await expect(logOut).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(logOut).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await expect(logOut).toBeVisible();
  await page.mouse.click(300, 500);
  await expect(logOut).toBeHidden();
});
