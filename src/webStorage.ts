import type { AppState, Entry } from "./types";
import { defaultState, validateTheme } from "./defaults";
import { builtinConsoles } from "./builtin";

export const WEB_LIBRARY_KEY = "playframe-chrome-library-v1";
const DATABASE = "playframe-chrome-files-v1";
const cores = new Set<string>(
  builtinConsoles.map((c) => c.id).filter((c) => c !== "auto"),
);
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every((v) => typeof v === "string" && v.length <= 200);
const localImage = (value: unknown) =>
  value === undefined ||
  value === "" ||
  (typeof value === "string" &&
    value.length <= 650000 &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value));
export function checkedWebUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Use a complete HTTPS game or website address.");
  return url.href;
}
export function validateWebLibrary(value: unknown): AppState {
  const state = value as AppState;
  if (
    !state ||
    state.version !== 1 ||
    !Array.isArray(state.entries) ||
    state.entries.length > 1000 ||
    !Array.isArray(state.themes) ||
    !state.themes.length ||
    state.themes.length > 10 ||
    !state.settings ||
    !strings(state.collections)
  )
    throw new Error("This library backup is invalid.");
  const ids = new Set<string>();
  for (const e of state.entries) {
    if (
      !e ||
      typeof e.id !== "string" ||
      !/^[a-z0-9-]{1,100}$/i.test(e.id) ||
      ids.has(e.id) ||
      typeof e.name !== "string" ||
      !e.name.trim() ||
      e.name.length > 200 ||
      !["game", "app"].includes(e.kind) ||
      !Array.isArray(e.args) ||
      !Array.isArray(e.categories) ||
      !Array.isArray(e.collections) ||
      !["manual", "steam", "epic", "gog", "shortcut"].includes(e.source) ||
      typeof e.description !== "string" ||
      e.description.length > 1200 ||
      (e.genres !== undefined && !strings(e.genres)) ||
      !strings(e.args) ||
      !strings(e.categories) ||
      !strings(e.collections) ||
      ![e.addedAt, e.lastPlayed ?? 0, e.lastOpened ?? 0].every(
        (v) => Number.isFinite(v) && v >= 0,
      ) ||
      ![e.cover, e.hero, e.icon].every(localImage) ||
      typeof e.favorite !== "boolean" ||
      [...e.categories, ...e.collections].some(
        (v) => typeof v !== "string" || v.length > 200,
      ) ||
      !Number.isFinite(e.playtime) ||
      e.playtime < 0 ||
      (e.cover &&
        (!/^data:image\/(png|jpeg|webp);base64,/.test(e.cover) ||
          e.cover.length > 650000))
    )
      throw new Error("A library entry is invalid.");
    ids.add(e.id);
    if (
      e.webBiosId &&
      (typeof e.webBiosId !== "string" ||
        !/^[a-z0-9-]{1,100}$/i.test(e.webBiosId))
    )
      throw new Error("A BIOS reference is invalid.");
    if (e.webRomId) {
      if (
        !/^[a-z0-9-]{1,100}$/i.test(e.webRomId) ||
        !cores.has(e.builtinCore || "")
      )
        throw new Error("A ROM library entry is invalid.");
    } else checkedWebUrl(e.target);
  }
  for (const key of Object.keys(
    defaultState.settings,
  ) as (keyof AppState["settings"])[]) {
    const value = state.settings[key];
    if (
      value !== undefined &&
      (typeof value !== typeof defaultState.settings[key] ||
        (typeof value === "number" && !Number.isFinite(value)))
    )
      throw new Error("Library settings are invalid.");
  }
  const themes = state.themes.map(validateTheme);
  if (themes.some((t) => !localImage(t.backgroundImage)))
    throw new Error("Backgrounds must be embedded images from this app.");
  return {
    ...structuredClone(defaultState),
    ...state,
    settings: { ...defaultState.settings, ...state.settings },
    themes,
  };
}
export function readWebLibrary(): AppState {
  const raw = localStorage.getItem(WEB_LIBRARY_KEY);
  return raw
    ? validateWebLibrary(JSON.parse(raw))
    : structuredClone(defaultState);
}
export function writeWebLibrary(state: AppState): void {
  const clean = validateWebLibrary(state);
  try {
    localStorage.setItem(WEB_LIBRARY_KEY, JSON.stringify(clean));
  } catch {
    throw new Error(
      "Chrome could not save the library. Export a backup and reduce large artwork or free device storage.",
    );
  }
}
let database: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  return (database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("files");
      request.result.createObjectStore("saves");
    };
    request.onsuccess = () => resolve(request.result);
    request.onblocked = () => {
      database = undefined;
      reject(new Error("Close other Playframe tabs, then try again."));
    };
    request.onerror = () => {
      database = undefined;
      reject(
        new Error(
          "Local game storage is unavailable. Use a regular Chrome profile with storage enabled.",
        ),
      );
    };
  }));
}
async function read(store: string, key: string): Promise<Blob | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function mutate(store: string, key: string, value?: Blob): Promise<void> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, "readwrite");
    const object = tx.objectStore(store);
    if (value) object.put(value, key);
    else object.delete(key);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () =>
      reject(
        new Error(
          "Chrome could not store the game or save. Free some device storage, then try again.",
        ),
      );
  });
}
export async function storeWebFile(
  file: File,
  kind: "rom" | "bios",
): Promise<string> {
  const limit = kind === "bios" ? 4 * 1024 * 1024 : 512 * 1024 * 1024;
  if (!file.size || file.size > limit)
    throw new Error(
      kind === "bios"
        ? "BIOS files must be under 4 MB."
        : "ROM files must be between 1 byte and 512 MB.",
    );
  const estimate = await navigator.storage?.estimate?.();
  if (
    estimate?.quota &&
    estimate.usage &&
    estimate.quota - estimate.usage < file.size + 8 * 1024 * 1024
  )
    throw new Error(
      "There is not enough browser storage for this ROM. Free space in Chrome, then try again.",
    );
  const id = crypto.randomUUID();
  await mutate("files", id, file);
  return id;
}
export async function removeWebEntryFiles(entry: Entry): Promise<void> {
  for (const id of [entry.webRomId, entry.webBiosId])
    if (id) await mutate("files", id);
  await mutate("saves", entry.id + ":manual");
  await mutate("saves", entry.id + ":auto");
}
export async function putWebSave(
  id: string,
  bytes: Uint8Array,
  slot = "manual",
): Promise<void> {
  if (bytes.byteLength > 128 * 1024 * 1024)
    throw new Error("This save is too large for the browser player.");
  await mutate(
    "saves",
    id + ":" + slot,
    new Blob([new Uint8Array(bytes).buffer]),
  );
}
export async function getWebSave(
  id: string,
  slot = "manual",
): Promise<Uint8Array> {
  const blob = await read("saves", id + ":" + slot);
  if (!blob) throw new Error("No saved state exists in this Chrome profile.");
  return new Uint8Array(await blob.arrayBuffer());
}
export async function webPlayerConfig(id: string) {
  const entry = readWebLibrary().entries.find((e) => e.id === id);
  if (!entry?.webRomId || !cores.has(entry.builtinCore || ""))
    throw new Error("This imported game is unavailable.");
  const rom = await read("files", entry.webRomId);
  if (!rom)
    throw new Error(
      "The ROM is not stored in this Chrome profile. Import the original ROM again; library backups do not include game files.",
    );
  const bios = entry.webBiosId
    ? await read("files", entry.webBiosId)
    : undefined;
  if (entry.webBiosId && !bios)
    throw new Error("The selected BIOS is missing. Import it again.");
  return {
    id,
    name: entry.name,
    core: entry.builtinCore!,
    romPath: entry.name,
    romUrl: URL.createObjectURL(rom),
    biosPath: bios ? URL.createObjectURL(bios) : undefined,
    hasSave: !!(await read("saves", id + ":manual")),
    hasAuto: !!(await read("saves", id + ":auto")),
  };
}
export function startWebSession(id: string) {
  const state = readWebLibrary(),
    entry = state.entries.find((e) => e.id === id);
  if (!entry) throw new Error("Game was removed from the library.");
  entry.lastPlayed = Date.now();
  writeWebLibrary(state);
  return { id, baseline: entry.playtime, started: Date.now() };
}
export function checkpointWebSession(
  session: ReturnType<typeof startWebSession>,
) {
  const state = readWebLibrary(),
    entry = state.entries.find((e) => e.id === session.id);
  if (entry) {
    entry.playtime = Math.max(
      entry.playtime,
      session.baseline + Math.floor((Date.now() - session.started) / 1000),
    );
    writeWebLibrary(state);
  }
}
export function downloadWebFile(name: string, data: Blob) {
  const url = URL.createObjectURL(data),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
