# Playframe

[**Download the Windows installer**](https://github.com/MDGMusic/Playframe/releases/download/v0.6.0/Playframe_0.6.0_x64-setup.exe) · [Portable ZIP](https://github.com/MDGMusic/Playframe/releases/download/v0.6.0/Playframe-portable-windows-x64.zip) · [All release files and sources](https://github.com/MDGMusic/Playframe/releases/tag/v0.6.0)

Windows x64 · Version 0.6.0 · Installer 26.88 MiB · Unsigned build.

## ChromeOS

[**Open and install Playframe for ChromeOS**](https://playframe-chrome.mdg-music-gr-7490.chatgpt.site)

The product website is separate from the installed app. Choose **Install Playframe** on the website; the installed app opens directly to the same dashboard, library, game details and appearance/layout interface used on Windows. Existing ChromeOS libraries and saves are preserved.

Installable Chrome app for Intel and ARM Chromebooks: web games, local ROMs, built-in emulation, local saves, touch and standard gamepads. Open it in Chrome and choose **Install app** from the address bar or Chrome menu. Windows installers do not run on ChromeOS. [Setup, supported systems, offline behavior and limits](docs/chromeos.md).

Version 0.6.0 improves confirmed game sessions, automatic per-game HUD preferences, library browsing, ROM detection, backups, diagnostics and verified manual update downloads. See [the complete behavior and test limits](docs/refinements-0.6.md).

Version 0.5.1 reduces distribution size while retaining all emulators and app features. See [GitHub publishing](docs/github-distribution.md).

Version 0.5.0 adds game genre shelves and detailed Quick Access performance telemetry with a sharp, click-through in-game HUD, and removes the hosted gallery and starter templates. See [performance and library details](docs/performance-library.md) and [desktop features](docs/desktop-expansion.md).

Version 0.3.2 completes Playframe branding, including Playframe.exe, the installer, shortcuts, tray labels and a new cyan/azure icon. The existing application data identity is retained to preserve libraries, saves and settings.

Version 0.3.1 fixes Windows built-in player creation by moving native launch work off the UI thread. The player opens only after its interface mounts, and native close recovery works even when its JavaScript stops responding. See [desktop installation](docs/desktop-install.md) for the update and recovery controls.

An original, offline-first Windows gaming frontend. The default screen puts your real game covers beside a selected-game launch panel, with installed applications in an angled quick-launch rail. The visual system uses condensed type, blue/violet gradients, cut corners, visible focus brackets and fully custom segmented sliders. No product name or logo occupies the navigation bar. The application name can be customized in General settings.

This is a Tauri 2 desktop application with React/TypeScript, a Rust native bridge, and local SQLite storage. It does not replace the Windows shell.

## Run from source

Requirements: Windows 10/11, Microsoft Edge WebView2, Node.js 22+, Rust stable MSVC, and Visual Studio C++ Build Tools with the Windows SDK. See [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm ci
npm run desktop
```

For a production executable and per-user NSIS installer:

```powershell
npm run package
```

The executable and installer are copied into **`release/`**. On Windows, compilation uses `%USERPROFILE%\.codex\build\console-deck` to avoid a GNU resource-compiler bug with spaces in project paths; override this with `CARGO_TARGET_DIR` if desired. This machine uses the installed GNU toolchain; MSVC is the preferred upstream setup. Normal use requires no administrator rights. Builds are unsigned; no signing certificate is bundled.

`npm run dev` starts a clearly labeled browser development preview. Native discovery, dialogs and launching require the desktop app. The preview is useful for interface development, and stores its own separate browser data.

## First session

**Global quick access:** press **Ctrl+Shift+Space** while the app is running. A bottom dock opens Library, Performance, Sound, Screenshots, Saved notes/favorites, Settings, and Dashboard. Escape closes the panel, then returns to the game/desktop. Performance includes a reversible low-impact mode; sound controls the real default output, and screenshots are captured only on request. No game FPS increase is guaranteed. See [quick-access documentation](docs/quick-access.md) for behavior, storage, and Windows limits.

1. First run connects detected installed games and common applications. Use **Connect apps / Discover** to review more detected entries. Detection never launches or uninstalls anything. Existing saved libraries are preserved; removed records are not silently added back on restart.
2. Use **Add game / app** for a verified `.exe`, `.lnk`, or supported game-launcher `.url`. Enter one argument per line in Advanced launch settings so spaces inside an argument are preserved. Names, categories, collections and artwork are editable from game details.
3. Open a game and select **Play**. Confirmed sessions follow executable children and Steam/Epic installation folders across launcher handoffs. Unknown targets can use a tracking executable override. Minimize/return behavior is configurable.
4. Use Appearance and Layout settings to customize the live theme, choose a composition, duplicate it, or exchange version 1 JSON theme files.
5. Escape / controller B goes back; arrows / D-pad move focus; Enter / A selects; shoulder buttons change sections. F11 or Alt+Enter changes fullscreen. The power menu returns to Windows.

The optional **Explore demo** gallery contains fictional titles and original generated artwork. They are clearly marked, never imported into your real library, and cannot launch. Your actual library starts empty.

## Development and testing

```powershell
npm test
npm run test:ui
npm run test:native
npm run build
```

UI tests require `npx playwright install chromium`. See [actual test results](docs/test-results.md) for the specific checks performed in the delivery environment and remaining unverified hardware behavior.

## Documentation

- [Research and source references](docs/research.md)
- [Design system](docs/design-system.md)
- [Architecture and native boundaries](docs/architecture.md)
- [Theme and customization format](docs/customization.md)
- [Implemented features and limitations](docs/features.md)
- [Native bridge contract](docs/native-contract.md)
- [Latest gaming design screenshots](tests/screenshots/)

The bundled Rajdhani display font is distributed with its [SIL Open Font License](public/fonts/OFL.txt). All font loading is local.

## Privacy and local files

No telemetry, account, cloud sync, online metadata provider, advertisement, or Windows service is included. Discovery reads supported local launcher manifests and registry entries. Settings, library records, cached custom artwork and themes stay in the per-user app data directory. The installer enables background startup for the current user, unless previously disabled. Settings > Startup reverses it. Removing a library entry does not delete game files.

If a previous portable executable is running, packaging leaves it alone and writes the new executable to a fresh `release/build-*` folder. `release/current-build.txt` identifies the latest executable. Close the previous app before opening the new build so the global shortcut is available. The root installer and portable ZIP are updated normally.

Desktop/background and emulator instructions: [Install and use Playframe 0.3](docs/desktop-install.md). Use the 0.3.0 setup executable for tray startup and ROM importing. Closing the dashboard now hides it to the tray; choose Quit quick access and app in the tray to exit completely.

Built-in emulation: Library > Add emulator / ROMs > Play here. NES, SNES, GB/Color, GBA, Genesis/32X/Master System, N64, DS, PS1 and Atari 2600 engines are bundled. No separate emulator or Windows association is needed for supported formats. See [the format/control/save guide](docs/builtin-emulation.md). External player and emulator-only import remain available.
