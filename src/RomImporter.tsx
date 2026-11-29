import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Cpu,
  FolderOpen,
  Gamepad2,
  Monitor,
  Plus,
  Check,
  ChevronDown,
  File,
  Trash2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { isDesktop } from "./bridge";
import { romEntries, emulatorEntry } from "./emulation";
import { builtinConsoles, builtinCore, builtinEntries } from "./builtin";
import type { Entry } from "./types";
import "./emulation-ui.css";
type Mode = "builtin" | "emulator" | "emulator-only";
const modes = [
  {
    id: "builtin",
    title: "Play here",
    detail: "Built-in emulation",
    Icon: Gamepad2,
  },
  {
    id: "emulator",
    title: "External player",
    detail: "Use your own emulator",
    Icon: Monitor,
  },
  {
    id: "emulator-only",
    title: "Add emulator",
    detail: "Launch the app itself",
    Icon: Cpu,
  },
] as const;
const filename = (path: string) => path.split(/[\\/]/).pop() || path;
export default function RomImporter({
  onImport,
}: {
  onImport: (entries: Entry[]) => void;
}) {
  const [mode, setMode] = useState<Mode>("builtin"),
    [consoleType, setConsoleType] = useState("auto"),
    [emulator, setEmulator] = useState(""),
    [core, setCore] = useState(""),
    [bios, setBios] = useState(""),
    [roms, setRoms] = useState<string[]>([]),
    [extra, setExtra] = useState("[]"),
    [detected, setDetected] = useState<
      Record<string, { core?: string; note: string }>
    >({}),
    [inspecting, setInspecting] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const filesSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (roms.length)
      filesSection.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
  }, [roms.length]);
  const pick = async (kind: string) => {
    setBusy(true);
    setError("");
    try {
      const files = await invoke<string[]>("choose_emulation_file", { kind });
      if (files.length) {
        if (kind === "rom")
          setRoms((previous) => [...new Set([...previous, ...files])]);
        else if (kind === "core") setCore(files[0]);
        else if (kind === "bios") setBios(files[0]);
        else setEmulator(files[0]);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!isDesktop || !roms.length) return;
    let done = false;
    setInspecting(true);
    void invoke<Record<string, { core?: string; note: string }>>(
      "inspect_roms",
      { paths: roms },
    )
      .then((value) => {
        if (!done) setDetected(value || {});
      })
      .catch((e) => {
        if (!done) setError(String(e));
      })
      .finally(() => {
        if (!done) setInspecting(false);
      });
    return () => {
      done = true;
    };
  }, [roms]);
  const resolve = (path: string) =>
    consoleType === "auto"
      ? detected[path]?.core || builtinCore(path)
      : builtinCore(path, consoleType);
  const unsupported =
    mode === "builtin" ? roms.filter((path) => !resolve(path)) : [];
  const valid =
    !busy &&
    !inspecting &&
    (mode === "builtin"
      ? roms.length > 0 && !unsupported.length
      : mode === "emulator-only"
        ? !!emulator
        : !!emulator && roms.length > 0);
  const importFiles = () => {
    try {
      onImport(
        mode === "builtin"
          ? roms.flatMap((path) =>
              builtinEntries([path], resolve(path) || consoleType, bios),
            )
          : mode === "emulator-only"
            ? [emulatorEntry(emulator)]
            : romEntries(roms, emulator, core, extra),
      );
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <div className="emulation-flow">
      <div
        className="import-mode-tabs"
        role="radiogroup"
        aria-label="Emulation import mode"
      >
        {modes.map(({ id, title, detail, Icon }) => (
          <button
            role="radio"
            aria-checked={mode === id}
            className={mode === id ? "active" : ""}
            key={id}
            onClick={() => {
              setMode(id);
              setError("");
            }}
          >
            <Icon size={23} />
            <span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
            {mode === id && <Check size={16} />}
          </button>
        ))}
      </div>
      <div className="import-workspace">
        {mode === "builtin" && (
          <div className="rom-import-intro">
            <Gamepad2 size={28} />
            <div>
              <h3>Add ROMs. Play here.</h3>
              <p>
                Choose your files. Playframe detects supported consoles and
                includes the engines.
              </p>
            </div>
          </div>
        )}
        {mode === "builtin" && (
          <details className="console-section console-auto">
            <summary>
              Console ·{" "}
              {consoleType === "auto"
                ? "Detect automatically"
                : builtinConsoles.find((c) => c.id === consoleType)?.label}{" "}
              <span>Change</span>
            </summary>
            <div className="import-section-title">
              <span>01</span>
              <div>
                <h3>Console override</h3>
                <p>
                  Choose files below first. Most cartridge formats and
                  single-game ZIPs are detected automatically.
                </p>
              </div>
              <span className="local-badge">
                <Cpu size={13} />
                ON DEVICE
              </span>
            </div>
            <div
              className="console-choices"
              role="group"
              aria-label="Built-in console"
            >
              {builtinConsoles.map((c) => (
                <button
                  key={c.id}
                  aria-pressed={consoleType === c.id}
                  className={consoleType === c.id ? "selected" : ""}
                  onClick={() => setConsoleType(c.id)}
                >
                  <span className="console-chip">{c.short}</span>
                  <strong>{c.label}</strong>
                  <small>{c.extensions || "From the ROM file"}</small>
                </button>
              ))}
            </div>
          </details>
        )}
        {mode === "builtin" &&
          (consoleType === "pcsx_rearmed" ||
            roms.some((path) => resolve(path) === "pcsx_rearmed")) && (
            <section className="bios-choice">
              <div>
                <strong>
                  PlayStation BIOS <small>Optional</small>
                </strong>
                <p>
                  Some games require your own BIOS. Use PBP or single-track
                  BIN/IMG images. Multi-track CUE/CHD layouts need an external
                  player.
                </p>
              </div>
              <button
                disabled={!isDesktop || busy}
                onClick={() => void pick("bios")}
              >
                <FolderOpen size={17} />
                {bios ? filename(bios) : "Choose BIOS"}
              </button>
              {bios && (
                <button aria-label="Clear BIOS" onClick={() => setBios("")}>
                  <Trash2 size={16} />
                </button>
              )}
            </section>
          )}
        {mode !== "builtin" && (
          <section className="engine-section">
            <div className="import-section-title">
              <span>01</span>
              <div>
                <h3>
                  {mode === "emulator-only"
                    ? "Emulator application"
                    : "Choose your emulator"}
                </h3>
                <p>Select an installed Windows executable.</p>
              </div>
            </div>
            <button
              className={`file-pick-card ${emulator ? "has-file" : ""}`}
              disabled={!isDesktop || busy}
              onClick={() => void pick("emulator")}
              aria-label="Choose emulator"
            >
              <Cpu size={30} />
              <span>
                <strong>
                  {emulator ? filename(emulator) : "Select emulator .exe"}
                </strong>
                <small title={emulator}>
                  {emulator || "Choose from your PC"}
                </small>
              </span>
              <FolderOpen size={21} />
            </button>
          </section>
        )}
        {mode !== "emulator-only" && (
          <section className="rom-files-section" ref={filesSection}>
            <div className="import-section-title">
              <span>02</span>
              <div>
                <h3>Game files</h3>
                <p>
                  {mode === "builtin"
                    ? "ROMs or single-game ZIP archives. Console detected automatically."
                    : "Select ROMs supported by your emulator."}
                </p>
              </div>
              {roms.length > 0 && (
                <span className="file-count">{roms.length} selected</span>
              )}
            </div>
            {roms.length === 0 ? (
              <button
                className="file-pick-card empty"
                disabled={!isDesktop || busy}
                onClick={() => void pick("rom")}
                aria-label="Choose ROMs"
              >
                <FolderOpen size={34} />
                <span>
                  <strong>Choose your ROM files</strong>
                  <small>Select one or more games from your PC</small>
                </span>
                <Plus size={23} />
              </button>
            ) : (
              <>
                <div className="rom-file-list">
                  {roms.map((path) => {
                    const detected = resolve(path),
                      consoleName = builtinConsoles.find(
                        (c) => c.id === detected,
                      )?.short;
                    return (
                      <article
                        key={path}
                        className={
                          mode === "builtin" && !detected ? "unsupported" : ""
                        }
                      >
                        <span className="rom-file-icon">
                          <File size={19} />
                        </span>
                        <div>
                          <strong>{filename(path)}</strong>
                          <small title={path}>
                            {mode === "builtin"
                              ? detected
                                ? bios && detected === "pcsx_rearmed"
                                  ? "BIOS selected · compatibility varies by game"
                                  : detected === "pcsx_rearmed"
                                    ? "BIOS recommended · compatibility varies by game"
                                    : "Console detected · compatibility varies by game"
                                : "Choose a console or use an external player"
                              : path}
                          </small>
                        </div>
                        <span className="rom-console-tag">
                          {mode === "builtin"
                            ? consoleName || "Choose console"
                            : "EXTERNAL"}
                        </span>
                        <button
                          aria-label={`Remove ${filename(path)}`}
                          onClick={() =>
                            setRoms((files) => files.filter((f) => f !== path))
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </article>
                    );
                  })}
                </div>
                <button
                  className="import-add-more"
                  disabled={!isDesktop || busy}
                  onClick={() => void pick("rom")}
                >
                  <Plus size={16} />
                  Add more ROMs
                </button>
              </>
            )}
          </section>
        )}
        {mode === "emulator" && (
          <details className="import-advanced">
            <summary>
              <ChevronDown size={17} />
              <span>Advanced launch options</span>
              <small>RetroArch cores & arguments</small>
            </summary>
            <div>
              <label className="field">
                <span>RetroArch core (optional)</span>
                <div className="inline-file-choice">
                  <input
                    aria-label="RetroArch core"
                    readOnly
                    value={core}
                    placeholder="No core selected"
                  />
                  <button
                    disabled={!isDesktop || busy}
                    onClick={() => void pick("core")}
                  >
                    Browse
                  </button>
                  {core && <button onClick={() => setCore("")}>Clear</button>}
                </div>
              </label>
              <label className="field">
                <span>Extra arguments (JSON list)</span>
                <input
                  aria-label="Emulator extra arguments"
                  value={extra}
                  onChange={(e) => setExtra(e.target.value)}
                />
                <small>
                  Passed before the ROM path. Other emulators usually leave the
                  core empty.
                </small>
              </label>
            </div>
          </details>
        )}
        {!isDesktop && (
          <p className="import-preview-note">
            <AlertCircle size={16} />
            File picking uses the Windows app. This preview shows the menu.
          </p>
        )}
        {unsupported.length > 0 && (
          <p className="import-warning" role="alert">
            <AlertCircle size={18} />
            Choose a matching console for the highlighted files, or use External
            player for another system.
          </p>
        )}
        {inspecting && <p role="status">Checking ROM formats…</p>}
        {error && (
          <p className="import-warning" role="alert">
            <AlertCircle size={18} />
            {error}
          </p>
        )}
      </div>
      <footer className="import-footer">
        <div>
          <span className="footer-status-dot" />
          <p>
            {mode === "builtin"
              ? "Local play. Local saves."
              : mode === "emulator-only"
                ? "Adds to Apps and quick access."
                : "Adds games to Library and quick access."}
            <small>
              {mode === "builtin"
                ? "Your ROM files stay in their original folders."
                : "Your emulator and game files stay where they are."}
            </small>
          </p>
        </div>
        <button
          className="import-primary"
          disabled={!isDesktop || !valid}
          onClick={importFiles}
        >
          {busy
            ? "Choosing files…"
            : mode === "emulator-only"
              ? "Add emulator"
              : `Add ${roms.length || ""} ${roms.length === 1 ? "game" : "games"}`}
          <ArrowRight size={19} />
        </button>
      </footer>
    </div>
  );
}
