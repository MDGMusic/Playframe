import { chromium } from "@playwright/test";
import { defaultState } from "../src/defaults.ts";
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const state = structuredClone(defaultState);
  state.settings.showDemo = false;
  const artwork = async (id, file) => {
    const url=`https://cdn.akamai.steamstatic.com/steam/apps/${id}/${file}`;
    const response=await fetch(url);
    if(!response.ok)throw Error(`Artwork download failed: ${url} (${response.status})`);
    return `data:${response.headers.get("content-type")};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
  };
  const titles=[[620,"Portal 2","Puzzle","Explore Aperture Science with portals, puzzles and co-op."],[220,"Half-Life 2","FPS","Return to City 17 in Valve’s first-person adventure."],[440,"Team Fortress 2","Action","Choose a class and join the team."],[550,"Left 4 Dead 2","Action","Survive together in cooperative zombie action."]];
  state.entries=await Promise.all(titles.map(async([id,name,genre,description],index)=>({
    id:`art-preview-${id}`,name,kind:"game",source:"manual",target:`https://store.steampowered.com/app/${id}/`,args:[],description,categories:[genre],genres:[genre],collections:[],favorite:index===0,addedAt:100-index,playtime:0,controllerSupport:"native",
    cover:await artwork(id,"library_600x900.jpg"),
    ...(index===0?{hero:await artwork(id,"library_hero.jpg")}:{}),
  })));
  await page.addInitScript(
    (s) =>
      localStorage.setItem("playframe-chrome-library-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("http://127.0.0.1:1431/?app");
  await page.getByRole("heading", { name: /Jump back in/ }).waitFor();
  await page.locator(".console-game img").first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((i) => i.decode().catch(() => {})),
    );
  });
  await mkdir("tests/chrome-results", { recursive: true });
  await page.screenshot({ path: "tests/chrome-results/shared-dashboard.png" });
  execFileSync("python", [
    "-c",
    "from PIL import Image; Image.open('tests/chrome-results/shared-dashboard.png').convert('RGB').save('public/pwa/dashboard-preview.webp', 'WEBP', quality=88)",
  ]);
  console.log(
    "Captured the shared dashboard with official Valve game artwork; isolated example library only.",
  );
} finally {
  await browser.close();
}
