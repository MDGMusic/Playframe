export type EntryKind = "game" | "app";
export type LayoutPreset = "big-picture" | "retro-console" | "compact";
export type LibraryView = "grid" | "horizontal" | "list";
export type ControllerSupport = "unknown" | "native" | "keyboard";
export interface InputProfile {
  enabled: boolean;
  offlineConfirmed: boolean;
  leftStick: boolean;
  rightStick: boolean;
  deadzone: number;
  mouseSpeed: number;
  bindings: Record<string, string>;
}
export interface Entry {
  id: string;
  name: string;
  kind: EntryKind;
  source: "manual" | "steam" | "epic" | "gog" | "shortcut";
  controllerSupport?: ControllerSupport;
  inputProfile?: InputProfile;
  target: string;
  args: string[];
  workingDir?: string;
  installDir?: string;
  trackingTarget?: string;
  romPath?: string;
  romLaunchMode?: "system" | "emulator" | "builtin";
  builtinCore?: string;
  biosPath?: string;
  webRomId?: string;
  webBiosId?: string;
  corePath?: string;
  cover?: string;
  hero?: string;
  icon?: string;
  description: string;
  categories: string[];
  genres?: string[];
  collections: string[];
  favorite: boolean;
  addedAt: number;
  lastPlayed?: number;
  lastOpened?: number;
  playtime: number;
  demo?: boolean;
}
export interface Theme {
  version: 1;
  id: string;
  name: string;
  accent: string;
  primary: string;
  background: string;
  surface: string;
  text: string;
  font: string;
  fontSize: number;
  radius: number;
  opacity: number;
  blur: number;
  backgroundImage: string;
  backgroundDim: number;
  backgroundBlur: number;
  cardGap: number;
  animationSpeed: number;
  animations: boolean;
  focusEffects: boolean;
  hoverEffects: boolean;
  shadows: boolean;
  layout: LayoutPreset;
  navigation: "top" | "left";
  cardWidth: number;
  cardRatio: "landscape" | "portrait" | "square";
  columns: number;
  heroHeight: number;
  density: number;
  artworkFit: "cover" | "contain";
  sections: string[];
  hiddenSections: string[];
}
export interface Settings {
  appName: string;
  fullscreen: boolean;
  minimizeOnLaunch: boolean;
  restoreOnExit: boolean;
  startWithWindows: boolean;
  startupMode: "dashboard" | "minimized" | "background";
  startupFullscreen: boolean;
  reducedMotion: boolean;
  controllerEnabled: boolean;
  controllerDeadzone: number;
  controllerSwapAB: boolean;
  libraryView: LibraryView;
  showDemo: boolean;
  monitor: number;
  themeId: string;
}
export interface AppState {
  version: 1;
  entries: Entry[];
  settings: Settings;
  themes: Theme[];
  collections: string[];
}
export interface ScanResult {
  entries: Entry[];
  warnings: string[];
}
export interface LaunchResult {
  tracked: boolean;
  message: string;
}
export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
}
