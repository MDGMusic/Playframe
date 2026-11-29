import { expect, test, type Page, type TestInfo } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const storageKey = "console-deck-preview-v1";

async function openHome(page: Page) {
  await page.goto("/");
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Home", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".boot-screen")).toHaveCount(0);
}
async function nav(page: Page, name: "Home" | "Library" | "Apps") {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: name !== "Library" })
    .click();
  if (name === "Library")
    await expect(
      page.getByRole("heading", { name: "Your library" }),
    ).toBeVisible();
  if (name === "Apps")
    await expect(
      page.getByRole("heading", { name: "Applications" }),
    ).toBeVisible();
}
async function settings(page: Page, category: string) {
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page
    .locator(".settings-nav")
    .getByRole("button", { name: category, exact: true })
    .click();
}
async function enableDemo(page: Page) {
  await settings(page, "Library");
  await page
    .getByRole("checkbox", { name: "Show demo artwork", exact: false })
    .check();
  await nav(page, "Home");
  await expect(
    page.getByText(
      "Demo artwork is shown alongside your library. Demo titles cannot be launched.",
    ),
  ).toBeVisible();
}
async function addFixture(
  page: Page,
  name: string,
  kind: "game" | "app" = "game",
) {
  await nav(page, kind === "app" ? "Apps" : "Library");
  // The empty app page exposes a second add action; use the page-heading action.
  await page
    .locator(".page-heading")
    .getByRole("button", {
      name: kind === "app" ? "Add application" : "Add game",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Entry name", exact: true })
    .fill(name);
  await dialog
    .getByRole("textbox", { name: "Launch target", exact: true })
    .fill("C:\\QA Fixtures\\console-fixture.exe");
  await dialog
    .getByRole("textbox", { name: "Description", exact: true })
    .fill(
      "Browser QA record. This fixture is never launched by browser tests.",
    );
  await dialog
    .getByRole("button", { name: "Add to library", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Open ${name}`, exact: true }),
  ).toBeVisible();
}
async function saved(page: Page) {
  await expect
    .poll(async () =>
      page.evaluate((key) => localStorage.getItem(key), storageKey),
    )
    .not.toBeNull();
  await expect
    .poll(async () =>
      page.locator(".save-status").count()
        ? page.locator(".save-status").textContent()
        : "Saved locally",
    )
    .toContain("Saved locally");
}
async function capture(page: Page, name: string, info: TestInfo) {
  await expect(page.locator(".page")).toHaveCSS("opacity", "1");
  await page.mouse.move(1, 1);
  await page.evaluate(() =>
    window.scrollTo({ top: 0, left: 0, behavior: "instant" }),
  );
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images].map((image) =>
        image.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              image.onload = () => resolve();
              image.onerror = () => resolve();
            }),
      ),
    );
    await document.fonts.ready;
  });
  const screenshotPath = path.resolve("tests/screenshots", name + ".png");
  await fs.mkdir(path.dirname(screenshotPath), { recursive: true });
  await page.screenshot({
    path: screenshotPath,
    fullPage: false,
    animations: "disabled",
  });
  await info.attach(name, { path: screenshotPath, contentType: "image/png" });
}

type SyntheticPad = {
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
};
type SyntheticWindow = Window & { __qaPad?: SyntheticPad };
async function pulsePad(page: Page, index: number) {
  await page.evaluate(async (button) => {
    const pad = (window as SyntheticWindow).__qaPad!;
    const twoFrames = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    pad.buttons[button] = { pressed: true, value: 1 };
    await twoFrames();
    pad.buttons[button] = { pressed: false, value: 0 };
    await twoFrames();
  }, index);
}

test("first run is honest and demo cannot launch", async ({ page }) => {
  await openHome(page);
  await expect(
    page.getByRole("heading", { name: "Your games, ready to play." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open Beyond the Quiet", exact: true }),
  ).toHaveCount(0);
  await enableDemo(page);
  await page
    .getByRole("button", { name: "Open Beyond the Quiet", exact: true })
    .click();
  await expect(page.getByText("DEMO ARTWORK · FICTIONAL TITLE")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Demo preview", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Hide demo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Open Ember & Stone", exact: true }),
  ).toHaveCount(0);
});

test("manual library, favorite, search, apps and persistence", async ({
  page,
}) => {
  await openHome(page);
  await addFixture(page, "QA Adventure");
  await page
    .getByRole("button", { name: "Open QA Adventure", exact: true })
    .click();
  await page.getByRole("button", { name: "Favorite", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Favorited", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Play now", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "requires the Windows desktop application",
  );
  await nav(page, "Library");
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Open QA Adventure", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Filter library", exact: true })
    .fill("no match");
  await expect(
    page.getByRole("heading", { name: "No matches this time." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await addFixture(page, "QA Tool", "app");
  await expect
    .poll(async () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) || "{}").entries?.length,
        storageKey,
      ),
    )
    .toBe(2);
  await page.reload();
  await nav(page, "Apps");
  await expect(
    page.getByRole("button", { name: "Open QA Tool", exact: true }),
  ).toBeVisible();
  await nav(page, "Library");
  await expect(
    page.getByRole("button", { name: "Open QA Adventure", exact: true }),
  ).toBeVisible();
});

test("add dialog validates, traps Tab and restores focus on Escape", async ({
  page,
}) => {
  await openHome(page);
  const trigger = page.getByRole("button", { name: "Add a game", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Make room for adventure." });
  const first = dialog.getByRole("button", {
    name: "Close dialog",
    exact: true,
  });
  const last = dialog.getByRole("button", {
    name: "Add to library",
    exact: true,
  });
  await last.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Give this entry a name.",
  );
  await last.focus();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("corrupt saved data produces recovery UI without overwriting the library", async ({
  page,
}) => {
  const original = "{corrupt-library-data";
  await page.clock.install();
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: storageKey,
    raw: original,
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Your library needs attention.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Your saved data has been preserved. Nothing has been replaced.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.clock.fastForward(2000);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe(original);
});

test("theme edits, duplicate, import, export and reset survive reload", async ({
  page,
}, info) => {
  await openHome(page);
  await expect(page.locator(".topbar .brand")).toHaveCount(0);
  await settings(page, "Appearance");
  const customSlider = page.getByRole("slider", {
    name: "Text size",
    exact: false,
  });
  await expect(customSlider).toHaveCSS("appearance", "none");
  await customSlider.focus();
  const oldSize = Number(await customSlider.inputValue());
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => Number(await customSlider.inputValue()))
    .toBe(oldSize + 1);
  await expect(customSlider).toHaveAttribute("style", /--range-progress/);
  await page
    .getByRole("button", { name: "Duplicate theme", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Theme name", exact: true })
    .fill("QA Theme");
  await page
    .getByRole("combobox", { name: "Typeface", exact: true })
    .selectOption("Verdana");
  await page.getByRole("button", { name: "Save theme", exact: true }).click();
  await saved(page);
  const downloadWait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export theme", exact: true }).click();
  const download = await downloadWait;
  const exportedPath = info.outputPath("exported-theme.json");
  await download.saveAs(exportedPath);
  const exported = JSON.parse(await fs.readFile(exportedPath, "utf8"));
  expect(exported.name).toBe("QA Theme");
  expect(exported.font).toBe("Verdana");
  expect(exported.version).toBe(1);
  await page.reload();
  await settings(page, "Appearance");
  await expect(
    page.getByRole("textbox", { name: "Theme name", exact: true }),
  ).toHaveValue("QA Theme");
  const importChooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import theme", exact: true }).click();
  await (
    await importChooser
  ).setFiles({
    name: "imported.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...exported, name: "Imported QA Theme" }),
    ),
  });
  await expect(
    page.getByRole("textbox", { name: "Theme name", exact: true }),
  ).toHaveValue("Imported QA Theme");
  const invalidChooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import theme", exact: true }).click();
  await (
    await invalidChooser
  ).setFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":99}'),
  });
  await expect(page.getByRole("status")).toContainText(
    "Unsupported theme version",
  );
  await expect(
    page.getByRole("textbox", { name: "Theme name", exact: true }),
  ).toHaveValue("Imported QA Theme");
  await page
    .getByRole("button", { name: "Restore default", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Theme name", exact: true }),
  ).toHaveValue("Midnight / Original");
});

test("synthetic standard Gamepad API: D-pad, select, back, shoulders, disconnect and re-enable", async ({
  page,
}) => {
  // This tests application input logic only. It does not establish physical controller/WebView support.
  await page.addInitScript(() => {
    const state: SyntheticPad = {
      connected: true,
      mapping: "standard",
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    (window as SyntheticWindow).__qaPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () =>
        state.connected ? [state, null, null, null] : [null, null, null, null],
    });
  });
  await openHome(page);
  const mainNav = page.getByRole("navigation", { name: "Main navigation" });
  const home = mainNav.getByRole("button", { name: "Home", exact: true });
  const library = mainNav.getByRole("button", { name: "Library", exact: true });
  await home.focus();
  await pulsePad(page, 15);
  await expect(library).toBeFocused();
  await pulsePad(page, 0);
  await expect(
    page.getByRole("heading", { name: "Your library" }),
  ).toBeVisible();
  await pulsePad(page, 1);
  await expect(page.locator(".console-home")).toBeVisible();
  await page.getByRole("button", { name: "Add a game", exact: true }).click();
  const addDialog = page.getByRole("dialog", {
    name: "Make room for adventure.",
    exact: true,
  });
  await pulsePad(page, 5);
  await expect(addDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(addDialog).toHaveCount(0);
  await expect(page.locator(".console-home")).toBeVisible();
  await pulsePad(page, 5);
  await expect(
    page.getByRole("heading", { name: "Your library" }),
  ).toBeVisible();
  await pulsePad(page, 4);
  await expect(page.locator(".console-home")).toBeVisible();

  await settings(page, "Controller");
  const enabled = page.getByRole("checkbox", {
    name: "Controller navigation",
    exact: true,
  });
  await enabled.uncheck();
  await pulsePad(page, 5);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await enabled.check();
  await pulsePad(page, 5);
  await expect(page.locator(".console-home")).toBeVisible();

  await settings(page, "Controller");
  const deadzone = page.getByRole("slider", {
    name: "Analog stick deadzone",
    exact: false,
  });
  await deadzone.focus();
  const before = Number(await deadzone.inputValue());
  await pulsePad(page, 15);
  await expect
    .poll(async () => Number(await deadzone.inputValue()))
    .toBeGreaterThan(before);
  await pulsePad(page, 12);
  await expect(deadzone).not.toBeFocused();

  await page.evaluate(() => {
    (window as SyntheticWindow).__qaPad!.connected = false;
    window.dispatchEvent(new Event("gamepaddisconnected"));
  });
  await home.click();
  await page.keyboard.press("Tab");
  await expect(page.locator(".console-home")).toBeVisible();
  await page.evaluate(() => {
    (window as SyntheticWindow).__qaPad!.connected = true;
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  await pulsePad(page, 5);
  await expect(
    page.getByRole("heading", { name: "Your library" }),
  ).toBeVisible();
});

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1280, height: 720 },
]) {
  test(`visual screens and preset composition at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize(viewport);
    const size = `${viewport.width}x${viewport.height}`;
    await openHome(page);
    await capture(page, `home-empty-${size}`, info);
    await enableDemo(page);
    await capture(page, `home-big-picture-${size}`, info);
    const heroHeight = await page
      .locator(".console-home")
      .evaluate((element) => element.getBoundingClientRect().height);
    await nav(page, "Library");
    await capture(page, `library-grid-${size}`, info);
    await page.getByRole("button", { name: "list view", exact: true }).click();
    await expect(page.locator(".library-entries")).toHaveClass(/view-list/);
    await capture(page, `library-list-${size}`, info);
    await page
      .getByRole("button", { name: "horizontal view", exact: true })
      .click();
    await expect(page.locator(".library-entries")).toHaveClass(
      /view-horizontal/,
    );
    await capture(page, `library-horizontal-${size}`, info);
    await page
      .getByRole("button", { name: "Open Beyond the Quiet", exact: true })
      .click();
    await capture(page, `detail-${size}`, info);
    await nav(page, "Apps");
    await capture(page, `apps-empty-${size}`, info);
    await page
      .locator(".page-heading")
      .getByRole("button", { name: "Add application", exact: true })
      .click();
    await capture(page, `add-app-${size}`, info);
    if (viewport.height === 720) {
      const addButton = page
        .getByRole("dialog")
        .getByRole("button", { name: "Add to library", exact: true });
      await addButton.focus();
      await expect(addButton).toBeInViewport();
      await capture(page, `add-app-actions-${size}`, info);
    }
    await page.keyboard.press("Escape");
    await settings(page, "Appearance");
    await capture(page, `settings-appearance-${size}`, info);
    await settings(page, "Layout");
    await capture(page, `settings-layout-${size}`, info);
    await page
      .getByRole("combobox", {name:"Dashboard arrangement",exact:true})
      .selectOption("retro-console");
    await nav(page, "Home");
    await expect(page.locator(".app")).toHaveClass(/layout-retro-console/);
    await capture(page, `home-retro-console-${size}`, info);
    const retroHeight = await page
      .locator(".hero")
      .evaluate((element) => element.getBoundingClientRect().height);
    await settings(page, "Layout");
    await page
      .getByRole("combobox", {name:"Dashboard arrangement",exact:true})
      .selectOption("compact");
    await nav(page, "Home");
    await expect(page.locator(".app")).toHaveClass(/layout-compact/);
    await capture(page, `home-compact-${size}`, info);
    const compactHeight = await page
      .locator(".hero")
      .evaluate((element) => element.getBoundingClientRect().height);
    expect(
      new Set([heroHeight, retroHeight, compactHeight]).size,
    ).toBeGreaterThan(1);
    expect(compactHeight).toBeLessThan(heroHeight);
    // The document itself should not overflow horizontally; cover rails can scroll within it.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  });
}
