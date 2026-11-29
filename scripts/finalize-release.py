"""Package already-built artifacts and verify their structure without running them."""
import hashlib
import json
import struct
import subprocess
import sys
import shutil
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
release = root / "release"
binary = release / "Playframe.exe"
marker = release / "current-build.txt"
if marker.exists():
    binary = (release / marker.read_text(encoding="utf8").strip()).resolve()
    assert binary.is_relative_to(release.resolve()), "Build must remain in release folder"
config = json.loads((root / "src-tauri/tauri.conf.json").read_text(encoding="utf8"))
installer = release / f"{config['productName']}_{config['version']}_x64-setup.exe"
loader = binary.parent / "WebView2Loader.dll"
data = binary.read_bytes()
assert data[:2] == b"MZ", "Missing Windows executable header"
offset = struct.unpack_from("<I", data, 0x3C)[0]
assert data[offset:offset + 4] == b"PE\0\0", "Missing PE header"
assert struct.unpack_from("<H", data, offset + 4)[0] == 0x8664, "Expected x64 application"
assert struct.unpack_from("<H", data, offset + 24 + 68)[0] == 2, "Expected GUI subsystem"
# MSVC statically links WebView2Loader, while GNU uses its DLL.
# Verify the shipped loader bytes below without requiring a dynamic import string.
assert loader.read_bytes() == (root / "src-tauri/resources/WebView2Loader.dll").read_bytes()
assert installer.is_file() and installer.stat().st_size > 1_000_000
presentmon = binary.parent / "presentmon/PresentMon.exe"
assert hashlib.sha256(presentmon.read_bytes()).hexdigest() == "690533cf5c2591ef571a3037aa4c205c8e75860ef3f56927bf3a98acf7198485"


readme = """PLAYFRAME — WINDOWS PORTABLE BUILD

Extract the complete folder and open Playframe.exe.
Keep WebView2Loader.dll next to the executable.
The Microsoft WebView2 runtime must be installed (normally present on Windows 11).
The installer can set up the runtime if necessary.

Close the previous version before starting this build.
Your library and artwork remain in your existing per-user application data.
Use F11 or Alt+Enter for fullscreen; Escape/controller B returns; the power
menu minimizes or closes the application. The build is unsigned.

This release uses real installed library entries and native launch commands.
Keep it running and press Ctrl+Shift+Space for the global quick-access launcher.
Use the same key or Escape to return. Change the chord with the dock Settings button.
The dock opens Library, Performance, Sound, Screenshots and Saved panels.
Performance > select a game > Pin over game adds a click-through corner HUD.
Ctrl+Shift+F10 or the tray menu hides it; use borderless/windowed games.
Close hides to the tray; Quit exits. Windows startup is optional in Settings > Startup. Library > Add emulator / ROMs > Play here uses the bundled engines.
Pause, save/load state, separate autosaves and controller settings are included.
BIOS/game files are not bundled. Other systems can use External player.
The emulation-sources folder contains licenses and source download directions.
Publish all corresponding-source companion ZIPs alongside the app.
Low impact mode reduces frontend background work; no FPS increase is guaranteed.
Exclusive fullscreen games can require borderless mode. No injection is used.
Physical controller and multiple-monitor hardware behavior remain unverified.
See the included source documentation for full test results and limitations.
"""
(release / "README-PORTABLE.txt").write_text(readme, encoding="utf8")
with ZipFile(release / "Playframe-portable-windows-x64.zip", "w", ZIP_DEFLATED) as archive:
    for file in (binary, loader, release / "README-PORTABLE.txt"):
        archive.write(file, Path("Playframe") / file.name)
    for source in (root / "third_party/emulation-notices").rglob("*"):
        if source.is_file(): archive.write(source, Path("Playframe/emulation-sources") / source.relative_to(root / "third_party/emulation-notices"))
    for file in (root / "third_party/presentmon").iterdir():
        if file.is_file(): archive.write(file, Path("Playframe/presentmon") / file.name)
    archive.write(root / "public/fonts/OFL.txt", "Playframe/licenses/Rajdhani-OFL.txt")
    archive.write(root / "src-tauri/resources/README.md", "Playframe/licenses/WebView2Loader.md")

subprocess.run([sys.executable, str(root / "scripts/package-source.py")], cwd=root, check=True)
subprocess.run([sys.executable, str(root / "scripts/package-emulator-sources.py")], cwd=root, check=True)
with ZipFile(release / "Playframe-source.zip") as archive:
    names = archive.namelist()
    assert not any("private-native-state.json" in name for name in names)
    assert "Playframe/src/ConsoleHome.tsx" in names
    assert "Playframe/src/gaming.css" in names
    assert "Playframe/src-tauri/Cargo.lock" in names
    assert archive.testzip() is None
upload=release/'github-upload'
for file in [installer,release/'Playframe-portable-windows-x64.zip',release/'Playframe-source.zip']:
    shutil.copy2(file,upload/file.name)
report=[]
for file in sorted(upload.iterdir()):
    if file.suffix in {'.zip','.exe'}:
        assert file.stat().st_size<100*1024*1024,file.name
        report.append({'name':file.name,'bytes':file.stat().st_size,'MiB':round(file.stat().st_size/1048576,2),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
(upload/'sizes-and-checksums.json').write_text(json.dumps(report,indent=2)+'\n')
(upload/'UPLOAD-GUIDE.md').write_text('''# Publishing Playframe on GitHub

For the code repository, extract Playframe-source.zip and upload/commit its files.
Generated runtime binaries, old releases, node_modules, screenshots and downloaded
upstream archives are excluded. SOURCE-BUILD.txt explains restoring pinned engines.

For app downloads, create a GitHub Release and attach the installer, the source ZIP,
and ALL seven Playframe-emulator-sources-*.zip files. The portable ZIP is optional.
Keep the corresponding sources available alongside the binaries. Ordinary players
need only the installer, or the complete portable ZIP; development sources are optional
downloads for them. Each companion source ZIP is under 25 MiB.

Browser repository uploads: 25 MiB per file. Git pushes: 100 MiB per file.
Release assets: each file must be under 2 GiB. Use Releases for application downloads.
https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github
https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases

Do not upload the entire workspace or older release folder. Use this prepared set.
sizes-and-checksums.json lists exact asset sizes and SHA-256 values.
''',encoding='utf8')
print(json.dumps(report,indent=2))
checksums = []
for file in sorted(release.rglob("*")):
    if file.is_file() and file.suffix in {".exe", ".dll", ".zip"}:
        checksums.append(f"{hashlib.sha256(file.read_bytes()).hexdigest()}  {file.relative_to(release).as_posix()}")
(release / "checksums.sha256").write_text("\n".join(checksums) + "\n", encoding="utf8")
print("Verified x64 GUI executable, official loader, installer, portable ZIP and source ZIP.")
for file in sorted(release.iterdir()):
    print(f"{file.name}: {file.stat().st_size:,} bytes")
