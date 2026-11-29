# Playframe 0.6.0 improvements

## Sessions and dashboard return

Native sessions identify processes by PID **and creation time**, follow direct-executable
children and launcher handoffs, and use Steam/Epic installation folders from local
manifests. A visible game window is preferred as the HUD/mapping target; launcher,
crash-reporting and setup helpers are excluded. Multiple active games are independent.
Duplicate launches through Playframe are serialized. Manage > Advanced launch settings
has an optional exact tracking executable for unknown shortcuts or launchers.

Play history starts only after a process is confirmed. A launch with no matching
process times out after 90 seconds with a visible Unconfirmed status and no invented
playtime. Three empty samples allow a short child-process handoff before ending a
session. Two-second process sampling means very short sessions and exit times have
approximately two-second resolution. Protected/inaccessible processes can remain
unconfirmed; this is not a guarantee of tracking every anti-cheat game.

Absolute SQLite checkpoints every 15 seconds are idempotent. Normal Quit flushes the
latest sampled total; abrupt termination can lose the interval since the last checkpoint.
Game closure returns to Home when enabled and when no other tracked game is active.
Closing the dashboard continues to leave the resident tray/shortcut service running.

## HUD and reading setup

Quick Access > Performance suggests the tracked game, including after a handoff.
Users can still choose a process manually. Pinning starts the independent, click-through
HUD. A per-game checkbox explicitly opts into automatically pinning it on later launches;
the corner, detail level, opacity and sampling interval persist locally. Automatic pinning
is off by default. Settings use the library ID, falling back to the full executable path
for games opened outside Playframe. No automatic input mapping is enabled.

The setup guide explains frame capture, borderless/windowed mode, missing permissions,
and optional LibreHardwareMonitor WMI temperatures. Unavailable readings stay blank.
The existing hide shortcut, tray recovery, renderer heartbeat watchdog, stale-FPS detection
and no-injection window architecture remain. Exclusive fullscreen can cover the HUD.

## Library, readability and ROMs

Empty genre buttons and the duplicate Category filter are removed. The header uses less
space. Actual play history is separated from newly imported games; an empty history uses
an honestly labeled Your games home rail. Fill missing genres optionally queries Steam's
store endpoint when clicked, preserves manual choices, and leaves unavailable genres
unclassified. It handles up to 30 unclassified Steam entries per request with bounded parallel requests and a seven-day local metadata cache. Only the
necessary app IDs are sent to Steam; there is no automatic metadata lookup at startup.
Steam's genre taxonomy does not provide every FPS/platformer classification, which remains
editable in Manage. Existing game artwork and local theme customization are retained.

ROM import defaults to automatic console detection with the console override collapsed.
The native inspector reads bounded headers/ZIP directories without extracting arbitrary
archive member paths. Single-ROM archives and unambiguous formats identify their engine;
ambiguous binary, multi-ROM and unsupported images require a console choice or external
player. PlayStation BIOS recommendations are shown; BIOS/ROM files are never supplied.
Compatibility varies by game. Existing engine limits and safe extraction checks remain.

Shared controls and the entry editor now live in ui.tsx and EntryEditor.tsx. Session,
recovery, metadata, update, ROM inspection and HUD preference code use separate modules.
The dashboard, overlay, player and HUD load as separate route modules; small HUD windows no longer load the entire dashboard interface. The blue angular design, cut corners and custom sliders remain, with more readable labels.

## Recovery, updates and measurements

Settings > Recovery & updates retains up to 12 validated library snapshots: startup,
pre-save every 15 minutes, on demand, and before a restore when the current library is
readable. Snapshots include library/theme/settings and merged playtime. They do **not**
copy ROMs, artwork, emulator save files or the separate per-game HUD preference file.
Restoring drains queued saves and suppresses pending autosaves before reloading. Native
playtime remains monotonic. Corrupt-state startup exposes recovery without resetting data.
Renderer/panic/session/backup errors are logged locally with bounded rotation; diagnostics export
uses a file picker and never uploads logs. Local paths may appear in exported logs.

A ten-second frontend measurement reports CPU averaged over logical processors plus
private memory, working sets and readable host/WebView descendants. It includes its own
sampler, is not a game-FPS benchmark, and reports its scope explicitly. It runs only when
requested. Hidden native smoke testing can also exercise this sampler with isolated data.

Manual update checks accept a chosen public GitHub owner/repository. Installer downloads
re-fetch trusted HTTPS release metadata, restrict asset names and size, and verify GitHub's
SHA-256 digest before exposing an .exe. The installer is never automatically executed.
A digest validates bytes, not publisher identity. No repository was published or selected
on the user's behalf. Publish the app and emulator corresponding sources together.

The current local build is unsigned. scripts/package-signed.ps1 is ready for a real
Windows code-signing certificate already in CurrentUser/My and the issuer's timestamp
service; it verifies both final signatures. It does not acquire a certificate, invent a
publisher identity, or promise immediate SmartScreen reputation. Do not commit keys.

## Validation and practical limits

Run npm test, npm run test:native, npm run test:ui -- --workers=1 and
npm run test:native-ui. Browser tests are headless. The native smoke app has no visible
windows, tray registration, hotkeys or access to the installed library. The authored
public-domain NES fixture tests execution, input and state restoration; all 18 engine
variants are compiled offline. The isolated native fixture launches a hidden parent/child handoff, confirms a change of tracked PID, verifies exit and saved playtime, and asserts that the main window stays hidden. Session tests also cover child handoffs, PID reuse, folder
boundaries and idempotent checkpoints. UI tests cover opt-in mapping/HUD behavior,
backup restore, truthful history, library filters and viewport sizes.

Real commercial-game launcher behavior, exclusive-fullscreen behavior, ETW permissions,
hardware temperature sensors, physical controllers and game-specific ROM compatibility
still need a manual hardware/game matrix. This pass does not launch commercial games,
control the desktop, install drivers, inject input into desktop apps or guarantee FPS gains.
