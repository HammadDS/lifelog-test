import { defineConfig } from "@playwright/test";

// End-to-end tests against a running stack: `make up && make demo`, then `make e2e`.
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1, // the tests share the demo accounts
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: process.env.CI ? undefined : "chrome", // locally, use the installed Chrome
    trace: "retain-on-failure",
  },
});
