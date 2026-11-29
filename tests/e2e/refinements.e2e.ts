import { test, expect } from "@playwright/test";
import { mockDesktop } from "./native-mock";
import { defaultState } from "../../src/defaults";
const fixture = {
  id: "tracked",
  name: "Handoff fixture",
  kind: "game",
  source: "steam",
  target: "steam://rungameid/42",
  args: [],
  description: "Fixture",
  categories: ["Racing"],
  collections: [],
  favorite: false,
  addedAt: 1000,
  playtime: 0,
};
const state = { ...structuredClone(defaultState), entries: [fixture] };
test("unconfirmed launcher starts do not invent history; confirmed native events update it", async ({
  page,
}) => {
  await mockDesktop(page, { state });
  await page.addInitScript(() => {
    const original = (window as any).__TAURI_INTERNALS__.invoke;
    (window as any).__TAURI_INTERNALS__.invoke = (
      cmd: string,
      args: any,
      options: any,
    ) =>
      cmd === "launch_entry"
        ? Promise.resolve({ tracked: true, message: "Waiting for game" })
        : original(cmd, args, options);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Waiting for game");
  expect(
    await page.evaluate(
      () => (window as any).__nativeState.entries[0].lastPlayed,
    ),
  ).toBeUndefined();
  await page.evaluate(async () => {
    const events = await import(
      "/node_modules/@tauri-apps/api/event.js" as string
    );
    await events.emit("entry-launched", { id: "tracked", lastPlayed: 123456 });
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__nativeState.entries[0].lastPlayed),
    )
    .toBe(123456);
});
test("library hides empty genres, preserves manual classification and exposes recovery", async ({
  page,
}) => {
  await mockDesktop(page, { state });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Library/ })
    .click();
  await expect(
    page.getByRole("button", { name: "Racing 1", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".genre-navigation").getByRole("button", { name: /RPG/ }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Category", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Recovery & updates", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Library backups", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Release repository")).toHaveValue("");
  await page.screenshot({ path: "tests/screenshots/recovery-updates.png" });
});
test("restore survives pending autosave and reload without overwriting restored data", async ({
  page,
}) => {
  await mockDesktop(page, { state });
  await page.addInitScript(() => {
    const original = (window as any).__TAURI_INTERNALS__.invoke;
    (window as any).__TAURI_INTERNALS__.invoke = (
      cmd: string,
      args: any,
      options: any,
    ) => {
      if (cmd === "list_backups")
        return Promise.resolve([{ name: "library-123-1.json", bytes: 2048 }]);
      if (cmd === "restore_library") {
        const restored = {
          ...(window as any).__nativeState,
          entries: [
            {
              ...(window as any).__nativeState.entries[0],
              name: "Restored fixture",
            },
          ],
        };
        sessionStorage.setItem("restored-state", JSON.stringify(restored));
        (window as any).__nativeState = restored;
        return Promise.resolve(restored);
      }
      if (cmd === "load_state" && sessionStorage.getItem("restored-state"))
        return Promise.resolve(
          JSON.parse(sessionStorage.getItem("restored-state")!),
        );
      return original(cmd, args, options);
    };
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Recovery & updates", exact: true })
    .click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm restore", exact: true })
    .click();
  await expect(
    page.getByText("Restored fixture", { exact: true }).first(),
  ).toBeVisible();
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => (window as any).__nativeState.entries[0].name),
  ).toBe("Restored fixture");
});
test("single-game ZIP is detected without manually choosing a console", async ({
  page,
}) => {
  await mockDesktop(page, {
    state: defaultState,
    roms: ["C:\\Games\\fixture.zip"],
  });
  await page.addInitScript(() => {
    const original = (window as any).__TAURI_INTERNALS__.invoke;
    (window as any).__TAURI_INTERNALS__.invoke = (
      cmd: string,
      args: any,
      options: any,
    ) =>
      cmd === "inspect_roms"
        ? Promise.resolve({
            "C:\\Games\\fixture.zip": {
              core: "fceumm",
              note: "Single ROM archive detected",
            },
          })
        : original(cmd, args, options);
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Library/ })
    .click();
  await page
    .getByRole("button", { name: "Add emulator / ROMs", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".console-auto")).not.toHaveAttribute("open", "");
  await dialog
    .getByRole("button", { name: "Choose ROMs", exact: true })
    .click();
  await expect(dialog.locator(".rom-console-tag")).toHaveText("NES");
  await dialog.getByRole("button", { name: "Add 1 game", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).__nativeState.entries[0]?.builtinCore,
      ),
    )
    .toBe("fceumm");
});
