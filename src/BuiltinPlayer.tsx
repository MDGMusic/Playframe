import { isChromeApp, publicPath } from "./platform";
import {
  webPlayerConfig,
  putWebSave,
  getWebSave,
  startWebSession,
  checkpointWebSession,
  downloadWebFile,
} from "./webStorage";
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowLeft,
  Gamepad2,
  Pause,
  Play,
  Save,
  RotateCcw,
  Download,
  Keyboard,
  X,
  LoaderCircle,
  Maximize,
} from "lucide-react";
import { isDesktop, artUrl } from "./bridge";
import "./gaming.css";
import "./emulation-ui.css";
import "./chrome-app.css";
type Config = {
  id: string;
  name: string;
  core: string;
  romPath: string;
  hasSave: boolean;
  hasAuto?: boolean;
  romUrl?: string;
  biosPath?: string;
};
const names: Record<string, string> = {
  fceumm: "NES",
  snes9x: "SNES",
  gambatte: "Game Boy / Color",
  mgba: "Game Boy Advance",
  picodrive: "Genesis / 32X / Master System",
  mupen64plus_next: "Nintendo 64",
  desmume2015: "Nintendo DS",
  pcsx_rearmed: "PlayStation",
  stella2014: "Atari 2600",
};
export default function BuiltinPlayer() {
  const id = new URLSearchParams(location.search).get("player") || "";
  const [config, setConfig] = useState<Config | null>(null),
    [error, setError] = useState(""),
    [phase, setPhase] = useState("Preparing game"),
    [started, setStarted] = useState(false),
    [paused, setPaused] = useState(false),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [help, setHelp] = useState(false),
    [hasSave, setHasSave] = useState(false),
    [hasAuto, setHasAuto] = useState(false);
  const webSession = useRef<ReturnType<typeof startWebSession> | null>(null);
  const [touchControls, setTouchControls] = useState(
    isChromeApp && navigator.maxTouchPoints > 0,
  );
  const frame = useRef<HTMLIFrameElement>(null),
    nonce = useRef(crypto.randomUUID()),
    pending = useRef<{
      id: string;
      resolve: (data: Uint8Array) => void;
      reject: (error: Error) => void;
      timer: number;
    } | null>(null),
    saving = useRef<Promise<void> | null>(null),
    closing = useRef(false),
    closeHandler = useRef<() => void>(() => {});
  const send = useCallback(
    (type: string, extra: Record<string, unknown> = {}) =>
      frame.current?.contentWindow?.postMessage(
        { type, token: nonce.current, ...extra },
        location.origin,
      ),
    [],
  );
  useEffect(() => {
    if (isDesktop)
      void invoke("builtin_ui_ready", { id }).catch((e) => setError(String(e)));
  }, [id]);
  useEffect(() => {
    if (started || error || phase === "Ready to start") return;
    const timeout = window.setTimeout(() => {
      setError(
        "The game took too long to load. You can return to Library and try again.",
      );
      setPhase("Loading stopped");
    }, 60000);
    return () => clearTimeout(timeout);
  }, [started, error, phase]);
  useEffect(() => {
    let disposed = false;
    void (async () => {
      try {
        let c: Config;
        if (isDesktop) c = await invoke<Config>("builtin_prepare", { id });
        else if (isChromeApp) c = await webPlayerConfig(id);
        else {
          const p = new URLSearchParams(location.search),
            url = new URL(p.get("rom") || "", location.href);
          if (!p.get("rom") || url.origin !== location.origin)
            throw new Error(
              "Launch an imported game from the desktop library.",
            );
          c = {
            id,
            name: "Emulation test preview",
            core: p.get("core") || "fceumm",
            romPath: url.href,
            romUrl: url.href,
            hasSave: false,
          };
        }
        if (!disposed) {
          setConfig(c);
          setHasSave(c.hasSave);
          setHasAuto(!!c.hasAuto);
          setPhase("Loading player");
        } else if (isChromeApp) {
          if (c.romUrl) URL.revokeObjectURL(c.romUrl);
          if (c.biosPath) URL.revokeObjectURL(c.biosPath);
        }
      } catch (e) {
        if (!disposed) setError(String(e));
      }
    })();
    return () => {
      disposed = true;
    };
  }, [id]);
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== location.origin ||
        event.data?.token !== nonce.current
      )
        return;
      const m = event.data;
      if (m.type === "ready") setPhase("Ready to start");
      if (m.type === "started") {
        if (isChromeApp && !webSession.current) {
          try {
            webSession.current = startWebSession(id);
          } catch (e) {
            setError(String(e));
          }
        }
        setStarted(true);
        setPhase("Playing");
        if (isDesktop)
          void invoke("builtin_started", { id }).catch((e) =>
            setError(String(e)),
          );
      }
      if (m.type === "paused") setPaused(true);
      if (
        m.type === "state" &&
        pending.current &&
        pending.current.id === m.request
      ) {
        clearTimeout(pending.current.timer);
        pending.current.resolve(new Uint8Array(m.data));
        pending.current = null;
      }
      if (m.type === "error") {
        setError(m.message);
        if (pending.current && pending.current.id === m.request) {
          clearTimeout(pending.current.timer);
          pending.current.reject(new Error(m.message));
          pending.current = null;
        }
      }
    };
    window.addEventListener("message", listener);
    return () => {
      window.removeEventListener("message", listener);
      if (pending.current) {
        clearTimeout(pending.current.timer);
        pending.current.reject(new Error("Player closed"));
        pending.current = null;
      }
    };
  }, [id]);
  const save = useCallback(
    async (silent = false) => {
      if (!started) return;
      if (saving.current) {
        await saving.current;
        if (!silent) setStatus("State saved on this PC");
        return;
      }
      const job = (async () => {
        try {
          const request = crypto.randomUUID();
          const data = await new Promise<Uint8Array>((resolve, reject) => {
            pending.current = {
              id: request,
              resolve,
              reject,
              timer: window.setTimeout(() => {
                pending.current = null;
                reject(
                  new Error("Save timed out. Try saving again before exiting."),
                );
              }, 8000),
            };
            send("state", { request });
          });
          if (isDesktop)
            await invoke("builtin_save", data, {
              headers: {
                "x-console-deck-game": id,
                "x-console-deck-slot": silent ? "auto" : "manual",
              },
            });
          else if (isChromeApp)
            await putWebSave(id, data, silent ? "auto" : "manual");
          else
            localStorage.setItem(
              `emulation-preview-state-${id}-${silent ? "auto" : "manual"}`,
              JSON.stringify(Array.from(data)),
            );
          if (!silent || !isChromeApp) setHasSave(true);
          if (silent) setHasAuto(true);
          if (!silent)
            setStatus(
              isChromeApp
                ? "State saved on this device"
                : "State saved on this PC",
            );
        } finally {
          saving.current = null;
        }
      })();
      saving.current = job;
      return job;
    },
    [id, send, started],
  );
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => {
      if (!document.hidden && !closing.current)
        void save(true).catch((e) => setError(String(e)));
    }, 30000);
    return () => clearInterval(timer);
  }, [save, started]);
  useEffect(() => {
    const pause = () => {
      if (started && (document.hidden || !document.hasFocus())) {
        send("pause");
        setPaused(true);
      }
    };
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", pause);
    return () => {
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [started, send]);
  useEffect(() => {
    if (!isChromeApp || !started) return;
    const checkpoint = () => {
      if (webSession.current)
        try {
          checkpointWebSession(webSession.current);
        } catch (e) {
          setError(String(e));
        }
    };
    const timer = setInterval(checkpoint, 15000);
    window.addEventListener("pagehide", checkpoint);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", checkpoint);
      checkpoint();
    };
  }, [started]);
  useEffect(
    () => () => {
      if (isChromeApp) {
        if (config?.romUrl?.startsWith("blob:"))
          URL.revokeObjectURL(config.romUrl);
        if (config?.biosPath?.startsWith("blob:"))
          URL.revokeObjectURL(config.biosPath);
      }
    },
    [config],
  );
  const task = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const exit = () =>
    void task(async () => {
      if (closing.current) return;
      closing.current = true;
      try {
        if (started) await save(true);
        if (isDesktop) await invoke("builtin_close");
        else {
          if (isChromeApp && webSession.current)
            checkpointWebSession(webSession.current);
          location.href = isChromeApp ? publicPath("/") + "?app" : "/";
        }
      } catch (e) {
        closing.current = false;
        throw e;
      }
    });
  closeHandler.current = exit;
  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false,
      off: (() => void) | undefined;
    void listen("builtin-close-requested", () => closeHandler.current()).then(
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
  return (
    <main className="builtin-player app">
      <header className="player-topbar">
        <button onClick={exit} disabled={busy} aria-label="Return to library">
          <ArrowLeft size={19} />
          <span>Library</span>
        </button>
        <div className="player-title">
          <span>
            {config
              ? names[config.core] || "Built-in player"
              : "Built-in player"}
          </span>
          <h1>{config?.name || "Opening game"}</h1>
        </div>
        <span className="player-phase">
          <i className={started ? "live" : ""} />
          {paused ? "Paused" : phase}
        </span>
        {isChromeApp && (
          <button
            aria-label="Player fullscreen"
            onClick={() =>
              void (
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
              ).catch((e) => setError(String(e)))
            }
          >
            <Maximize size={20} />
          </button>
        )}
        <button
          onClick={() => {
            setHelp(true);
            if (started) {
              send("pause");
              setPaused(true);
            }
          }}
          aria-label="Player controls"
        >
          <Keyboard size={20} />
        </button>
      </header>
      <section className="player-screen">
        {config ? (
          <iframe
            ref={frame}
            title="Built-in game"
            src={publicPath("/emulator/player.html")}
            allow="autoplay; fullscreen; gamepad"
            onLoad={() =>
              send("init", {
                config: {
                  ...config,
                  touchControls,
                  romUrl: config.romUrl || artUrl(config.romPath),
                  biosUrl: config.biosPath
                    ? artUrl(config.biosPath)
                    : undefined,
                },
              })
            }
          />
        ) : (
          !error && (
            <div className="player-loading">
              <LoaderCircle className="spin" />
              <span>Preparing local ROM…</span>
            </div>
          )
        )}
      </section>
      <footer className="player-dock">
        <button
          disabled={!started || busy}
          onClick={() => {
            send(paused ? "resume" : "pause");
            setPaused(!paused);
          }}
        >
          {paused ? <Play size={20} /> : <Pause size={20} />}
          <span>{paused ? "Resume" : "Pause"}</span>
        </button>
        <button
          disabled={!started || busy}
          onClick={() => void task(() => save())}
        >
          <Save size={20} />
          <span>Save state</span>
        </button>
        <button
          disabled={!started || !hasSave || busy}
          onClick={() =>
            void task(async () => {
              const bytes = isDesktop
                ? new Uint8Array(
                    await invoke<ArrayBuffer>("builtin_load", { id }),
                  )
                : isChromeApp
                  ? await getWebSave(id)
                  : new Uint8Array(
                      JSON.parse(
                        localStorage.getItem(
                          `emulation-preview-state-${id}-manual`,
                        ) ||
                          localStorage.getItem(
                            `emulation-preview-state-${id}-auto`,
                          ) ||
                          "[]",
                      ),
                    );
              send("load", { data: bytes });
              setStatus("Saved state loaded");
            })
          }
        >
          <Download size={20} />
          <span>Load state</span>
        </button>
        <button
          disabled={!started || busy}
          onClick={() => {
            send("restart");
            setStatus("Game restarted");
          }}
        >
          <RotateCcw size={20} />
          <span>Restart</span>
        </button>
        <span className="player-save-status" role="status">
          {busy ? "Working…" : status || "Autosave every 30 seconds"}
        </span>
        <button className="player-exit" disabled={busy} onClick={exit}>
          <X size={20} />
          <span>Exit game</span>
        </button>
      </footer>
      {error && (
        <div className="player-alert" role="alert">
          <strong>Player message</strong>
          <p>{error}</p>
          <button onClick={() => setError("")}>Dismiss</button>
          {
            <button
              onClick={() => {
                if (isDesktop) void invoke("builtin_close");
                else {
                  if (isChromeApp && webSession.current)
                    checkpointWebSession(webSession.current);
                  location.href = isChromeApp ? publicPath("/") + "?app" : "/";
                }
              }}
            >
              {started ? "Exit without saving" : "Return to library"}
            </button>
          }
        </div>
      )}
      {help && (
        <div
          className="player-help"
          role="dialog"
          aria-modal="true"
          aria-label="Player controls"
        >
          <button aria-label="Close controls" onClick={() => setHelp(false)}>
            <X />
          </button>
          <Gamepad2 size={32} />
          <h2>Game controls</h2>
          <p>
            Use a connected standard controller or the keyboard controls
            configured in the game toolbar. Open the toolbar settings to remap
            buttons.
          </p>
          {isChromeApp ? (
            <>
              <p>
                Escape pauses. Gamepads use the standard browser mapping. Touch
                controls can be enabled below. Saves stay in this Chrome
                profile; keep exported copies of important progress.
              </p>
              <button
                disabled={!started}
                onClick={() => {
                  send("touch", { enabled: !touchControls });
                  setTouchControls(!touchControls);
                }}
              >
                Touch controls: {touchControls ? "on" : "off"}
              </button>
              <button
                disabled={!started || busy}
                onClick={() =>
                  void task(async () => {
                    await save();
                    downloadWebFile(
                      (config?.name || "game").replace(/[^a-z0-9-]/gi, "-") +
                        ".state",
                      new Blob([new Uint8Array(await getWebSave(id)).buffer]),
                    );
                  })
                }
              >
                Export save state
              </button>
              <label className="chrome-file-button">
                Import save state
                <input
                  type="file"
                  accept=".state,.sav"
                  disabled={!started || busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      void task(async () => {
                        if (file.size > 128 * 1024 * 1024)
                          throw new Error("Save states must be under 128 MB.");
                        const bytes = new Uint8Array(await file.arrayBuffer());
                        await putWebSave(id, bytes);
                        setHasSave(true);
                        send("load", { data: bytes });
                        setStatus("Imported save state");
                      });
                  }}
                />
              </label>
              <p>
                Use states exported from the same game and engine. First launch
                of a console needs internet to cache its engine. ROMs and BIOS
                files are not uploaded.
              </p>
            </>
          ) : (
            <p>
              Escape pauses the game. Use Resume to continue. Saves stay on this
              PC. Manual checkpoints and autosaves are separate. Exit game and
              window close try to save before leaving. If the player stops
              responding, press Alt+F4 twice or use Force close stuck player
              from the tray menu.
            </p>
          )}
          <button
            disabled={!hasAuto || busy}
            onClick={() =>
              void task(async () => {
                const bytes = isDesktop
                  ? new Uint8Array(
                      await invoke<ArrayBuffer>("builtin_load", {
                        id,
                        slot: "auto",
                      }),
                    )
                  : isChromeApp
                    ? await getWebSave(id, "auto")
                    : new Uint8Array(
                        JSON.parse(
                          localStorage.getItem(
                            `emulation-preview-state-${id}-auto`,
                          ) || "[]",
                        ),
                      );
                send("load", { data: bytes });
                setStatus("Autosave restored");
                setHelp(false);
                send("resume");
                setPaused(false);
              })
            }
          >
            Restore autosave
          </button>
          <p className="player-license-note">
            Engine licenses are included. Complete development sources are
            available separately with the same release.
          </p>
          <button
            disabled={(!isDesktop && !isChromeApp) || busy}
            onClick={() =>
              void task(async () => {
                if (isChromeApp)
                  window.open(
                    "https://github.com/MDGMusic/Playframe/releases/tag/v0.6.0",
                    "_blank",
                    "noopener,noreferrer",
                  );
                else await invoke("builtin_sources");
              })
            }
          >
            Open licenses & sources
          </button>
          <button
            className="primary"
            onClick={() => {
              setHelp(false);
              send("resume");
              setPaused(false);
            }}
          >
            Return to game
          </button>
        </div>
      )}
    </main>
  );
}
