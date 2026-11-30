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
export async function imageData(file: File): Promise<string> {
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
export function ChromeRomImport({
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
