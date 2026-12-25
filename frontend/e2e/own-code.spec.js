// An interview on the candidate's own repository, from the address to the
// second question.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, settled } from "./fixtures";

test.use({ reducedMotion: "reduce" });

// Text caught half way through its fade reads as low contrast.
async function violations(page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity));
  await page.waitForTimeout(400);
  await settled(page);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => v.id);
}

test("read a repository, then answer about real lines from it", async ({ page, backend, signedIn: _ }) => {
  await page.goto("/setup");
  await page.getByText("My own code").click();
  const address = page.getByLabel("Public GitHub repository");
  await expect(address).toBeFocused();
  await expect(page.getByRole("button", { name: "Start interview" })).toBeDisabled();

  await address.fill("github.com/ada/missing");
  await address.press("Enter");
  await expect(page.getByText(/We can't open this repository/)).toBeVisible();

  await address.fill("github.com/ada/limits");
  await expect(page.getByText(/We can't open this repository/)).toHaveCount(0);
  await page.getByRole("button", { name: "Read the code" }).click();
  await expect(page.getByRole("complementary", { name: "Company brief" })).toContainText("src/limiter.py");
  expect(await violations(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/setup.png`, fullPage: true });

  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: /Skip/ }).click();
  expect(backend.calls.find((c) => c.path === "/session/start").body.repo).toBe("github.com/ada/limits");

  const code = page.getByRole("region", { name: "Your code, src/limiter.py" });
  await expect(code).toContainText("with self.lock:");
  await expect(page.getByRole("link", { name: /Lines 5 to 13/ })).toHaveAttribute("href",
    /^https:\/\/github\.com\/ada\/limits\/blob\/[0-9a-f]{40}\/src\/limiter\.py#L5-L13$/);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeInViewport({ ratio: 0.9 });
  expect(await violations(page)).toEqual([]);
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 1536, height: 730 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.SHOTS}/room.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${process.env.SHOTS}/room-phone.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  await page.getByRole("textbox", { name: "Your answer" }).fill("Everyone waits on one lock, so I would shard it by key.");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Retry this question")).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("link", { name: /Lines 40 to 48/ })).toBeVisible();
});

test("the usual interview sends no repository", async ({ page, backend, signedIn: _ }) => {
  await page.goto("/setup");
  await page.getByText("My own code").click();
  await page.getByLabel("Public GitHub repository").fill("github.com/ada/limits");
  await page.getByText("The usual topics").click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: /Skip/ }).click();
  await expect(page.getByRole("region", { name: "Interview question" })).toBeVisible();
  expect(backend.calls.find((c) => c.path === "/session/start").body.repo).toBeNull();
});
