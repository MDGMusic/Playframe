import { test, expect } from "@playwright/test";
import { defaultState } from "../../src/defaults";
import { mockDesktop } from "./native-mock";
test("ROM menu uses console cards, switches modes and closes with Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Library", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add emulator / ROMs", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Add ROMs & emulators",
    exact: true,
  });
  await expect(
    dialog.getByRole("radio", { name: /Play here/ }),
  ).toHaveAttribute("aria-checked", "true");
  await dialog.locator(".console-auto summary").click();
  await expect(
    dialog.getByRole("group", { name: "Built-in console" }).getByRole("button"),
  ).toHaveCount(10);
  await expect(
    dialog.getByRole("button", { name: "Choose emulator", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Choose ROMs", exact: true }),
  ).toBeDisabled();
  await page.screenshot({
    path: "tests/screenshots/rom-menu-empty-1280.png",
    animations: "disabled",
  });
  await dialog.getByRole("radio", { name: /Add emulator/ }).click();
  await expect(
    dialog.getByRole("button", { name: "Choose ROMs", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Choose emulator", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("radio", { name: /External player/ }).click();
  await dialog.getByText("Advanced launch options", { exact: true }).click();
  await expect(
    dialog.getByRole("textbox", { name: "Emulator extra arguments" }),
  ).toHaveValue("[]");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
])
  test(`native ROM import flow and menu layout ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockDesktop(page, {
      state: defaultState,
      roms: ["C:\\Games\\Star Quest.nes", "C:\\Games\\Pocket Rally.gba"],
    });
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Library", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Add emulator / ROMs", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Add ROMs & emulators",
      exact: true,
    });
    await dialog
      .getByRole("button", { name: "Choose ROMs", exact: true })
      .click();
    await expect(dialog.locator(".rom-file-list article")).toHaveCount(2);
    await expect(dialog.locator(".rom-console-tag")).toHaveText(["NES", "GBA"]);
    await expect(
      dialog.getByRole("button", { name: "Add 2 games", exact: true }),
    ).toBeEnabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
    const header = await dialog.locator(".modal-heading").boundingBox(),
      footer = await dialog.locator(".import-footer").boundingBox();
    const last = await dialog
      .locator(".rom-file-list article")
      .last()
      .boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(footer!.y);
    expect(header!.y).toBeGreaterThanOrEqual(0);
    expect(footer!.y + footer!.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({
      path: `tests/screenshots/rom-menu-files-${viewport.width}.png`,
      animations: "disabled",
    });
    await dialog.screenshot({
      path: `tests/screenshots/rom-dialog-${viewport.width}.png`,
      animations: "disabled",
    });
    await dialog
      .getByRole("button", { name: "Add 2 games", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => (window as any).__nativeState?.entries.length),
      )
      .toBe(2);
    const imported = await page.evaluate(
      () => (window as any).__nativeState.entries,
    );
    expect(imported.map((e: any) => e.romLaunchMode)).toEqual([
      "builtin",
      "builtin",
    ]);
    expect(imported[0].args).toEqual([]);
  });
