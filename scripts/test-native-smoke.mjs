// Real WebView2 integration, always hidden and isolated from the installed app.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = process.env.CARGO_TARGET_DIR || path.join(os.homedir(), ".codex/build/console-deck");
const run = (exe, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(exe, args, { cwd: root, stdio: "inherit", windowsHide: true, ...options });
  const timer = options.timeout ? setTimeout(() => { child.kill(); reject(Error("Native smoke test exceeded its deadline")); }, options.timeout) : null;
  child.once("error", reject);
  child.once("exit", code => { clearTimeout(timer); resolve(code); });
});
if (!process.argv.includes("--no-build")) {
  const code = await run("cargo", ["build", "--manifest-path", "src-tauri/Cargo.toml", "--release", "--example", "native-smoke", "--features", "custom-protocol,native-smoke"], { env: { ...process.env, CARGO_TARGET_DIR: target } });
  if (code) process.exit(code);
}
const binary = path.join(target, "release/examples/native-smoke.exe");
await fs.copyFile(path.join(root, "src-tauri/resources/WebView2Loader.dll"), path.join(path.dirname(binary), "WebView2Loader.dll"));
const output = await fs.mkdtemp(path.join(os.tmpdir(), "console-deck-native-smoke-"));
console.log(`Hidden WebView2 test output: ${output}`);
const code = await run(binary, [], { env: { ...process.env, CONSOLE_DECK_SMOKE_DIR: output }, timeout: 110000 });
const events = JSON.parse(await fs.readFile(path.join(output, "report.json"), "utf8"));
console.log(JSON.stringify(events, null, 2));
await fs.mkdir(path.join(root, "tests/results"), { recursive: true });
await fs.writeFile(path.join(root, "tests/results/native-smoke.json"), JSON.stringify(events, null, 2));
if (code || !events.some(e => e.stage === "hidden-session-handoff" && e.detail.finished && e.detail.mainHidden && e.detail.pids.length>=2 && e.detail.playtime>=4) || !events.some(e => e.stage === "hidden-frontend-benchmark" && e.detail.samples.length>=10) || !events.some(e => e.stage === "hidden-hud-window" && e.detail.hidden && e.detail.clickThrough && e.detail.noActivate && e.detail.topmost && e.detail.borderless) || !events.some(e => e.stage === "launch-returned") || !events.some(e => e.stage === "frame-rendered") || !events.some(e => e.stage === "save-loaded" && e.detail.bytes > 100) || !events.some(e => e.stage === "native-close-deadline" && e.closed)) {
  throw Error(`Native smoke test failed (exit ${code}). See ${output}`);
}
console.log("Passed real hidden WebView2 launch, rendering, native save/load and unresponsive-player recovery.");
