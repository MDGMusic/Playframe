import { isChromeApp, publicPath } from "./platform";
import { ChromeRomImport } from "./ChromeDialogs";
import ChromeStoragePanel from "./ChromeStoragePanel";
import {
  checkedWebUrl,
  writeWebLibrary,
  removeWebEntryFiles,
} from "./webStorage";
import EntryEditor from "./EntryEditor";
import { Button, Toggle, Select, Range, Modal } from "./ui";
import Maintenance from "./Maintenance";
import SessionStatus from "./SessionStatus";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Download,
  FolderOpen,
  Gamepad2,
  Grid2X2,
  Heart,
  ImagePlus,
  LayoutGrid,
  List,
  LoaderCircle,
  Maximize,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Play,
  Plus,
  Power,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { bridge, isDesktop, artUrl } from "./bridge";
import { defaultState, defaultTheme, demoEntries } from "./defaults";
import { useConsoleNavigation } from "./navigation";
import type {
  AppState,
  Entry,
  EntryKind,
  MonitorInfo,
  Settings,
  Theme,
} from "./types";
import "./styles.css";
import ConsoleHome from "./ConsoleHome";
import RomImporter from "./RomImporter";
import { GENRES, gameGenres, librarySections } from "./library";
import { listen } from "@tauri-apps/api/event";
import ControllerProfile, { ControllerBadge } from "./ControllerProfile";
import "./desktop-features.css";
import { mergeEmulation } from "./emulation";
import { invoke } from "@tauri-apps/api/core";
import "./gaming.css";
import "./refinements.css";
import { useLowImpact } from "./useLowImpact";

type Page = "Home" | "Library" | "Apps" | "Settings";
type Editor = { entry: Entry; fresh: boolean } | null;
const uid = () => crypto.randomUUID();
const hours = (seconds: number) =>
  seconds < 60
    ? "Not played yet"
    : seconds < 3600
      ? `${Math.floor(seconds / 60)} min played`
      : `${(seconds / 3600).toFixed(1)} hours played`;
const date = (time?: number) =>
  time
    ? new Date(time).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not played yet";
const artFallback = (entry?: Entry) =>
  entry
    ? `/art/cover-${(Math.abs([...entry.id].reduce((a, c) => a + c.charCodeAt(0), 0)) % 4) + 1}.jpg`
    : "/art/hero.jpg";
const img = (path?: string, fallback = "/art/hero.jpg") =>
  path ? artUrl(path) : fallback;
const unavailableArt =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#192019"/><text x="400" y="250" fill="#819475" text-anchor="middle" font-family="Segoe UI,Arial" font-size="18" letter-spacing="4">ARTWORK UNAVAILABLE</text></svg>',
  );
const onArtworkError = (event: SyntheticEvent<HTMLImageElement>) => {
  const element = event.currentTarget;
  if (element.dataset.failed) return;
  element.dataset.failed = "true";
  element.src = unavailableArt;
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function App() {
  const [state, setState] = useState<AppState>(structuredClone(defaultState));
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const loaded = useRef(false);
  const [systemReduced, setSystemReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [page, setPage] = useState<Page>("Home");
  const [selected, setSelected] = useState<Entry | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [romImport, setRomImport] = useState(false);
  const [chromeDock, setChromeDock] = useState(false);
  const [controllerOpen, setControllerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState("Recently added");
  const [filter, setFilter] = useState("All");
  const [toast, setToast] = useState("");
  useEffect(() => {
    let disposed = false,
      off: (() => void) | undefined;
    void bridge.onPlayerError(setToast).then((fn) => {
      if (disposed) fn();
      else off = fn;
    });
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [launching, setLaunching] = useState("");
  const [scan, setScan] = useState<{
    entries: Entry[];
    warnings: string[];
  } | null>(null);
  const [scanSelection, setScanSelection] = useState<string[]>([]);
  const [exitOpen, setExitOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("Appearance");
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [saveStatus, setSaveStatus] = useState("Saved locally");
  const stateRef = useRef(state);
  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false,
      off: (() => void) | undefined;
    void listen<string>("mapping-stopped", (e) => setToast(e.payload)).then(
      (fn) => {
        if (disposed) fn();
        else off = fn;
      },
    );
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    let dispose: (() => void) | undefined;
    let canceled = false;
    void bridge
      .onEntryLaunched((event) =>
        setState((s) => ({
          ...s,
          entries: s.entries.map((e) =>
            e.id === event.id ? { ...e, lastPlayed: event.lastPlayed } : e,
          ),
        })),
      )
      .then((fn) => {
        if (canceled) fn();
        else dispose = fn;
      });
    return () => {
      canceled = true;
      dispose?.();
    };
  }, []);
  stateRef.current = state;
  const theme =
    state.themes.find((t) => t.id === state.settings.themeId) ||
    state.themes[0] ||
    defaultTheme;
  const lowImpact = useLowImpact();
  const effectiveReduced =
    state.settings.reducedMotion || systemReduced || lowImpact.enabled;
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = () => setSystemReduced(media.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);
  const notify = useCallback((message: string) => setToast(message), []);
  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        return await fn();
      } catch (e) {
        notify(errorText(e));
      }
    },
    [notify],
  );
  const updateSettings = (patch: Partial<Settings>) =>
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  const updateTheme = (patch: Partial<Theme>) =>
    setState((s) => ({
      ...s,
      themes: s.themes.map((t) => (t.id === theme.id ? { ...t, ...patch } : t)),
    }));
  const updateEntry = (entry: Entry) => {
    setState((s) => ({
      ...s,
      entries: s.entries.map((e) => (e.id === entry.id ? entry : e)),
    }));
    setSelected((s) => (s?.id === entry.id ? entry : s));
  };
  const back = useCallback(() => {
    if (controllerOpen) setControllerOpen(false);
    else if (romImport) setRomImport(false);
    else if (editor) setEditor(null);
    else if (scan) setScan(null);
    else if (exitOpen) setExitOpen(false);
    else if (selected) setSelected(null);
    else if (searchOpen) {
      setSearchOpen(false);
      setQuery("");
    } else if (page !== "Home") setPage("Home");
  }, [
    controllerOpen,
    romImport,
    editor,
    scan,
    exitOpen,
    selected,
    searchOpen,
    page,
  ]);
  // The shared navigation hook handles controller input and spatial keyboard focus.
  useConsoleNavigation(state.settings, back, (direction: number) => {
    const pages: Page[] = ["Home", "Library", "Apps", "Settings"];
    setPage(
      (p) =>
        pages[(pages.indexOf(p) + direction + pages.length) % pages.length],
    );
    setSelected(null);
  });
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let saved = await bridge.loadState();

        if (isDesktop && !saved) {
          try {
            const found = await bridge.scanLibrary();
            const next = saved || structuredClone(defaultState);
            const targets = new Set(
              next.entries.map((e) => e.target.toLowerCase()),
            );
            const names = new Set(
              next.entries
                .filter((e) => e.kind === "app")
                .map((e) => e.name.toLowerCase()),
            );
            const additions = found.entries.filter(
              (e) =>
                e.id !== "steam:228980" &&
                !targets.has(e.target.toLowerCase()) &&
                (e.kind === "game" ||
                  (/^(steam|epic games launcher|blender.*|discord|spotify|microsoft edge|roblox player|roblox studio|riot client)$/i.test(
                    e.name,
                  ) &&
                    !names.has(e.name.toLowerCase()))),
            );
            for (const entry of additions) {
              targets.add(entry.target.toLowerCase());
              names.add(entry.name.toLowerCase());
            }
            saved = {
              ...next,
              entries: [
                ...next.entries.filter((e) => e.id !== "steam:228980"),
                ...additions.filter(
                  (e, i, a) =>
                    a.findIndex(
                      (x) => x.name === e.name && x.kind === e.kind,
                    ) === i,
                ),
              ],
            };
          } catch {
            /* Manual add and the saved offline library remain available. */
          }
        }
        if (active) {
          if (isDesktop) {
            const enabled = await invoke<boolean>("get_autostart");
            saved = saved || structuredClone(defaultState);
            saved.settings.startWithWindows = enabled;
          }
          if (saved) setState(saved);
          loaded.current = true;
        }
      } catch (e) {
        if (active) setLoadError(errorText(e));
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [notify]);
  useEffect(() => {
    if (!ready || !loaded.current) return;
    setSaveStatus("Saving…");
    const timer = setTimeout(() => {
      bridge
        .saveState({ ...state, entries: state.entries.filter((e) => !e.demo) })
        .then(() => setSaveStatus("Saved locally"))
        .catch((e) => {
          setSaveStatus("Save failed");
          notify(errorText(e));
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [state, ready, notify]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!isDesktop) return;
    let done = false;
    let off: (() => void) | undefined;
    void listen<{ id: string; lastPlayed: number }>(
      "entry-launched",
      (event) => {
        setState((s) => ({
          ...s,
          entries: s.entries.map((e) =>
            e.id === event.payload.id
              ? { ...e, lastPlayed: event.payload.lastPlayed }
              : e,
          ),
        }));
      },
    ).then((fn) => {
      if (done) fn();
      else off = fn;
    });
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    bridge
      .listMonitors()
      .then(setMonitors)
      .catch(() => {});
    let dispose: (() => void) | undefined;
    Promise.resolve(
      bridge.onEntryExited(
        (event: {
          id: string;
          playtime: number;
          lastPlayed: number;
          exitCode: number | null;
        }) => {
          setState((s) => ({
            ...s,
            entries: s.entries.map((e) =>
              e.id === event.id
                ? {
                    ...e,
                    playtime: event.playtime,
                    lastPlayed: event.lastPlayed,
                  }
                : e,
            ),
          }));
          if (stateRef.current.settings.restoreOnExit) {
            setPage("Home");
            setSelected(null);
          }
          notify(
            event.exitCode == null
              ? "Session ended. Exit status is unavailable; session time was saved."
              : event.exitCode !== 0
                ? `Application exited with code ${event.exitCode}. Session time was saved.`
                : "Session complete. Welcome back.",
          );
        },
      ),
    ).then((fn) => {
      dispose = fn;
    });
    return () => dispose?.();
  }, [notify]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isChromeApp && e.ctrlKey && e.shiftKey && e.code === "Space") {
        e.preventDefault();
        setChromeDock((value) => !value);
        return;
      }
      if (e.key === "F11" || (e.altKey && e.key === "Enter")) {
        e.preventDefault();
        void run(async () => {
          const fullscreen = !stateRef.current.settings.fullscreen;
          await bridge.saveState(stateRef.current);
          await bridge.windowAction(fullscreen ? "fullscreen" : "windowed");
          updateSettings({ fullscreen });
        });
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((s) => !s);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [run]);
  useEffect(() => {
    if (!selected || selected.demo) return;
    const latest = state.entries.find((e) => e.id === selected.id);
    if (latest && latest !== selected) setSelected(latest);
  }, [state.entries, selected]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = `${theme.fontSize}px`;
    root.style.fontFamily = theme.font;
    document.body.style.fontFamily = theme.font;
    root.style.setProperty("color-scheme", "dark");
  }, [theme.fontSize, theme.font]);
  const allEntries = useMemo(
    () => [...state.entries, ...(state.settings.showDemo ? demoEntries : [])],
    [state.entries, state.settings.showDemo],
  );
  const games = allEntries.filter((e) => e.kind === "game");
  const apps = allEntries.filter((e) => e.kind === "app");
  const played = games
    .filter((e) => !!e.lastPlayed)
    .sort((a, b) => b.lastPlayed! - a.lastPlayed!);
  const recent = played.length
    ? played
    : [...games].sort((a, b) => b.addedAt - a.addedAt);
  const featured = recent[0];
  const collectionNames = [
    ...new Set([
      ...state.collections,
      ...allEntries.flatMap((e) => e.collections),
    ]),
  ];
  const visibleEntries = useMemo(() => {
    let entries = allEntries.filter(
      (e) =>
        (searchOpen || e.kind === (page === "Apps" ? "app" : "game")) &&
        `${e.name} ${e.categories.join(" ")} ${gameGenres(e).join(" ")} ${e.source}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
    if (filter === "Recently played")
      entries = entries.filter((e) => (e.lastPlayed || 0) > 0);
    else if (GENRES.includes(filter) || filter === "Uncategorized")
      entries = entries.filter((e) => gameGenres(e).includes(filter));
    else if (filter === "Favorites")
      entries = entries.filter((e) => e.favorite);
    else if (filter !== "All")
      entries = entries.filter(
        (e) => e.categories.includes(filter) || e.collections.includes(filter),
      );
    return entries.sort((a, b) =>
      filter === "Recently played"
        ? (b.lastPlayed || 0) - (a.lastPlayed || 0)
        : sort === "Name A–Z"
          ? a.name.localeCompare(b.name)
          : sort === "Most played"
            ? b.playtime - a.playtime
            : sort === "Last played"
              ? (b.lastPlayed || 0) - (a.lastPlayed || 0)
              : b.addedAt - a.addedAt,
    );
  }, [allEntries, page, query, filter, sort, searchOpen]);
  const openPage = (p: Page) => {
    setPage(p);
    setSelected(null);
    setFilter("All");
    setQuery("");
  };
  const addEntry = (kind: EntryKind) =>
    setEditor({
      fresh: true,
      entry: {
        id: uid(),
        name: "",
        kind,
        source: "manual",
        target: "",
        args: [],
        description: "",
        categories: [],
        collections: [],
        favorite: false,
        addedAt: Date.now(),
        playtime: 0,
      },
    });
  const discover = async () => {
    if (isChromeApp) {
      addEntry("game");
      return;
    }
    setBusy(true);
    await run(async () => {
      const result = await bridge.scanLibrary();
      const existing = new Set(
        stateRef.current.entries.map((e) => e.target.toLowerCase()),
      );
      const entries = result.entries.filter(
        (e) => !existing.has(e.target.toLowerCase()),
      );
      setScan({ ...result, entries });
      setScanSelection(
        entries.filter((e) => e.source !== "shortcut").map((e) => e.id),
      );
    });
    setBusy(false);
  };
  const launch = async (entry: Entry) => {
    if (entry.demo) {
      notify("This is demo artwork. Add an installed game to start playing.");
      return;
    }
    if (isChromeApp) {
      if (entry.webRomId) {
        await run(async () => {
          await bridge.saveState(stateRef.current);
          location.href =
            publicPath("/") + "?player=" + encodeURIComponent(entry.id);
        });
        return;
      }
      try {
        window.open(
          checkedWebUrl(entry.target),
          "_blank",
          "noopener,noreferrer",
        );
        updateEntry({ ...entry, lastOpened: Date.now() });
        notify("Opened in Chrome. External game playtime is not tracked.");
      } catch (e) {
        notify(errorText(e));
      }
      return;
    }
    setLaunching(entry.id);
    await run(async () => {
      await bridge.saveState(stateRef.current);
      const result = await bridge.launchEntry(entry.id);
      notify(result.message);
    });
    setLaunching("");
  };
  const favorite = (entry: Entry) => {
    if (entry.demo) {
      notify(
        "Demo entries are read-only. Add your own games to save favorites.",
      );
      return;
    }
    updateEntry({ ...entry, favorite: !entry.favorite });
  };
  const themeStyle: CSSProperties = {
    "--accent": theme.accent,
    "--primary": theme.primary,
    "--bg": theme.background,
    "--surface": theme.surface,
    "--text": theme.text,
    "--radius": `${theme.radius}px`,
    "--panel-opacity": theme.opacity,
    "--blur": `${theme.blur}px`,
    "--background-dim": theme.backgroundDim,
    "--background-blur": `${theme.backgroundBlur}px`,
    "--card-gap": `${theme.cardGap}px`,
    "--card-width": `${theme.cardWidth}px`,
    "--columns": theme.columns,
    "--hero-height": `${theme.heroHeight}px`,
    "--density": theme.density,
    "--motion": `${theme.animations && !effectiveReduced ? 220 / theme.animationSpeed : 0}ms`,
    "--card-ratio":
      theme.cardRatio === "portrait"
        ? "2 / 3"
        : theme.cardRatio === "square"
          ? "1 / 1"
          : "16 / 10",
    "--art-fit": theme.artworkFit,
    "--card-shadow": theme.shadows ? "0 15px 35px #0005" : "none",
    "--display-font":
      theme.font === "Segoe UI"
        ? '"Rajdhani", "Bahnschrift", sans-serif'
        : theme.font,
  } as CSSProperties;
  const card = (entry: Entry, index: number, variant = "") => (
    <button
      key={entry.id}
      className={`game-card ${variant}`}
      onClick={() => setSelected(entry)}
      aria-label={`Open ${entry.name}`}
    >
      <span className="card-art">
        {entry.cover || entry.hero || entry.demo ? (
          <img
            onError={onArtworkError}
            src={img(entry.cover || entry.hero, artFallback(entry))}
            alt=""
            loading="lazy"
          />
        ) : (
          <span
            className={`no-artwork ${entry.kind === "app" && entry.icon ? "app-logo-fallback" : ""}`}
          >
            {entry.kind === "app" && entry.icon ? (
              <img src={img(entry.icon)} alt={`${entry.name} logo`} />
            ) : (
              <span>{entry.name.slice(0, 2).toUpperCase()}</span>
            )}
            <small>YOUR LIBRARY</small>
          </span>
        )}
        {entry.demo && <span className="demo-badge">DEMO</span>}
        {entry.favorite && (
          <span className="favorite-mark">
            <Heart size={15} fill="currentColor" />
          </span>
        )}
        <span className="card-play">
          <Play size={25} fill="currentColor" />
        </span>
      </span>
      <span className="card-caption">
        {entry.icon && (
          <img
            onError={onArtworkError}
            className="entry-icon"
            src={img(entry.icon)}
            alt=""
          />
        )}
        <span>
          <strong>{entry.name}</strong>
          <ControllerBadge entry={entry} />
          <small>
            {entry.demo
              ? "Artwork preview"
              : entry.source === "manual"
                ? entry.kind === "app"
                  ? "Application"
                  : "Windows game"
                : entry.source.charAt(0).toUpperCase() + entry.source.slice(1)}
          </small>
        </span>
        <span className="card-index">{String(index + 1).padStart(2, "0")}</span>
      </span>
    </button>
  );
  const Empty = ({ kind = "game" }: { kind?: EntryKind }) => (
    <div className="empty-library">
      <span className="empty-symbol">
        <Gamepad2 size={34} strokeWidth={1.3} />
      </span>
      <span className="eyebrow">Home</span>
      <h2>
        {kind === "app"
          ? "Your essentials. One place."
          : "Your next adventure starts here."}
      </h2>
      <p>
        {kind === "app"
          ? "Keep your favorite applications a button away. Add a Windows executable or shortcut to get started."
          : "Bring your installed games together. Discover local libraries or add a game yourself."}
      </p>
      <div className="button-row">
        <Button
          className="primary"
          onClick={() => (kind === "app" ? addEntry("app") : void discover())}
        >
          <Plus size={19} />
          {kind === "app" ? "Add application" : "Discover games"}
        </Button>
        <Button onClick={() => addEntry(kind)}>
          {kind === "app" ? <FolderOpen size={18} /> : <Plus size={18} />}Add
          manually
        </Button>
      </div>
      {kind === "game" && !state.settings.showDemo && (
        <button
          className="text-button"
          onClick={() => updateSettings({ showDemo: true })}
        >
          Explore the interface with demo artwork <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
  const sectionLabels: Record<string, string> = {
    recent: "Jump back in",
    favorites: "Your favorites",
    apps: "Within reach",
    all: "Your collection",
  };

  if (loadError)
    return (
      <div className="boot-screen load-error">
        <span className="brand-symbol">◈</span>
        <h2>Your library needs attention.</h2>
        <p>{loadError}</p>
        {isChromeApp ? (
          <ChromeStoragePanel
            state={state}
            onRestore={async (next) => {
              await bridge.saveState(next);
              location.reload();
            }}
          />
        ) : (
          <Maintenance onRestored={() => window.location.reload()} />
        )}
        <p>Your saved data has been preserved. Nothing has been replaced.</p>
        <Button onClick={() => window.location.reload()}>
          Try loading again
        </Button>
      </div>
    );
  if (!ready)
    return (
      <div className="boot-screen">
        <span className="brand-symbol">◈</span>
        <LoaderCircle className="spin" />
        <p>Loading library</p>
      </div>
    );
  if (
    (lowImpact.hidden || (lowImpact.enabled && lowImpact.inactive)) &&
    !editor &&
    !romImport &&
    !scan &&
    !exitOpen &&
    page !== "Settings"
  )
    return (
      <div
        className="dashboard-suspended"
        aria-label="Dashboard rendering paused"
      />
    );
  return (
    <MotionConfig
      reducedMotion={theme.animations && !effectiveReduced ? "never" : "always"}
      transition={{
        duration:
          theme.animations && !effectiveReduced
            ? 0.15 / theme.animationSpeed
            : 0,
      }}
    >
      <div
        className={`app ${theme.backgroundImage ? "has-custom-background" : ""} layout-${theme.layout} nav-${theme.navigation} ${!theme.hoverEffects ? "no-hover" : ""} ${!theme.focusEffects ? "simple-focus" : ""} ${effectiveReduced || !theme.animations ? "reduced-motion" : ""}`}
        style={themeStyle}
      >
        {theme.backgroundImage && (
          <img
            onError={onArtworkError}
            className="custom-background"
            src={img(theme.backgroundImage)}
            alt=""
          />
        )}
        <header className="topbar">
          <nav aria-label="Main navigation">
            {(["Home", "Library", "Apps"] as Page[]).map((p) => (
              <button
                key={p}
                className={page === p && !selected ? "active" : ""}
                onClick={() => openPage(p)}
              >
                {p}
                {p === "Library" && games.length > 0 && (
                  <small>{games.length}</small>
                )}
              </button>
            ))}
          </nav>
          <div className="header-tools">
            <Button
              className="icon-button"
              label="Quick access (Ctrl+Shift+Space)"
              onClick={() =>
                isChromeApp
                  ? setChromeDock(true)
                  : void run(() => bridge.openQuickAccess())
              }
            >
              <Gamepad2 size={21} />
            </Button>
            <Button
              className={`icon-button ${searchOpen ? "active" : ""}`}
              label="Search library"
              onClick={() => {
                setSearchOpen((s) => !s);
                if (page === "Home") setPage("Library");
                setSelected(null);
              }}
            >
              <Search size={21} />
            </Button>
            <Button
              className={`icon-button ${page === "Settings" ? "active" : ""}`}
              label="Open settings"
              onClick={() => openPage("Settings")}
            >
              <Settings2 size={21} />
            </Button>
            <span className="tool-divider" />
            <button
              className="clock"
              onClick={() => setExitOpen(true)}
              aria-label="Power and window controls"
            >
              <ClockDisplay />
              <Power size={17} />
            </button>
          </div>
        </header>
        {searchOpen && (
          <div className="global-search">
            <Search size={21} />
            <input
              autoFocus
              aria-label="Search games and applications"
              placeholder="Find your next game…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (page !== "Apps") setPage("Library");
              }}
            />
            <kbd>CTRL K</kbd>
            <Button
              label="Close search"
              className="icon-button"
              onClick={() => {
                setSearchOpen(false);
                setQuery("");
              }}
            >
              <X size={18} />
            </Button>
          </div>
        )}
        {!isDesktop && !isChromeApp && (
          <div className="preview-strip">
            <Monitor size={13} /> Browser preview · Launch the desktop
            application to discover and play local games.
          </div>
        )}
        {state.settings.showDemo && (
          <div className="demo-strip">
            <Sparkles size={13} /> Demo artwork is shown alongside your library.
            Demo titles cannot be launched.
            <button onClick={() => updateSettings({ showDemo: false })}>
              Hide demo <X size={12} />
            </button>
          </div>
        )}
        <main className={`main-content ${selected ? "detail-main" : ""}`}>
          {!isChromeApp && <SessionStatus />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={selected ? `detail-${selected.id}` : page}
              className="page"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{
                duration:
                  theme.animations && !effectiveReduced
                    ? 0.15 / theme.animationSpeed
                    : 0,
              }}
            >
              {selected ? (
                <>
                  <div className="detail-hero">
                    {selected.hero || selected.cover || selected.demo ? (
                      <img
                        onError={onArtworkError}
                        className="hero-art"
                        src={img(
                          selected.hero || selected.cover,
                          artFallback(selected),
                        )}
                        alt=""
                      />
                    ) : (
                      <div className="hero-art neutral-hero" />
                    )}
                    <div className="hero-shade" />
                    <Button
                      className="detail-back"
                      onClick={() => setSelected(null)}
                    >
                      <ArrowLeft size={18} />
                      Back to {page.toLowerCase()}
                    </Button>
                    <div className="detail-title">
                      <span className="eyebrow">
                        {selected.demo
                          ? "DEMO ARTWORK · FICTIONAL TITLE"
                          : `${selected.source.toUpperCase()} · ${selected.kind === "game" ? "YOUR LIBRARY" : "APPLICATION"}`}
                      </span>
                      <h1>{selected.name}</h1>
                      <div className="button-row">
                        <Button
                          className="primary play-button"
                          disabled={
                            launching === selected.id || !!selected.demo
                          }
                          onClick={() => void launch(selected)}
                        >
                          {launching === selected.id ? (
                            <LoaderCircle className="spin" />
                          ) : (
                            <Play fill="currentColor" size={20} />
                          )}
                          {selected.demo ? "Demo preview" : "Play now"}
                        </Button>
                        <Button
                          className={selected.favorite ? "favorited" : ""}
                          onClick={() => favorite(selected)}
                        >
                          <Heart
                            size={19}
                            fill={selected.favorite ? "currentColor" : "none"}
                          />
                          {selected.favorite ? "Favorited" : "Favorite"}
                        </Button>
                        {!selected.demo && (
                          <Button
                            label="Edit game"
                            onClick={() =>
                              setEditor({ entry: selected, fresh: false })
                            }
                          >
                            <SlidersHorizontal size={19} />
                            Manage
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="detail-body">
                    {selected.cover || selected.demo ? (
                      <img
                        onError={onArtworkError}
                        className="detail-cover"
                        src={img(selected.cover, artFallback(selected))}
                        alt={`${selected.name} artwork`}
                      />
                    ) : (
                      <div className="detail-cover no-artwork">
                        {selected.kind === "app" && selected.icon ? (
                          <img
                            src={img(selected.icon)}
                            alt={`${selected.name} logo`}
                            style={{
                              width: "65%",
                              height: "65%",
                              objectFit: "contain",
                            }}
                          />
                        ) : (
                          <span>{selected.name.slice(0, 2).toUpperCase()}</span>
                        )}
                        <small>YOUR LIBRARY</small>
                      </div>
                    )}
                    <div className="detail-description">
                      <span className="eyebrow">
                        ABOUT THIS{" "}
                        {selected.kind === "game" ? "GAME" : "APPLICATION"}
                      </span>
                      <ControllerBadge entry={selected} />
                      {selected.kind === "game" &&
                        !selected.demo &&
                        !isChromeApp && (
                          <Button onClick={() => setControllerOpen(true)}>
                            <Gamepad2 size={18} />
                            Controller Settings
                          </Button>
                        )}
                      <h2>Details</h2>
                      <p>
                        {selected.description ||
                          "This is your space to play. Add a description and your own artwork in Manage to make this entry yours."}
                      </p>
                      <div className="tag-row">
                        {selected.categories.map((c) => (
                          <span className="tag" key={c}>
                            {c}
                          </span>
                        ))}
                        {selected.collections.map((c) => (
                          <span className="tag" key={c}>
                            {c}
                          </span>
                        ))}
                      </div>
                      {!selected.demo && (
                        <div className="launch-target">
                          <FolderOpen size={16} />
                          <span>{selected.target}</span>
                        </div>
                      )}
                    </div>
                    <div className="session-stats">
                      <div>
                        <Clock3 size={18} />
                        <span>
                          PLAYTIME<strong>{hours(selected.playtime)}</strong>
                        </span>
                      </div>
                      <div>
                        <span className="stat-dot" />
                        <span>
                          {isChromeApp && !selected.webRomId
                            ? "LAST OPENED"
                            : "LAST PLAYED"}
                          <strong>
                            {date(selected.lastPlayed || selected.lastOpened)}
                          </strong>
                        </span>
                      </div>
                      <div>
                        <Gamepad2 size={18} />
                        <span>
                          SOURCE<strong>{selected.source}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              ) : page === "Home" && theme.layout === "big-picture" ? (
                <ConsoleHome
                  platform={isChromeApp ? "CHROME" : "WINDOWS"}
                  games={recent}
                  allGames={games}
                  apps={apps}
                  theme={theme}
                  onOpen={setSelected}
                  onPlay={(e) => void launch(e)}
                  onDiscover={() => void discover()}
                  onAdd={() => addEntry("game")}
                  onLibrary={() => openPage("Library")}
                  busy={busy || !!launching}
                />
              ) : page === "Home" ? (
                <>
                  <section
                    className={`hero ${!featured ? "welcome-hero" : ""}`}
                  >
                    {!featured ||
                    featured.hero ||
                    featured.cover ||
                    featured.demo ? (
                      <img
                        onError={onArtworkError}
                        className="hero-art"
                        src={img(
                          featured?.hero || featured?.cover,
                          "/art/hero.jpg",
                        )}
                        alt=""
                      />
                    ) : (
                      <div className="hero-art neutral-hero" />
                    )}
                    <div className="hero-shade" />
                    <div className="hero-content">
                      <div className="hero-kicker">
                        <span className="live-dot" />
                        {featured
                          ? featured.demo
                            ? "Browse games"
                            : "Ready to play"
                          : "Home"}
                        <span className="fine-rule" />
                      </div>
                      <h1>
                        {featured ? (
                          featured.name
                        ) : (
                          <>
                            Less desktop.
                            <br />
                            More <em>adventure.</em>
                          </>
                        )}
                      </h1>
                      <p>
                        {featured
                          ? featured.description ||
                            "Pick up where you left off. Your next great session is one button away."
                          : "All your worlds, together. A quieter place to browse, discover, and get back to what you love."}
                      </p>
                      <div className="button-row">
                        <Button
                          className="primary play-button"
                          onClick={() =>
                            featured
                              ? featured.demo
                                ? setSelected(featured)
                                : void launch(featured)
                              : void discover()
                          }
                          disabled={busy || !!launching}
                        >
                          {busy || launching ? (
                            <LoaderCircle className="spin" size={20} />
                          ) : featured ? (
                            <Play size={20} fill="currentColor" />
                          ) : (
                            <Plus size={20} />
                          )}
                          {featured
                            ? featured.demo
                              ? "Explore demo"
                              : "Play now"
                            : "Discover your games"}
                        </Button>
                        <Button
                          className="hero-secondary"
                          onClick={() =>
                            featured ? setSelected(featured) : addEntry("game")
                          }
                        >
                          {featured ? "View game" : "Add a game"}
                          <ArrowRight size={18} />
                        </Button>
                      </div>
                      <div className="hero-meta">
                        <Gamepad2 size={15} />
                        <span>
                          {featured
                            ? featured.demo
                              ? "Original demo artwork"
                              : featured.source.toUpperCase()
                            : "STEAM · EPIC · GOG · WINDOWS"}
                        </span>
                        <span className="meta-divider" />
                        {featured
                          ? hours(featured.playtime)
                          : "Built around your library"}
                      </div>
                    </div>

                    <div className="hero-pagination">
                      <span className="current" />
                      <span />
                      <span />
                      <small>
                        {featured ? "01 / YOUR LIBRARY" : "Library"}
                      </small>
                    </div>
                  </section>
                  <div className="home-sections">
                    {theme.sections
                      .filter((s) => !theme.hiddenSections.includes(s))
                      .map((section) => {
                        const entries =
                          section === "recent"
                            ? recent
                            : section === "favorites"
                              ? allEntries.filter((e) => e.favorite)
                              : section === "apps"
                                ? apps
                                : games;
                        if (!entries.length && section !== "recent")
                          return null;
                        return (
                          <section
                            className={`game-section section-${section}`}
                            key={section}
                          >
                            <div className="section-heading">
                              <div>
                                <span className="eyebrow">
                                  {section === "recent"
                                    ? "RECENT"
                                    : section === "favorites"
                                      ? "FAVORITES"
                                      : "LIBRARY"}
                                </span>
                                <h2>{sectionLabels[section] || section}</h2>
                              </div>
                              <button
                                className="text-button"
                                onClick={() => {
                                  openPage(
                                    section === "apps" ? "Apps" : "Library",
                                  );
                                  if (section === "favorites")
                                    setFilter("Favorites");
                                }}
                              >
                                View all <ArrowRight size={16} />
                              </button>
                            </div>
                            {entries.length ? (
                              <div className="game-rail">
                                {entries.slice(0, 12).map((e, i) => card(e, i))}
                                <button
                                  className="add-card"
                                  onClick={() =>
                                    addEntry(
                                      section === "apps" ? "app" : "game",
                                    )
                                  }
                                >
                                  <Plus size={28} />
                                  <span>
                                    Add{" "}
                                    {section === "apps"
                                      ? "application"
                                      : "a game"}
                                  </span>
                                </button>
                              </div>
                            ) : (
                              <div className="empty-rail">
                                <div>
                                  <span className="eyebrow">A NEW CHAPTER</span>
                                  <h3>Good things start with a first game.</h3>
                                  <p>
                                    Your recently played games will appear here.
                                  </p>
                                </div>
                                <Button onClick={() => addEntry("game")}>
                                  <Plus size={18} />
                                  Add your first game
                                </Button>
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    updateSettings({ showDemo: true })
                                  }
                                >
                                  Preview with demo artwork{" "}
                                  <ArrowRight size={16} />
                                </button>
                              </div>
                            )}
                          </section>
                        );
                      })}
                    <div className="home-bottom">
                      <span>
                        <span className="live-dot" /> {state.entries.length}{" "}
                        {state.entries.length === 1 ? "entry" : "entries"} in
                        your personal library
                      </span>
                      <button
                        className="text-button"
                        onClick={() => {
                          openPage("Settings");
                          setSettingsTab("Layout");
                        }}
                      >
                        <SlidersHorizontal size={15} />
                        Make this space yours
                      </button>
                    </div>
                  </div>
                </>
              ) : page === "Library" || page === "Apps" ? (
                <div
                  className={`library-page ${page === "Apps" ? "apps-page" : ""}`}
                >
                  <div className="page-heading">
                    <div>
                      <span className="eyebrow">
                        {page === "Apps" ? "Applications" : "Games"}
                      </span>
                      <h1>
                        {page === "Apps" ? "Applications" : "Your library"}
                        <span className="count">
                          {page === "Apps" ? apps.length : games.length}
                        </span>
                      </h1>
                      <p>
                        {page === "Apps"
                          ? "Your everyday tools, ready to go."
                          : "One place for all the games you love."}
                      </p>
                    </div>
                    <div className="button-row">
                      {page === "Library" &&
                        games.some(
                          (e) =>
                            e.source === "steam" &&
                            e.genres === undefined &&
                            gameGenres(e).includes("Uncategorized"),
                        ) && (
                          <Button
                            disabled={busy || !isDesktop}
                            onClick={() =>
                              void run(async () => {
                                setBusy(true);
                                try {
                                  await bridge.saveState(stateRef.current);
                                  const data = await invoke<{
                                    genres: Record<string, string[]>;
                                    failed: number;
                                  }>("fill_library_genres", {
                                    ids: stateRef.current.entries
                                      .filter(
                                        (e) =>
                                          e.source === "steam" &&
                                          e.genres === undefined &&
                                          gameGenres(e).includes(
                                            "Uncategorized",
                                          ),
                                      )
                                      .slice(0, 30)
                                      .map((e) => e.id),
                                  });
                                  setState((s) => ({
                                    ...s,
                                    entries: s.entries.map((e) => {
                                      if (
                                        e.genres === undefined &&
                                        gameGenres(e).includes(
                                          "Uncategorized",
                                        ) &&
                                        data.genres[e.id]
                                      ) {
                                        return {
                                          ...e,
                                          genres: data.genres[e.id],
                                        };
                                      }
                                      return e;
                                    }),
                                  }));
                                  notify(
                                    `Store genres loaded. Existing manual genres were preserved.${data.failed ? ` ${data.failed} requests could not be completed.` : ""}`,
                                  );
                                } finally {
                                  setBusy(false);
                                }
                              })
                            }
                          >
                            Fill missing genres
                          </Button>
                        )}
                      {page === "Library" && (
                        <Button onClick={() => setRomImport(true)}>
                          {isChromeApp ? "Import ROMs" : "Add emulator / ROMs"}
                        </Button>
                      )}
                      {page === "Library" && (
                        <Button onClick={() => void discover()} disabled={busy}>
                          {busy ? (
                            <LoaderCircle className="spin" size={17} />
                          ) : (
                            <FolderOpen size={17} />
                          )}
                          Discover
                        </Button>
                      )}
                      <Button
                        className="primary"
                        onClick={() =>
                          addEntry(page === "Apps" ? "app" : "game")
                        }
                      >
                        <Plus size={18} />
                        {page === "Apps" ? "Add application" : "Add game"}
                      </Button>
                    </div>
                  </div>
                  <div className="library-toolbar">
                    <div className="filter-tabs">
                      {[
                        "All",
                        ...(page === "Library" ? ["Recently played"] : []),
                        "Favorites",
                        ...collectionNames,
                      ].map((f) => (
                        <button
                          key={f}
                          className={filter === f ? "active" : ""}
                          onClick={() => setFilter(f)}
                        >
                          {f === "Favorites" && <Heart size={14} />}
                          {f}
                        </button>
                      ))}
                      <button
                        className="collection-add"
                        aria-label="Create collection"
                        onClick={() => {
                          setSettingsTab("Library");
                          setPage("Settings");
                        }}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                    <div className="library-controls">
                      <label className="inline-search">
                        <Search size={17} />
                        <input
                          aria-label="Filter library"
                          placeholder="Search your library"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </label>
                      <div className="library-selects">
                        <Select
                          label="Sort by"
                          value={sort}
                          values={[
                            "Recently added",
                            "Name A–Z",
                            "Most played",
                            "Last played",
                          ]}
                          onChange={setSort}
                        />
                      </div>
                    </div>
                    <div className="view-switch" aria-label="Library view">
                      {(
                        [
                          { value: "grid", icon: Grid2X2 },
                          { value: "horizontal", icon: LayoutGrid },
                          { value: "list", icon: List },
                        ] as const
                      ).map(({ value, icon: Icon }) => (
                        <button
                          aria-label={`${value} view`}
                          className={
                            state.settings.libraryView === value ? "active" : ""
                          }
                          key={value}
                          onClick={() => updateSettings({ libraryView: value })}
                        >
                          <Icon size={18} />
                        </button>
                      ))}
                    </div>
                  </div>
                  {page === "Library" && (
                    <div className="genre-navigation" aria-label="Game genres">
                      {[...GENRES, "Uncategorized"]
                        .filter((genre) =>
                          games.some((e) => gameGenres(e).includes(genre)),
                        )
                        .map((genre) => (
                          <button
                            key={genre}
                            className={filter === genre ? "active" : ""}
                            onClick={() =>
                              setFilter(filter === genre ? "All" : genre)
                            }
                          >
                            {genre}
                            <span>
                              {
                                games.filter((e) =>
                                  gameGenres(e).includes(genre),
                                ).length
                              }
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                  {(page === "Apps" ? apps : games).length === 0 ? (
                    <Empty kind={page === "Apps" ? "app" : "game"} />
                  ) : page === "Library" &&
                    filter === "All" &&
                    !query &&
                    state.settings.libraryView === "grid" ? (
                    <div className="library-shelves">
                      {librarySections(visibleEntries).map((section) => (
                        <section className="genre-shelf" key={section.title}>
                          <header>
                            <div>
                              <span className="eyebrow">
                                {section.title === "Recently played"
                                  ? "Jump back in"
                                  : "Browse games"}
                              </span>
                              <h2>
                                {section.title}
                                <span>{section.entries.length}</span>
                              </h2>
                            </div>
                            <button onClick={() => setFilter(section.title)}>
                              View all <ArrowRight size={17} />
                            </button>
                          </header>
                          <div className="genre-shelf-cards">
                            {section.entries
                              .slice(0, 8)
                              .map((e, i) => card(e, i))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : visibleEntries.length ? (
                    <div
                      className={`library-entries view-${state.settings.libraryView}`}
                    >
                      {visibleEntries.map((e, i) => card(e, i))}
                    </div>
                  ) : (
                    <div className="no-results">
                      <Search size={30} />
                      <h2>No matches this time.</h2>
                      <p>Try a different search or collection.</p>
                      <Button
                        onClick={() => {
                          setQuery("");
                          setFilter("All");
                        }}
                      >
                        Clear filters
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="settings-page">
                  <div className="page-heading">
                    <div>
                      <h1>Settings</h1>
                    </div>
                    <span
                      className={`save-status ${saveStatus === "Save failed" ? "error" : ""}`}
                    >
                      <Check size={15} />
                      {saveStatus}
                    </span>
                  </div>
                  <div className="settings-layout">
                    <aside
                      className="settings-nav"
                      aria-label="Settings categories"
                    >
                      {[
                        "General",
                        "Appearance",
                        "Layout",
                        "Library",
                        "Controller",
                        "Performance",
                        "Startup",
                        "Recovery & updates",
                        "About",
                      ]
                        .filter(
                          (tab) =>
                            !isChromeApp ||
                            ![
                              "General",
                              "Performance",
                              "Startup",
                              "Recovery & updates",
                            ].includes(tab),
                        )
                        .concat(isChromeApp ? ["Storage & install"] : [])
                        .map((tab) => (
                          <button
                            key={tab}
                            className={tab === settingsTab ? "active" : ""}
                            onClick={() => setSettingsTab(tab)}
                          >
                            {tab}
                            <ChevronRight size={16} />
                          </button>
                        ))}
                    </aside>
                    <div className="settings-panel">
                      {isChromeApp && settingsTab === "Storage & install" && (
                        <ChromeStoragePanel
                          state={state}
                          onRestore={(next) => {
                            setState(next);
                            return bridge.saveState(next);
                          }}
                        />
                      )}
                      {settingsTab === "Recovery & updates" && (
                        <Maintenance
                          onRestored={() => window.location.reload()}
                        />
                      )}
                      {settingsTab === "General" && (
                        <>
                          <PanelHeading
                            title="General"
                            text="Application and window settings."
                          />
                          <label className="field">
                            <span>Application name</span>
                            <input
                              value={state.settings.appName}
                              maxLength={40}
                              onChange={(e) =>
                                updateSettings({ appName: e.target.value })
                              }
                            />
                          </label>
                          <Toggle
                            label="Fullscreen"
                            hint="Alt + Enter or F11 also switches display mode."
                            value={state.settings.fullscreen}
                            onChange={(v) =>
                              void run(async () => {
                                await bridge.saveState(stateRef.current);
                                await bridge.windowAction(
                                  v ? "fullscreen" : "windowed",
                                );
                                updateSettings({ fullscreen: v });
                              })
                            }
                          />
                          <Toggle
                            label="Minimize when launching"
                            hint="Give your game the screen."
                            value={state.settings.minimizeOnLaunch}
                            onChange={(v) =>
                              updateSettings({ minimizeOnLaunch: v })
                            }
                          />
                          <Toggle
                            label="Return after a game exits"
                            hint="For directly tracked executables. Launcher handoffs cannot be tracked reliably."
                            value={state.settings.restoreOnExit}
                            onChange={(v) =>
                              updateSettings({ restoreOnExit: v })
                            }
                          />
                          {monitors.length > 0 && (
                            <Select
                              label="Display"
                              value={state.settings.monitor}
                              values={monitors.map((m) => ({
                                value: String(m.index),
                                label: `${m.name} · ${m.width} × ${m.height}`,
                              }))}
                              onChange={(v) =>
                                void run(async () => {
                                  await bridge.selectMonitor(Number(v));
                                  updateSettings({ monitor: Number(v) });
                                })
                              }
                            />
                          )}
                          <div className="button-row settings-actions">
                            <Button
                              onClick={() =>
                                void run(async () => {
                                  await bridge.saveState(stateRef.current);
                                  await bridge.windowAction("minimize");
                                })
                              }
                            >
                              <Minimize2 size={16} />
                              Minimize to Windows
                            </Button>
                            <Button onClick={() => setExitOpen(true)}>
                              <Power size={16} />
                              Exit options
                            </Button>
                          </div>
                        </>
                      )}
                      {settingsTab === "Appearance" && (
                        <>
                          <PanelHeading
                            title="Appearance"
                            text="Changes appear immediately. Your theme travels with you as a single file."
                          />
                          <div className="theme-toolbar">
                            <Select
                              label="Your themes"
                              value={theme.id}
                              values={state.themes.map((t) => ({
                                value: t.id,
                                label: t.name,
                              }))}
                              onChange={(v) => updateSettings({ themeId: v })}
                            />
                            <Button
                              label="Duplicate theme"
                              onClick={() => {
                                const copy = {
                                  ...theme,
                                  id: uid(),
                                  name: `${theme.name} copy`,
                                };
                                setState((s) => ({
                                  ...s,
                                  themes: [...s.themes, copy],
                                  settings: { ...s.settings, themeId: copy.id },
                                }));
                                notify(
                                  "Theme duplicated. Changes now apply to your copy.",
                                );
                              }}
                            >
                              <Copy size={17} />
                            </Button>
                            <Button
                              label="Import theme"
                              onClick={() =>
                                void run(async () => {
                                  const imported = await bridge.importTheme();
                                  if (imported) {
                                    const copy = { ...imported, id: uid() };
                                    setState((s) => ({
                                      ...s,
                                      themes: [...s.themes, copy],
                                      settings: {
                                        ...s.settings,
                                        themeId: copy.id,
                                      },
                                    }));
                                    notify("Theme imported.");
                                  }
                                })
                              }
                            >
                              <Upload size={17} />
                            </Button>
                            <Button
                              label="Export theme"
                              onClick={() =>
                                void run(async () => {
                                  const path = await bridge.exportTheme(theme);
                                  if (path) notify(`Theme exported to ${path}`);
                                })
                              }
                            >
                              <Download size={17} />
                            </Button>
                          </div>
                          <label className="field">
                            <span>Theme name</span>
                            <input
                              value={theme.name}
                              maxLength={60}
                              onChange={(e) =>
                                updateTheme({ name: e.target.value })
                              }
                            />
                          </label>
                          <div className="color-grid">
                            {(
                              [
                                { key: "accent", label: "Accent" },
                                { key: "primary", label: "Primary" },
                                { key: "background", label: "Background" },
                                { key: "surface", label: "Surface" },
                                { key: "text", label: "Text" },
                              ] as const
                            ).map(({ key, label }) => (
                              <label className="color-field" key={key}>
                                <input
                                  type="color"
                                  aria-label={`${label} color`}
                                  value={theme[key]}
                                  onChange={(e) =>
                                    updateTheme({ [key]: e.target.value })
                                  }
                                />
                                <span>
                                  {label}
                                  <small>{theme[key]}</small>
                                </span>
                              </label>
                            ))}
                          </div>
                          <div className="two-col">
                            <Select
                              label="Typeface"
                              value={theme.font}
                              values={[
                                "Segoe UI",
                                "Arial",
                                "Verdana",
                                "Georgia",
                                "Consolas",
                                "Trebuchet MS",
                              ]}
                              onChange={(v) => updateTheme({ font: v })}
                            />
                            <Range
                              label="Text size"
                              value={theme.fontSize}
                              min={14}
                              max={24}
                              unit="px"
                              onChange={(v) => updateTheme({ fontSize: v })}
                            />
                            <Range
                              label="Corner roundness"
                              value={theme.radius}
                              min={0}
                              max={24}
                              unit="px"
                              onChange={(v) => updateTheme({ radius: v })}
                            />
                            <Range
                              label="Panel opacity"
                              value={theme.opacity}
                              min={0.5}
                              max={1}
                              step={0.05}
                              onChange={(v) => updateTheme({ opacity: v })}
                            />
                            <Range
                              label="Backdrop blur"
                              value={theme.blur}
                              min={0}
                              max={30}
                              unit="px"
                              onChange={(v) => updateTheme({ blur: v })}
                            />
                            <Range
                              label="Animation speed"
                              value={theme.animationSpeed}
                              min={0.5}
                              max={2}
                              step={0.1}
                              unit="×"
                              onChange={(v) =>
                                updateTheme({ animationSpeed: v })
                              }
                            />
                          </div>
                          <div className="background-setting">
                            <div>
                              <strong>Background artwork</strong>
                              <small>
                                {theme.backgroundImage
                                  ? "Custom image selected"
                                  : "Use the theme background"}
                              </small>
                            </div>
                            <Button
                              onClick={() =>
                                void run(async () => {
                                  const path = await bridge.chooseArtwork();
                                  if (path)
                                    updateTheme({ backgroundImage: path });
                                })
                              }
                            >
                              <ImagePlus size={17} />
                              Choose image
                            </Button>
                            {theme.backgroundImage && (
                              <Button
                                label="Remove background"
                                onClick={() =>
                                  updateTheme({ backgroundImage: "" })
                                }
                              >
                                <X size={17} />
                              </Button>
                            )}
                          </div>
                          <Range
                            label="Background dimming"
                            value={theme.backgroundDim}
                            min={0}
                            max={0.9}
                            step={0.05}
                            onChange={(v) => updateTheme({ backgroundDim: v })}
                          />
                          <Range
                            label="Background blur"
                            value={theme.backgroundBlur}
                            min={0}
                            max={24}
                            step={1}
                            unit="px"
                            onChange={(v) => updateTheme({ backgroundBlur: v })}
                          />
                          <Toggle
                            label="Focus effects"
                            value={theme.focusEffects}
                            onChange={(v) => updateTheme({ focusEffects: v })}
                          />
                          <Toggle
                            label="Hover effects"
                            value={theme.hoverEffects}
                            onChange={(v) => updateTheme({ hoverEffects: v })}
                          />
                          <Toggle
                            label="Card shadows"
                            value={theme.shadows}
                            onChange={(v) => updateTheme({ shadows: v })}
                          />
                          <div className="button-row settings-actions">
                            <Button
                              className="primary"
                              onClick={() =>
                                void run(async () => {
                                  await bridge.saveState(stateRef.current);
                                  notify(
                                    "Theme saved locally. Every change saves automatically.",
                                  );
                                })
                              }
                            >
                              <Check size={16} />
                              Save theme
                            </Button>
                            <Button
                              onClick={() => {
                                const copy = {
                                  ...defaultTheme,
                                  id: uid(),
                                  name: "New theme",
                                };
                                setState((s) => ({
                                  ...s,
                                  themes: [...s.themes, copy],
                                  settings: { ...s.settings, themeId: copy.id },
                                }));
                              }}
                            >
                              Create theme
                            </Button>
                            <Button
                              onClick={() => {
                                updateTheme({ ...defaultTheme, id: theme.id });
                                notify("Theme restored to defaults.");
                              }}
                            >
                              Restore default
                            </Button>
                          </div>
                        </>
                      )}
                      {settingsTab === "Layout" && (
                        <>
                          <PanelHeading
                            title="Layout"
                            text="Choose a layout and adjust its dimensions."
                          />
                          <Select
                            label="Dashboard arrangement"
                            value={theme.layout}
                            values={[
                              { value: "big-picture", label: "Cinematic" },
                              { value: "retro-console", label: "Console" },
                              { value: "compact", label: "Compact" },
                            ]}
                            onChange={(v) =>
                              updateTheme({ layout: v as Theme["layout"] })
                            }
                          />
                          <div className="two-col">
                            <Select
                              label="Navigation placement"
                              value={theme.navigation}
                              values={[
                                { value: "top", label: "Across the top" },
                                { value: "left", label: "Left side" },
                              ]}
                              onChange={(v) =>
                                updateTheme({
                                  navigation: v as Theme["navigation"],
                                })
                              }
                            />
                            <Select
                              label="Card shape"
                              value={theme.cardRatio}
                              values={["landscape", "portrait", "square"]}
                              onChange={(v) =>
                                updateTheme({
                                  cardRatio: v as Theme["cardRatio"],
                                })
                              }
                            />
                            <Range
                              label="Card width"
                              value={theme.cardWidth}
                              min={180}
                              max={440}
                              step={10}
                              unit="px"
                              onChange={(v) => updateTheme({ cardWidth: v })}
                            />
                            <Range
                              label="Card spacing"
                              value={theme.cardGap}
                              min={8}
                              max={48}
                              step={2}
                              unit="px"
                              onChange={(v) => updateTheme({ cardGap: v })}
                            />
                            <Range
                              label="Grid columns"
                              value={theme.columns}
                              min={2}
                              max={8}
                              onChange={(v) => updateTheme({ columns: v })}
                            />
                            <Range
                              label="Hero height"
                              value={theme.heroHeight}
                              min={320}
                              max={800}
                              step={20}
                              unit="px"
                              onChange={(v) => updateTheme({ heroHeight: v })}
                            />
                            <Range
                              label="Spacing density"
                              value={theme.density}
                              min={0.7}
                              max={1.5}
                              step={0.1}
                              unit="×"
                              onChange={(v) => updateTheme({ density: v })}
                            />
                            <Select
                              label="Artwork presentation"
                              value={theme.artworkFit}
                              values={["cover", "contain"]}
                              onChange={(v) =>
                                updateTheme({
                                  artworkFit: v as Theme["artworkFit"],
                                })
                              }
                            />
                            <Select
                              label="Library layout"
                              value={state.settings.libraryView}
                              values={["grid", "horizontal", "list"]}
                              onChange={(v) =>
                                updateSettings({
                                  libraryView: v as Settings["libraryView"],
                                })
                              }
                            />
                          </div>
                          <h3 className="setting-subtitle">
                            Dashboard sections
                          </h3>
                          <p className="muted">
                            Choose what appears and in which order.
                          </p>
                          <div className="section-editor">
                            {theme.sections.map((s, i) => (
                              <div key={s}>
                                <Toggle
                                  label={sectionLabels[s] || s}
                                  value={!theme.hiddenSections.includes(s)}
                                  onChange={(v) =>
                                    updateTheme({
                                      hiddenSections: v
                                        ? theme.hiddenSections.filter(
                                            (n) => n !== s,
                                          )
                                        : [...theme.hiddenSections, s],
                                    })
                                  }
                                />
                                <Button
                                  label={`Move ${s} up`}
                                  disabled={i === 0}
                                  onClick={() => {
                                    const sections = [...theme.sections];
                                    [sections[i - 1], sections[i]] = [
                                      sections[i],
                                      sections[i - 1],
                                    ];
                                    updateTheme({ sections });
                                  }}
                                >
                                  <ArrowUp size={15} />
                                </Button>
                                <Button
                                  label={`Move ${s} down`}
                                  disabled={i === theme.sections.length - 1}
                                  onClick={() => {
                                    const sections = [...theme.sections];
                                    [sections[i + 1], sections[i]] = [
                                      sections[i],
                                      sections[i + 1],
                                    ];
                                    updateTheme({ sections });
                                  }}
                                >
                                  <ArrowDown size={15} />
                                </Button>
                                <Button
                                  label={`Remove ${s} section`}
                                  onClick={() =>
                                    updateTheme({
                                      sections: theme.sections.filter(
                                        (n) => n !== s,
                                      ),
                                    })
                                  }
                                >
                                  <Trash2 size={15} />
                                </Button>
                              </div>
                            ))}
                          </div>
                          {["recent", "favorites", "apps", "all"]
                            .filter((s) => !theme.sections.includes(s))
                            .map((s) => (
                              <Button
                                key={s}
                                onClick={() =>
                                  updateTheme({
                                    sections: [...theme.sections, s],
                                  })
                                }
                              >
                                <Plus size={15} />
                                Add {sectionLabels[s]}
                              </Button>
                            ))}
                        </>
                      )}
                      {settingsTab === "Library" && (
                        <>
                          <PanelHeading
                            title="Library"
                            text="Only entries you import are added. Removing an entry never uninstalls it."
                          />
                          <div className="button-row">
                            <Button
                              className="primary"
                              onClick={() => void discover()}
                              disabled={busy}
                            >
                              <FolderOpen size={17} />
                              {isChromeApp
                                ? "Add web game"
                                : "Discover installed games"}
                            </Button>
                            <Button onClick={() => addEntry("game")}>
                              <Plus size={17} />
                              Add game
                            </Button>
                            <Button onClick={() => addEntry("app")}>
                              <Plus size={17} />
                              Add app
                            </Button>
                          </div>
                          <div className="info-note">
                            {isChromeApp
                              ? "Import local ROMs from Library, or add web games and websites. Files and saves stay on this device. Chrome cannot scan installed Windows or Android applications."
                              : "Discovery checks Steam manifests, Epic manifests, GOG installations where available, and Windows shortcuts. Review the results before importing."}
                          </div>
                          <CollectionsEditor
                            names={state.collections}
                            onChange={(collections) =>
                              setState((s) => {
                                const removed = s.collections.filter(
                                  (c) => !collections.includes(c),
                                );
                                return {
                                  ...s,
                                  collections,
                                  entries: s.entries.map((e) => ({
                                    ...e,
                                    collections: e.collections.filter(
                                      (c) => !removed.includes(c),
                                    ),
                                  })),
                                };
                              })
                            }
                          />
                          <Toggle
                            label="Show demo artwork"
                            hint="Clearly labeled fictional entries for exploring layouts. They cannot launch or change your real library."
                            value={state.settings.showDemo}
                            onChange={(v) => updateSettings({ showDemo: v })}
                          />
                          <div className="library-summary">
                            <strong>
                              {
                                state.entries.filter((e) => e.kind === "game")
                                  .length
                              }
                            </strong>
                            <span>games</span>
                            <strong>
                              {
                                state.entries.filter((e) => e.kind === "app")
                                  .length
                              }
                            </strong>
                            <span>applications</span>
                            <strong>
                              {state.entries.filter((e) => e.favorite).length}
                            </strong>
                            <span>favorites</span>
                          </div>
                        </>
                      )}
                      {settingsTab === "Controller" && (
                        <>
                          <PanelHeading
                            title="Controller"
                            text="Xbox-compatible controllers, keyboard, and mouse share the same interface."
                          />
                          <Toggle
                            label="Controller navigation"
                            value={state.settings.controllerEnabled}
                            onChange={(v) =>
                              updateSettings({ controllerEnabled: v })
                            }
                          />
                          <Toggle
                            label="Swap select and back"
                            hint="Use B to select and A to return."
                            value={state.settings.controllerSwapAB}
                            onChange={(v) =>
                              updateSettings({ controllerSwapAB: v })
                            }
                          />
                          <Range
                            label="Analog stick deadzone"
                            value={state.settings.controllerDeadzone}
                            min={0.15}
                            max={0.8}
                            step={0.05}
                            onChange={(v) =>
                              updateSettings({ controllerDeadzone: v })
                            }
                          />
                          <Button
                            disabled={!isDesktop}
                            onClick={() =>
                              void invoke("stop_controller_mapping")
                                .then(() =>
                                  notify("Controller mapping stopped."),
                                )
                                .catch((e) => notify(String(e)))
                            }
                          >
                            Stop active game mapping
                          </Button>
                          <div className="controller-map">
                            <div>
                              <kbd>↑ ↓ ← →</kbd>
                              <span>D-pad / left stick</span>
                              <strong>Move focus</strong>
                            </div>
                            <div>
                              <kbd>
                                {state.settings.controllerSwapAB ? "B" : "A"}
                              </kbd>
                              <span>Enter / Space</span>
                              <strong>Select</strong>
                            </div>
                            <div>
                              <kbd>
                                {state.settings.controllerSwapAB ? "A" : "B"}
                              </kbd>
                              <span>Escape</span>
                              <strong>Go back</strong>
                            </div>
                            <div>
                              <kbd>LB / RB</kbd>
                              <span>Shoulder buttons</span>
                              <strong>Change section</strong>
                            </div>
                          </div>
                          <div className="info-note">
                            Open a game in your library and select Controller
                            Settings for its compatibility label and optional
                            offline input profile. Connect a controller and
                            press a button to activate it. Hardware availability
                            and WebView gamepad support vary; keyboard
                            navigation is always available.
                          </div>
                        </>
                      )}
                      {settingsTab === "Performance" && (
                        <>
                          <PanelHeading
                            title="Performance"
                            text="Comfortable movement. Less work in the background."
                          />
                          <Toggle
                            label="Interface animations"
                            value={theme.animations}
                            onChange={(v) => updateTheme({ animations: v })}
                          />
                          <Toggle
                            label="Reduce motion"
                            hint="Turns off transitions and animated focus movement."
                            value={state.settings.reducedMotion}
                            onChange={(v) =>
                              updateSettings({ reducedMotion: v })
                            }
                          />
                          <div className="info-note">
                            Artwork loads locally and is lazy-loaded as you
                            browse. Controller input pauses while the interface
                            is hidden. Background videos are intentionally
                            unsupported to keep idle GPU use low.
                          </div>
                        </>
                      )}
                      {settingsTab === "Startup" && (
                        <>
                          <PanelHeading
                            title="Startup"
                            text="Keep quick access available in the background."
                          />
                          <Toggle
                            label="Start with Windows"
                            hint="Optional. Choose below how Playframe opens when you sign in."
                            value={state.settings.startWithWindows}
                            onChange={(v) =>
                              void run(async () => {
                                await bridge.setAutostart(v);
                                updateSettings({ startWithWindows: v });
                              })
                            }
                          />
                          <Select
                            label="When Windows starts"
                            value={state.settings.startupMode}
                            values={[
                              { value: "dashboard", label: "Open dashboard" },
                              { value: "minimized", label: "Start minimized" },
                              {
                                value: "background",
                                label: "Stay in background / tray",
                              },
                            ]}
                            onChange={(v) =>
                              updateSettings({
                                startupMode: v as Settings["startupMode"],
                              })
                            }
                          />
                          <Toggle
                            label="Open dashboard fullscreen at startup"
                            hint="Applies when the dashboard opens at sign-in."
                            value={state.settings.startupFullscreen}
                            onChange={(v) =>
                              updateSettings({ startupFullscreen: v })
                            }
                          />
                          <Toggle
                            label="Return to dashboard when a game closes"
                            hint="For directly tracked game executables; launcher handoffs may exit early."
                            value={state.settings.restoreOnExit}
                            onChange={(v) =>
                              updateSettings({ restoreOnExit: v })
                            }
                          />
                          <div className="info-note">
                            Playframe runs as a normal Windows application. You
                            can return to the desktop at any time from the power
                            menu or with Alt + Tab.
                          </div>
                        </>
                      )}
                      {settingsTab === "About" && (
                        <>
                          <PanelHeading
                            title={state.settings.appName}
                            text={
                              isChromeApp
                                ? "Your game library, built for ChromeOS."
                                : "Windows game and application launcher."
                            }
                          />
                          <div className="about-mark">◈</div>
                          <div className="about-details">
                            <span>
                              Version<strong>0.6.0</strong>
                            </span>
                            <span>
                              Runtime
                              <strong>
                                {isDesktop
                                  ? "Tauri 2 · Windows desktop"
                                  : isChromeApp
                                    ? "ChromeOS · Installed web app"
                                    : "Browser development preview"}
                              </strong>
                            </span>
                            <span>
                              Storage
                              <strong>
                                {isDesktop
                                  ? "Local SQLite database"
                                  : "Browser local storage"}
                              </strong>
                            </span>
                            <span>
                              Privacy
                              <strong>
                                Offline first · No accounts · No telemetry
                              </strong>
                            </span>
                          </div>
                          <p className="muted">
                            Launchers and shortcuts may hand games to another
                            process; playtime is recorded only for direct
                            executable sessions that can be tracked. Original
                            artwork is included for the demo gallery.
                          </p>
                          <Button
                            onClick={() =>
                              void run(async () => {
                                await bridge.saveState(stateRef.current);
                                if (state.settings.startWithWindows)
                                  await bridge.setAutostart(false);
                                if (
                                  state.settings.fullscreen !==
                                  defaultState.settings.fullscreen
                                )
                                  await bridge.windowAction(
                                    defaultState.settings.fullscreen
                                      ? "fullscreen"
                                      : "windowed",
                                  );
                                if (state.settings.monitor !== 0)
                                  await bridge.selectMonitor(0);
                                setState((s) => ({
                                  ...s,
                                  settings: {
                                    ...structuredClone(defaultState.settings),
                                    themeId: s.themes[0]?.id || defaultTheme.id,
                                  },
                                }));
                                notify(
                                  "Preferences reset. Your library and themes are preserved.",
                                );
                              })
                            }
                          >
                            Reset preferences
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="footer">
          <div>
            <span className="footer-mark">◈</span>
            <span>
              {page === "Home" && !selected
                ? "Home"
                : selected
                  ? selected.name
                  : page === "Settings"
                    ? "Settings"
                    : "Library"}
            </span>
          </div>
          <div className="input-hints">
            <span>
              <kbd>A</kbd>Select
            </span>
            <span>
              <kbd>B</kbd>Back
            </span>
            <span>
              <kbd>LB</kbd>
              <kbd>RB</kbd>Navigate
            </span>
            <button
              aria-label="Keyboard shortcuts"
              onClick={() => {
                openPage("Settings");
                setSettingsTab("Controller");
              }}
            >
              <CircleHelp size={16} />
            </button>
          </div>
        </footer>
        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              role="status"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <span>{toast}</span>
              <button
                aria-label="Dismiss notification"
                onClick={() => setToast("")}
              >
                <X size={17} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        {romImport && isChromeApp && (
          <ChromeRomImport
            onClose={() => setRomImport(false)}
            onImport={(entries) => {
              try {
                const next = {
                  ...stateRef.current,
                  entries: [...stateRef.current.entries, ...entries],
                };
                writeWebLibrary(next);
                setState(next);
                setRomImport(false);
                notify("ROMs added to your library.");
                return true;
              } catch (e) {
                notify(errorText(e));
                return false;
              }
            }}
          />
        )}
        {romImport && !isChromeApp && (
          <Modal
            title="Add ROMs & emulators"
            className="rom-dialog"
            onClose={() => setRomImport(false)}
          >
            <RomImporter
              onImport={(entries) => {
                setState((s) => {
                  return {
                    ...s,
                    collections: [...new Set([...s.collections, "Emulation"])],
                    entries: mergeEmulation(s.entries, entries),
                  };
                });
                if (entries.every((e) => e.kind === "app")) setPage("Apps");
                setRomImport(false);
                notify(
                  "Emulation entries imported. Find ROMs in Library and emulators in Apps.",
                );
              }}
            />
          </Modal>
        )}
        {controllerOpen && selected && (
          <Modal
            title={`Controller Settings · ${selected.name}`}
            onClose={() => setControllerOpen(false)}
            wide
          >
            <ControllerProfile
              entry={selected}
              onSave={(e) => {
                updateEntry(e);
                notify(
                  "Controller profile saved. It applies on the next launch.",
                );
              }}
              onClose={() => setControllerOpen(false)}
            />
          </Modal>
        )}
        {editor && (
          <EntryEditor
            editor={editor}
            collectionNames={collectionNames}
            onClose={() => setEditor(null)}
            notify={notify}
            onSave={(entry) => {
              setState((s) => ({
                ...s,
                entries: editor.fresh
                  ? [...s.entries, entry]
                  : s.entries.map((e) => (e.id === entry.id ? entry : e)),
              }));
              if (selected?.id === entry.id) setSelected(entry);
              setEditor(null);
              notify(
                editor.fresh
                  ? `${entry.name} added to your library.`
                  : "Changes saved.",
              );
            }}
            onDelete={(id) => {
              if (isChromeApp) {
                const entry = stateRef.current.entries.find((e) => e.id === id);
                if (entry)
                  void removeWebEntryFiles(entry).catch((e) =>
                    notify(errorText(e)),
                  );
              }
              setState((s) => ({
                ...s,
                entries: s.entries.filter((e) => e.id !== id),
              }));
              setEditor(null);
              setSelected(null);
              notify(
                "Removed from your library. The application is still installed.",
              );
            }}
          />
        )}
        {scan && (
          <Modal
            title="A few familiar faces."
            subtitle={`${scan.entries.length} new entries found. Choose what belongs in your library.`}
            onClose={() => setScan(null)}
            wide
          >
            <div className="scan-controls">
              <Button
                onClick={() => setScanSelection(scan.entries.map((e) => e.id))}
              >
                Select all
              </Button>
              <Button onClick={() => setScanSelection([])}>
                Clear selection
              </Button>
            </div>
            <div className="scan-results">
              {scan.entries.length ? (
                scan.entries.map((e) => (
                  <label key={e.id} className="scan-row">
                    <input
                      type="checkbox"
                      checked={scanSelection.includes(e.id)}
                      onChange={(ev) =>
                        setScanSelection((s) =>
                          ev.target.checked
                            ? [...s, e.id]
                            : s.filter((id) => id !== e.id),
                        )
                      }
                    />
                    <span className="scan-icon">
                      {e.kind === "game" ? (
                        <Gamepad2 size={20} />
                      ) : (
                        <Monitor size={20} />
                      )}
                    </span>
                    <span>
                      <strong>{e.name}</strong>
                      <small>
                        {e.source} · {e.target}
                      </small>
                    </span>
                    <span className="tag">{e.kind}</span>
                  </label>
                ))
              ) : (
                <div className="no-results">
                  <FolderOpen size={30} />
                  <h3>No new entries found.</h3>
                  <p>You can always add an executable or shortcut manually.</p>
                </div>
              )}
            </div>
            {scan.warnings.length > 0 && (
              <div className="scan-warnings">
                {scan.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <Button
                onClick={() => {
                  setScan(null);
                  addEntry("game");
                }}
              >
                Add manually
              </Button>
              <Button
                className="primary"
                disabled={!scanSelection.length}
                onClick={() => {
                  const selectedEntries = scan.entries.filter((e) =>
                    scanSelection.includes(e.id),
                  );
                  setState((s) => {
                    const targets = new Set(
                      s.entries.map((e) => e.target.toLowerCase()),
                    );
                    return {
                      ...s,
                      entries: [
                        ...s.entries,
                        ...selectedEntries.filter(
                          (e) => !targets.has(e.target.toLowerCase()),
                        ),
                      ],
                    };
                  });
                  notify(
                    `${selectedEntries.length} entries added to your library.`,
                  );
                  setScan(null);
                }}
              >
                Import {scanSelection.length}{" "}
                {scanSelection.length === 1 ? "entry" : "entries"}
                <ArrowRight size={17} />
              </Button>
            </div>
          </Modal>
        )}
        {chromeDock && (
          <Modal
            title="Quick access"
            className="chrome-quick-dock"
            onClose={() => setChromeDock(false)}
          >
            <div className="power-options">
              {[
                "Library",
                "Import ROMs",
                "Appearance",
                "Storage & install",
              ].map((item) => (
                <Button
                  key={item}
                  onClick={() => {
                    setChromeDock(false);
                    if (item === "Import ROMs") setRomImport(true);
                    else if (item === "Library") openPage("Library");
                    else {
                      setSettingsTab(item);
                      openPage("Settings");
                    }
                  }}
                >
                  {item}
                </Button>
              ))}
              <Button
                onClick={() =>
                  void run(() =>
                    bridge.windowAction(
                      document.fullscreenElement ? "windowed" : "fullscreen",
                    ),
                  )
                }
              >
                Toggle fullscreen
              </Button>
            </div>
          </Modal>
        )}
        {exitOpen && (
          <Modal
            title="Power and window controls"
            subtitle="Your library and settings are saved automatically."
            onClose={() => setExitOpen(false)}
          >
            <div className="power-options">
              <Button
                onClick={() =>
                  void run(async () => {
                    await bridge.saveState(stateRef.current);
                    await bridge.windowAction(
                      state.settings.fullscreen ? "windowed" : "fullscreen",
                    );
                    updateSettings({ fullscreen: !state.settings.fullscreen });
                    setExitOpen(false);
                  })
                }
              >
                <Maximize size={21} />
                <span>
                  {state.settings.fullscreen
                    ? "Switch to windowed mode"
                    : "Enter fullscreen"}
                  <small>Keep your space open</small>
                </span>
                <ChevronRight size={18} />
              </Button>
              <Button
                onClick={() =>
                  void run(async () => {
                    await bridge.saveState(stateRef.current);
                    if (isChromeApp) {
                      setPage("Settings");
                      setSettingsTab("Storage & install");
                    } else await bridge.windowAction("background");
                    setExitOpen(false);
                  })
                }
              >
                <Minimize2 size={21} />
                <span>
                  {isChromeApp ? "Installation & storage" : "Close dashboard"}
                  <small>
                    {isChromeApp
                      ? "Manage this device and your local library."
                      : "Quick access stays active. Fully quit from the tray menu."}
                  </small>
                </span>
                <ChevronRight size={18} />
              </Button>
            </div>
          </Modal>
        )}
      </div>
    </MotionConfig>
  );
}

function PanelHeading({ title, text }: { title: string; text: string }) {
  return (
    <div className="panel-heading">
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
function ClockDisplay() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      clearInterval(id);
      if (!document.hidden) {
        setNow(new Date());
        id = setInterval(() => setNow(new Date()), 30000);
      }
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return (
    <span>
      {now.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })}
    </span>
  );
}
function CollectionsEditor({
  names,
  onChange,
}: {
  names: string[];
  onChange: (names: string[]) => void;
}) {
  const [name, setName] = useState("");
  return (
    <div className="collections-editor">
      <h3 className="setting-subtitle">Custom collections</h3>
      <div className="button-row">
        <input
          aria-label="New collection name"
          placeholder="A name for your collection"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              name.trim() &&
              !names.includes(name.trim())
            ) {
              onChange([...names, name.trim()]);
              setName("");
            }
          }}
        />
        <Button
          disabled={!name.trim() || names.includes(name.trim())}
          onClick={() => {
            onChange([...names, name.trim()]);
            setName("");
          }}
        >
          <Plus size={17} />
          Create
        </Button>
      </div>
      <div className="tag-row">
        {names.map((n) => (
          <span className="tag" key={n}>
            {n}
            <button
              aria-label={`Delete collection ${n}`}
              onClick={() => onChange(names.filter((s) => s !== n))}
            >
              <X size={13} />
            </button>
          </span>
        ))}
      </div>
      <p className="muted">
        Assign games and apps to a collection from their Manage screen.
      </p>
    </div>
  );
}
