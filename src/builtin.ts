import type { Entry } from "./types";
export const builtinConsoles = [
  { id: "auto", label: "Auto-detect", short: "AUTO", extensions: "" },
  { id: "fceumm", label: "NES / Famicom", short: "NES", extensions: ".nes" },
  {
    id: "snes9x",
    label: "Super Nintendo",
    short: "SNES",
    extensions: ".sfc · .smc",
  },
  {
    id: "gambatte",
    label: "Game Boy / Color",
    short: "GB",
    extensions: ".gb · .gbc",
  },
  { id: "mgba", label: "Game Boy Advance", short: "GBA", extensions: ".gba" },
  {
    id: "picodrive",
    label: "Genesis / 32X / Master System",
    short: "MD",
    extensions: ".md · .gen · .sms",
  },
  {
    id: "mupen64plus_next",
    label: "Nintendo 64",
    short: "N64",
    extensions: ".z64 · .n64 · .v64",
  },
  {
    id: "desmume2015",
    label: "Nintendo DS",
    short: "DS",
    extensions: ".nds · touch input",
  },
  {
    id: "pcsx_rearmed",
    label: "PlayStation",
    short: "PS1",
    extensions: ".pbp · .bin · .img",
  },
  { id: "stella2014", label: "Atari 2600", short: "2600", extensions: ".a26" },
] as const;
const extensions: Record<string, string[]> = {
  fceumm: ["nes", "unf", "unif"],
  snes9x: ["sfc", "smc"],
  gambatte: ["gb", "gbc"],
  mgba: ["gba"],
  picodrive: ["md", "gen", "smd", "bin", "sms", "32x"],
  mupen64plus_next: ["n64", "v64", "z64"],
  desmume2015: ["nds"],
  pcsx_rearmed: ["pbp", "bin", "img"],
  stella2014: ["a26", "bin"],
};
export function builtinCore(path: string, choice = "auto"): string | undefined {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  if (choice !== "auto")
    return extensions[choice]?.includes(ext) ||
      (ext === "zip" && !!extensions[choice])
      ? choice
      : undefined;
  if (ext === "bin") return;
  return Object.keys(extensions).find((key) => extensions[key].includes(ext));
}
export function builtinEntries(
  paths: string[],
  choice = "auto",
  bios = "",
): Entry[] {
  if (!paths.length) throw new Error("Choose at least one ROM file.");
  return [...new Set(paths)].map((path) => {
    const core = builtinCore(path, choice);
    if (!core)
      throw new Error(
        `${path.split(/[\\/]/).pop()}: choose its console, or use an external emulator for unsupported systems.`,
      );
    return {
      id: crypto.randomUUID(),
      name: path
        .split(/[\\/]/)
        .pop()!
        .replace(/\.[^.]+$/, ""),
      kind: "game",
      source: "manual",
      target: path,
      args: [],
      romPath: path,
      romLaunchMode: "builtin",
      builtinCore: core,
      ...(core === "pcsx_rearmed" && bios ? { biosPath: bios } : {}),
      description: `Built-in ${builtinConsoles.find((c) => c.id === core)?.label} emulation`,
      categories: [
        "Emulation",
        builtinConsoles.find((c) => c.id === core)!.short,
      ],
      collections: ["Emulation"],
      favorite: false,
      addedAt: Date.now(),
      playtime: 0,
    };
  });
}
