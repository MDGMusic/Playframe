import { expect, test } from "@playwright/test";
import { defaultState } from "../../src/defaults";
const fixture = {
  ...structuredClone(defaultState),
  entries: Array.from({ length: 18 }, (_, i) => ({
    id: `overlay-qa-${i}`,
    name: `QA ${i < 2 ? "Game" : "App"} ${i}`,
    kind: i < 2 ? "game" : "app",
    source: "manual",
    target: "C:\\QA\\fixture.exe",
    args: [],
    description: "QA fixture",
    categories: [],
    collections: [],
    favorite: false,
    addedAt: 0,
    playtime: 0,
    icon: "/art/cover-1.jpg",
  })),
};
test("quick access searches, filters and edits its shortcut without desktop control", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("console-deck-preview-v1", JSON.stringify(s)),
    fixture,
  );
  await page.goto("/?overlay=1");
  await expect(page.locator(".overlay-catalog")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Overlay tools" })
    .getByRole("button", { name: "Library", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Launch QA Game 0", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Quick access categories" })
    .getByRole("button", { name: "Apps", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Launch QA Game 0", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "Search quick access" })
    .fill("App 7");
  await expect(
    page.getByRole("button", { name: "Launch QA App 7", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "Launch QA App 7", exact: true })
      .evaluate((el) => el.getBoundingClientRect().height),
  ).toBeLessThanOrEqual(200);
  await expect(page.locator(".overlay-tile")).toHaveCount(1);
  await page
    .getByRole("navigation", { name: "Overlay tools" })
    .getByRole("button", { name: "Overlay settings" })
    .click();
  await page
    .getByRole("textbox", { name: "Global shortcut", exact: true })
    .fill("Ctrl+Alt+Q");
  await page
    .getByRole("button", { name: "Save shortcut", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".overlay-return kbd")).toHaveText("Ctrl+Alt+Q");
});
test("scrollbars use custom thumbs without Windows arrow buttons", async ({
  page,
}) => {
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          getComputedStyle(
            document.documentElement,
            "::-webkit-scrollbar-button",
          ).display,
      ),
    )
    .toBe("none");
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.documentElement, "::-webkit-scrollbar-thumb")
          .backgroundImage,
    ),
  ).toContain("linear-gradient");
});

test("bottom dock switches focused tools and keeps native-only controls honest", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?overlay=1");
  const dock = page.getByRole("navigation", { name: "Overlay tools" });
  await expect(dock.getByRole("button")).toHaveCount(7);
  for (const name of ["Performance", "Sound", "Screenshots", "Saved"]) {
    await dock.getByRole("button", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    const panel = await page.locator(".overlay-utility-panel").boundingBox(),
      bar = await dock.boundingBox();
    expect(panel!.y + panel!.height).toBeLessThan(bar!.y);
  }
  await page
    .getByRole("textbox", { name: "New saved note" })
    .fill("Remember the hidden shortcut");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.locator(".saved-note-list")).toContainText(
    "Remember the hidden shortcut",
  );
  await dock.getByRole("button", { name: "Sound", exact: true }).click();
  await expect(
    page.getByRole("slider", { name: "Master output volume" }),
  ).toBeDisabled();
  expect(
    await page
      .getByRole("slider")
      .evaluate((e) => getComputedStyle(e).appearance),
  ).toBe("none");
  await dock.getByRole("button", { name: "Performance", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Low impact mode" }),
  ).toBeDisabled();
  await dock.getByRole("button", { name: "Screenshots", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Capture display" }),
  ).toBeDisabled();
  await page.reload();
  await dock.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.locator(".saved-note-list")).toContainText(
    "Remember the hidden shortcut",
  );
  await page.getByRole("button", { name: "Delete saved note" }).click();
  await expect(page.locator(".saved-note-list article")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".overlay-utility-panel")).toHaveCount(0);
  await dock.getByRole("button", { name: "Overlay settings" }).click();
  await expect(
    page.getByRole("dialog", { name: "Overlay hotkey" }),
  ).toBeVisible();
});
