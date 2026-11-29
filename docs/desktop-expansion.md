# Playframe 0.4 desktop features

## Startup

Settings > Startup provides optional Windows sign-in launch, dashboard/minimized/background presentation, fullscreen at startup, and return after a tracked game exits. Fresh installations default Windows startup to off; existing explicit preferences remain intact. The quoted per-user startup command uses `Playframe.exe --startup` and reads presentation settings from the existing database. Manual `--background` remains supported.

Automatic return follows directly launched executable lifetimes and the built-in player. Launcher URLs, shortcuts and launchers that hand off to other processes cannot provide reliable game-exit tracking. Use the actual game executable for precise return and playtime behavior. Turning return off leaves the dashboard hidden or minimized; tray access and Ctrl+Shift+Space remain available.

## Per-game controller profiles

Open a library game > Controller Settings. Choose Native controller, Keyboard & mouse, or Not specified. Compatibility is user-selected rather than guessed. Built-in emulation keeps its own controller handling.

Mapping starts disabled. For an offline keyboard/mouse game, select its actual executable, confirm offline use and explicitly enable the profile. Configure left-stick WASD, right-stick mouse, mouse speed, deadzone, triggers, D-pad, stick clicks, and face/shoulder/menu buttons. Profiles apply on the next launch and are never forced globally. XInput-compatible controllers are supported; Playframe installs no controller driver.

Back + Start stops mapping. Quick access > Performance and Settings > Controller also offer Stop controller mapping. Translation runs only while the exact tracked game process owns the foreground window. Focus loss, disconnect, game exit and normal app quit release held inputs. Normal shutdown waits for the mapping worker to finish releasing controls. Only one mapped session runs at a time, using the first connected controller until disconnect.

The implementation uses [Microsoft XInput](https://learn.microsoft.com/en-us/windows/win32/api/xinput/nf-xinput-xinputgetstate) and [SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput). Windows integrity restrictions and game protections may reject simulated input; failures stop mapping and emit a message. It does not suppress a game's native controller input or bypass anti-cheat. It is intended for offline games, not as a complete Steam Input replacement. Forced termination or Windows restrictions can prevent normal cleanup.

## Backgrounds and layouts

Chosen backgrounds now show behind the big-picture home screen. Adjust dimming, blur, card spacing, shape, width, corner radius, section selection, colors, density and navigation. Recent/Favorites/All tabs follow enabled home sections; quick-launch apps can be hidden. Old themes receive defaults for added controls.

Theme exports are portable JSON. Local background images are resized and compressed into embedded JPEG data; imports also accept PNG and WebP image data. Images are capped at 850,000 characters. Exported files contain theme settings, not game lists, controller profiles, startup preferences or local image paths. Existing local-path themes remain usable locally, but public publishing requires a portable export.

## Retired gallery and performance update

The public gallery, starter themes and template cards were removed in 0.5.0.
Local customization and file import/export remain. See [performance and library](performance-library.md)
for the new genre shelves, Quick Access counters, sensor setup and measurement limits.

## Verification and limits

88 unit tests and 26 native tests passed, with one deliberate child-process fixture ignored. All 22 browser scenarios passed across the main and focused verification runs. Two community server scenarios exercise isolated storage, publishing consent, quota, validation and owner-only removal. Live anonymous checks verify the deployed catalog and that caller-supplied identity headers cannot impersonate a publisher.

No physical controller, real keyboard-only commercial game, simulated input on the user's desktop, or actual Windows sign-in was exercised. Hardware and protected-game compatibility remain unverified. Startup command expansion was tested with a temporary NSIS fixture. Native WebView2 results are recorded in the release test report.
