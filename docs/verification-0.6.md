# Playframe 0.6.0 verification

Verified on 2026-11-28 on Windows x64. The installed app and user desktop were not controlled.

- Production TypeScript/Vite build passed; dashboard, overlay, player and HUD have separate route chunks.
- 91 Vitest tests passed.
- 38 Rust tests passed. One child-process fixture is intentionally ignored by the general runner and invoked by its parent integration test.
- All 30 headless Playwright scenarios passed, including 1280x720, 1920x1080 and 2560x1440 layouts.
- All 18 bundled modern/fallback emulator variants compiled offline. The authored CC0 NES fixture executed, accepted input inside the headless browser, and restored a save state.
- Hidden real Windows/WebView2 integration passed: HUD hidden/click-through/non-activating/topmost/borderless flags; actual parent/child launch handoff through two PIDs; six recorded seconds; confirmed session end; main window remained hidden.
- The hidden native player rendered a 256x224 frame, round-tripped a 13,752-byte state, and closed through the native deadline when its renderer ignored the close request.
- The CPU/memory sampler returned 20 readings over about 10.52 seconds. This measured an isolated smoke host with hidden WebViews and the sampler itself, **not** retail dashboard idle usage or game performance.
- Release validation confirmed x64 GUI PE structure, Playframe product name and 0.6.0 file/product version, official WebView2 loader, installer, complete portable ZIP, source ZIP and exact corresponding emulator sources.

Installer: Playframe_0.6.0_x64-setup.exe, 28,183,901 bytes (26.88 MiB).
SHA-256: 5ff83f8c712fe7e6c4e385591c40bfff9311784a8fe9504ca07010f08b1156a4.

Remaining external validation: commercial-game and anti-cheat compatibility, physical controllers, real sensor hardware, ETW permissions and exclusive fullscreen behavior. Windows publisher signing requires a genuine publisher certificate; this build is unsigned. The signing helper was syntax-checked, not executed with a certificate. No public repository was published or chosen for updates.

The local raw smoke report is tests/results/native-smoke.json. Reports/screenshots and all personal library data are excluded from the distributable source archive. Run the documented commands to reproduce tests.
