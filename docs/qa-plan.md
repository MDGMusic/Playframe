# Verification plan

This is a test plan, not a record of successful execution. Actual execution results belong in the final QA report, with commands, observed outcomes, and explicit unverified areas.

## Automated boundaries

Run `npm test` for theme import validation and spatial focus geometry. The suite checks malformed objects and versions, unknown-property removal, color validation, finite numeric boundaries, out-of-range rejection rather than clamping, field types, preservation of defaults, directional eligibility, row/column preference, and different card sizes. Import rejection must leave the active theme intact.

Browser regression tests should cover first-run empty state, explicit demo activation, demo launch refusal, manual game/application records, detail/edit/favorite paths, library search and sorting, composition changes for all three presets, theme creation/duplicate/save/import/export/reset, persistence after reload, and dialog Escape/focus containment. Browser mode cannot establish native executable launch, SQLite persistence, Windows fullscreen, startup registration, monitor movement, or installer behavior.

When using the Codex in-app browser, use the installed browser skill and its supported interaction runtime. Do not bypass it with a standalone browser-control process. A Playwright spec is also supplied as a reusable project test artifact where appropriate; it must not be described as executed unless it was actually run.

Environment note for this run: the main agent attempted the required in-app browser bootstrap and reported that its privileged native pipe bridge was unavailable because the client was not trusted. After that attempt, a separate local Chromium instance is used to run the project's automated Playwright suite. This does not provide evidence about the in-app browser or the desktop WebView. The synthetic Gamepad API test exercises application navigation with a simulated standard mapping; it is explicitly separate from physical controller verification.

## Native smoke tests

Use an explicitly created local fixture executable for launch verification; it should open, remain alive briefly, and exit predictably. Add its actual absolute path through the interface. Confirm launch succeeds, minimizing follows the setting, exit updates tracked time, and optional return behavior is observed. Never launch a detected real user game merely to prove launching works.

Also test a nonexistent executable path and an unsupported target. Failure should display a useful error and preserve navigation. Verify .lnk and approved launcher-URI handoffs separately, with clear distinction between a shell handoff and a tracked process. Do not credit handoffs with reliable runtime tracking.

Restart the native application and verify saved entries, favorites, themes, settings, and collections against the local database. Add and remove fixture records only; frontend removal must not delete executable files. Test artwork selection with a local fixture image and restart offline to verify retained artwork. Scan local manifests read-only and report counts/warnings without launching discoveries.

Toggle windowed/fullscreen, minimize/restore, and clean exit. Test per-user startup enable/disable reversibly, preserving the original state. Test selection and fallback behavior for available monitors; moving between different physical DPI displays remains unverified without suitable hardware.

Build the release executable and Windows installer. Verify bundle paths and run the built application. Record whether installer installation/uninstallation was actually exercised; producing an installer is different from testing it. Identify unsigned artifacts and the WebView2 first-install requirement.

## Input and visual checks

Inspect Home, Library grid/row/list, Apps, Details, add/edit dialogs, settings categories, and all three presets at 1920×1080 and 2560×1440 where possible. Inspect a smaller window and a non-16:9 ratio. Look for clipped focus rings, unreadable hero text, cropped titles, hidden actions, horizontal overflow, cramped dialogs, and inconsistent margins. Capture final screenshots after defects are corrected.

Keyboard checks: Tab/Shift+Tab, directional movement, Enter selection, Escape/back, F11/Alt+Enter, text editing, sliders, selects, dialog focus trap, and focus restoration. Controller checks require physical supported hardware or an explicitly identified simulated input path; simulation alone does not verify an Xbox-compatible device. Check D-pad and stick repeat, A/B, shoulders, disconnect/reconnect, settings controls, and returning from a launched game.

Measure idle CPU, memory, startup, and minimized/inactive behavior with the actual release process. Record sample interval and environment; a short idle observation does not establish performance for thousands of library items. Avoid claiming a resource target without measurements.
