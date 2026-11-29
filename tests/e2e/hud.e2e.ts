import { test, expect } from "@playwright/test";
import { mockDesktop } from "./native-mock";
import { defaultState } from "../../src/defaults";
const metrics = {
  cpuPercent: 31,
  memoryUsedMb: 8192,
  memoryTotalMb: 16384,
  commitUsedMb: 10000,
  commitLimitMb: 32768,
  cpuName: "Fixture CPU",
  clockMhz: 4200,
  logicalProcessors: 8,
  gpuPercent: 94,
  gpuDedicatedMb: 6144,
  gpuSharedMb: 512,
  game: {
    pid: 42,
    name: "GAME.exe",
    cpuPercent: 25,
    memoryMb: 2048,
    privateMb: 3500,
    readMbSec: 1.2,
    writeMbSec: 0.02,
  },
  sensors: {
    cpuTemperature: 62,
    gpuTemperature: 68,
    cpuPowerW: 75,
    gpuPowerW: 180,
    provider: true,
    fans: [],
  },
  frames: {
    fps: 144,
    frameMs: 6.94,
    low1: 118,
    p99Ms: 8.4,
    history: [7, 6.8, 6.9, 7, 6.7, 8.1, 7, 6.9, 7],
    sampleCount: 600,
    running: true,
    status: "Fixture timing",
  },
};
const config = {
  corner: "top-left",
  expanded: false,
  opacity: 90,
  refreshMs: 2000,
};
async function hudMock(page: any, label = "overlay") {
  await mockDesktop(page, { state: structuredClone(defaultState), label });
  await page.addInitScript(
    ({ metrics, config, label }: any) => {
      (window as any).__hud = {
        enabled: label === "performance-hud",
        pid: 42,
        config,
        metrics,
        hideShortcut: "Ctrl+Shift+F10",
      };
      const original = (window as any).__TAURI_INTERNALS__.invoke;
      (window as any).__TAURI_INTERNALS__.invoke = (
        cmd: string,
        args: any,
        options: any,
      ) => {
        if (
          cmd === "performance_hud_status" ||
          cmd === "performance_hud_heartbeat"
        )
          return Promise.resolve((window as any).__hud);
        if (cmd === "save_game_hud_preferences") {
          (window as any).__nativeCalls.push({ cmd, ...args });
          return Promise.resolve();
        }
        if (cmd === "set_performance_hud") {
          (window as any).__nativeCalls.push({ cmd, ...args });
          (window as any).__hud = { ...(window as any).__hud, ...args };
          return Promise.resolve((window as any).__hud);
        }
        if (cmd === "performance_targets")
          return Promise.resolve([
            {
              pid: 42,
              name: "GAME.exe",
              title: "Game fixture",
              suggested: true,
            },
          ]);
        if (cmd === "telemetry_snapshot") return Promise.resolve(metrics);
        return original(cmd, args, options);
      };
    },
    { metrics, config, label },
  );
}
test("Quick Access explicitly pins, positions, restyles and hides the independent HUD", async ({
  page,
}) => {
  await hudMock(page);
  await page.goto("/?overlay=1");
  await page
    .getByRole("navigation", { name: "Overlay tools" })
    .getByRole("button", { name: "Performance", exact: true })
    .click();
  const controls = page.getByRole("region", {
    name: "In-game performance HUD settings",
  });
  await expect(
    controls.getByRole("button", { name: "Pin over game", exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () =>
        (window as any).__nativeCalls.filter(
          (c: any) => c.cmd === "set_performance_hud",
        ).length,
    ),
  ).toBe(0);
  await controls
    .getByRole("checkbox", { name: /Show HUD automatically/ })
    .check();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).__nativeCalls
            .filter((c: any) => c.cmd === "save_game_hud_preferences")
            .at(-1)?.autoPin,
      ),
    )
    .toBe(true);
  await controls
    .getByRole("button", { name: "HUD bottom right", exact: true })
    .click();
  await controls.getByLabel("HUD detail level").selectOption("detailed");
  await controls
    .getByRole("button", { name: "Pin over game", exact: true })
    .click();
  await expect(page.getByLabel("Performance game process")).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__hud)).toMatchObject({
    enabled: true,
    pid: 42,
    config: { corner: "bottom-right", expanded: true },
  });
  await controls
    .getByRole("button", { name: "HUD top right", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__hud.config.corner))
    .toBe("top-right");
  await controls.getByRole("button", { name: "Hide HUD", exact: true }).click();
  await expect(page.getByLabel("Performance game process")).toBeEnabled();
  expect(await page.evaluate(() => (window as any).__hud.enabled)).toBe(false);
  await page.screenshot({
    path: "tests/screenshots/quick-access-sharp-hud-settings.png",
  });
});
test("HUD stays compact and transparent, uses sharp edges, and blanks stale FPS", async ({
  page,
}) => {
  await hudMock(page, "performance-hud");
  await page.setViewportSize({ width: 304, height: 258 });
  await page.goto("/?hud=1");
  const hud = page.getByRole("complementary", {
    name: "Pinned game performance",
  });
  await expect(hud.locator(".hud-fps>strong")).toHaveText("144");
  expect(
    await hud.evaluate((e) => ({
      radius: getComputedStyle(e).borderRadius,
      pointer: getComputedStyle(e).pointerEvents,
      clip: getComputedStyle(e).clipPath,
      height: e.getBoundingClientRect().height,
    })),
  ).toMatchObject({ radius: "0px", pointer: "none", height: 142 });
  expect(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
  ).toBe("rgba(0, 0, 0, 0)");
  await page.screenshot({
    path: "tests/screenshots/game-hud-compact.png",
    omitBackground: true,
  });
  await page.evaluate(async () => {
    const events = await import(
      "/node_modules/@tauri-apps/api/event.js" as string
    );
    const state = (window as any).__hud;
    state.config.expanded = true;
    await events.emit("hud-state", state);
  });
  await expect(hud).toHaveClass(/hud-expanded/);
  await page.screenshot({
    path: "tests/screenshots/game-hud-detailed.png",
    omitBackground: true,
  });
  await page.evaluate(async () => {
    const events = await import(
      "/node_modules/@tauri-apps/api/event.js" as string
    );
    const state = (window as any).__hud;
    state.metrics.frames.ageSeconds = 10;
    await events.emit("hud-state", state);
  });
  await expect(hud.locator(".hud-fps>strong")).toHaveText("—");
  await expect(hud).toContainText("NO NEW FRAMES");
  await page.evaluate(async () => {
    const events = await import(
      "/node_modules/@tauri-apps/api/event.js" as string
    );
    await events.emit("hud-state", { enabled: false });
  });
  await expect(hud).toHaveCount(0);
});
