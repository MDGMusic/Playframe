# Global quick access

Press **Ctrl+Shift+Space** while Playframe is running. The installed app starts hidden with Windows. Closing the dashboard hides it to the tray and keeps the shortcut active; Only the tray command Quit quick access and app exits completely. Change the shortcut with the dock's Settings button.

The bottom dock starts with the game/desktop visible behind it. Each button opens one focused panel:

- **Library:** search, filter, and launch real library games and apps.
- **Performance:** manually refresh CPU/system memory and frontend host memory. WebView memory is additional. No continuous metrics polling and no invented FPS reading.
- **Sound:** actual default Windows output volume/mute, a custom slider, and a link to output device settings. Refresh after changing the device or volume elsewhere.
- **Screenshots:** user-triggered display capture, local gallery with full preview, and Open folder. The overlay hides during capture; images stay locally under app data/screenshots. Protected/exclusive game surfaces may be black.
- **Saved:** launch favorites and store/delete local text notes under app data/saved. Browser preview notes use separate storage.
- **Settings:** change the global shortcut.
- **Dashboard:** open the full app.

Escape closes a panel first, then dismisses the overlay and attempts to restore the previous foreground window. Reopening starts at the dock. Hidden tool panels are unmounted, the hidden overlay stops its clock, and gamepad polling already stops without focus.

## Low impact mode

Enable in Performance. It is persisted and reversible. It lowers only the frontend host's scheduling priority, disables frontend motion, and removes inactive dashboard content from rendering. Settings and editing dialogs stay mounted to preserve drafts. React library/settings state stays in memory. Hidden dashboard content is also suspended by default, independently of low-impact mode. Directly launched executables explicitly use normal priority; shell handoffs temporarily use normal host priority to avoid passing the lowered priority to new launcher processes. Existing games and unrelated processes are unchanged.

This reduces the frontend's background work. It does not guarantee zero overhead or higher game FPS. No measured game performance increase is claimed. The optional Windows Game Mode button opens Windows settings; the app does not silently change them.

## Windows behavior and verification

Tauri's global-shortcut plugin registers an OS hotkey. A hidden transparent topmost WebView is shown on demand on the cursor's display. No game injection, process termination, or administrator rights are used. Windows controls foreground activation; restoration is best effort. Exclusive fullscreen and protected/elevated contexts can block ordinary overlays, so borderless mode may be necessary.

The native library validates launches and remains authoritative for IDs and targets. No desktop control was used to verify this revision. Offscreen Chromium tests use browser preview data or mocked native responses. Build/native tests compile the Windows APIs; actual hotkey/game coexistence, audio changes, priority changes and desktop capture remain unexercised on the user's desktop.
