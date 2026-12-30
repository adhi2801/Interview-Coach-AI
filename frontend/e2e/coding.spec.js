import AxeBuilder from "@axe-core/playwright";
import { expect, test, REFERENCE_SOLUTION, servePython } from "./fixtures";

const editor = (page) => page.locator(".monaco-editor").first();
const editorText = (page) => page.locator(".monaco-editor .view-lines").first();

async function chooseLanguage(page, label) {
  await page.getByRole("button", { name: /Python 3\.14|JavaScript \(Node 22\)|C\+\+ 20|Java 17/ }).first().click();
  await page.getByRole("option", { name: label }).click();
}

test("Python loads when the room opens, and runs the examples without the server", async ({ page, backend, signedIn: _ }) => {
  test.slow();
  await servePython(page);
  const asked = page.waitForRequest(/pyodide\.mjs$/, { timeout: 30_000 });
  await page.goto("/coding");
  await expect(editorText(page)).toContainText("two_sum in Python", { timeout: 20_000 });
  await asked; // nothing has been typed yet

  const run = async (code) => {
    await editor(page).click();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText(code);
    await page.getByRole("button", { name: /^Run/ }).click();
  };
  const serverRuns = () => backend.calls.filter((c) => c.path === "/coding/run").length;
  // On a busy machine the server may answer the first run while Python goes
  // on loading; from then on every run must stay in the browser.
  let before;
  await expect(async () => {
    before = serverRuns();
    await run("print(sum(map(int, input().split())))");
    await expect(page.getByText("1 of 1 examples passed")).toBeVisible({ timeout: 20_000 });
    expect(serverRuns()).toBe(before);
  }).toPass({ timeout: 60_000 });
  await run("print(undefined_name)");
  await expect(page.getByText(/NameError/)).toBeVisible();
  await run("while True: pass");
  await expect(page.getByText("Time limit exceeded")).toBeVisible({ timeout: 15_000 });
  expect(serverRuns()).toBe(before);
});

test.describe("coding room", () => {
  test.beforeEach(async ({ page, backend: _, signedIn: __ }) => {
    await page.goto("/coding");
    await expect(page.getByText("Two Sum").first()).toBeVisible();
    await expect(editorText(page)).toContainText("two_sum in Python", { timeout: 20_000 });
  });

  test("switching language keeps the same problem and each language's draft", async ({ page }) => {
    await editor(page).click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("print(3)  # my python answer");

    await chooseLanguage(page, "Java 17");
    await expect(page.getByText("Two Sum").first()).toBeVisible();          // not a different problem
    await expect(editorText(page)).toContainText("two_sum in Java");

    await chooseLanguage(page, "Python 3.14");
    await expect(editorText(page)).toContainText("my python answer");       // draft restored
  });

  test("the draft survives a page reload", async ({ page }) => {
    await editor(page).click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("print('kept after reload')");
    // Autosave is debounced: wait until the draft is actually stored.
    // Monaco types slowly when the machine is busy, so allow for it.
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ic_draft:two_sum:python")), { timeout: 20_000 })
      .toContain("kept after reload");
    await page.reload();
    await expect(editorText(page)).toContainText("kept after reload", { timeout: 20_000 });
  });

  test("run shows sample results; submit shows the review and the rating change", async ({ page, backend }) => {
    await page.getByRole("button", { name: /^Run/ }).click();
    await expect(page.getByText("1 of 1 examples passed")).toBeVisible();

    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByRole("tab", { name: "Review" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Clean and direct.")).toBeVisible();
    await expect(page.getByText("+16")).toBeVisible();                       // 1,200 → 1,216
    expect(backend.calls.filter((c) => c.path === "/coding/submit")).toHaveLength(1);

    await page.getByRole("tab", { name: "Output" }).click();
    await expect(page.getByText("2 of 2 tests passed")).toBeVisible();
    await expect(page.getByRole("region", { name: "Attempts on this problem" }).getByRole("listitem")).toHaveCount(2);
  });

  test("a reference solution opens only after submitting, and stays open after a reload", async ({ page }) => {
    await page.getByRole("tab", { name: "Review" }).click();
    await expect(page.getByText("Once you've submitted, a reference solution opens up here")).toBeVisible();
    await expect(page.getByRole("button", { name: "See a reference solution" })).toHaveCount(0);

    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByText("Clean and direct.")).toBeVisible();
    await page.getByRole("button", { name: "See a reference solution" }).click();
    await expect(page.getByLabel("Reference solution code")).toHaveText(REFERENCE_SOLUTION);

    await page.reload();
    await page.getByRole("tab", { name: "Review" }).click();
    await expect(page.getByRole("button", { name: "See a reference solution" })).toBeVisible();
  });

  test("Ctrl+Enter runs the examples while typing in the editor, once", async ({ page, backend }) => {
    await editor(page).click();
    await page.keyboard.press("Control+Enter");
    await expect(page.getByText("1 of 1 examples passed")).toBeVisible();
    expect(backend.calls.filter((c) => c.path === "/coding/run")).toHaveLength(1);
  });

  test("a run that has to wait for Python says so, and goes to the server if Python can't load", async ({ page, backend }) => {
    let letGo;
    const held = new Promise((resolve) => { letGo = resolve; });
    await page.route("https://cdn.jsdelivr.net/pyodide/**", async (route) => { await held; await route.abort(); });
    await page.getByRole("button", { name: /^Run/ }).click();
    await expect(page.getByText("Starting Python in your browser")).toBeVisible();
    expect(backend.calls.filter((c) => c.path === "/coding/run")).toHaveLength(0);
    letGo();
    await expect(page.getByText("1 of 1 examples passed")).toBeVisible();
    expect(backend.calls.filter((c) => c.path === "/coding/run")).toHaveLength(1);
  });

  test("a failing example shows what went wrong and links to the line", async ({ page }) => {
    await page.route("**/api/coding/run", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({
        results: [{ passed: false, input: "1 2", expected: "3", actual: "", stderr: `File "main.py", line 1\nNameError: name 'x' is not defined` }],
        passed_count: 0, total: 1,
      }),
    }));
    await page.getByRole("button", { name: /^Run/ }).click();
    await expect(page.getByText("0 of 1 examples passed")).toBeVisible();
    await expect(page.getByText("(nothing printed)")).toBeVisible();
    await expect(page.getByText(/NameError/)).toBeVisible();
    await page.getByRole("button", { name: "Go to line 1" }).click();
  });

  test("runs on an input of their own, and shows where a longer output first differs", async ({ page, backend }) => {
    await page.getByText("Try your own input").click();
    const input = page.getByRole("textbox", { name: "Your own input" });
    await expect(input).toHaveValue("1 2");
    await input.fill("40 2");
    await page.getByRole("button", { name: "Run on this input" }).click();
    await expect(page.getByText("42", { exact: true })).toBeVisible();
    expect(backend.calls.find((c) => c.path === "/coding/try").body.input).toBe("40 2");

    await page.route("**/api/coding/run", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      results: [{ passed: false, input: "3", expected: "1\n2\n3", actual: "1\n5\n3", stderr: "" }], passed_count: 0, total: 1 }) }));
    await page.getByRole("button", { name: /^Run Ctrl/ }).click();
    await expect(page.getByText("First difference on line 2: expected 2, got 5.")).toBeVisible();
  });

  test("the problem browser suggests one, narrows the list, and shows what was tried", async ({ page, backend }) => {
    await page.getByRole("button", { name: "Change problem" }).click();
    const browser = page.getByRole("dialog", { name: "Choose a problem" });
    await expect(browser.getByText("You've solved 0 of 2.")).toBeVisible();
    await expect(browser.getByRole("button", { name: /^Pick up next: Reverse Words/ })).toBeVisible();
    await browser.getByRole("combobox", { name: "Topic" }).selectOption("Arrays");
    await expect(browser.getByText("1 problem", { exact: true })).toBeVisible();
    await expect(browser.getByRole("listitem").getByText("Two Sum")).toBeVisible();
    await browser.getByRole("searchbox", { name: "Search titles" }).fill("zebra");
    await browser.getByRole("button", { name: "Show every problem" }).click();
    await expect(browser.getByRole("listitem")).toHaveCount(2);
    expect((await new AxeBuilder({ page }).include("dialog[open]").analyze()).violations).toEqual([]);
    await browser.getByRole("button", { name: /^Reverse Words/ }).click();
    await expect(browser).toBeHidden();
    await expect(page.getByRole("heading", { name: "Reverse Words" })).toBeVisible();
    expect(backend.calls.some((c) => c.path === "/coding/progress")).toBe(true);
  });

  test("a failed run says nothing was scored and can be retried", async ({ page }) => {
    await page.route("**/api/coding/run", (route) => route.fulfill({
      status: 503, contentType: "application/json", body: JSON.stringify({ error: "The code sandbox is busy." }),
    }));
    await page.getByRole("button", { name: /^Run/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Your code wasn't run" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

test.describe("coding room on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("problem, code and output are each reachable, and nothing scrolls sideways", async ({ page, backend: _, signedIn: __ }) => {
    await page.goto("/coding");
    await expect(page.getByRole("heading", { name: "Two Sum" })).toBeVisible();

    await page.getByRole("button", { name: "Code", exact: true }).click();
    await expect(editorText(page)).toContainText("two_sum in Python", { timeout: 20_000 });
    await page.getByRole("button", { name: /^Run/ }).click();
    await expect(page.getByText("1 of 1 examples passed")).toBeVisible();   // switched to Output

    await page.getByRole("button", { name: "Problem", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Two Sum" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
