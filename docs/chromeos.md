# Playframe for ChromeOS

The public address opens a separate product and installation website. The installed app starts at `/?app` and renders the same `App.tsx` dashboard, library, game details, appearance and layout settings as Windows. Existing installations that start at `/` also open the dashboard automatically in standalone mode. The manifest identity, browser storage keys and IndexedDB database remain unchanged, preserving existing libraries, artwork, ROMs and saves. Windows-only settings are omitted on ChromeOS; Ctrl+Shift+Space opens quick access while the dashboard has focus.

Open https://playframe-chrome.mdg-music-gr-7490.chatgpt.site in current Chrome. Use the address-bar Install app button, or Chrome menu → Cast, save, and share → Install page as app. Playframe then opens in its own window from the Chromebook launcher. No Linux environment, Windows compatibility layer or separate emulator installation is required. Managed school/work devices may restrict app installation or storage.

The Windows x64 installer remains available from the [Windows release](https://github.com/MDGMusic/Playframe/releases/tag/v0.6.0). Send Windows friends that installer and Chromebook friends the Chrome app link. Everyone starts with their own empty library; your installed games and private data are not shared.

## Included

- Sharp blue dashboard, game covers, favorite and genre shelves, search, websites/tools and custom background images.
- HTTPS web games open in separate Chrome tabs. Playframe records when a link was opened, without claiming external-game playtime.
- Import local ROMs into browser storage. Built-in engines cover NES/Famicom, SNES, Game Boy/Color, GBA, Genesis/Master System/32X, Nintendo 64, Nintendo DS, PlayStation and Atari 2600. Compatibility and speed depend on the game and Chromebook; no claim of universal game compatibility. PS1 BIOS can be imported separately. Extract ZIPs first; multi-file disc sets are not supported by this importer.
- Keyboard, touch controls and standard browser gamepads in the player; fullscreen, pause/restart, manual saves, autosave on normal exit, save-state export/import, and confirmed ROM session playtime.
- Offline dashboard after the service worker finishes installing. Each console engine is cached on its first online launch. Open a game for each console online before taking it offline. Web games have their own network requirements.

## Data and limits

ROMs, BIOS files and states stay in IndexedDB in the current browser profile and are not uploaded. Library metadata and embedded artwork stay in localStorage. Export important save states from the player Controls menu. Export library metadata separately in Settings; that JSON does **not** contain ROMs, BIOS files or save states. Restoring on another device requires reimporting the originals. Clearing site data, using a temporary/private profile or storage eviction can remove local data. Settings offers a persistent-storage request; Chrome decides whether to grant it.

Use one active player tab at a time. Normal exit attempts an autosave; force-closing the browser or shutting down can lose changes since the last manual save. Uploaded artwork is resized locally. Import limits: 50 ROMs per batch, 512 MiB per ROM, 4 MiB per BIOS, 128 MiB per save state. The empty app does not contain games or BIOS files.

Chrome cannot scan installed Android/Windows games, launch desktop executables, provide global shortcuts while closed, read system CPU temperatures or draw a system overlay over other apps. Those native features remain Windows-only. This is a browser-based edition, not a native ChromeOS package.

## Build and host

```sh
npm ci
python scripts/vendor-builtin.py
npm run build:chrome
```

Publish the contents of `dist-chrome/` at an HTTPS origin. Serve `.wasm` as `application/wasm`, `.js` as JavaScript, and `manifest.webmanifest` as JSON/manifest JSON. The default base and service-worker scope are `/`. For a subdirectory deployment, pass a matching Vite `--base /your-path/` to the build command. The worker caches the versioned application shell and lazily caches console WASM engines. It never handles requests to other origins. Updating the app replaces old shell caches while preserving user storage and engine caches.

Engine source archives and licenses are available with the linked Windows release; the same pinned engines and patches are used in both editions. Reproduction needs Python, Node.js and a `tar` implementation capable of extracting the pinned EmulatorJS 7z archive. See `third_party/emulation-patches` and `scripts/vendor-builtin.py`.

```sh
npm test
npm run test:chrome
```

Chrome tests use the production build and a headless browser. They verify installation metadata, responsive layout, persistent favorites/genres, honest web-game accounting, actual NES execution, IndexedDB saves, offline reload and playback, and no external requests during ROM play. Physical Chromebook hardware and physical controller compatibility still need device testing.
