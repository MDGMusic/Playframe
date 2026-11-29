import fs from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export async function copyBuiltRelease(target) {
  const out = path.join(root, "release");
  await fs.mkdir(out, { recursive: true });
  const binary = path.join(
    target,
    "release",
    process.platform === "win32" ? "Playframe.exe" : "Playframe",
  );
  let destination = path.join(out, path.basename(binary));
  try {
    await fs.copyFile(binary, destination);
  } catch (error) {
    if (!["EBUSY", "EPERM", "EACCES"].includes(error.code)) throw error;
    const fresh = path.join(out, `build-${Date.now()}`);
    await fs.mkdir(fresh, { recursive: true });
    destination = path.join(fresh, path.basename(binary));
    await fs.copyFile(binary, destination);
    console.log(
      "Previous executable is locked; copied the new build separately.",
    );
  }
  const loader = path.join(target, "release", "WebView2Loader.dll");
  if (
    await fs
      .stat(loader)
      .then(() => true)
      .catch(() => false)
  )
    await fs.copyFile(
      loader,
      path.join(path.dirname(destination), "WebView2Loader.dll"),
    );
  await fs.cp(
    path.join(root, "third_party", "emulation-notices"),
    path.join(path.dirname(destination), "emulation-sources"),
    { recursive: true },
  );
  await fs.cp(path.join(root, "third_party", "presentmon"), path.join(path.dirname(destination), "presentmon"), { recursive: true });
  const bundle = path.join(target, "release", "bundle", "nsis");
  for (const file of await fs.readdir(bundle).catch(() => []))
    if (file.startsWith("Playframe_") && file.endsWith(".exe"))
      await fs.copyFile(path.join(bundle, file), path.join(out, file));
  await fs.writeFile(
    path.join(out, "current-build.txt"),
    path.relative(out, destination),
    "utf8",
  );
  console.log(`Desktop build copied to ${destination}`);
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await copyBuiltRelease(
    process.env.CARGO_TARGET_DIR ||
      path.join(homedir(), ".codex", "build", "console-deck"),
  );
