import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AppState,
  Theme,
  ScanResult,
  LaunchResult,
  MonitorInfo,
} from "./types";
import { defaultState, validateTheme } from "./defaults";
import { isChromeApp } from "./platform";
import { readWebLibrary, writeWebLibrary } from "./webStorage";

export const isDesktop =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const storageKey = "console-deck-preview-v1";
let restoring = false;
let saveQueue: Promise<void> = Promise.resolve();
function desktopOnly(): never {
  throw new Error(
    "This action requires the Windows desktop application. Run npm run desktop or open the installed app.",
  );
}
function checkedState(value: unknown): AppState | null {
  if (value === null) return null;
  const s = value as AppState;
  if (
    !s ||
    s.version !== 1 ||
    !Array.isArray(s.entries) ||
    !Array.isArray(s.themes) ||
    !s.themes.length ||
    !s.settings ||
    typeof s.settings !== "object" ||
    !Array.isArray(s.collections) ||
    s.collections.some((c) => typeof c !== "string")
  )
    throw new Error(
      "Stored library data is invalid. Your data has been preserved.",
    );
  const ids = new Set<string>();
  for (const e of s.entries) {
    if (
      !e ||
      typeof e.id !== "string" ||
      ids.has(e.id) ||
      typeof e.name !== "string" ||
      typeof e.target !== "string" ||
      !["game", "app"].includes(e.kind) ||
      !Array.isArray(e.args) ||
      e.args.some((a) => typeof a !== "string") ||
      (e.genres !== undefined &&
        (!Array.isArray(e.genres) ||
          e.genres.length > 10 ||
          e.genres.some((g) => typeof g !== "string"))) ||
      !Array.isArray(e.categories) ||
      e.categories.some((a) => typeof a !== "string") ||
      !Array.isArray(e.collections) ||
      e.collections.some((a) => typeof a !== "string") ||
      typeof e.playtime !== "number"
    )
      throw new Error(
        "Stored library entry is invalid. Your data has been preserved.",
      );
    ids.add(e.id);
  }
  const settings = { ...defaultState.settings, ...s.settings };
  for (const [key, value] of Object.entries(defaultState.settings)) {
    if (typeof settings[key as keyof typeof settings] !== typeof value)
      throw new Error(
        "Stored settings are invalid. Your data has been preserved.",
      );
  }
  if (!["dashboard", "minimized", "background"].includes(settings.startupMode))
    throw new Error("Invalid startup mode.");
  if (
    !["grid", "horizontal", "list"].includes(settings.libraryView) ||
    !Number.isFinite(settings.controllerDeadzone) ||
    settings.controllerDeadzone < 0.1 ||
    settings.controllerDeadzone > 0.95
  )
    throw new Error(
      "Stored settings are invalid. Your data has been preserved.",
    );
  return { ...s, settings, themes: s.themes.map(validateTheme) };
}
export function artUrl(path?: string): string {
  if (!path) return "";
  if (
    path.startsWith("/art/") ||
    path.startsWith("data:image/") ||
    path.startsWith("blob:")
  )
    return path;
  return isDesktop ? convertFileSrc(path) : "";
}
export const bridge = {
  async onPlayerError(
    callback: (message: string) => void,
  ): Promise<() => void> {
    if (!isDesktop) return () => {};
    return listen<string>("builtin-launch-error", (event) =>
      callback(event.payload),
    );
  },
  async onEntryLaunched(
    callback: (event: { id: string; lastPlayed: number }) => void,
  ): Promise<() => void> {
    if (!isDesktop) return () => {};
    return listen("entry-launched", (event) =>
      callback(event.payload as { id: string; lastPlayed: number }),
    );
  },
  async openQuickAccess(): Promise<void> {
    if (!isDesktop) return desktopOnly();
    return invoke("overlay_action", { action: "toggle" });
  },
  async loadState(): Promise<AppState | null> {
    if (isChromeApp) return readWebLibrary();
    if (isDesktop) return checkedState(await invoke("load_state"));
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    try {
      return checkedState(JSON.parse(raw));
    } catch {
      throw new Error(
        "Preview data is invalid. Clear this site’s local storage to reset it.",
      );
    }
  },
  async restoreBackup(name: string) {
    restoring = true;
    await saveQueue.catch(() => {});
    try {
      return await invoke("restore_library", { name });
    } catch (e) {
      restoring = false;
      throw e;
    }
  },
  async flushSaves() {
    await saveQueue.catch(() => {});
  },
  saveState(state: AppState): Promise<void> {
    if (restoring) return Promise.resolve();
    const snapshot = structuredClone({
      ...state,
      entries: state.entries.filter((e) => !e.demo),
    });
    const next = saveQueue
      .catch(() => {})
      .then(async () => {
        if (isDesktop) await invoke("save_state", { state: snapshot });
        else if (isChromeApp) writeWebLibrary(snapshot);
        else localStorage.setItem(storageKey, JSON.stringify(snapshot));
      });
    saveQueue = next;
    return next;
  },
  async scanLibrary(): Promise<ScanResult> {
    if (!isDesktop) return desktopOnly();
    return invoke("scan_library");
  },
  async chooseTarget(): Promise<string | null> {
    if (!isDesktop) return desktopOnly();
    return invoke("choose_target");
  },
  async chooseArtwork(): Promise<string | null> {
    if (isChromeApp)
      return new Promise((resolve, reject) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp";
        input.oncancel = () => resolve(null);
        input.onchange = async () => {
          try {
            const file = input.files?.[0];
            if (!file) {
              resolve(null);
              return;
            }
            const { imageData } = await import("./ChromeDialogs");
            resolve(await imageData(file));
          } catch (e) {
            reject(e);
          }
        };
        input.click();
      });
    if (!isDesktop) return desktopOnly();
    return invoke("choose_artwork");
  },
  async launchEntry(id: string): Promise<LaunchResult> {
    await saveQueue;
    if (!isDesktop) return desktopOnly();
    return invoke("launch_entry", { id });
  },
  async windowAction(
    action:
      | "fullscreen"
      | "windowed"
      | "minimize"
      | "background"
      | "restore"
      | "exit",
  ): Promise<void> {
    if (isDesktop) {
      await saveQueue;
      return invoke("window_action", { action });
    }
    if (action === "fullscreen") {
      await document.documentElement.requestFullscreen();
      return;
    }
    if (action === "windowed") {
      if (document.fullscreenElement) await document.exitFullscreen();
      return;
    }
    return desktopOnly();
  },
  async listMonitors(): Promise<MonitorInfo[]> {
    if (!isDesktop)
      return [
        {
          index: 0,
          name: "Browser preview",
          width: screen.width,
          height: screen.height,
        },
      ];
    return invoke("list_monitors");
  },
  async selectMonitor(index: number): Promise<void> {
    if (!isDesktop) return desktopOnly();
    return invoke("select_monitor", { index });
  },
  async setAutostart(enabled: boolean): Promise<void> {
    if (!isDesktop) return desktopOnly();
    return invoke("set_autostart", { enabled });
  },
  async importTheme(): Promise<Theme | null> {
    if (isDesktop) {
      const value = await invoke<unknown>("import_theme");
      return value ? validateTheme(value) : null;
    }
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json";
      input.oncancel = () => resolve(null);
      input.onchange = async () => {
        try {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          if (file.size > 950 * 1024)
            throw new Error("Theme files must be under 950 KB.");
          resolve(validateTheme(JSON.parse(await file.text())));
        } catch (error) {
          reject(error);
        }
      };
      input.click();
    });
  },
  async exportTheme(theme: Theme): Promise<string | null> {
    const valid = await portableTheme(theme);
    if (isDesktop) return invoke("export_theme", { theme: valid });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(valid, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${valid.name.replace(/[^a-z0-9-]/gi, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return a.download;
  },
  async onEntryExited(
    callback: (event: {
      id: string;
      playtime: number;
      lastPlayed: number;
      exitCode: number | null;
    }) => void,
  ): Promise<() => void> {
    if (!isDesktop) return () => {};
    return listen("entry-exited", (event) =>
      callback(event.payload as Parameters<typeof callback>[0]),
    );
  },
};

export async function portableTheme(theme: Theme): Promise<Theme> {
  const copy = validateTheme(theme);
  if (!copy.backgroundImage || copy.backgroundImage.startsWith("data:image/"))
    return copy;
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () =>
      reject(
        new Error(
          "The background could not be included. Choose the image again before exporting.",
        ),
      );
    image.src = artUrl(copy.backgroundImage);
  });
  const scale = Math.min(
    1,
    1600 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare portable background.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.65, 0.45, 0.25]) {
    copy.backgroundImage = canvas.toDataURL("image/jpeg", quality);
    if (copy.backgroundImage.length <= 850000) return validateTheme(copy);
  }
  throw new Error(
    "The background is too detailed to share. Use a smaller image.",
  );
}
