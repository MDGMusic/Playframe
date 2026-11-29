import { mockDesktop } from "./native-mock";
import { test, expect } from "@playwright/test";
import path from "node:path";
test("bundled NES engine executes a ROM offline, accepts input, and restores a state", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [],
    external: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log("PLAYER", m.text().slice(0, 220));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      !["127.0.0.1", "localhost"].includes(url.hostname) &&
      url.protocol !== "blob:"
    ) {
      external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.route(
    (url) => url.pathname === "/qa/console.nes",
    (route) =>
      route.fulfill({
        path: path.resolve("tests/fixtures/console-deck-test.nes"),
        contentType: "application/octet-stream",
      }),
  );
  await page.route("**/emulator/player.html", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:;",
      },
    });
  });
  await page.goto("/?player=qa&core=fceumm&rom=/qa/console.nes");
  const frame = page.frameLocator('iframe[title="Built-in game"]');
  await frame.locator(".ejs_start_button").click({ timeout: 30000 });
  await expect(page.locator(".player-phase")).toContainText("Playing", {
    timeout: 50000,
  });
  await expect(frame.locator("canvas")).toBeVisible();
  const game = page
    .frames()
    .find((f) => f.url().endsWith("/emulator/player.html"))!;
  const color = () =>
    game.evaluate(async () => {
      const png = await (window as any).EJS_emulator.gameManager.screenshot();
      const bmp = await createImageBitmap(
        new Blob([png], { type: "image/png" }),
      );
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4)
        sum += data[i] + data[i + 1] * 2 + data[i + 2] * 3;
      return sum;
    });
  await expect.poll(color, { timeout: 15000 }).toBeGreaterThan(1000);
  const blue = await color();
  await page.getByRole("button", { name: "Save state", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("State saved");
  await frame.locator("canvas").click();
  await page.keyboard.down("z");
  await expect.poll(color, { timeout: 10000 }).not.toBe(blue);
  await page.keyboard.up("z");
  await page.getByRole("button", { name: "Load state", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved state loaded");
  await expect.poll(color, { timeout: 10000 }).toBe(blue);
  await page.screenshot({ path: "tests/screenshots/builtin-nes-running.png" });
  const checkpoint = await page.evaluate(() =>
    localStorage.getItem("emulation-preview-state-qa-manual"),
  );
  await frame.locator("canvas").click();
  await page.keyboard.down("z");
  await expect.poll(color).not.toBe(blue);
  await page.keyboard.up("z");
  await page.getByRole("button", { name: "Exit game", exact: true }).click();
  await page.waitForURL("/");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("emulation-preview-state-qa-manual"),
    ),
  ).toBe(checkpoint);
  expect(
    await page.evaluate(
      () =>
        localStorage.getItem("emulation-preview-state-qa-auto")?.length || 0,
    ),
  ).toBeGreaterThan(100);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("all bundled modern and fallback engines compile offline", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/emulator/player.html");
  const results = await page.evaluate(async () => {
    const cores = [
      "fceumm",
      "snes9x",
      "gambatte",
      "mgba",
      "picodrive",
      "mupen64plus_next",
      "desmume2015",
      "pcsx_rearmed",
      "stella2014",
    ];
    const results: string[] = [];
    for (const core of cores)
      for (const variant of ["wasm", "legacy-wasm"]) {
        const base = `/emulator/data/cores/unpacked/${core}-${variant}/`;
        for (const name of [
          "core.json",
          "build.json",
          "license.txt",
          `${core}_libretro.js`,
          `${core}_libretro.wasm`,
        ]) {
          const response = await fetch(base + name);
          if (!response.ok) throw new Error(`${core}: ${name} missing`);
          if (name.endsWith(".wasm"))
            await WebAssembly.compile(await response.arrayBuffer());
          else if (!(await response.text()).trim())
            throw new Error(`${core}: empty ${name}`);
        }
        results.push(`${core}-${variant}`);
      }
    return results;
  });
  expect(results).toHaveLength(18);
});

test("native player close requests save binary state before closing", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.route(
    (url) => url.pathname === "/qa/console.nes",
    (route) =>
      route.fulfill({
        path: path.resolve("tests/fixtures/console-deck-test.nes"),
        contentType: "application/octet-stream",
      }),
  );
  await mockDesktop(page, {
    label: "emulator",
    player: {
      id: "native-qa",
      name: "Native session test",
      core: "fceumm",
      romPath: "/qa/console.nes",
      hasSave: false,
    },
  });
  await page.goto("/?player=native-qa");
  await page.frameLocator("iframe").locator(".ejs_start_button").click();
  await expect(page.locator(".player-phase")).toContainText("Playing", {
    timeout: 40000,
  });
  await page.evaluate(async () => {
    const events = await import(
      "/node_modules/@tauri-apps/api/event.js" as string
    );
    await events.emit("builtin-close-requested");
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__nativeCalls.map((x: any) => x.cmd)),
    )
    .toEqual(["builtin_save", "builtin_close"]);
  const saved = await page.evaluate(() => (window as any).__nativeCalls[0]);
  expect(saved.bytes).toBeGreaterThan(100);
  expect(saved.slot).toBe("auto");
});
