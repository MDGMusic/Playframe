import { test, expect } from "@playwright/test";
import {defaultState} from "../../src/defaults";
test("existing standalone installations keep their library and open the shared dashboard at the old root URL",async({page})=>{
 const state=structuredClone(defaultState);
 state.entries=[{id:"legacy-game",name:"Existing Chrome game",kind:"game",source:"manual",target:"https://example.com/game",args:[],description:"Saved before the interface update",categories:[],collections:[],favorite:true,addedAt:1,playtime:0}];
 await page.addInitScript(s=>{
   localStorage.setItem("playframe-chrome-library-v1",JSON.stringify(s));
   const original=window.matchMedia.bind(window);
   window.matchMedia=query=>{const result=original(query);if(query==="(display-mode: standalone)")Object.defineProperty(result,"matches",{value:true});return result;};
 },state);
 await page.goto("/");await expect(page.locator(".app.layout-big-picture.nav-top")).toBeVisible();
 await expect(page.locator(".product-site")).toHaveCount(0);await expect(page.getByRole("button",{name:"Open Existing Chrome game",exact:true})).toBeVisible();
});
test("product website stays separate from the installed dashboard and offers a real install action", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".product-site")).toBeVisible();
  await expect(page.locator(".app")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your library.",
  );
  await expect(page.locator(".product-showcase img")).toBeVisible();
  await page
    .getByRole("button", { name: "Install Playframe", exact: true })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: "Close install instructions" })
    .click();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt");
    Object.assign(event, {
      prompt: async () => {
        (window as any).__installRequested = true;
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(event);
  });
  await page
    .getByRole("button", { name: "Install Playframe", exact: true })
    .first()
    .click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__installRequested))
    .toBe(true);
  await page
    .getByRole("button", { name: "Open Playframe", exact: true })
    .first()
    .click();
  await page.waitForURL("/?app");
  await expect(page.locator(".app.layout-big-picture.nav-top")).toBeVisible();
  await expect(page.locator(".product-site")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Appearance", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Layout", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Layout", exact: true }),
  ).toBeVisible();
});
test("product page remains readable at touch widths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.getByText("How do I install it?", { exact: true }).click();
  await expect(page.locator("details[open]")).toContainText("launcher");
  await page.screenshot({
    path: "tests/chrome-results/install-touch.png",
    fullPage: true,
  });
});
