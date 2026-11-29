import type { AppState, Entry, Theme } from "./types";

export const defaultTheme: Theme = {
  version: 1,
  id: "midnight",
  name: "Midnight / Original",
  accent: "#64e9ff",
  primary: "#478dff",
  background: "#0a0f1d",
  surface: "#1b2940",
  text: "#eff6ff",
  font: "Segoe UI",
  fontSize: 18,
  radius: 3,
  opacity: 1,
  blur: 12,
  backgroundImage: "",
  backgroundDim: 0.55,
  backgroundBlur: 0,
  cardGap: 24,
  animationSpeed: 1,
  animations: true,
  focusEffects: true,
  hoverEffects: true,
  shadows: true,
  layout: "big-picture",
  navigation: "top",
  cardWidth: 300,
  cardRatio: "portrait",
  columns: 5,
  heroHeight: 530,
  density: 1,
  artworkFit: "cover",
  sections: ["recent", "favorites", "all", "apps"],
  hiddenSections: ["all"],
};
export const defaultState: AppState = {
  version: 1,
  entries: [],
  settings: {
    appName: "Playframe",
    fullscreen: true,
    minimizeOnLaunch: true,
    restoreOnExit: true,
    startWithWindows: false,
    startupMode: "background",
    startupFullscreen: true,
    reducedMotion: false,
    controllerEnabled: true,
    controllerDeadzone: 0.3,
    controllerSwapAB: false,
    libraryView: "grid",
    showDemo: false,
    monitor: 0,
    themeId: "midnight",
  },
  themes: [defaultTheme],
  collections: [],
};
export const demoEntries: Entry[] = [
  [
    "Beyond the Quiet",
    "A solitary journey through a world waiting to be discovered.",
    "Exploration",
  ],
  [
    "Ember & Stone",
    "Find your way through the last light of a forgotten kingdom.",
    "Adventure",
  ],
  [
    "Night Circuit",
    "Chase the horizon through rain-soaked midnight streets.",
    "Racing",
  ],
  [
    "The Green Between",
    "Take the long way home. A quieter kind of adventure.",
    "Cozy",
  ],
].map(([name, description, category], i) => ({
  id: `demo-${i + 1}`,
  name,
  description,
  kind: "game",
  source: "manual",
  target: "",
  args: [],
  categories: [category],
  collections: ["Original worlds"],
  favorite: i === 0 || i === 3,
  addedAt: 0,
  playtime: 0,
  demo: true,
  cover: `/art/cover-${i + 1}.jpg`,
  hero: i === 0 ? "/art/hero.jpg" : `/art/cover-${i + 1}.jpg`,
}));

const enums = {
  layout: ["big-picture", "retro-console", "compact"],
  navigation: ["top", "left"],
  cardRatio: ["landscape", "portrait", "square"],
  artworkFit: ["cover", "contain"],
} as const;
export function validateTheme(value: unknown): Theme {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Theme must be a JSON object.");
  const t = value as Record<string, unknown>;
  if (t.version !== 1)
    throw new Error("Unsupported theme version. Expected version 1.");
  const merged = { ...defaultTheme, ...t } as Theme;
  for (const key of [
    "accent",
    "primary",
    "background",
    "surface",
    "text",
  ] as const)
    if (typeof merged[key] !== "string" || !/^#[0-9a-f]{6}$/i.test(merged[key]))
      throw new Error(`Invalid ${key}: use a six-digit hex color.`);
  const ranges: Record<string, [number, number]> = {
    backgroundDim: [0, 0.9],
    backgroundBlur: [0, 24],
    cardGap: [8, 48],
    fontSize: [12, 30],
    radius: [0, 32],
    opacity: [0.5, 1],
    blur: [0, 40],
    animationSpeed: [0.25, 3],
    cardWidth: [160, 480],
    columns: [2, 10],
    heroHeight: [280, 800],
    density: [0.65, 1.5],
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const v = merged[key as keyof Theme];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
      throw new Error(`${key} must be between ${min} and ${max}.`);
  }
  if (!Number.isInteger(merged.columns))
    throw new Error("Grid columns must be a whole number.");
  for (const [key, values] of Object.entries(enums))
    if (!(values as readonly unknown[]).includes(merged[key as keyof Theme]))
      throw new Error(`Invalid ${key}.`);
  for (const key of [
    "animations",
    "focusEffects",
    "hoverEffects",
    "shadows",
  ] as const)
    if (typeof merged[key] !== "boolean") throw new Error(`Invalid ${key}.`);
  if (
    typeof merged.backgroundImage !== "string" ||
    (merged.backgroundImage.startsWith("data:image/")
      ? merged.backgroundImage.length > 850000 ||
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
          merged.backgroundImage,
        )
      : merged.backgroundImage.length > 2048)
  )
    throw new Error(
      "Invalid background image. Use a local image or portable PNG, JPEG or WebP.",
    );
  for (const key of ["name", "id", "font"] as const)
    if (typeof merged[key] !== "string" || merged[key].length > 2048)
      throw new Error(`Invalid ${key}.`);
  for (const key of ["sections", "hiddenSections"] as const)
    if (
      !Array.isArray(merged[key]) ||
      merged[key].length > 32 ||
      merged[key].some((v) => typeof v !== "string" || v.length > 100)
    )
      throw new Error(`Invalid ${key}.`);
  if (!merged.sections.includes("apps"))
    merged.sections = [...merged.sections, "apps"];
  if (!merged.id.trim() || !merged.name.trim())
    throw new Error("Theme requires a name and ID.");
  return Object.fromEntries(
    Object.keys(defaultTheme).map((k) => [k, merged[k as keyof Theme]]),
  ) as unknown as Theme;
}
