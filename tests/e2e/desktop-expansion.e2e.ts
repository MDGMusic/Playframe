import { test, expect } from "@playwright/test";
import { mockDesktop } from "./native-mock";
import { defaultState, defaultTheme } from "../../src/defaults";
const entry = {
  id: "offline",
  name: "Offline test game",
  kind: "game",
  source: "manual",
  target: "C:\\QA\\offline.exe",
  args: [],
  description: "A test fixture.",
  categories: [],
  collections: [],
  favorite: false,
  addedAt: 1,
  playtime: 0,
};
const state = () => ({
  ...structuredClone(defaultState),
  entries: [{ ...entry }],
  themes: [
    { ...structuredClone(defaultTheme), backgroundImage: "/art/hero.jpg" },
  ],
});
test("per-game mapping is opt-in, saved, and switched off for native support", async ({
  page,
}) => {
  await mockDesktop(page, { state: state() });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open Offline test game", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Controller Settings", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const enabled = dialog.getByLabel(
    "Enable mapping for this game when launched",
  );
  await expect(enabled).toBeDisabled();
  await dialog
    .getByLabel("I will use this profile for offline play only")
    .check();
  await enabled.check();
  await page.screenshot({path:"tests/screenshots/controller-profile.png"});
  await dialog
    .getByLabel("A / Cross mapping", { exact: true })
    .selectOption("E");
  await dialog.getByRole("button", { name: "Save controller profile" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).__nativeState.entries[0].inputProfile?.enabled,
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () => (window as any).__nativeState.entries[0].inputProfile.bindings.a,
    ),
  ).toBe("E");
  await page
    .getByRole("button", { name: "Controller Settings", exact: true })
    .click();
  await page.getByLabel("Controller compatibility").selectOption("native");
  await expect(enabled).not.toBeChecked();
  await expect(enabled).toBeDisabled();
  await dialog.getByRole("button", { name: "Save controller profile" }).click();
  await expect(
    page.locator(".detail-description .controller-badge"),
  ).toContainText("Game handles input");
});
test("startup presentation and portable background export persist without OS changes", async ({
  page,
}) => {
  await mockDesktop(page, { state: state() });
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.getByRole("button", { name: "Startup", exact: true }).click();
  await page
    .getByRole("combobox", {name:"When Windows starts",exact:true})
    .selectOption("minimized");
  await page
    .getByRole("checkbox", {name:/^Open dashboard fullscreen at startup/})
    .uncheck();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__nativeState.settings.startupMode),
    )
    .toBe("minimized");
  expect(
    await page.evaluate(
      () => (window as any).__nativeState.settings.startupFullscreen,
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Export theme", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).__nativeCalls.filter(
            (c: any) => c.cmd === "export_theme",
          ).length,
      ),
    )
    .toBe(1);
  const theme = await page.evaluate(
    () =>
      (window as any).__nativeCalls.find((c: any) => c.cmd === "export_theme")
        .theme,
  );
  expect(theme.backgroundImage.startsWith("data:image/jpeg;base64,")).toBe(
    true,
  );
  expect(theme.backgroundImage.length).toBeLessThanOrEqual(850000);
  expect(theme.backgroundImage).not.toContain("/art/");
});
