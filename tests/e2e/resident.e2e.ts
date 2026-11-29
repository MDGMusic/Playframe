import { test, expect } from "@playwright/test";
import { mockDesktop } from "./native-mock";
import { defaultState } from "../../src/defaults";
test("closing the dashboard requests background mode and never exits quick access", async ({
  page,
}) => {
  await mockDesktop(page,{state:structuredClone(defaultState)});
  await page.addInitScript(()=>{
    (window as any).nativeActions=[];
    const original=(window as any).__TAURI_INTERNALS__.invoke;
    (window as any).__TAURI_INTERNALS__.invoke=(cmd:string,args:any,options:any)=>{
      if(cmd==="window_action"){(window as any).nativeActions.push(args.action);return Promise.resolve();}
      return original(cmd,args,options);
    };
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Power and window controls", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Power and window controls",
  });
  await expect(dialog.getByRole("button", { name: /Quit/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: /Close dashboard/ }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { nativeActions: string[] }).nativeActions,
      ),
    )
    .toContain("background");
  expect(
    await page.evaluate(
      () => (window as unknown as { nativeActions: string[] }).nativeActions,
    ),
  ).not.toContain("exit");
  await expect(dialog).toHaveCount(0);
});
