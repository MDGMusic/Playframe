import { defineConfig } from "@playwright/test";
const deployedUrl = process.env.PLAYFRAME_CHROME_URL;
export default defineConfig({
  testDir: "./tests/chrome",
  testMatch: "**/*.e2e.ts",
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "tests/chrome-results",
  use: {
    baseURL: deployedUrl || "http://127.0.0.1:1431",
    browserName: "chromium",
    viewport: { width: 1366, height: 768 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: deployedUrl ? undefined : {
    env: { PLAYFRAME_TEST_HTML_REDIRECTS: "1" },
    command: "node scripts/serve-chrome.mjs",
    url: "http://127.0.0.1:1431",
    reuseExistingServer: true,
  },
});
