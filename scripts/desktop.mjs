import { spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { copyBuiltRelease } from "./copy-release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] || "dev";
if (!["dev", "build", "test"].includes(mode))
  throw new Error("Expected dev, build or test.");
// GNU windres cannot handle spaces in OUT_DIR. Keep compiler output outside
// a OneDrive/project folder; application data remains in the normal app directory.
const target =
  process.env.CARGO_TARGET_DIR ||
  (process.platform === "win32"
    ? path.join(homedir(), ".codex", "build", "console-deck")
    : path.join(root, "src-tauri", "target"));
await fs.mkdir(target, { recursive: true });
const env = { ...process.env, CARGO_TARGET_DIR: target };
const cli = path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
const child =
  mode === "test"
    ? spawn(
        "cargo",
        [
          "test",
          "--manifest-path",
          path.join(root, "src-tauri", "Cargo.toml"),
          "--lib",
        ],
        { cwd: root, env, stdio: "inherit" },
      )
    : spawn(process.execPath, [cli, mode, ...process.argv.slice(3)], {
        cwd: root,
        env,
        stdio: "inherit",
      });
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", async (code) => {
  if (code !== 0) {
    process.exitCode = code || 1;
    return;
  }
  if (mode === "build") {
    await copyBuiltRelease(target);
  }
});
