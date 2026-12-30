import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

// Real questions from engines/aptitude.py; the server's part is played here.
const DATA = JSON.parse(readFileSync(new URL("./aptitude-data.json", import.meta.url), "utf8"));

async function serve(page, { mode = "test", secondsLeft = 750 } = {}) {
  const sent = [];
  let number = 1;
  let finished = false;
  const state = () => ({ id: 7, mode, sections: ["numerical", "logical", "pseudocode"], length: 10, number, finished,
    ...(finished ? { result: DATA.result, review: DATA.review } : { seconds_left: mode === "test" ? secondsLeft : null, question: DATA.questions[number - 1] }) });
  await page.route("**/api/aptitude", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { tests: [] } });
    sent.push(["start", route.request().postDataJSON()]);
    mode = route.request().postDataJSON().mode;
    number = 1; finished = false;
    return route.fulfill({ json: state() });
  });
  await page.route("**/api/aptitude/7", (route) => route.fulfill({ json: state() }));
  await page.route("**/api/aptitude/7/answer", (route) => {
    sent.push(["answer", route.request().postDataJSON()]);
    const last = DATA.review[number - 1];
    if (number === 10) finished = true; else number += 1;
    return route.fulfill({ json: { ...state(), ...(mode === "practice" && { last }) } });
  });
  await page.route("**/api/aptitude/7/finish", (route) => { finished = true; sent.push(["finish"]); return route.fulfill({ json: state() }); });
  return sent;
}

const axe = async (page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };

for (const width of [1366, 390]) {
  test(`a timed test at ${width}px: start, answer, refresh, result`, async ({ page, backend: _, signedIn: __ }) => {
    test.slow();
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    const sent = await serve(page);
    await page.goto("/aptitude");
    await expect(page.getByText("None yet.")).toBeVisible();
    await axe(page);
    await shot(page, `apt-start-${width}`);
    await page.getByRole("button", { name: "Start the timed test" }).click();
    await expect(page).toHaveURL(/\/aptitude\/7$/);
    await expect(page.getByText(/^12:\d\d$/)).toBeVisible();
    const sure = page.getByRole("button", { name: "Answer, I'm sure" });
    await expect(sure).toBeDisabled();
    await axe(page);
    await shot(page, `apt-question-${width}`);
    await page.getByRole("radio").nth(1).check();
    await sure.click();
    await expect(page.getByText("Question 2 of 10")).toBeVisible();
    expect(sent.at(-1)).toEqual(["answer", { number: 1, choice: 1, sure: true }]);
    await page.reload();
    await expect(page.getByText("Question 2 of 10")).toBeVisible();
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByLabel("Program")).toBeVisible();
    await shot(page, `apt-code-${width}`);
    await page.getByRole("button", { name: "Finish now and see the result" }).click();
    await expect(page.getByRole("heading", { name: "Every question, worked" })).toBeVisible();
    await page.locator("summary").first().click();
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, `apt-result-${width}`);
  });
}

test("practice shows the working before the next question", async ({ page, backend: _, signedIn: __ }) => {
  const sent = await serve(page);
  await page.goto("/aptitude");
  await page.getByRole("checkbox", { name: /Logical/ }).uncheck();
  await page.getByRole("button", { name: "Practise without a clock" }).click();
  await expect(page.getByText("Question 1 of 10")).toBeVisible();
  expect(sent[0][1]).toEqual({ mode: "practice", sections: ["numerical", "pseudocode"], length: 10 });
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: "Right." })).toBeFocused();
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Answer, not sure" }).click();
  await expect(page.getByText("What this choice usually means:")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Working" })).toBeVisible();
  await axe(page);
  await shot(page, "apt-worked");
});

test("the test ends by itself when the time is up, and a failed answer keeps the choice", async ({ page, backend: _, signedIn: __ }) => {
  const sent = await serve(page, { secondsLeft: 6 });
  await page.route("**/api/aptitude/7/answer", (route) => route.fulfill({ status: 503, json: { error: "The server is busy." } }));
  await page.goto("/aptitude/7");
  await page.getByRole("radio").nth(2).check();
  await page.getByRole("button", { name: "Answer, not sure" }).click();
  await expect(page.getByRole("alert")).toContainText("Your choice is still here.");
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
  await expect(page.getByRole("heading", { name: "Your result" })).toBeVisible({ timeout: 15_000 });
  expect(sent.at(-1)).toEqual(["finish"]);
});
