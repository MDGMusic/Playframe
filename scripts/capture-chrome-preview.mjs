import { chromium } from "@playwright/test";
import { defaultState } from "../src/defaults.ts";
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const state = structuredClone(defaultState);
  state.settings.showDemo = true;
  await page.addInitScript(
    (s) =>
      localStorage.setItem("playframe-chrome-library-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("http://127.0.0.1:1431/?app");
  await page.getByRole("heading", { name: /Jump back in/ }).waitFor();
  await page.locator(".console-game img").first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((i) => i.decode().catch(() => {})),
    );
  });
  await mkdir("tests/chrome-results", { recursive: true });
  await page.screenshot({ path: "tests/chrome-results/shared-dashboard.png" });
  execFileSync("python", [
    "-c",
    "from PIL import Image; Image.open('tests/chrome-results/shared-dashboard.png').convert('RGB').save('public/pwa/dashboard-preview.webp', 'WEBP', quality=88)",
  ]);
  console.log(
    "Captured the real shared dashboard with clearly fictional demo artwork.",
  );
} finally {
  await browser.close();
}
