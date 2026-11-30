import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
const key = "playframe-chrome-library-v1";
async function prepared(page: Page) {
  await page.goto("/?app");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        ),
      );
  });
}
test("install manifest, touch layout and persistent web game library", async ({
  page,
  context,
  request,
}) => {
  await prepared(page);
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    name: "Playframe",
    display: "standalone",
    start_url: "/?app",
  });
  expect((await request.get("/pwa/icon-512.png")).ok()).toBe(true);
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: "Add game", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Entry name", exact: true })
    .fill("Friend's racing game");
  await page
    .getByRole("textbox", { name: "Game address" })
    .fill("https://example.com/racing");
  await page.getByRole("button", { name: "Racing", exact: true }).click();
  await page
    .getByRole("button", { name: "Add to library", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open Friend's racing game", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Favorite", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)!).entries[0]?.favorite,
        key,
      ),
    )
    .toBe(true);
  await page.reload();
  await page
    .getByRole("button", { name: /^Library/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Open Friend's racing game",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Open Friend's racing game", exact: true })
    .click();
  await context.route("https://example.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Test game</h1>" }),
  );
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: "Play now", exact: true }).click();
  const popup = await popupPromise;
  await popup.close();
  await expect
    .poll(() =>
      page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)!).entries[0]?.lastOpened || 0,
        key,
      ),
    )
    .toBeGreaterThan(0);
  const entry = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!).entries[0],
    key,
  );
  expect(entry.playtime).toBe(0);
  expect(entry.lastPlayed).toBeUndefined();
  expect(entry.lastOpened).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("heading", { name: /^Settings/ })).toBeVisible();
  await page.screenshot({
    path: "tests/chrome-results/chrome-touch.png",
    fullPage: true,
  });
});
test("local ROM executes, saves, restores and plays offline without uploading files", async ({
  page,
  context,
}) => {
  const external: string[] = [],
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  context.on("request", (r) => {
    if (
      !r
        .url()
        .startsWith(
          String(test.info().project.use.baseURL).replace(/\/$/, "") + "/",
        ) &&
      !r.url().startsWith("blob:") &&
      !r.url().startsWith("data:")
    )
      external.push(r.url());
  });
  await prepared(page);
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: "Import ROMs", exact: true }).click();
  await page
    .getByLabel("Choose ROM files", { exact: true })
    .setInputFiles(path.resolve("tests/fixtures/console-deck-test.nes"));
  await page.getByRole("button", { name: "Add 1 game", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const frame = page.frameLocator('iframe[title="Built-in game"]');
  await frame.locator(".ejs_start_button").click({ timeout: 30000 });
  await expect(page.locator(".player-phase")).toContainText("Playing", {
    timeout: 50000,
  });
  await expect(frame.locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Save state", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("State saved");
  await page.getByRole("button", { name: "Load state", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved state loaded");
  await page.screenshot({ path: "tests/chrome-results/chrome-rom.png" });
  await page.getByRole("button", { name: "Exit game", exact: true }).click();
  await page.waitForURL("/?app");
  const entry = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!).entries[0],
    key,
  );
  expect(entry.lastPlayed).toBeGreaterThan(0);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await frame.locator(".ejs_start_button").click();
  await expect(page.locator(".player-phase")).toContainText("Playing", {
    timeout: 40000,
  });
  await page.getByRole("button", { name: "Load state", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved state loaded");
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
