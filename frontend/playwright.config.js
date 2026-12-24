import { defineConfig, devices } from "@playwright/test";

// Browser tests against the production build (`npm run build` first), with
// the API and coaching socket mocked in e2e/fixtures.js. PW_PORT picks
// another port when 4173 is taken (a second checkout running its tests).
const PORT = Number(process.env.PW_PORT || 4173);

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
