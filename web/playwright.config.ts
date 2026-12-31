import { defineConfig } from "@playwright/test";

const browserName =
  (process.env.PW_BROWSER as "chromium" | "firefox" | "webkit") || "chromium";

export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    browserName,
    baseURL: process.env.E2E_URL || "http://127.0.0.1:3033",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
