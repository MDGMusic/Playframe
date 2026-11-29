# Features and boundaries

## Implemented

- Native Windows Tauri 2 window with fullscreen/windowed switching, minimize, restore, exit, display selection and remembered window preferences.
- Default console home with large portrait covers, changing real-game backdrops, a selected-game launch panel, and installed-app quick launch. No top-left logo or product name. Angled surfaces, gradient launch controls, display typography and custom segmented sliders. Alternate Retro Console and Compact home compositions retain configurable sections.
- Separate game/application records; grid, horizontal and list browsing; search (global search covers both types), sorting, favorites, categories and custom collections.
- Reviewed local discovery from Steam manifest libraries, Epic installation manifests, GOG registry entries when available, and Windows Start Menu shortcuts. Manual `.exe`, `.lnk` and supported game `.url` addition is always available.
- Working native launch, argument arrays without shell interpolation, working directories, duplicate direct-process prevention, failure feedback, accurate direct-process session seconds, last-played dates, and optional minimize/restore.
- Per-entry naming, descriptions, portrait/landscape cover, hero and icon replacement; artwork copied into a local cache. Existing recognized Steam art is cached offline.
- Versioned JSON themes with live visual editing, named save/create/duplicate, import/export and reset; invalid imports fail gracefully. Three distinct Big Picture, Retro Console and Compact compositions.
- Theme colors, installed font and size, corner radius, panel opacity, blur, background image, motion speed/toggle, focus/hover/shadows, navigation placement, card dimensions/ratio, grid columns, hero height, density, artwork fitting, section order/visibility and library view.
- Keyboard, mouse and standard-mapping Gamepad API input. Spatial focus, modal trap/restore, D-pad/stick, select/back, shoulder navigation, deadzone and A/B swapping. Input polling pauses when hidden/unfocused and throttles without a pad.
- General, Appearance, Layout, Library, Controller, Performance, Startup and About settings. Optional current-user Windows startup is reversible. Settings and library persist locally in SQLite.
- Offline bundled art, lazy loading, reduced-motion handling, local-only data, no telemetry or required online service.
- Explicit opt-in fictional demo gallery, clearly labeled, read-only and excluded from real saved library/launching.

## Practical limits

- Direct `.exe` tracking measures that process, not a child game launched by it. Launcher URIs and shortcuts are intentionally untracked; Windows foreground-return restrictions mean restoration is best effort. Closing the frontend ends its active session tracker.
- Steam/Epic/GOG detection depends on available local manifests/registry. GOG registry installations and every launcher release cannot be guaranteed. Manual selection remains the fallback. No executable guessing or online metadata scraper is used.
- Custom theme artwork paths are local references, not image data embedded in exported JSON. Reselect custom art on another machine. Fonts must be locally installed.
- Physical controller compatibility, multiple-monitor hardware changes, Windows 10 and different DPI settings require testing on those actual systems; see test-results.md. Synthetic controller tests are separate evidence.
- There is no built-in controller keyboard for arbitrary text entry. Text fields and native file/color pickers can require a physical keyboard or mouse. Ordinary browsing and settings navigation use controller controls.
- Very large libraries are not virtualized. Large-library scaling and sustained GPU/memory profiling remain to be measured on representative hardware.
- Background videos, online metadata providers, automatic updater, cloud sync and emulation management are not included. These are optional/future scope, not inactive buttons.
- The distribution is unsigned. A publisher signing certificate and cross-machine installer certification are not supplied.

Specific completed checks and unverified acceptance items are recorded in [test-results.md](test-results.md).
