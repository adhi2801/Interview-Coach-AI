// The editor's own settings, and Vim keys on the real editor.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const text = (page) => page.evaluate(() => window.monaco.editor.getEditors()[0].getValue());
const lines = (page) => page.locator(".monaco-editor .view-lines").first();

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`text size, wrapping and contrast, at ${viewport.width}px`, async ({ page, backend: _, signedIn: __ }) => {
    test.slow();
    await page.setViewportSize(viewport);
    const open = async () => {
      await page.goto("/coding");
      if (viewport.width < 768) await page.getByRole("button", { name: "Code", exact: true }).click();
      await expect(lines(page)).toContainText("two_sum in Python", { timeout: 20_000 });
    };
    const size = () => lines(page).locator(".view-line").first().evaluate((el) => getComputedStyle(el).fontSize);
    await open();
    await page.getByRole("button", { name: "Editor settings" }).click();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Larger text" }).click();
    await page.getByLabel("Wrap long lines").check();
    await expect.poll(size).toBe("18px");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings-${viewport.width}.png` });
    expect((await new AxeBuilder({ page }).include("[aria-label='Editor settings'][role=group]").analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.getByLabel("High contrast").check();
    await expect(page.locator(".monaco-editor.hc-black").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Larger text" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Editor settings" })).toBeFocused();

    await open(); // remembered on this device
    await expect.poll(size).toBe("18px");
  });
}

test("Vim keys: move, delete, undo, indent, search, and off again", async ({ page, backend: _, signedIn: __ }) => {
  test.slow();
  await page.goto("/coding");
  await expect(lines(page)).toContainText("two_sum in Python", { timeout: 20_000 });
  await page.evaluate(() => window.monaco.editor.getEditors()[0].setValue("one\ntwo\nthree"));
  await page.getByRole("button", { name: "Editor settings" }).click();
  await page.getByLabel("Vim keys").check();
  await page.keyboard.press("Escape");
  const status = page.getByLabel("Vim mode");
  await expect(status).toContainText("NORMAL", { timeout: 15_000 });
  await lines(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.type("ggdd");
  await expect.poll(() => text(page)).toBe("two\nthree");
  await page.keyboard.type("u");
  await expect.poll(() => text(page)).toBe("one\ntwo\nthree");
  await page.keyboard.type("G>>");
  await expect.poll(() => text(page)).toBe("one\ntwo\n    three");
  await page.keyboard.type("<<");
  await expect.poll(() => text(page)).toBe("one\ntwo\nthree");
  await page.keyboard.type("ggcwfour");
  await expect(status).toContainText("INSERT");
  await page.keyboard.press("Escape");
  await expect.poll(() => text(page)).toBe("four\ntwo\nthree");
  await page.keyboard.type("/three");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/vim.png` });
  await page.keyboard.press("Enter");
  await page.keyboard.type("x");
  await expect.poll(() => text(page)).toBe("four\ntwo\nhree");

  await page.getByRole("button", { name: "Editor settings" }).click();
  await page.getByLabel("Vim keys").uncheck();
  await page.keyboard.press("Escape");
  await lines(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("dd");
  await expect.poll(() => text(page)).toBe("ddfour\ntwo\nhree");
});
