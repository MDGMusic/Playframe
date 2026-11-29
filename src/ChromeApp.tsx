import { useEffect, useState, type CSSProperties } from "react";
import {
  Download,
  Gamepad2,
  Globe,
  Heart,
  ImagePlus,
  Monitor,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { AppState, Entry, Theme } from "./types";
import { defaultState } from "./defaults";
import { builtinConsoles, builtinCore, builtinEntries } from "./builtin";
import { gameGenres, GENRES, librarySections } from "./library";
import { useConsoleNavigation } from "./navigation";
import ConsoleHome from "./ConsoleHome";
import { Button, Modal, Range, Toggle } from "./ui";
import { publicPath } from "./platform";
import {
  checkedWebUrl,
  readWebLibrary,
  writeWebLibrary,
  validateWebLibrary,
  storeWebFile,
  removeWebEntryFiles,
  downloadWebFile,
  WEB_LIBRARY_KEY,
} from "./webStorage";
import "./gaming.css";
import "./refinements.css";
import "./chrome-app.css";

type Page = "Home" | "Library" | "Apps" | "Settings";
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
const pages: Page[] = ["Home", "Library", "Apps", "Settings"];
const RELEASE = "https://github.com/MDGMusic/Playframe/releases/tag/v0.6.0";
async function imageData(file: File): Promise<string> {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error("Choose a PNG, JPEG or WebP image under 12 MB.");
  const bitmap = await createImageBitmap(file, {
    resizeWidth: 960,
    resizeQuality: "high",
  });
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = Math.min(bitmap.height, 1440);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#10203b";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/jpeg", 0.78);
  if (data.length > 640000)
    throw new Error("Choose a simpler or smaller image.");
  return data;
}
export default function ChromeApp() {
  const [initial] = useState(() => {
    try {
      return { state: readWebLibrary(), error: "" };
    } catch (e) {
      return { state: structuredClone(defaultState), error: String(e) };
    }
  });
  const [state, setState] = useState(initial.state),
    [loadError, setLoadError] = useState(initial.error),
    [page, setPage] = useState<Page>("Home");
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All"),
    [editor, setEditor] = useState<Entry | null>(null),
    [romOpen, setRomOpen] = useState(false);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [install, setInstall] = useState<InstallPrompt | null>(null),
    [offline, setOffline] = useState(!navigator.onLine),
    [storage, setStorage] = useState("");
  const theme =
    state.themes.find((t) => t.id === state.settings.themeId) ||
    state.themes[0];
  const commit = (next: AppState) => {
    try {
      writeWebLibrary(next);
      setState(next);
      setLoadError("");
      return true;
    } catch (e) {
      setMessage(String(e));
      return false;
    }
  };
  const mutate = (change: (s: AppState) => AppState) => {
    try {
      return commit(change(readWebLibrary()));
    } catch (e) {
      setMessage(String(e));
      return false;
    }
  };
  const patchTheme = (values: Partial<Theme>) =>
    mutate((s) => ({
      ...s,
      themes: s.themes.map((t) =>
        t.id === theme.id ? { ...t, ...values } : t,
      ),
    }));
  useConsoleNavigation(
    state.settings,
    () => {
      if (editor) setEditor(null);
      else if (romOpen) setRomOpen(false);
      else setPage("Home");
    },
    (direction) =>
      setPage(
        (p) =>
          pages[(pages.indexOf(p) + direction + pages.length) % pages.length],
      ),
  );
  useEffect(() => {
    const prompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    const online = () => setOffline(!navigator.onLine);
    const refresh = () => {
      try {
        setState(readWebLibrary());
      } catch (e) {
        setLoadError(String(e));
      }
    };
    window.addEventListener("beforeinstallprompt", prompt);
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("beforeinstallprompt", prompt);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 7000);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (page === "Settings")
      void navigator.storage
        ?.estimate?.()
        .then((v) =>
          setStorage(
            v.usage
              ? Math.round(v.usage / 1048576) + " MB used by this app"
              : "Storage available",
          ),
        );
  }, [page]);
  const addLink = (kind: "game" | "app" = "game") =>
    setEditor({
      id: crypto.randomUUID(),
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
    });
  const play = (entry: Entry) => {
    try {
      if (entry.webRomId) {
        location.href =
          publicPath("/") + "?player=" + encodeURIComponent(entry.id);
        return;
      }
      const url = checkedWebUrl(entry.target);
      window.open(url, "_blank", "noopener,noreferrer");
      mutate((s) => ({
        ...s,
        entries: s.entries.map((e) =>
          e.id === entry.id ? { ...e, lastOpened: Date.now() } : e,
        ),
      }));
      setMessage(
        "Opened in a separate tab. External game playtime is not tracked.",
      );
    } catch (e) {
      setMessage(String(e));
    }
  };
  const favorite = (entry: Entry) =>
    mutate((s) => ({
      ...s,
      entries: s.entries.map((e) =>
        e.id === entry.id ? { ...e, favorite: !e.favorite } : e,
      ),
    }));
  const games = state.entries.filter((e) => e.kind === "game"),
    apps = state.entries.filter((e) => e.kind === "app");
  const recent = [...games].sort(
    (a, b) =>
      (b.lastPlayed || b.lastOpened || b.addedAt) -
      (a.lastPlayed || a.lastOpened || a.addedAt),
  );
  const entries = (page === "Apps" ? apps : games).filter(
    (e) =>
      e.name.toLowerCase().includes(query.toLowerCase()) &&
      (filter === "All" ||
        (filter === "Favorites" ? e.favorite : gameGenres(e).includes(filter))),
  );
  const css = {
    "--accent": theme.accent,
    "--primary": theme.primary,
    "--background": theme.background,
    "--surface": theme.surface,
    "--text": theme.text,
    "--card-gap": theme.cardGap + "px",
    "--card-width": theme.cardWidth + "px",
    "--radius": "0px",
    "--font-size": theme.fontSize + "px",
  } as CSSProperties;
  const exportLibrary = () =>
    downloadWebFile(
      "Playframe-library.json",
      new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
    );
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024)
        throw new Error("Library backups must be under 8 MB.");
      const next = validateWebLibrary(JSON.parse(await file.text()));
      if (
        !window.confirm(
          "Replace this library with the backup? ROM files and saves already on this device stay in place.",
        )
      )
        return;
      if (commit(next))
        setMessage(
          "Library restored. ROM files must already be stored on this device.",
        );
    } catch (e) {
      setMessage(String(e));
    }
  };
  const card = (e: Entry) => (
    <article className="chrome-game-card" key={e.id}>
      <button
        className="chrome-cover"
        aria-label={"Open " + e.name}
        onClick={() => setEditor(e)}
      >
        {e.cover ? (
          <img src={e.cover} alt="" />
        ) : (
          <span className="chrome-cover-fallback">
            <Gamepad2 size={38} />
            <strong>{e.name}</strong>
            <small>{e.webRomId ? "LOCAL ROM" : "WEB GAME"}</small>
          </span>
        )}
      </button>
      <div>
        <h3>{e.name}</h3>
        <p>
          {e.webRomId
            ? e.playtime
              ? Math.floor(e.playtime / 60) + " min played"
              : "Built-in player"
            : "Opens in Chrome"}
        </p>
      </div>
      <div className="chrome-card-actions">
        <button className="chrome-primary" onClick={() => play(e)}>
          Play
        </button>
        <button
          aria-label={(e.favorite ? "Unfavorite " : "Favorite ") + e.name}
          aria-pressed={e.favorite}
          onClick={() => favorite(e)}
        >
          <Heart size={18} fill={e.favorite ? "currentColor" : "none"} />
        </button>
      </div>
    </article>
  );
  return (
    <div
      className={
        "app chrome-app " + (!theme.animations ? "chrome-reduced-motion" : "")
      }
      style={css}
    >
      {theme.backgroundImage && (
        <img
          className="chrome-wallpaper"
          src={theme.backgroundImage}
          alt=""
          style={{
            opacity: 1 - theme.backgroundDim,
            filter: "blur(" + theme.backgroundBlur + "px)",
          }}
        />
      )}
      <header className="topbar">
        <nav aria-label="Main navigation">
          {pages.slice(0, 3).map((p) => (
            <button
              key={p}
              className={page === p ? "active" : ""}
              onClick={() => {
                setPage(p);
                setFilter("All");
              }}
            >
              {p}
            </button>
          ))}
        </nav>
        <div className="header-tools">
          <span className="chrome-device-label">
            {offline ? "OFFLINE" : "CHROME EDITION"}
          </span>
          <Button
            label="Open settings"
            className="icon-button"
            onClick={() => setPage("Settings")}
          >
            <Settings2 size={20} />
          </Button>
          {install && (
            <Button
              className="primary"
              onClick={() =>
                void install
                  .prompt()
                  .then(() => install.userChoice)
                  .then(() => setInstall(null))
                  .catch((e) => setMessage(String(e)))
              }
            >
              <Download size={17} />
              Install app
            </Button>
          )}
        </div>
      </header>
      <main className="chrome-content">
        {loadError ? (
          <section className="chrome-panel">
            <h1>Your library needs attention</h1>
            <p>{loadError}</p>
            <p>Your stored data has been preserved.</p>
            <Button
              onClick={() =>
                downloadWebFile(
                  "Playframe-library-recovery.json",
                  new Blob([localStorage.getItem(WEB_LIBRARY_KEY) || ""], {
                    type: "application/json",
                  }),
                )
              }
            >
              Export original data
            </Button>
            <label className="chrome-file-button">
              Restore library
              <input
                type="file"
                accept=".json"
                onChange={(e) => void restore(e.target.files?.[0])}
              />
            </label>
          </section>
        ) : page === "Home" ? (
          <>
            <ConsoleHome
              platform="CHROME"
              games={recent}
              allGames={games}
              apps={apps}
              theme={theme}
              onOpen={setEditor}
              onPlay={play}
              onDiscover={() => addLink()}
              onAdd={() => addLink()}
              onLibrary={() => setPage("Library")}
              busy={busy}
            />
            <section className="chrome-get-started">
              <div>
                <h2>Play your way</h2>
                <p>
                  Add web games or import your own ROMs. No separate emulator
                  installation.
                </p>
              </div>
              <Button className="primary" onClick={() => setRomOpen(true)}>
                <Gamepad2 size={20} />
                Import ROMs
              </Button>
              <Button onClick={() => addLink()}>
                <Globe size={20} />
                Add web game
              </Button>
            </section>
          </>
        ) : page === "Library" || page === "Apps" ? (
          <section className="chrome-library">
            <div className="chrome-section-heading">
              <div>
                <span className="eyebrow">
                  {page === "Apps" ? "Websites & tools" : "Your games"}
                </span>
                <h1>
                  {page === "Apps" ? "Quick launch" : "Your library"}{" "}
                  <small>{entries.length}</small>
                </h1>
              </div>
              <div className="button-row">
                {page === "Library" && (
                  <Button onClick={() => setRomOpen(true)}>
                    <Upload size={18} />
                    Import ROMs
                  </Button>
                )}
                <Button
                  className="primary"
                  onClick={() => addLink(page === "Apps" ? "app" : "game")}
                >
                  <Plus size={18} />
                  {page === "Apps" ? "Add website" : "Add web game"}
                </Button>
              </div>
            </div>
            <div className="chrome-library-tools">
              <label>
                <Search size={18} />
                <input
                  aria-label="Search library"
                  placeholder="Search library"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div>
                {[
                  "All",
                  "Favorites",
                  ...GENRES.filter((g) =>
                    (page === "Apps" ? apps : games).some((e) =>
                      gameGenres(e).includes(g),
                    ),
                  ),
                ].map((g) => (
                  <button
                    key={g}
                    aria-pressed={filter === g}
                    onClick={() => setFilter(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            {!entries.length ? (
              <div className="chrome-empty">
                <Gamepad2 size={40} />
                <h2>
                  {query || filter !== "All"
                    ? "No matching games"
                    : "Your library starts here"}
                </h2>
                <p>
                  Add an HTTPS web game or import a supported ROM from your
                  files.
                </p>
                <Button
                  onClick={() => {
                    setQuery("");
                    setFilter("All");
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : filter === "All" && !query && page === "Library" ? (
              librarySections(entries).map((s) => (
                <section className="chrome-shelf" key={s.title}>
                  <h2>{s.title}</h2>
                  <div className="chrome-card-grid">{s.entries.map(card)}</div>
                </section>
              ))
            ) : (
              <div className="chrome-card-grid">{entries.map(card)}</div>
            )}
          </section>
        ) : (
          <section className="chrome-settings">
            <h1>Settings</h1>
            <section className="chrome-panel">
              <h2>Make it yours</h2>
              <div className="chrome-colors">
                {["#64e9ff", "#9b84ff", "#ff7eaa", "#61efba"].map((color) => (
                  <button
                    key={color}
                    aria-label={"Accent " + color}
                    aria-pressed={theme.accent === color}
                    style={{ background: color }}
                    onClick={() =>
                      patchTheme({ accent: color, primary: color })
                    }
                  />
                ))}
              </div>
              <label className="chrome-file-button">
                <ImagePlus size={18} />
                Choose background
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f)
                      void imageData(f)
                        .then((backgroundImage) =>
                          patchTheme({ backgroundImage }),
                        )
                        .catch((x) => setMessage(String(x)));
                  }}
                />
              </label>
              {theme.backgroundImage && (
                <Button onClick={() => patchTheme({ backgroundImage: "" })}>
                  Remove background
                </Button>
              )}
              <Range
                label="Background dim"
                min={0}
                max={0.9}
                step={0.05}
                value={theme.backgroundDim}
                onChange={(backgroundDim) => patchTheme({ backgroundDim })}
              />
              <Toggle
                label="Animations"
                value={theme.animations}
                onChange={(animations) => patchTheme({ animations })}
              />
              <Toggle
                label="Controller navigation"
                value={state.settings.controllerEnabled}
                onChange={(controllerEnabled) =>
                  mutate((s) => ({
                    ...s,
                    settings: { ...s.settings, controllerEnabled },
                  }))
                }
              />
            </section>
            <section className="chrome-panel">
              <h2>Your data stays here</h2>
              <p>
                ROMs and saves are stored in this Chrome profile, not uploaded.
                Export important saves from the player. A library backup
                includes links, artwork and settings; it does not include ROMs,
                BIOS files or save states.
              </p>
              <div className="button-row">
                <Button onClick={exportLibrary}>
                  <Download size={18} />
                  Export library
                </Button>
                <label className="chrome-file-button">
                  Restore library
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => void restore(e.target.files?.[0])}
                  />
                </label>
                <Button
                  onClick={() =>
                    void navigator.storage
                      ?.persist?.()
                      .then((granted) =>
                        setMessage(
                          granted
                            ? "Chrome has granted persistent storage."
                            : "Chrome manages storage automatically. Keep exported copies of important saves.",
                        ),
                      )
                      .catch((e) => setMessage(String(e)))
                  }
                >
                  Request persistent storage
                </Button>
              </div>
              <p>{storage}</p>
            </section>
            <section className="chrome-panel">
              <h2>Install on your Chromebook</h2>
              <p>
                Use Chrome’s Install app button in the address bar, or menu →
                Cast, save, and share → Install page as app. After the first
                visit, the dashboard works offline. Open a console game once
                online to cache its engine for offline play.
              </p>
              <p>
                Web games open in a separate tab. Only the built-in player
                records playtime. Windows games, Android app detection,
                system-wide shortcuts, CPU-temperature readings and overlays
                over other apps require capabilities Chrome does not expose.
              </p>
              <p>
                A standard gamepad or keyboard works in the player; touch
                controls can be switched on there. Console and device
                performance vary.
              </p>
              <div className="button-row">
                <a
                  className="button"
                  href={RELEASE}
                  target="_blank"
                  rel="noreferrer"
                >
                  Windows version & engine sources
                </a>
                <a
                  className="button"
                  href="https://github.com/MDGMusic/Playframe"
                  target="_blank"
                  rel="noreferrer"
                >
                  App source code
                </a>
              </div>
            </section>
          </section>
        )}
      </main>
      <footer className="chrome-footer">
        <span>{page.toUpperCase()}</span>
        <span>Keyboard · Touch · Gamepad</span>
      </footer>
      {message && (
        <div className="chrome-toast" role="status">
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage("")}>
            <X size={18} />
          </button>
        </div>
      )}
      {editor && (
        <WebEntryEditor
          entry={editor}
          exists={state.entries.some((e) => e.id === editor.id)}
          onClose={() => setEditor(null)}
          onError={setMessage}
          onSave={(entry) => {
            if (
              mutate((s) => ({
                ...s,
                entries: s.entries.some((e) => e.id === entry.id)
                  ? s.entries.map((e) => (e.id === entry.id ? entry : e))
                  : [...s.entries, entry],
              }))
            )
              setEditor(null);
          }}
          onRemove={() => {
            if (
              !window.confirm(
                "Remove this entry, its imported ROM copy and its saved states? Original files in Downloads are not deleted.",
              )
            )
              return;
            setBusy(true);
            void removeWebEntryFiles(editor)
              .then(() => {
                mutate((s) => ({
                  ...s,
                  entries: s.entries.filter((e) => e.id !== editor.id),
                }));
                setEditor(null);
              })
              .catch((e) => setMessage(String(e)))
              .finally(() => setBusy(false));
          }}
        />
      )}
      {romOpen && (
        <ChromeRomImport
          onClose={() => setRomOpen(false)}
          onImport={(entries) => {
            if (
              mutate((s) => ({ ...s, entries: [...s.entries, ...entries] }))
            ) {
              setRomOpen(false);
              setPage("Library");
              return true;
            }
            return false;
          }}
        />
      )}
    </div>
  );
}
function WebEntryEditor({
  entry,
  exists,
  onClose,
  onSave,
  onRemove,
  onError,
}: {
  entry: Entry;
  exists: boolean;
  onClose: () => void;
  onSave: (e: Entry) => void;
  onRemove: () => void;
  onError: (e: string) => void;
}) {
  const [draft, setDraft] = useState(structuredClone(entry)),
    [error, setError] = useState(""),
    [picking, setPicking] = useState(false);
  const save = () => {
    try {
      if (!draft.name.trim()) throw new Error("Give this entry a name.");
      onSave({
        ...draft,
        name: draft.name.trim(),
        target: draft.webRomId ? draft.target : checkedWebUrl(draft.target),
      });
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <Modal
      title={
        exists
          ? "Manage " + entry.name
          : entry.kind === "app"
            ? "Add website"
            : "Add web game"
      }
      onClose={onClose}
    >
      <div className="chrome-editor">
        <label className="field">
          <span>Name</span>
          <input
            aria-label="Name"
            maxLength={200}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        {!draft.webRomId && (
          <label className="field">
            <span>Game or website address</span>
            <input
              aria-label="Game address"
              type="url"
              placeholder="https://..."
              value={draft.target}
              onChange={(e) => setDraft({ ...draft, target: e.target.value })}
            />
          </label>
        )}
        <label className="field">
          <span>Description</span>
          <textarea
            aria-label="Description"
            maxLength={1200}
            value={draft.description}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
        </label>
        <label className="chrome-file-button">
          <ImagePlus size={18} />
          {picking ? "Preparing image…" : "Choose cover image"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={picking}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setPicking(true);
                void imageData(f)
                  .then((cover) => setDraft((d) => ({ ...d, cover })))
                  .catch((x) => onError(String(x)))
                  .finally(() => setPicking(false));
              }
            }}
          />
        </label>
        {draft.cover && (
          <img
            className="chrome-cover-preview"
            src={draft.cover}
            alt="Selected cover"
          />
        )}
        <fieldset className="chrome-genres">
          <legend>Genres</legend>
          {GENRES.map((g) => (
            <button
              key={g}
              aria-pressed={draft.genres?.includes(g) || false}
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  genres: d.genres?.includes(g)
                    ? d.genres.filter((v) => v !== g)
                    : [...(d.genres || []), g],
                }))
              }
            >
              {g}
            </button>
          ))}
        </fieldset>
        {draft.webRomId && (
          <p className="chrome-note">
            Local ROM ·{" "}
            {builtinConsoles.find((c) => c.id === draft.builtinCore)?.label}.
            Your files stay in this Chrome profile.
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {exists && (
            <Button className="danger" onClick={onRemove}>
              <Trash2 size={18} />
              Remove
            </Button>
          )}
          <Button className="primary" disabled={picking} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
function ChromeRomImport({
  onClose,
  onImport,
}: {
  onClose: () => void;
  onImport: (entries: Entry[]) => boolean;
}) {
  const [files, setFiles] = useState<File[]>([]),
    [choice, setChoice] = useState("auto"),
    [bios, setBios] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const importRoms = async () => {
    setBusy(true);
    setError("");
    const imported: Entry[] = [];
    try {
      if (!files.length || files.length > 50)
        throw new Error("Choose between 1 and 50 ROMs.");
      for (const file of files) {
        let selected = choice;
        if (choice === "auto" && file.name.toLowerCase().endsWith(".bin")) {
          const h = new Uint8Array(await file.slice(0, 512).arrayBuffer());
          if (new TextDecoder().decode(h.slice(256, 260)) === "SEGA")
            selected = "picodrive";
        }
        const core = builtinCore(file.name, selected);
        if (!core)
          throw new Error(
            file.name +
              ": choose a console for ambiguous .bin files. Extract ZIP files first. Unsupported systems need another player.",
          );
        const entry = builtinEntries([file.name], core)[0];
        entry.controllerSupport = "native";
        entry.webRomId = await storeWebFile(file, "rom");
        imported.push(entry);
        if (core === "pcsx_rearmed" && bios)
          entry.webBiosId = await storeWebFile(bios, "bios");
      }
      if (!onImport(imported))
        throw new Error("The library could not be saved.");
    } catch (e) {
      for (const entry of imported)
        await removeWebEntryFiles(entry).catch(() => {});
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Import ROMs"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="chrome-editor">
        <p className="chrome-note">
          Pick your own game files. Engines are included; the first launch
          downloads the selected console engine. No ROMs or BIOS files are
          supplied.
        </p>
        <label className="chrome-file-button">
          <Upload size={20} />
          Choose ROM files
          <input
            aria-label="Choose ROM files"
            type="file"
            multiple
            disabled={busy}
            accept=".nes,.unf,.unif,.sfc,.smc,.gb,.gbc,.gba,.md,.gen,.smd,.sms,.32x,.z64,.n64,.v64,.nds,.pbp,.bin,.img,.a26"
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
          />
        </label>
        <label className="field">
          <span>Console</span>
          <select
            aria-label="Console"
            value={choice}
            disabled={busy}
            onChange={(e) => setChoice(e.target.value)}
          >
            {builtinConsoles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <div className="chrome-rom-list">
          {files.map((f, i) => (
            <div key={i}>
              <Gamepad2 size={18} />
              <span>
                {f.name}
                <small>{(f.size / 1048576).toFixed(2)} MB</small>
              </span>
              <strong>
                {builtinConsoles.find(
                  (c) => c.id === builtinCore(f.name, choice),
                )?.short || "Choose console"}
              </strong>
            </div>
          ))}
        </div>
        {(choice === "pcsx_rearmed" ||
          files.some(
            (f) => builtinCore(f.name, choice) === "pcsx_rearmed",
          )) && (
          <label className="chrome-file-button">
            Choose PlayStation BIOS (recommended)
            <input
              aria-label="PlayStation BIOS"
              type="file"
              accept=".bin,.rom"
              onChange={(e) => setBios(e.target.files?.[0])}
            />
          </label>
        )}
        <p className="chrome-note">
          Formats and performance vary by game. Extract ZIP archives first.
          Large disc and DS games need more storage and memory.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button
            disabled={busy || !files.length}
            className="primary"
            onClick={() => void importRoms()}
          >
            {busy
              ? "Importing…"
              : "Add " +
                files.length +
                " game" +
                (files.length === 1 ? "" : "s")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
