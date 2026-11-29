# Playframe 0.5.0

The hosted layout gallery is retired. Every route returns HTTP 410, published layout
objects are removed from its R2 namespace, and the desktop Community tab and online
connections have been removed. The three downloadable starter themes and visual
template cards have been removed. Local user themes, background customization and
JSON import/export remain available. The hosting provider's version history is not
deletable through the available API; a retired-site response replaces the live site.

## Library

Grid browsing now uses Recently played, Racing, FPS, Action, RPG, Adventure, Strategy,
Simulation, Sports, Platformer, Puzzle and Uncategorized shelves. Empty shelves are
omitted. Genre buttons show counts and open the full filtered library. A game can
appear in several genres. List and horizontal views, search, sorting, favorites and
custom collections remain available.

Recently played uses actual lastPlayed history, never the date a game was imported.
Manage > Game genres allows multi-selection; explicit user selections take priority,
including an empty selection. Existing category tags are recognized. Unknown titles
remain Uncategorized. Exact-name defaults recognize the user's installed
[ROBOBEAT](https://store.steampowered.com/app/1456760/ROBOBEAT/) as FPS/Action and
[9 Kings Demo](https://store.steampowered.com/app/3122250/9_Kings/) as Strategy, based
on their official store listings. No installed library information is uploaded.

## Pinned game HUD

Quick Access > Performance > choose a running game > Pin over game opens a separate
304-pixel-wide HUD. Choose any of four corners, compact/detailed mode, background
opacity and a 1/2/5-second refresh interval. It uses the selected game's display when
available, accounts for monitor DPI and negative monitor coordinates, and stays above
borderless/windowed games after Quick Access closes. Its native window is transparent,
click-through, non-activating, borderless, always on top and absent from the taskbar.
No game receives an injected overlay. Exclusive fullscreen games may cover it.

Pinning explicitly starts a live PresentMon session until the HUD is hidden, the
selected process exits, or Playframe quits. This live mode is separate from the
standalone 60-second capture. Hide it in Quick Access, with Ctrl+Shift+F10, or with
Hide performance HUD in the tray menu. The hide chord is reserved and a registration
conflict is reported. A 20-second renderer heartbeat watchdog hides a failed HUD.
It starts hidden until the renderer responds. Native worker and hide operations are
serialized so a final metric event cannot show the window again after hiding.

Sampling is shared between the panel and HUD where possible. No HUD worker or FPS
capture starts at app startup. It does not steal focus or consume clicks. Sensor
availability and ETW permissions still apply; missing readings stay blank. Older FPS
is blanked in the HUD with No new frames rather than being labeled live. The detailed
mode adds 1% low, P99, game CPU, power and a compact frame-time graph.

## Performance

Press Ctrl+Shift+Space and choose Performance. Select the real game process from its
visible-window list; the previous foreground window is suggested. Refresh rescans
processes. Steam and Epic launchers can spawn a separate executable, which must be
selected explicitly. Select System overview for whole-PC counters.

Windows counters provide system CPU and physical memory/commit, game CPU as a share
of all logical CPUs, working set/private memory and process read/write throughput.
I/O includes file, network and device transfers. Where the graphics driver exposes
them, GPU process counters show the busiest engine and dedicated/shared GPU memory
summed across reported adapters. WMI clock is the reported clock, not per-core boost.

Capture 60 seconds explicitly starts the bundled, signed PresentMon 2.3.0 ETW CLI.
Return to the game and reopen Quick Access to review. It continues when the panel
closes, ends after 60 seconds or process exit, and can be stopped manually. Quitting
Playframe stops its own uniquely named capture session. It never stops another
PresentMon session or injects code into a game. Some graphics APIs, permissions,
drivers, protected games and exclusive fullscreen windows may prevent measurements.
Use borderless mode if the shortcut overlay cannot appear above a game. If Windows denies trace access, PresentMon may require running Playframe with administrator privileges or an account with the relevant ETW permissions; Playframe never elevates automatically.

FPS is presented-frame throughput over the most recent two seconds of collected
frames, using the busiest active swap chain (latest chain when inactive). Each chain
keeps at most 600 frame intervals, up to eight chains. The graph shows the last 120.
1% low is 1000 divided by the average of the slowest 1% of retained intervals; P99 is
their 99th-percentile frame time. Both require 100 samples. These are presented frames,
which may differ from displayed frames. Older readings show their age, including when
a game pauses while the overlay is open; they are not presented as current FPS.

Temperatures, fan RPM and package power use an already running
[LibreHardwareMonitor WMI provider](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor).
CPU/GPU temperature shows the highest available sensor in the corresponding hardware
class. No ACPI thermal zone is mislabeled as CPU temperature. Sensor snapshots are
cached for five seconds. Hardware support and provider configuration vary; unavailable
readings show a dash. Playframe does not install or start a kernel sensor driver.

Panel sampling is sequential with a configurable 1/2/5-second delay after each sample,
so slow WMI calls never create overlapping polls. It stops on unmount and skips hidden
documents. CPU graphs retain at most 60 readings. Explicit FPS captures are bounded
independently. The panel sample duration is visible, and Pause readings stops panel polling; a pinned HUD continues until hidden. Low
impact mode reduces Playframe's own scheduling/rendering work; no game FPS improvement
is guaranteed. Opening telemetry has a measurable cost, especially while WMI providers
initialize for the first time.

Windows API references: [GetSystemTimes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getsystemtimes),
[GetProcessTimes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocesstimes),
[GetProcessMemoryInfo](https://learn.microsoft.com/en-us/windows/win32/api/psapi/nf-psapi-getprocessmemoryinfo),
[GetProcessIoCounters](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getprocessiocounters),
[PresentMon](https://github.com/GameTechDev/PresentMon/tree/v2.3.0).

Hardware FPS and temperature compatibility still require testing in a real game with
the relevant driver/provider. Browser screenshots use labeled fixture data. Automated
native tests read real local Windows memory, CPU and current-process counters, without
launching games, injecting controller input or starting an ETW capture.
