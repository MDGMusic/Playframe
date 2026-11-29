// Runs only a silent, file-writing command-format fixture. No registry or app launch.
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const root = process.cwd();
const folder = await fs.mkdtemp(
  path.join(os.tmpdir(), "console-deck-command-test-"),
);
const compiler = path.join(
  process.env.LOCALAPPDATA,
  "tauri",
  "NSIS",
  "Bin",
  "makensis.exe",
);
const fixture = path.join(folder, "command.exe"),
  output = path.join(folder, "command.txt"),
  source = path.join(folder, "command.nsi");
await fs.writeFile(
  source,
  `Unicode true
SilentInstall silent
RequestExecutionLevel user
OutFile "${fixture}"
!include "${path.join(root, "src-tauri", "windows", "background-command.nsh")}"
Section
StrCpy $INSTDIR "C:\\Program Files\\Playframe"
!insertmacro PlayframeBackgroundCommand $0
FileOpen $1 "${output}" w
FileWrite $1 $0
FileClose $1
SectionEnd
`,
);
execFileSync(compiler, ["/V2", source], { windowsHide: true, stdio: "pipe" });
execFileSync(fixture, ["/S"], { windowsHide: true, stdio: "pipe" });
const actual = await fs.readFile(output, "utf8");
assert.equal(
  actual,
  '"C:\\Program Files\\Playframe\\Playframe.exe" --startup',
);
console.log(
  "Passed actual NSIS command expansion with spaces; no registry writes or app launch.",
);
const relative = path.relative(os.tmpdir(), folder);
assert(
  relative &&
    !relative.startsWith("..") &&
    !path.isAbsolute(relative) &&
    path.basename(folder).startsWith("console-deck-command-test-"),
);
await fs.rm(folder, { recursive: true, force: true });
