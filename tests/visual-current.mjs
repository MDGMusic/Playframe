// Offscreen Chromium review of the installed catalog; no desktop control or launching.
import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";
const state = JSON.parse(
  await fs.readFile("tests/private-native-state.json", "utf8"),
);
const originals = new Map();
const cachedArt = JSON.parse(
  await fs.readFile(
    path.join(
      process.env.APPDATA,
      "com.consoledeck.frontend/artwork/app-artwork.json",
    ),
    "utf8",
  ),
);
for (const entry of state.entries) {
  const art = cachedArt[entry.name];
  if (entry.kind === "app" && !entry.cover && art?.file)
    entry.cover = path.join(
      process.env.APPDATA,
      "com.consoledeck.frontend/artwork",
      art.file,
    );
}
for (const entry of state.entries)
  for (const key of ["cover", "hero", "icon"])
    if (entry[key]) {
      const name = "live-" + path.basename(entry[key]);
      originals.set(name, entry[key]);
      entry[key] = "/art/" + name;
    }
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/art/live-*", async (route) => {
  const file = originals.get(
    decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").pop(),
    ),
  );
  if (file) await route.fulfill({ path: file });
  else await route.abort();
});
await page.addInitScript(
  (s) => localStorage.setItem("console-deck-preview-v1", JSON.stringify(s)),
  state,
);
await page.goto("http://127.0.0.1:1420");
await page.locator(".console-home").waitFor();
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all(
    [...document.images].map((i) => i.decode().catch(() => {})),
  );
});
await fs.mkdir("tests/screenshots", { recursive: true });
for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1280, height: 720 },
]) {
  await page.setViewportSize(viewport);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Home", exact: true })
    .click();
  await page.locator(".console-home").waitFor();
  await page.mouse.move(5, 5);
  await page.screenshot({
    path: `tests/screenshots/gaming-home-${viewport.width}x${viewport.height}.png`,
    animations: "disabled",
  });
  console.log(
    JSON.stringify({
      viewport,
      scrollWidth: await page.evaluate(
        () => document.documentElement.scrollWidth,
      ),
      innerWidth: viewport.width,
    }),
  );
}
await page.setViewportSize({ width: 1920, height: 1080 });
await page.getByRole("button", { name: "Open settings", exact: true }).click();
await page.getByRole("heading", { name: "Settings" }).waitFor();
await page
  .getByRole("slider", { name: "Text size", exact: false })
  .scrollIntoViewIfNeeded();
await page.screenshot({
  path: "tests/screenshots/gaming-custom-sliders.png",
  animations: "disabled",
});
console.log(
  JSON.stringify({
    sliderAppearance: await page
      .getByRole("slider", { name: "Text size", exact: false })
      .evaluate((el) => getComputedStyle(el).appearance),
    errors,
  }),
);
await page.goto("http://127.0.0.1:1420/?overlay=1");
await page.locator(".overlay-dock").waitFor();
await page.screenshot({
  path: "tests/screenshots/quick-access-dock.png",
  animations: "disabled",
});
await page
  .getByRole("navigation", { name: "Overlay tools" })
  .getByRole("button", { name: "Library", exact: true })
  .click();
await page.locator(".overlay-catalog").waitFor();
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all(
    [...document.images].map((i) => i.decode().catch(() => {})),
  );
});
await page.screenshot({
  path: "tests/screenshots/quick-access-overlay.png",
  animations: "disabled",
});
for (const size of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
]) {
  await page.setViewportSize(size);
  for (const name of ["Performance", "Sound", "Screenshots", "Saved"]) {
    await page
      .getByRole("navigation", { name: "Overlay tools" })
      .getByRole("button", { name, exact: true })
      .click();
    await page.screenshot({
      path: `tests/screenshots/quick-access-${name.toLowerCase()}-${size.width}.png`,
      animations: "disabled",
    });
  }
}
await browser.close();
if (errors.length) process.exitCode = 1;
