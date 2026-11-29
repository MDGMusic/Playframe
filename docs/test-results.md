# Test results

## Version 0.4.0: desktop profiles and community layouts

16 November 2026. **88 unit tests** and **26 native tests passed**, with one intentional child-process fixture ignored. All **22 browser scenarios** passed across the main run and focused follow-ups. Two isolated community-server scenarios passed. The first new settings tests used incorrect accessible-name selectors; correcting those test selectors confirmed startup persistence and portable background export without changing production behavior.

The native mapping tests cover offline consent, disabled defaults, legal key bindings, digital/analog translation, deadzones, exact foreground ownership, and waiting for worker cleanup. They do not send simulated input to the user's PC. Physical controllers, actual keyboard-only commercial games, anti-cheat compatibility and a real Windows sign-in remain unverified.

The real hidden Windows WebView2 integration executable also passed: production native launch returned, the NES fixture rendered a nonblank 256x224 frame, a 13,752-byte save round-tripped through native storage, and native recovery destroyed the player after JavaScript callbacks were disabled. No visible application window, installed game or desktop controls were operated.

The public community site was deployed successfully. Anonymous HTTP/browser checks verified its three curated layouts, previews and downloadable JSON. Caller-supplied identity headers were stripped by the hosting gateway. Isolated storage tests verify signed-in publication, explicit consent, invalid/background-path rejection, quota and creator-only removal. The actual publisher sign-in flow was not operated using the user's browser or account.

The Windows installer is built as Playframe 0.4.0. It is provided for review/install; the user's running 0.3.2 session was left untouched. See [feature guide](desktop-expansion.md) for scope and limitations.

## Version 0.3.1: Windows white-screen freeze and native recovery

15 November 2026. **84 unit tests**, **20 native tests** (one deliberate child fixture ignored), and **19 browser scenarios** passed. The production TypeScript/Vite build also passed.

The old synchronous `launch_entry` command created a WebView2 window inside its IPC callback. [Tauri documents this Windows deadlock](https://docs.rs/tauri/2.12.5/tauri/webview/struct.WebviewWindowBuilder.html#method.new). Launching now runs through an async command and a blocking worker. The player starts hidden with a dark native background, appears after its React interface mounts, and preserves the dashboard if mounting fails. A native 20-second boot deadline and frontend loading error prevent indefinite empty loading screens.

Native window close allows an autosave and has a 12-second deadline independent of JavaScript. A second close forces recovery immediately. The tray includes Force close stuck player; explicit tray Quit also uses bounded recovery and a repeated Quit exits immediately. A forced close can lose unsaved changes since the most recent successful save.

`npm run test:native-ui` builds a separate opt-in integration executable. It uses real bundled production assets, production CSP, the actual async launch command, Windows WebView2, ROM asset protocol, binary save/load IPC, and the native close deadline. All windows remain hidden/unfocused and it registers no tray icon, global shortcut, startup entry or single-instance handler. Its library and WebView profile are isolated from the installed app. The test ran the original CC0 NES fixture, obtained a nonblank 256x224 frame, read back a 13,752-byte native save, cleared the renderer callback map to simulate lost JavaScript responses, and verified that the native deadline destroyed the player. The executable exited successfully, leaving no test player running.

This verifies the real Windows native path that the previous browser-only tests missed. It does not test the installer interactively, foreground presentation, physical controllers, the user's own ROMs/BIOS files or compatibility of games on every bundled console. No desktop controls or existing user application windows were operated.

## Version 0.3.0: integrated emulation and menu redesign

15 November 2026. Final checks: **84 unit tests passed**, **20 native tests passed** with one deliberately ignored child fixture, and **19 browser scenarios passed** in the final consolidated Chromium run. TypeScript/Vite production build passed: 2,162 modules, approximately 461.16 KB JavaScript / 110.96 KB CSS, excluding fonts/artwork/emulator assets.

The end-to-end emulator test runs an original CC0 NES ROM through the actual bundled FCEUmm engine, verifies colored output changes from keyboard input, restores the earlier picture using a saved state, and verifies exit autosave does not overwrite the manual checkpoint. External network requests are blocked and none occur. All 18 modern/fallback engine modules compile with their local JS, metadata and license files present. Other platforms have engine/build validation, not a commercial-game compatibility matrix.

A native-IPC mock runs the real player and verifies close requests send a binary autosave before builtin_close. Native tests verify ROM format routing and ZIP extraction using generated cache filenames, reject ambiguous/no-matching-ROM archives, and ensure archive member paths cannot choose output locations. No actual Windows ROM, BIOS, game, audio or screenshot action was invoked.

The ROM menu now uses mode cards and ten console choices (Auto plus nine engines), file rows with per-file console badges and removal, a conditional BIOS chooser, collapsed external options, independent body scrolling and a fixed action bar. The actual import flow was exercised using a Tauri mock installed before app modules load. Screenshot/geometry checks at 1920x1080 and 1280x720 verify visible header/footer, selected rows above the footer and no horizontal overflow. The suite also rechecks normal library workflows, settings, appearance/layout, three viewport matrices, synthetic controllers, quick access and dashboard close-to-background.

The first runtime check exposed upstream archive-worker string evaluation under CSP. The offline loader now fetches bundled unpacked cores directly, preserving the exclusion of unsafe-eval. ZIP ROMs are prepared natively, with size and member checks. Optional wake-lock rejection is caught in generated glue rather than reported as a game error. An early test harness initialized mocked Tauri too late and overlapping test runs conflicted over artifacts; the final harness uses an init script, and the consolidated final run is serial and passing.

Only the active player loads its engine; the dashboard hides during play. Hidden/unfocused sessions pause, and exiting destroys the player window. Manual and auto save slots are separate. Save transfer uses binary IPC rather than JSON arrays. These are implementation/behavior checks, not hardware CPU/GPU/FPS measurements. The actual Windows WebView player, GPU/audio/gamepad hardware, installer execution and the user ROM collection remain unexercised on the desktop by instruction.

Pinned upstream runtime/core release, local loader patches, component licenses and source snapshots are recorded in public/emulator/manifest.json, third_party/emulation-patches and third_party/emulation-sources. The source snapshots use revisions preceding published build reports; bit-identical core rebuilds are not claimed. No game ROM or proprietary BIOS is distributed; the tiny test fixture is original CC0 material under tests/fixtures. Older sections below document previous versions.


## Version 0.2.2: independent emulator and ROM import

81 unit tests passed; 18 native tests passed with one deliberately ignored child fixture; the two affected browser scenarios passed. New coverage verifies ROM-only targets with no emulator/arguments, emulator-only app records, duplicate keys without ROM paths, import-mode switching, and native validation allowing supported ROM data files while rejecting executable/script/shortcut extensions and nonempty arguments. Existing close-to-background regression still passes. The native temporary file fixtures validate routing without opening any ROM or system file association.

The importer defaults to ROM files only. That mode uses Windows default-app handoff, requires a compatible installed association to play, and does not provide a built-in emulation engine. Emulator-only records are apps; explicitly paired ROMs continue using executable arguments and optional RetroArch cores. The generic native executable/launcher validator remains restricted; only validated ROM-only records use this additional data-file route. Windows association behavior and actual emulator launches remain untested on the user desktop.


## Version 0.2.1: quick access after closing

The previous installed Run entry was inspected read-only and contained literal dollar/quote characters around the executable path. The NSIS hook used incorrect quoting. The dashboard also still exposed a full-process Quit action. This revision fixes the startup/installer launch command, replaces dashboard Quit with Close dashboard, makes legacy dashboard exit commands hide, and prevents implicit process exit unless explicitly requested from the tray.

Validation: **17 native tests passed**, one deliberate child fixture ignored as usual. The new lifecycle test verifies normal and legacy exit prevention plus explicit Quit/restart handling. A headless browser test with mocked Tauri IPC verifies the actual dashboard Close button sends background and never exit, and that no Quit button remains in that dialog. The first browser test harness lacked the Vite React refresh preamble; preserving the original development HTML corrected that test-only failure, and the scenario passed.

`node scripts/test-startup-command.mjs` compiled and ran a silent NSIS fixture using the production command macro, asserting the exact quoted path for C:\\Program Files\\Playframe. It writes only a temporary test file: no registry writes, application launch or desktop interaction. The installer, real hotkey, and tray were not operated on the user desktop.


## Version 0.2.0: installation, tray and ROM support

15 November 2026: **79 unit tests passed**, **13 browser UI tests passed**, **16 native tests passed** with one intentionally ignored child fixture invoked by the real-spawn test. Browser tests include ROM importer discovery, desktop-required controls, options and Escape. Unit tests cover distinct ROM records, emulator/core argument ordering, path spaces and invalid argument lists. Native tests reject missing ROMs before process launch and verify explicit background-flag parsing. The existing real-process fixture still passes.

The complete native tray/single-instance/Core Audio/global shortcut backend compiles on Windows. No installer, startup registry hook, tray interaction, global hotkey, actual emulator, BIOS/core or ROM was exercised on the user desktop. Test/build commands do not enable startup on this machine. Native hardware/window-manager behavior remains unverified.

Version 0.2.0 adds a tray menu, close-to-tray, explicit Quit, single-instance reopening, hidden Windows startup via installer hooks, a Startup opt-out, a ROM importer and normal executable launch through the selected emulator. Browser-hidden dashboard content suspends even without low-impact mode. No Node/npm is required for the packaged desktop app. See desktop-install.md for usage and limits.


## Bottom dock, clean copy and desktop tools revision

Latest revision: **76 unit tests passed** across four files; **14 native tests passed**, with one deliberately ignored child fixture invoked by the real-launch test. The 12-scenario Chromium suite passed its nine dashboard scenarios and two overlay scenarios; one older hotkey test expected a label now hidden by the dock redesign. After correcting that locator to the dock Settings button, all **three overlay scenarios passed** again. Together these cover all 12 scenarios.

New checks verify tool switching and panel/dock separation at 1280x720, custom sound slider appearance, disabled native controls in browser preview, note persistence and deletion, native low-impact state/focus events through Tauri mocks, and no periodic metrics requests during a simulated minute. Native note validation rejects malformed/oversized data before replacing saved notes. No tests change actual system volume, process priority, Windows Game Mode or capture the desktop.

Offscreen review produced dock/library and four tool-panel screenshots at 1920 and 1280 widths, plus existing main-screen checks at 1920x1080, 2560x1440 and 1280x720. There were zero page errors and no horizontal document overflow. The new native commands compile against Windows Core Audio, system statistics and GDI. Actual hotkey/game coexistence, priority changes, volume controls, screen capture and installer execution remain unexercised on the user desktop.

Low impact mode lowers the frontend host priority, disables frontend motion and unmounts inactive dashboard content while preserving top-level state. Editing/settings remain mounted to preserve drafts. Hidden overlay panels unmount and stop their clocks. Metrics refresh only when the Performance panel opens or Refresh is pressed. These implementation changes reduce background work; **there is no measured game FPS gain, idle CPU/memory benchmark, or zero-overhead claim**.

Production frontend build: 2,157 modules, 440.96 KB JavaScript (139.34 KB gzip), 96.58 KB CSS (20.95 KB gzip), excluding artwork/fonts. Older sections below document prior revisions.

## Quick access and scrolling update

Latest checks: **74 unit tests passed**, **11 browser UI tests passed**, and **13 native tests passed** with one intentionally ignored child fixture invoked by the real-launch test. The additional native test validates shortcut syntax; it does not register or press a real global hotkey. New browser tests verify overlay filtering/search/hotkey editor, bounded app tile height, custom scrollbar thumb gradients and absence of Windows arrow buttons. A screenshot caught and corrected a CSS class collision that initially stretched app tiles; the focused overlay/scrollbar tests passed again afterward.

All desktop control remained disabled. `quick-access-overlay.png` is an offscreen browser preview using the actual saved catalog and cached artwork. Actual global shortcut activation, topmost window behavior during games, exclusive fullscreen compatibility and previous-window restoration are unverified on the user's machine. See quick-access.md for the implementation and Windows limits. Official artwork sources/fallback decisions are recorded in app-artwork-sources.md.

Test date: 14 November 2026. This report distinguishes browser/frontend evidence from native Windows evidence. Unverified hardware behavior is not counted as a pass.

## Frontend and browser verification

`npm test -- --reporter=dot`: **74 passed**, across three Vitest files. The tests cover versioned theme parsing, malformed values, prototype-related and other unknown-property removal, finite numeric bounds, rejected null/fractional-column values, preservation of defaults, spatial focus geometry, browser preview restrictions on native actions, exclusion of demo records from persistence, ordered immutable saves, and malformed stored data/theme rejection. Earlier validation failures identified numeric-null and fractional-grid defects; the passing run followed their fixes.

`npm run test:ui -- --workers=1`: **9 passed in 1.1 minutes** in the final consolidated Playwright Chromium run, after source formatting and navigation fixes. The run includes all three visual matrices and the added corrupt-data recovery check. An earlier theme test locator was corrected to use the observed accessible combobox; the final run contains no failures.

Verified browser workflows include:

- Honest first-run state, explicit demo activation, fictional-demo labeling, and disabled demo launching.
- Manual game and application records, details, favorite toggling, search/no-results/reset, and browser persistence after reload.
- Browser-mode launch refusal with a clear desktop-required message; no real executable or game was launched by these browser tests.
- Add-dialog validation, Tab/Shift+Tab focus containment, Escape dismissal, and focus restoration.
- Corrupt saved-data recovery with an explicit error screen, and preservation of the original corrupt storage value after advancing a controlled clock beyond the autosave interval.
- Theme duplication, name/typeface editing, automatic saving, export download contents, persistence, valid import, invalid-version rejection without replacing the active theme, and default restoration.
- Synthetic standard Gamepad API D-pad navigation, A selection, B back, shoulder navigation, suppression of shoulder navigation inside a modal, disable/enable recovery, range adjustment and leaving the range control, disconnection, and reconnection. This simulates browser input and does not verify a physical Xbox controller or native WebView gamepad delivery.
- Distinct Big Picture, Retro Console, and Compact compositions; grid, horizontal and list library views; browser layouts at 1920×1080, 2560×1440, and 1280×720.

**37 final screenshot files** are in `tests/screenshots/`: empty Home, demo Home in three presets, library grid/list/horizontal, game details, empty Apps, add-application dialog, appearance settings, and layout settings at each size, plus the scrolled add-dialog action area at 1280×720. The latter was tested to bring its Add action into the visible viewport. Screenshots use a clean test browser profile and visibly identified original demo artwork. They are browser screenshots, not native desktop screenshots.

Visual inspection covered the cinematic Home, grid library, detail composition, add dialog, appearance/layout settings, and both alternative presets, including the smaller viewport. A gray inactive-preset background was corrected and its updated 1280 screenshot inspected. An initial scroll-position artifact in the 1280 Home capture was corrected. The final captured Home protects the title and primary actions at all three sizes. Scrolling remains necessary for longer sections/settings and short-window dialogs.

The required in-app browser bootstrap was attempted by the main agent and failed because its privileged client bridge was unavailable/untrusted. Project browser tests therefore used a separate locally installed Playwright Chromium instance after that failed attempt. No claim is made about the in-app browser surface.

## Scope limits

These tests do not establish native SQLite persistence, actual executable/shortcut/launcher handoffs, process-exit tracking, native fullscreen, startup registration, installer behavior, physical controller support, mixed-DPI monitor transitions, or performance under thousands of library entries. Native/runtime/build results should be recorded separately below. Browser local storage and synthetic controllers must not be substituted for those acceptance checks.

## Native Windows, packaging, and performance

`cargo test --manifest-path src-tauri/Cargo.toml --lib` using the installed Windows GNU toolchain and the no-space target cache: **12 passed, 0 failed, 1 intentionally ignored child fixture**, completed in 3.04 seconds. The ignored fixture is explicitly invoked by the real-spawn test, rather than counted as an independent normal test.

Native tests verify Steam VDF parsing, safe launcher URI validation including GOG, missing targets, malformed arguments and working directories, theme schema/controls, first-run absence of fake library data, real child-process launch from a path containing spaces, observed exit code 7, at least one second of measured process lifetime, monotonic session statistics, and SQLite disk reopen after a stale UI save without losing native playtime/last-played data.

The environment's default toolchain is GNU rather than MSVC. Two toolchain-specific problems were identified and fixed: the resource compiler requires a target output path without spaces, and test harnesses need the application's common-controls manifest linked explicitly. A dynamic official WebView2 loader is included with Windows GNU distributions. These fixes do not modify Windows settings.

The redesigned frontend production build passes TypeScript and Vite: 2,153 transformed modules, approximately 424.35 KB JavaScript (134.68 KB gzip) and 84 KB CSS (about 18 KB gzip), excluding artwork/fonts. These are build output sizes, not measurements of installed memory use or GPU performance.

## Final gaming design revision

After the user's design correction, the default home was replaced with a portrait game carousel, changing real-game backdrops, a selected-game side panel, and installed-app quick launch. Header branding was removed. Shared controls use angled edges, blue/violet gradients, locally bundled Rajdhani display type, custom segmented range tracks with angular handles, custom toggles, and visible controller focus brackets.

The complete nine-test Chromium suite passed again after this revision (1.0 minute). The theme/controller scenarios were then rerun with additional assertions that the header contains no brand, range inputs have `appearance: none`, keyboard arrows change the actual stored value, and the custom progress style exists: **2 passed**. The latest native run also passed: **12 passed, 0 failed, 1 intentionally ignored fixture**, 3.12 seconds.

`node tests/visual-current.mjs` performed an additional **offscreen** review using a read-only snapshot of the actual installed catalog, with artwork served from the local cache. This did not operate the user's desktop or launch applications. It confirmed no horizontal document overflow at 1920×1080, 2560×1440 and 1280×720, custom slider appearance `none`, and zero page errors. The actual installed-library images are `gaming-home-1920x1080.png`, `gaming-home-2560x1440.png`, `gaming-home-1280x720.png` and `gaming-custom-sliders.png` under `tests/screenshots/`. These are explicitly browser previews of actual library data, not native screenshots.

A real Tauri Windows window was observed running fullscreen earlier in the session. It loaded the native library and cached cover/hero artwork. The saved catalog contains two real installed games and eight verified Windows application shortcuts, with local icons; Steam's redistributables package was removed from the game list. No further desktop control was performed after the user's explicit instruction prohibiting it.

`npm run package` successfully produces an optimized Windows x64 executable and current-user NSIS installer. The executable is approximately 7.4 MB and the installer approximately 3.9 MiB; the official 160,880-byte WebView2 loader is included. The GNU linker reports duplicate resource warnings from the test-manifest compatibility workaround; the build exits successfully and the earlier native runtime observation established that this workaround permits Windows loading.

The installer was generated, **not interactively installed**. The latest design build was not launched on the user's desktop after their instruction. Physical controller hardware, multiple-monitor/mixed-DPI behavior, Windows 10, thousands-of-games scaling, idle CPU/memory/GPU measurements, and cross-machine installer behavior remain **unverified**. There are no fabricated performance measurements or blanket acceptance claims.
The optimized x64 executable and NSIS installer were built successfully for this revision. The old `release/console-deck.exe` was locked, so the new executable and loader were copied to a separate `release/build-*` folder without stopping the running app. `release/current-build.txt` identifies the current executable. The installer and portable ZIP contain the new build. The copy helper now handles locked previous builds automatically; no native rebuild was required for that packaging-script change.

The 0.2.0 optimized Windows x64 build and NSIS setup executable were generated successfully. NSIS compiled the current-user startup/install/uninstall hooks. The known GNU duplicate-resource linker warnings remain nonfatal. Installer execution and tray/emulator interaction were intentionally not performed. The installer is `release/Playframe_0.2.0_x64-setup.exe`; portable/source archives and SHA-256 checksums are regenerated from this build.

The optimized Windows x64 executable and `Playframe_0.2.1_x64-setup.exe` were generated successfully, including the corrected NSIS command macro. TypeScript/Vite passed. Known duplicate-resource GNU linker warnings remain nonfatal. The installer is built but was not run on the user's desktop.

The optimized 0.2.2 Windows x64 executable and NSIS installer were generated successfully. The portable and source packages are regenerated from this build. Installer execution and Windows ROM association handoff were not exercised on the user's desktop.

The optimized 0.3.0 x64 executable and NSIS installer were built successfully. The installer is approximately 145 MiB because it includes the offline engines plus component source/license archives. The source folder is an installed resource rather than an always-loaded runtime module. Known GNU duplicate-resource linker warnings remain nonfatal. The installer was generated, not run on the user's desktop.


## Playframe 0.5.0 — library and pinned performance HUD (2026-11-17)

Production TypeScript/Vite build passed. 91 unit tests and 31 native tests passed;
one intentional child-process fixture is ignored in the main native run and invoked
by its parent tracking test. All 26 browser scenarios passed across the complete run
and a focused rerun of the 2560-pixel visual case after a development hot reload.
The HUD scenarios verify explicit pinning, four corner choices, compact/detailed
layout, opacity styling, transparency, stale-FPS handling and hiding. Genre scenarios
verify real play history, overlapping genres, filtering and editable assignments.

The real, fully hidden Windows WebView2 smoke test passed. It creates the actual HUD
window factory and verifies click-through, no activation, always-on-top, hidden
startup and undecorated/non-resizable configuration. No visible test window, tray,
hotkey, commercial game, ETW session or synthetic desktop input was used. The same
run rendered the bundled NES fixture, saved/loaded 13,752 state bytes through native
IPC, and recovered an unresponsive player using the native close deadline. The
report is in tests/results/native-smoke.json. A nonfatal WebView window-class cleanup
message was logged at shutdown; the process exited successfully.

Real Windows CPU, memory and current-process counters were exercised in native
unit tests. Frame statistics and parser edge cases were tested with controlled data.
Commercial-game FPS, temperature sensor hardware, focus changes across real games,
physical controllers and exclusive fullscreen compatibility remain unverified.
HUD screenshots use test data. Temperature requires an available LibreHardwareMonitor
provider; Windows may restrict ETW frame capture. Borderless/windowed games are the
supported HUD display mode. No game performance increase is claimed.

The public layout site was replaced with an HTTP 410 response and its published
layout objects removed. Starter theme files and the desktop Community tab/template
cards were removed. Local user themes and the existing library were preserved.

The x64 Windows executable and NSIS installer were built. The installed application
was not started, stopped or upgraded during this revision. User installation is
required to replace the currently running version. Portable/source archives and
SHA-256 checksums are generated by scripts/finalize-release.py.


## Compact distribution 0.5.1 (2026-11-21)

The new installer is approximately 26.2 MiB versus 145.4 MiB for 0.5.0. Full upstream
emulator development archives are distributed as seven companion ZIPs below 25 MiB,
with notices and source directions retained in the installer. Packaging reconstructs
all original archives and checks byte-for-byte SHA-256 equality. A complete original
RetroArch archive is recoverable from the split pieces with the included PowerShell
script. No emulator or runtime variant was removed or modified.

The source ZIP is approximately 4.6 MiB instead of 187.2 MiB, excluding generated
binaries, screenshots and external source downloads. Original 18 WASM engine files
were verified byte-identical in the production assets; 91 unit tests and all three
focused emulator browser scenarios passed, including actual offline NES execution,
compilation of every modern/fallback engine and native-save IPC behavior via mocks.
The x64 executable and installer build passed; known GNU resource warnings remain.
Installer execution on the user's desktop was not performed.

Use the prepared release/github-upload set for publication. Publish all corresponding
sources with the installer; development archives are optional downloads for players.
A generated comparison-data folder could not be cleaned because automatic approval
rejected deletion (blocked by policy). It is ignored by Git, excluded from source
archives and explicitly excluded from production assets.
