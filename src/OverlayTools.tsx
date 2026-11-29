import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Camera,
  FolderOpen,
  RefreshCw,
  Save,
  Trash2,
  X,
  Volume2,
  VolumeX,
} from "lucide-react";
import { artUrl, isDesktop } from "./bridge";
import PerformancePanel from "./PerformancePanel";
import type { Entry } from "./types";
export type ToolPanel =
  | "library"
  | "performance"
  | "sound"
  | "screenshots"
  | "saved"
  | "settings";
type Note = { id: string; text: string };
type Saved = { notes: Note[]; screenshots: { name: string; path: string }[] };
export default function OverlayTools({
  panel,
  entries,
  onLaunch,
}: {
  panel: ToolPanel;
  entries: Entry[];
  onLaunch: (e: Entry) => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [audio, setAudio] = useState<{ volume: number; muted: boolean } | null>(
      null,
    ),
    [volume, setVolume] = useState(50),
    [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<Saved>({ notes: [], screenshots: [] }),
    [note, setNote] = useState("");
  const volumeRevision = useRef(0);
  const [preview, setPreview] = useState<{ name: string; path: string } | null>(
    null,
  );
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);
  const refresh = useCallback(async () => {
    if (!isDesktop) {
      if (panel === "saved") {
        try {
          setSaved({
            notes: JSON.parse(
              localStorage.getItem("console-deck-preview-notes") || "[]",
            ),
            screenshots: [],
          });
        } catch {}
      }
      return;
    }
    if (panel === "sound") {
      const a = await invoke<{ volume: number; muted: boolean }>(
        "audio_control",
      );
      setAudio(a);
      setVolume(a.volume);
      setDirty(false);
    }
    if (panel === "screenshots" || panel === "saved")
      setSaved(await invoke<Saved>("saved_items"));
  }, [panel]);
  useEffect(() => {
    void run(refresh);
  }, [refresh, run]);
  useEffect(() => {
    if (!dirty || !isDesktop || panel !== "sound") return;
    const revision = volumeRevision.current;
    const timer = setTimeout(() => {
      void invoke<{ volume: number; muted: boolean }>("audio_control", {
        volume,
      })
        .then((a) => {
          if (revision !== volumeRevision.current) return;
          setAudio(a);
          setDirty(false);
        })
        .catch((e) => {
          if (revision !== volumeRevision.current) return;
          setError(String(e));
          setDirty(false);
        });
    }, 140);
    return () => clearTimeout(timer);
  }, [volume, dirty, panel]);
  const saveNotes = async (notes: Note[]) => {
    if (isDesktop) await invoke("save_notes", { notes });
    else
      localStorage.setItem("console-deck-preview-notes", JSON.stringify(notes));
    setSaved((s) => ({ ...s, notes }));
  };
  return (
    <div className="tool-panel-content">
      {error && (
        <p className="overlay-error" role="alert">
          {error}
        </p>
      )}
      {!isDesktop && panel !== "saved" && (
        <p className="tool-note">
          These controls require the Windows desktop application.
        </p>
      )}
      {panel === "performance" && <PerformancePanel />}
      {panel === "sound" && (
        <>
          <div className="tool-panel-heading">
            <h2>Sound</h2>
            <button
              disabled={busy || !isDesktop}
              onClick={() => void run(refresh)}
            >
              <RefreshCw size={18} />
              Refresh
            </button>
          </div>
          <label className="field range-field">
            <span>
              Master output volume
              <b>{audio ? `${Math.round(volume)}%` : "—"}</b>
            </span>
            <input
              aria-label="Master output volume"
              type="range"
              min={0}
              max={100}
              value={volume}
              disabled={!audio}
              style={{ "--range-progress": `${volume}%` } as CSSProperties}
              onChange={(e) => {
                volumeRevision.current++;
                setVolume(Number(e.target.value));
                setDirty(true);
              }}
            />
          </label>
          <button
            className="tool-large-button"
            disabled={!audio || busy}
            onClick={() =>
              void run(async () => {
                setAudio(
                  await invoke("audio_control", { muted: !audio!.muted }),
                );
              })
            }
          >
            {audio?.muted ? <VolumeX /> : <Volume2 />}
            {audio?.muted ? "Unmute output" : "Mute output"}
          </button>
          <p className="tool-note">
            Controls the default Windows output device. Refresh after changing
            volume or output elsewhere. Exclusive audio devices may handle
            volume separately.
          </p>
          <button
            disabled={!isDesktop || busy}
            onClick={() =>
              void run(async () => {
                await invoke("open_system_panel", { panel: "sound" });
              })
            }
          >
            Output device settings
          </button>
        </>
      )}
      {panel === "screenshots" && (
        <>
          <div className="tool-panel-heading">
            <h2>Screenshots</h2>
            <button
              disabled={busy || !isDesktop}
              onClick={() => void run(refresh)}
            >
              <RefreshCw size={18} />
              Refresh
            </button>
          </div>
          <div className="tool-button-row">
            <button
              disabled={busy || !isDesktop}
              onClick={() =>
                void run(async () => {
                  await invoke("capture_screenshot");
                  await refresh();
                })
              }
            >
              <Camera size={20} />
              {busy ? "Capturing…" : "Capture display"}
            </button>
            <button
              disabled={!isDesktop}
              onClick={() =>
                void run(async () => {
                  await invoke("open_tool_folder", { kind: "screenshots" });
                })
              }
            >
              <FolderOpen size={19} />
              Open folder
            </button>
          </div>
          <p className="tool-note">
            The overlay hides before capture. Images stay on this PC. Protected
            or exclusive game surfaces may appear black.
          </p>
          <div className="capture-gallery">
            {saved.screenshots.map((s) => (
              <button
                key={s.path}
                onClick={() => setPreview(s)}
                aria-label={`View ${s.name}`}
              >
                <img src={artUrl(s.path)} alt={s.name} loading="lazy" />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
          {!saved.screenshots.length && (
            <p className="tool-empty">No screenshots saved.</p>
          )}
          {preview && (
            <div
              className="capture-preview"
              role="dialog"
              aria-modal="true"
              aria-label="Screenshot preview"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setPreview(null);
                }
              }}
            >
              <button
                autoFocus
                aria-label="Close screenshot preview"
                onClick={() => setPreview(null)}
              >
                <X size={24} />
              </button>
              <img src={artUrl(preview.path)} alt={preview.name} />
              <p>{preview.name}</p>
            </div>
          )}
        </>
      )}
      {panel === "saved" && (
        <>
          <h2>Saved</h2>
          <h3>Favorites</h3>
          <div className="saved-favorites">
            {entries
              .filter((e) => e.favorite)
              .map((e) => (
                <button key={e.id} onClick={() => onLaunch(e)}>
                  {e.name}
                </button>
              ))}
          </div>
          {!entries.some((e) => e.favorite) && (
            <p className="tool-note">
              Mark games or applications as favorites in the dashboard.
            </p>
          )}
          <h3>Notes</h3>
          <label className="field">
            <span>New note</span>
            <textarea
              aria-label="New saved note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={5000}
              rows={3}
            />
          </label>
          <button
            disabled={!note.trim() || busy}
            onClick={() =>
              void run(async () => {
                await saveNotes([
                  { id: crypto.randomUUID(), text: note.trim() },
                  ...saved.notes,
                ]);
                setNote("");
              })
            }
          >
            <Save size={18} />
            Save note
          </button>
          <div className="saved-note-list">
            {saved.notes.map((n) => (
              <article key={n.id}>
                <p>{n.text}</p>
                <button
                  aria-label="Delete saved note"
                  onClick={() =>
                    void run(() =>
                      saveNotes(saved.notes.filter((item) => item.id !== n.id)),
                    )
                  }
                >
                  <Trash2 size={16} />
                </button>
              </article>
            ))}
          </div>
          {!isDesktop && (
            <p className="tool-note">
              Browser preview notes are stored separately from desktop notes.
            </p>
          )}
        </>
      )}
    </div>
  );
}
