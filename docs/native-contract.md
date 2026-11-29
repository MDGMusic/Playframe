# Desktop bridge contract

All JSON uses camelCase. `src/types.ts` is the shared contract. Timestamps are UNIX milliseconds; playtime is whole seconds. SQLite stores the state locally. The frontend serializes saves to avoid stale overlapping writes. Native launch updates are reconciled through `entry-exited` events and a reload when focus returns.

Tauri commands:
- `load_state() -> AppState | null` (first run null)
- `save_state({state: AppState}) -> void` (validate version, length limits, preserve native launch statistics)
- `scan_library() -> ScanResult` (read only, frontend merges by id/target; never auto-import shortcuts)
- `choose_target() -> string | null` (.exe/.lnk/.url picker)
- `choose_artwork() -> string | null` (native picker, validate image, copy to app data cache, return path)
- `launch_entry({id: string}) -> LaunchResult` (look up saved entry; allow only exe, lnk, url or supported launcher URI; never shell concatenate)
- `window_action({action: 'fullscreen'|'windowed'|'minimize'|'restore'|'exit'}) -> void`
- `list_monitors() -> MonitorInfo[]`
- `select_monitor({index: number}) -> void`
- `set_autostart({enabled: boolean}) -> void` (current user Run key, reversible)
- `import_theme() -> Theme | null` (JSON picker with size/version validation)
- `export_theme({theme: Theme}) -> string | null` (save dialog)
- event `entry-exited`: `{id, playtime, lastPlayed, exitCode}` (tracked direct process only; no false launcher tracking)

The frontend wraps these in `src/bridge.ts`. Browser development mode uses local storage and clearly identifies itself; launching is unavailable there. Native state contains no demo entries. Starter art is original and local. Native security policy scopes image assets to app data and CSP to bundled assets. Shell operations do not require elevation.
