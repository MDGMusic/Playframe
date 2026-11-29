import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
export async function mockDesktop(
  page: Page,
  fixture: {
    label?: string;
    state?: unknown;
    player?: unknown;
    roms?: string[];
  },
) {
  const mocks = fs
    .readFileSync(path.resolve("node_modules/@tauri-apps/api/mocks.js"), "utf8")
    .replace(/export\s*\{[^}]+\};?\s*$/, "");
  await page.addInitScript({
    content: `${mocks}\n(()=>{
 const fixture=${JSON.stringify(fixture)};mockWindows(fixture.label||'main');
 window.__nativeState=fixture.state;window.__nativeCalls=[];window.__nativeSaves={};
 mockIPC((cmd,args)=>{
  if(cmd==='load_state')return window.__nativeState;
  if(cmd==='save_state'){window.__nativeState=args.state;return;}
  if(cmd==='game_sessions')return [];
  if(cmd==='inspect_roms')return {};
  if(cmd==='game_hud_preferences')return {autoPin:false,config:{corner:'top-left',expanded:false,opacity:90,refreshMs:2000}};
  if(cmd==='list_backups')return [];
  if(cmd==='get_autostart')return true;if(cmd==='impact_status')return false;if(cmd==='list_monitors')return [];
  if(cmd==='choose_emulation_file')return args.kind==='rom'?(fixture.roms||[]):[];
  if(cmd==='builtin_prepare')return fixture.player;
  if(cmd==='builtin_load')return window.__nativeSaves[args.slot||'manual']||window.__nativeSaves.auto;
  if(cmd==='builtin_close')window.__nativeCalls.push({cmd});
  if(cmd==='export_theme'){window.__nativeCalls.push({cmd,theme:args.theme});return 'C:/Playframe-layout.json';}
 },{shouldMockEvents:true});
 window.__TAURI_INTERNALS__.convertFileSrc=path=>path;
 const invoke=window.__TAURI_INTERNALS__.invoke;
 window.__TAURI_INTERNALS__.invoke=(cmd,args,options)=>{
  if(cmd==='builtin_save'){const slot=options?.headers?.['x-console-deck-slot'];window.__nativeCalls.push({cmd,bytes:args.byteLength,slot});window.__nativeSaves[slot]=args.slice().buffer;return Promise.resolve();}
  return invoke(cmd,args,options);
 };
})();`,
  });
}
