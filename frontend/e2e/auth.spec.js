import { expect, test, RENEWED_EXPIRES_AT } from "./fixtures";

test("forgot password: from the login page to 'check your email'", async ({ page, backend }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByRole("button", { name: "Send the reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("It works for 30 minutes.")).toBeVisible();
  expect(backend.calls.find((c) => c.path === "/auth/forgot-password").body).toEqual({ email: "ada@example.com" });
});

test("a reset link sets the password, logs in, and leaves no token in the address bar", async ({ page, backend }) => {
  await page.goto("/reset-password#token=good-token");
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByLabel("New password", { exact: true }).fill("a-new-password");
  await page.getByLabel("Confirm new password").fill("a-different-one");
  await page.getByRole("button", { name: "Save and log in" }).click();
  await expect(page.getByText("The two passwords don't match.")).toBeVisible();

  await page.getByLabel("Confirm new password").fill("a-new-password");
  await page.getByRole("button", { name: "Save and log in" }).click();
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening|night), Ada/ })).toBeVisible();
  expect(backend.calls.find((c) => c.path === "/auth/reset-password").body).toEqual({ token: "good-token", new_password: "a-new-password" });
});

test("a used or expired reset link says so", async ({ page, backend: _ }) => {
  await page.goto("/reset-password#token=used-token");
  await page.getByLabel("New password", { exact: true }).fill("a-new-password");
  await page.getByLabel("Confirm new password").fill("a-new-password");
  await page.getByRole("button", { name: "Save and log in" }).click();
  await expect(page.getByRole("alert")).toContainText("already been used or has expired");
});

test("a reset link without its token explains what to do", async ({ page, backend: _ }) => {
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "This link isn't complete" })).toBeVisible();
  await page.getByRole("button", { name: "Ask for a new reset link" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
});

test("signup counts down to the password minimum", async ({ page, backend: _ }) => {
  await page.goto("/signup");
  await page.getByLabel("Password", { exact: true }).fill("abc");
  await expect(page.getByText("5 more characters to go.")).toBeVisible();
});

test("a login close to expiry is renewed while the app is open", async ({ page, backend, signedIn: _ }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("session_expires_at"))).toBe(RENEWED_EXPIRES_AT);
  expect(backend.calls.filter((c) => c.path === "/auth/refresh")).toHaveLength(1);
});

test("a guest tries it without an account, then keeps their progress", async ({ page, backend }) => {
  await page.goto("/signup");
  await page.getByRole("button", { name: "Try it without an account" }).click();
  // First entry into the dashboard loads its chart chunks cold; with the
  // whole suite running in parallel that took over 5 s locally. Speed has
  // its own gate (bundle budget, baseline), this test checks the flow.
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening|night), Guest/ })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText("Guest: kept for 7 days")).toBeVisible();
  await page.getByRole("button", { name: "Keep your progress" }).click();

  await expect(page.getByRole("heading", { name: "Keep your progress" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Password and sign-in" })).toHaveCount(0); // a guest has no password to change
  await page.getByLabel("Name").fill("Grace");
  await page.getByLabel("Email").fill("Grace@Example.com");
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Keep my progress" }).click();

  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(page.getByText("grace@example.com")).toBeVisible();
  expect(backend.calls.find((c) => c.path === "/auth/claim").body).toEqual({ name: "Grace", email: "Grace@Example.com", password: "correct-horse-battery" });
});

test("the first field is focused once the page has painted", async ({ page, backend: _ }) => {
  await page.goto("/signup");
  await expect(page.locator("#signup-name")).toBeFocused();
  await page.goto("/login");
  await expect(page.locator("#login-email")).toBeFocused();
  await page.goto("/forgot-password");
  await expect(page.locator("#forgot-email")).toBeFocused();
});
