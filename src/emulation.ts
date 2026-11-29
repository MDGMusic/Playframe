import type { Entry } from "./types";
export function emulatorEntry(emulator: string): Entry {
  if (!emulator.toLowerCase().endsWith(".exe"))
    throw new Error("Select an emulator .exe.");
  return {
    id: crypto.randomUUID(),
    name: emulator
      .split(/[\\/]/)
      .pop()!
      .replace(/\.exe$/i, ""),
    kind: "app",
    source: "manual",
    target: emulator,
    args: [],
    description: "Emulator",
    categories: ["Emulation"],
    collections: ["Emulation"],
    favorite: false,
    addedAt: Date.now(),
    playtime: 0,
  };
}
export const emulationKey = (e: Entry) =>
  `${e.romPath ? "rom:" + e.romPath.toLowerCase() : "app"}|${e.target.toLowerCase()}`;
export function romEntries(
  paths: string[],
  emulator: string,
  core: string,
  extra: string,
  mode: "system" | "emulator" = "emulator",
): Entry[] {
  if (mode === "emulator" && !emulator.toLowerCase().endsWith(".exe"))
    throw new Error("Select an emulator .exe.");
  const args: unknown = mode === "system" ? [] : JSON.parse(extra || "[]");
  if (
    !Array.isArray(args) ||
    args.length > 100 ||
    args.some((a) => typeof a !== "string" || a.includes("\0"))
  )
    throw new Error("Extra arguments must be a JSON list of strings.");
  if (!paths.length) throw new Error("Choose at least one ROM file.");
  return [...new Set(paths)].map((rom) => ({
    id: crypto.randomUUID(),
    name: rom
      .split(/[\\/]/)
      .pop()!
      .replace(/\.[^.]+$/, ""),
    kind: "game",
    source: "manual",
    target: mode === "system" ? rom : emulator,
    args:
      mode === "system" ? [] : [...args, ...(core ? ["-L", core] : []), rom],
    romPath: rom,
    romLaunchMode: mode,
    ...(core && mode === "emulator" ? { corePath: core } : {}),
    description:
      mode === "system"
        ? "Open with the default Windows app"
        : `Emulator: ${emulator.split(/[\\/]/).pop()}`,
    categories: ["Emulation"],
    collections: ["Emulation"],
    favorite: false,
    addedAt: Date.now(),
    playtime: 0,
  }));
}

export function mergeEmulation(existing: Entry[], incoming: Entry[]): Entry[] {
  const result = [...existing];
  const index = new Map(result.map((entry, i) => [emulationKey(entry), i]));
  for (const entry of incoming) {
    const key = emulationKey(entry),
      i = index.get(key);
    if (i === undefined) {
      index.set(key, result.length);
      result.push(entry);
    } else {
      const old = result[i];
      result[i] = {
        ...old,
        ...entry,
        id: old.id,
        name: old.name,
        favorite: old.favorite,
        playtime: old.playtime,
        lastPlayed: old.lastPlayed,
        addedAt: old.addedAt,
        cover: old.cover ?? entry.cover,
        hero: old.hero ?? entry.hero,
        icon: old.icon ?? entry.icon,
        collections: [...new Set([...old.collections, ...entry.collections])],
        categories: [...new Set([...old.categories, ...entry.categories])],
      };
    }
  }
  return result;
}
