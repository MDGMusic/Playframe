import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowRight,
  Gamepad2,
  Grid2X2,
  Keyboard,
  Search,
  X,
  Gauge,
  Volume2,
  Camera,
  Bookmark,
  Settings2,
} from "lucide-react";
import { bridge, artUrl, isDesktop } from "./bridge";
import { defaultState } from "./defaults";
import { useConsoleNavigation } from "./navigation";
import type { AppState, Entry } from "./types";
import "./gaming.css";
import "./overlay.css";
import OverlayTools, { type ToolPanel } from "./OverlayTools";
import { useLowImpact } from "./useLowImpact";

export default function QuickOverlay() {
  const [state, setState] = useState<AppState>(structuredClone(defaultState));
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState("All"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const [hotkey, setHotkey] = useState("Ctrl+Shift+Space"),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState("Ctrl+Shift+Space");
  const [now, setNow] = useState(new Date());
  const [panel, setPanel] = useState<ToolPanel | null>(null),
    [visible, setVisible] = useState(!isDesktop || document.hasFocus());
  const impact = useLowImpact();
  const action = useCallback(async (action: string) => {
    try {
      if (isDesktop) await invoke("overlay_action", { action });
      else if (action === "main") location.href = "/";
    } catch (e) {
      setError(String(e));
    }
  }, []);
  const refresh = useCallback(async () => {
    try {
      setState((await bridge.loadState()) || structuredClone(defaultState));
      if (isDesktop) {
        const s = await invoke<{ shortcut: string; error: string | null }>(
          "overlay_status",
        );
        setHotkey(s.shortcut);
        setDraft(s.shortcut);
        setError(s.error || "");
      }
    } catch (e) {
      setError(String(e));
    }
  }, []);
  useEffect(() => {
    document.documentElement.classList.add("overlay-document");
    void refresh();
    let unlisten: (() => void) | undefined;
    let disposed = false;
    if (isDesktop)
      void listen("overlay-opened", () => {
        setVisible(true);
        setPanel(null);
        setEditing(false);
        void refresh();
        setQuery("");
      }).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [refresh]);
  useEffect(() => {
    if (!isDesktop) return;
    let off: (() => void) | undefined,
      done = false;
    void listen("overlay-hidden", () => setVisible(false)).then((fn) => {
      if (done) fn();
      else off = fn;
    });
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!isDesktop) return;
    let off: (() => void) | undefined,
      done = false;
    const focus = () => setVisible(true);
    window.addEventListener("focus", focus);
    void listen<string | null>("capture-finished", (event) => {
      setVisible(true);
      setPanel("screenshots");
      if (event.payload) setError(event.payload);
    }).then((fn) => {
      if (done) fn();
      else off = fn;
    });
    return () => {
      done = true;
      off?.();
      window.removeEventListener("focus", focus);
    };
  }, []);
  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    const timer = setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, [visible]);
  useConsoleNavigation(
    state.settings,
    () => {
      if (editing) setEditing(false);
      else if (panel) setPanel(null);
      else void action("hide");
    },
    (direction) =>
      setTab((t) => {
        const tabs = ["All", "Games", "Apps"];
        return tabs[(tabs.indexOf(t) + direction + 3) % 3];
      }),
  );
  const entries = state.entries
    .filter(
      (e) =>
        !e.demo &&
        (tab === "All" || e.kind === (tab === "Games" ? "game" : "app")) &&
        e.name.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  const launch = async (entry: Entry) => {
    setBusy(entry.id);
    setError("");
    try {
      await action("hide");
      await bridge.launchEntry(entry.id);
    } catch (e) {
      if (isDesktop) await action("toggle");
      setError(String(e));
    } finally {
      setBusy("");
    }
  };
  if (!visible)
    return <div className="overlay-idle" aria-label="Quick access inactive" />;
  return (
    <main
      className={`quick-overlay app ${impact.enabled ? "reduced-motion" : ""} ${panel ? "has-panel" : "dock-only"}`}
    >
      <header className="overlay-header">
        <div>
          <strong>
            {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </strong>
          <span>
            {now.toLocaleDateString([], {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
        </div>
        <button className="overlay-return" onClick={() => void action("hide")}>
          Back to game / desktop <kbd>{hotkey}</kbd>
          <X size={27} />
        </button>
      </header>
      {error && panel !== "library" && (
        <p className="overlay-global-error overlay-error" role="alert">
          {error}
        </p>
      )}
      {panel === "library" && (
        <section className="overlay-content overlay-library-panel">
          <div className="overlay-title">
            <div>
              <h1>Library</h1>
            </div>
            <button onClick={() => void action("main")}>
              <Grid2X2 size={20} />
              Open dashboard
              <ArrowRight size={18} />
            </button>
          </div>
          <div className="overlay-toolbar">
            <nav aria-label="Quick access categories">
              {["All", "Games", "Apps"].map((t) => (
                <button
                  key={t}
                  className={t === tab ? "active" : ""}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
            <label>
              <Search size={20} />
              <input
                aria-label="Search quick access"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a game or application"
              />
            </label>
          </div>
          {error && (
            <p className="overlay-error" role="alert">
              {error}
            </p>
          )}
          <div className="overlay-catalog">
            {entries.map((entry) => (
              <button
                key={entry.id}
                disabled={!!busy}
                onClick={() => void launch(entry)}
                aria-label={`Launch ${entry.name}`}
                className={`overlay-tile kind-${entry.kind}`}
              >
                {entry.cover ? (
                  <img
                    className="overlay-tile-art"
                    src={artUrl(entry.cover)}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                ) : null}
                <span className="overlay-tile-logo">
                  {entry.icon ? (
                    <img src={artUrl(entry.icon)} alt="" />
                  ) : (
                    <Gamepad2 size={34} />
                  )}
                </span>
                <span className="overlay-tile-text">
                  <strong>{entry.name}</strong>
                  <small>
                    {busy === entry.id
                      ? "LAUNCHING"
                      : entry.kind === "game"
                        ? entry.source.toUpperCase()
                        : "APPLICATION"}
                    <ArrowRight size={16} />
                  </small>
                </span>
              </button>
            ))}
          </div>
          {!entries.length && (
            <p className="overlay-empty">
              No matching entries. Add games and applications in the dashboard.
            </p>
          )}
        </section>
      )}
      {panel && panel !== "library" && (
        <section
          className={`overlay-content overlay-utility-panel ${panel === "performance" ? "performance-window" : ""}`}
          aria-label={`${panel} panel`}
        >
          <button
            className="panel-close"
            aria-label="Close panel"
            onClick={() => setPanel(null)}
          >
            <X size={19} />
          </button>
          <OverlayTools
            key={panel}
            panel={panel}
            entries={state.entries}
            onLaunch={(entry) => void launch(entry)}
          />
        </section>
      )}
      {!panel && (
        <div className="overlay-dock-hint">
          <span>Quick access</span>
          <small>Select a tool below</small>
        </div>
      )}
      <footer className="overlay-footer">
        <nav className="overlay-dock" aria-label="Overlay tools">
          {(
            [
              { id: "library", label: "Library", Icon: Gamepad2 },
              { id: "performance", label: "Performance", Icon: Gauge },
              { id: "sound", label: "Sound", Icon: Volume2 },
              { id: "screenshots", label: "Screenshots", Icon: Camera },
              { id: "saved", label: "Saved", Icon: Bookmark },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-label={label}
              title={label}
              className={panel === id ? "active" : ""}
              onClick={() => {
                setPanel((p) => (p === id ? null : id));
                setError("");
              }}
            >
              <Icon size={25} />
              <span>{label}</span>
            </button>
          ))}
          <button
            aria-label="Overlay settings"
            title="Settings"
            onClick={() => setEditing(true)}
          >
            <Settings2 size={25} />
            <span>Settings</span>
          </button>
          <button
            aria-label="Open dashboard"
            title="Dashboard"
            onClick={() => void action("main")}
          >
            <Grid2X2 size={25} />
            <span>Dashboard</span>
          </button>
        </nav>
        <button onClick={() => setEditing((s) => !s)}>
          <Keyboard size={18} />
          {hotkey}
          <span>Change hotkey</span>
        </button>
      </footer>
      {editing && (
        <div
          className="overlay-hotkey"
          role="dialog"
          aria-modal="true"
          aria-label="Overlay hotkey"
        >
          <h2>Keyboard shortcut</h2>
          {error && (
            <p role="alert" className="overlay-error">
              {error}
            </p>
          )}
          <label>
            Global shortcut
            <input
              aria-label="Global shortcut"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ctrl+Shift+Space"
            />
          </label>
          <p>
            Keep this application running. Use Ctrl or Alt with another key.
            Exclusive fullscreen games may require borderless mode.
          </p>
          <div>
            <button onClick={() => setEditing(false)}>Cancel</button>
            <button
              onClick={() =>
                void (async () => {
                  try {
                    if (isDesktop)
                      await invoke("set_overlay_shortcut", { shortcut: draft });
                    setHotkey(draft);
                    setError("");
                    setEditing(false);
                  } catch (e) {
                    setError(String(e));
                  }
                })()
              }
            >
              Save shortcut
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
