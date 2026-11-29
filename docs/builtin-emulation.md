# Built-in emulation — Playframe 0.3.0

Install `release/Playframe_0.3.0_x64-setup.exe`, closing the previous version first. No emulator installation or runtime core download is required for the systems below. The installer and portable package include the engines, component licenses, and upstream source archives.

## Add and play

1. Open **Library > Add emulator / ROMs**. **Play here** is selected by default.
2. Leave Auto-detect on for a recognized raw ROM extension, or choose the console. BIN images and ZIP archives need an explicit console choice.
3. Choose ROMs, review the detected console beside each file, and add the games.
4. Select Play from the library or global quick access. The built-in player opens inside the desktop app. Press **Start game** if shown.

Reimporting a previously added ROM with Play here updates its launch mode while retaining its name, ID, artwork, favorites and playtime. External player and Add emulator remain available for your other systems. No library entry for an external executable is needed for built-in games.

## Included engines and formats

| Console family | Bundled engine | Raw formats |
|---|---|---|
| NES / Famicom | FCEUmm | NES, UNF, UNIF |
| Super Nintendo | Snes9x | SFC, SMC |
| Game Boy / Color | Gambatte | GB, GBC |
| Game Boy Advance | mGBA | GBA |
| Genesis / Mega Drive, 32X, Master System | PicoDrive | MD, GEN, SMD, BIN, 32X, SMS |
| Nintendo 64 | Mupen64Plus-Next | N64, Z64, V64 |
| Nintendo DS | DeSmuME 2015 | NDS; mouse/touch input through the player |
| PlayStation 1 | PCSX-ReARMed | PBP or a single-track BIN/IMG |
| Atari 2600 | Stella 2014 | A26, BIN |

ZIP support extracts exactly one matching ROM to a generated app cache path; archive member paths are never used as output paths. Multi-game ZIPs, multi-track CUE sets and nested archives must be extracted or used with an external player. Extract 7z archives before importing. PlayStation CHD/CUE/ISO layouts are not offered by this integrated player. PS1 games may require your own correctly named BIOS file, selected in the import menu; BIOS files and games are not bundled.

The cartridge limit is 64 MB. DS and PS1 files are limited to 512 MB. GPU/CPU requirements and game compatibility vary. PSP, PS2, GameCube, Wii, Switch, Dreamcast and other engines are not included in this version; use External player for those systems.

## Controls and saves

The keyboard defaults include arrow keys, Z/X, A/S, Enter, V and Q/E. Controller mappings vary by console. The game's controller/settings toolbar can remap keyboard and connected standard controllers. Escape pauses; Resume continues. The toolbar's volume slider and menus use the app's styling.

**Save state** writes a manual checkpoint. **Load state** prefers that checkpoint, falling back to an autosave when no manual state exists. Autosaves run every 30 seconds while the player is visible and use a separate slot. **Player controls > Restore autosave** explicitly restores that slot. Autosaves never overwrite the manual checkpoint.

Exit game, the native window close action and tray Quit request a save before closing an active player. A failed save shows an error and an explicit Exit without saving option. Native window close allows up to 12 seconds for saving, then closes an unresponsive player independently of JavaScript. Press Alt+F4 a second time to close it immediately, or choose Force close stuck player from the tray menu. Forced recovery can lose changes since the last successful save. Saves are binary IPC payloads, capped at 16 MB, written through temporary files before replacement. They live under the app data `emulation/saves` folder. Battery-backed game saves also use the engine's local browser storage. Removing a library item does not delete the original ROM.

Only one built-in session is open at a time. The dashboard stays available until the player interface has mounted, then hides during play and returns afterward. A player that fails to mount is closed after 20 seconds. Game loading failures are shown inside the player with a return action. Unfocused/hidden play pauses; exiting destroys the player WebView and releases its emulation session. Runtime assets are loaded on demand. No zero-overhead or higher-FPS claim is made.

## Packaging, source and verification

Runtime: [EmulatorJS 4.2.3](https://github.com/EmulatorJS/EmulatorJS/tree/v4.2.3), with [bundled cores](https://emulatorjs.org/docs/cores/) and project-specific offline loader patches. The installer and portable build include an `emulation-sources` folder with license texts, revision/download/hash manifests, upstream source snapshots, dependencies and build-framework sources. Player controls can open that folder. Components retain their own licenses, including Snes9x/PicoDrive noncommercial terms; no blanket license is asserted for the whole aggregate.

`python scripts/vendor-builtin.py` reconstructs the pinned asset bundle and verifies the original release checksum. The loader reads unpacked local engine files so JavaScript string evaluation is not required. No remote core fallback/update request remains. Core WASM binaries are unchanged; a generated JS wake-lock rejection is handled without interrupting games. Sources were pinned to each fork's last revision before its published build report; bit-for-bit binary reproduction has not been established.

Automated offscreen testing executes an original CC0 NES ROM, verifies visible palette changes from keyboard input, restores the picture from a saved state, verifies exit autosave preserves the manual checkpoint, and blocks all external network requests. All 18 modern/fallback engine modules compile in the test browser. Other systems have engine/package validation, not a commercial-game compatibility matrix. A separate native-IPC mock verifies close requests save binary state before closing. A separate hidden Windows WebView2 integration test runs the real production asset/IPC path, verifies a nonblank NES frame and native save/load, then disables renderer callbacks and verifies native close recovery. Physical controllers, foreground GPU presentation, installer execution and the user's own ROM/BIOS collection remain untested on the user's desktop.
