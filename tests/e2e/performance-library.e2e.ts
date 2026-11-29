import { test, expect } from "@playwright/test";
import { mockDesktop } from "./native-mock";
import { defaultState } from "../../src/defaults";
const entry = (id: string, categories: string[], lastPlayed?: number) => ({
  id,
  name: id,
  kind: "game",
  source: "manual",
  target: "C:\\QA\\game.exe",
  args: [],
  description: "Test fixture",
  categories,
  collections: [],
  favorite: false,
  addedAt: 1000,
  playtime: 0,
  lastPlayed,
});
const state = {
  ...structuredClone(defaultState),
  entries: [
    entry("Night circuit", ["Racing"], 20),
    entry("FPS fixture", ["FPS", "Action"], 10),
    entry("RPG fixture", ["RPG"]),
    entry("Unknown fixture", []),
  ],
};
test("library shelves, genre filters and genre editing preserve real play history", async ({
  page,
}) => {
  await mockDesktop(page, { state });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Library/ })
    .click();
  await expect(page.locator(".genre-shelf").first()).toContainText(
    "Recently played",
  );
  await expect(
    page
      .locator(".genre-shelf")
      .first()
      .getByRole("button", { name: /^Open / }),
  ).toHaveCount(2);
  await expect(page.locator(".genre-shelf").first()).not.toContainText(
    "RPG fixture",
  );
  await page.screenshot({
    path: "tests/screenshots/library-genre-shelves.png",
  });
  await page.getByRole("button", { name: "Racing 1", exact: true }).click();
  await expect(page.locator(".library-entries .game-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Open Night circuit", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit game", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .locator(".genre-editor")
    .getByRole("button", { name: "RPG", exact: true })
    .click();
  await expect(
    dialog
      .locator(".genre-editor")
      .getByRole("button", { name: "RPG", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__nativeState.entries[0].categories),
    )
    .toContain("RPG");
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Community", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect(page.locator(".preset-grid")).toHaveCount(0);
});
for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
])
  test(`performance menu metrics and lifecycle at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockDesktop(page, { state, label: "overlay" });
    await page.addInitScript(() => {
      const original = (window as any).__TAURI_INTERNALS__.invoke;
      (window as any).__TAURI_INTERNALS__.invoke = (
        cmd: string,
        args: any,
        options: any,
      ) => {
        if (
          [
            "performance_targets",
            "telemetry_snapshot",
            "start_frame_capture",
            "stop_frame_capture",
          ].includes(cmd)
        ) {
          (window as any).__nativeCalls.push({ cmd, ...args });
          if (cmd === "performance_targets")
            return Promise.resolve([
              {
                pid: 42,
                name: "game.exe",
                title: "Test game",
                suggested: true,
              },
            ]);
          if (cmd === "start_frame_capture") {
            (window as any).__capturing = true;
            return Promise.resolve();
          }
          if (cmd === "stop_frame_capture") {
            (window as any).__capturing = false;
            return Promise.resolve();
          }
          return Promise.resolve({
            cpuPercent: 25,
            memoryUsedMb: 8192,
            memoryTotalMb: 16384,
            commitUsedMb: 10000,
            commitLimitMb: 32768,
            cpuName: "QA CPU",
            clockMhz: 4200,
            logicalProcessors: 8,
            gpuPercent: 76,
            gpuDedicatedMb: 4096,
            gpuSharedMb: 512,
            game: {
              pid: 42,
              name: "game.exe",
              cpuPercent: 20,
              memoryMb: 2048,
              privateMb: 3500,
              readMbSec: 1.2,
              writeMbSec: 0.02,
            },
            sensors: {
              cpuTemperature: null,
              gpuTemperature: 65,
              cpuPowerW: null,
              gpuPowerW: 120,
              provider: true,
              fans: [{ name: "GPU fan", rpm: 1600 }],
            },
            frames: (window as any).__capturing
              ? {
                  fps: 120,
                  frameMs: 8.3,
                  low1: 98,
                  p99Ms: 10.2,
                  history: [8, 8.2, 8.5, 9, 8, 12, 8, 8, 8.3],
                  sampleCount: 600,
                  running: true,
                  status: "Test fixture capture",
                }
              : { fps: null, running: false, status: "Frame capture is off." },
          });
        }
        return original(cmd, args, options);
      };
    });
    await page.goto("/?overlay=1");
    await page
      .getByRole("navigation", { name: "Overlay tools" })
      .getByRole("button", { name: "Performance", exact: true })
      .click();
    const panel = page.getByRole("region", { name: "performance panel" });
    await expect(panel.getByLabel("Performance game process")).toHaveValue(
      "42",
    );
    await expect(
      panel.locator(".telemetry-metric").filter({ hasText: "CPU TEMPERATURE" }),
    ).toContainText("—");
    expect(
      await page.evaluate(
        () =>
          (window as any).__nativeCalls.filter(
            (c: any) => c.cmd === "start_frame_capture",
          ).length,
      ),
    ).toBe(0);
    await panel
      .getByRole("button", { name: "Capture 60 seconds", exact: true })
      .click();
    await expect(panel.locator(".fps-readout strong")).toHaveText("120");
    await panel.evaluate(e=>e.scrollTop=0);
    await page.screenshot({
      path: `tests/screenshots/performance-${viewport.width}.png`,
    });
    const bounds = await panel.boundingBox(),
      dock = await page.locator(".overlay-dock").boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.width).toBeLessThan(viewport.width);
    expect(bounds!.y + bounds!.height).toBeLessThan(dock!.y);
    await panel
      .getByRole("button", { name: "Close panel", exact: true })
      .click();
    await page.waitForTimeout(300);
    const count = await page.evaluate(
      () =>
        (window as any).__nativeCalls.filter(
          (c: any) => c.cmd === "telemetry_snapshot",
        ).length,
    );
    await page.waitForTimeout(2300);
    expect(
      await page.evaluate(
        () =>
          (window as any).__nativeCalls.filter(
            (c: any) => c.cmd === "telemetry_snapshot",
          ).length,
      ),
    ).toBe(count);
  });
