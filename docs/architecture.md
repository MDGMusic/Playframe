# Architecture

The final default Home is implemented in `src/ConsoleHome.tsx`, with `src/gaming.css` providing the shared gaming visual language and custom control styling. All cards, app launch tiles, navigation and sliders remain live components; no mockup is used as an interface background. Real game/app metadata and artwork remain separate from the optional demo gallery.

## Process model

The packaged application runs as a standard per-user Windows desktop window, rendered by the system WebView2 runtime. Vite is a development/build dependency only; there is no Node server in the installed application. React renders actual interactive controls, CSS tokens style them, and Motion provides short transitions. Static original artwork is bundled and available offline.

`src/types.ts` defines versioned library, theme and settings data. `src/defaults.ts` contains first-run defaults, optional fictional demonstration records and the frontend theme validator. `src/bridge.ts` wraps narrow native commands and serializes immutable save snapshots. Browser preview stores separately in localStorage and rejects desktop-only operations explicitly.

The Rust layer owns discovery, native dialogs, executable launch validation, process lifecycle, SQLite, local artwork caching, monitor/window state and optional current-user autostart. No general shell or arbitrary command execution API is exposed to the webview. See `native-contract.md` for command parameters.

## Persistence

SQLite stores local state with version validation. Native session statistics survive frontend settings saves. Real library records are separate from optional in-memory demo entries. Saving does not write demo games. Game removal only changes frontend records. Artwork selected through the OS dialog is copied to the application's cache instead of depending on its original location.

## Discovery

Steam is found through supported Windows install locations/registry, libraryfolders.vdf and appmanifest files; launch targets use the manifest's application ID. Epic installations use local `.item` manifests. GOG uses installed-game registry keys where present. Start Menu shortcuts are offered for review, never imported wholesale without selection. Manual target selection is the fallback. Availability varies by launcher installation, registry view and manifest version; empty scans are a valid outcome.

## Launch lifecycle

The native bridge resolves a saved record by ID, validates its target, and supplies argument arrays directly to a process API. Direct `.exe` processes are tracked with a blocking wait on a dedicated native worker, avoiding polling. Child-process handoffs cannot establish the full game's lifetime, so measured time is only that of the direct process. Launcher URIs and shortcuts use Windows shell activation and do not claim accurate exit tracking. Launch failures return errors to the interface. Window restore is best effort because Windows controls foreground activation.

## Input

Keyboard navigation and controller input share spatial focus selection. Modal scope traps focus. Standard mapping gamepads use D-pad / left stick, A, B and shoulders; A/B swapping and deadzone are configurable. Polling is suspended while the application is hidden or unfocused. Pointer and keyboard remain available after controller disconnect. Text fields retain ordinary keyboard editing, while controller settings support discrete controls and ranges.

## Security and boundaries

No game injection, anti-cheat interaction, Explorer replacement, security changes or privileged operations are included. Capability permissions and CSP are defined in `src-tauri`. No online metadata/API credentials are required. Import size and schema validation protect theme loading. Cached art is served through Tauri's local asset protocol. The build is unsigned: commercial distribution should use a publisher certificate and independent installer/security review.

## Performance strategy

Bundled art is compressed, nonhero images load lazily, animations use transform/opacity, reduced-motion is respected, and hidden views stop input polling/animations. The current library renders normal grids and rails rather than a virtualized thousand-item catalog; very large collections are a documented scaling limit. Measurements in `test-results.md` describe the environment and are not hardware-wide performance guarantees.
