# Desktop install, background access and emulators

Download/run `release/Playframe_0.5.0_x64-setup.exe`. This is one Windows setup executable containing the frontend, native backend and WebView2 loader. No Node, npm, terminal or development server is needed after installing. Windows WebView2 is required; setup can install its runtime when absent. Close the previous version before upgrading. Fresh installations default Windows startup to off; existing choices are preserved. Settings > Startup offers dashboard, minimized and background modes.

The installer creates the normal shortcuts, starts Playframe in the tray, and preserves your optional Windows startup choice. An explicit startup opt-out is retained across upgrades/reinstalls. Settings > Startup can disable/re-enable it. No Windows startup registration is changed merely by building or testing the source.

- **Ctrl+Shift+Space:** open quick access anywhere the normal overlay is supported; choose Dashboard to open the main window.
- **Tray left click / Open dashboard:** reopen the dashboard.
- **Closing the dashboard / Close dashboard:** hide its window and keep the shortcut available.
- **Tray > Force close stuck player:** recover immediately if a game window stops responding. Native close also has a 12-second deadline; a second Alt+F4 bypasses the save attempt.
- **Tray > Quit quick access and app:** stop the background process and shortcut for this session. It can restart next sign-in if startup remains enabled. Disable Startup to prevent that.
- Opening the installed app again reuses the existing process. `--background` starts hidden; it does not open an existing window.

Closing through the dashboard power menu now keeps quick access running. Legacy dashboard exit commands also hide instead of terminating the process. Ordinary exit requests are prevented unless the explicit tray Quit command has been used. The installer now writes a correctly quoted startup path, including spaces.

The background process is necessary for the global shortcut. It cannot open anything when fully quit. Hidden dashboard content is removed from rendering while top-level library state stays in memory; settings/editing dialogs remain mounted to protect drafts. Hidden overlay tool panels and clocks stop. This does not promise zero CPU/memory use or improved game FPS.

## Built-in emulation

Playframe includes nine built-in engines. Open Library > Add emulator / ROMs > Play here, choose ROMs and their console, and add them. Play opens the integrated player with pause, manual save/load, separate autosaves, restart and controller settings. No external emulator or Windows ROM association is needed for supported systems.

See [built-in emulation](builtin-emulation.md) for the exact console/format table, BIOS and archive handling, controls, saves and verification limits. External player and Add emulator still support your other installed emulators.

The installed player was not operated on the user's desktop. Browser tests and a hidden, isolated Windows WebView2 integration test exercise real emulation with an original test ROM. The native test also verifies saving/loading and recovery without JavaScript responses. Foreground presentation, physical controller and installer behavior remain a hands-on check.

Quick Access > Performance > choose the running game > Pin over game shows a corner HUD. Ctrl+Shift+F10, Hide HUD in Quick Access, or Hide performance HUD in the tray menu removes it. Use borderless/windowed games; CPU temperatures require a supported sensor provider.
