// Stepping through the visitor's own code, on the real Python engine.
import AxeBuilder from "@axe-core/playwright";
import { expect, servePython, test } from "./fixtures";

const SEARCH = `def find(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] < target:
            lo = mid + 1
        elif nums[mid] > target:
            hi = mid - 1
        else:
            return mid
    return -1

nums = [2, 5, 8, 12, 16, 23, 38]
print(find(nums, 16))`;

async function openWith(page, code, input = "") {
  await servePython(page);
  await page.goto("/coding");
  await expect(page.locator(".monaco-editor .view-lines").first()).toContainText("two_sum in Python", { timeout: 20_000 });
  if (page.viewportSize().width < 768) await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.locator(".monaco-editor").first().click();
  await page.evaluate((text) => window.monaco?.editor.getEditors()[0].setValue(text), code);
  if (page.viewportSize().width < 768) await page.getByRole("button", { name: "Output", exact: true }).click();
  await page.getByText("Try your own input").click();
  await page.getByLabel("Your own input").fill(input);
  await page.getByRole("button", { name: "Step through it" }).click();
  const view = page.getByRole("dialog", { name: "Step through your code" });
  await expect(view.getByRole("slider", { name: "Step" })).toBeVisible({ timeout: 100_000 });
  return view;
}

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`a search, step by step, at ${viewport.width}px`, async ({ page, backend, signedIn: _ }) => {
    test.slow();
    await page.setViewportSize(viewport);
    const view = await openWith(page, SEARCH);
    const slider = view.getByRole("slider", { name: "Step" });
    await expect(view.getByText("Line 1 runs first.")).toBeVisible();
    await expect(slider).toBeFocused();

    // The keyboard goes on and back, and the end is one key away.
    await page.keyboard.press("ArrowRight");
    await expect(view.getByText(/Step 2 of/)).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(view.getByRole("button", { name: "Back" })).toBeDisabled();
    await view.getByRole("button", { name: /^Line 5, ran 3 times/ }).click();
    await expect(view.getByText(/mid is 3\. Line 5 is next/)).toBeVisible();
    await expect(view.getByText("find", { exact: true })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/step-${viewport.width}.png` });
    expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

    // From a value to the line that set it.
    await view.getByRole("button", { name: /where hi was last set/ }).click();
    await expect(view.getByText(/Line 2 ran: lo is 0, hi is 6/)).toBeVisible();
    await view.getByRole("button", { name: "Finish find" }).click();
    await expect(view.getByText(/Back from find/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    expect(backend.calls.filter((c) => /coding\/(run|try)/.test(c.path))).toEqual([]); // nothing left the browser
  });
}

test("a failing program opens where it failed", async ({ page, backend: _, signedIn: __ }) => {
  test.slow();
  const view = await openWith(page, "grid = [[0] * 3] * 2\nr, c = 0, 2\ngrid[r][c] = 7\nseen = {'a': 1}\nseen['b'] = grid[r][c + 1]");
  await expect(view.getByText("Line 5 stops the program. IndexError: list index out of range")).toBeVisible();
  await expect(view.getByText("Some of these rows are one and the same list")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/step-error.png` });
});

test("a program that can't start says why", async ({ page, backend: _, signedIn: __ }) => {
  test.slow();
  await servePython(page);
  await page.goto("/coding");
  await expect(page.locator(".monaco-editor .view-lines").first()).toContainText("two_sum in Python", { timeout: 20_000 });
  await page.evaluate(() => window.monaco.editor.getEditors()[0].setValue("def broken(:"));
  await page.getByText("Try your own input").click();
  await page.getByRole("button", { name: "Step through it" }).click();
  await expect(page.getByRole("dialog").getByText(/SyntaxError/)).toBeVisible({ timeout: 45_000 });
});
