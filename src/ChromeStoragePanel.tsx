import { useState } from "react";
import type { AppState } from "./types";
import { Button } from "./ui";
import {
  downloadWebFile,
  validateWebLibrary,
  WEB_LIBRARY_KEY,
} from "./webStorage";
export default function ChromeStoragePanel({
  state,
  onRestore,
}: {
  state: AppState;
  onRestore: (state: AppState) => void | Promise<void>;
}) {
  const [message, setMessage] = useState("");
  return (
    <>
      <div className="panel-heading">
        <h2>Storage & install</h2>
        <p>Your library, on this device.</p>
      </div>
      <div className="info-note">
        ROMs, BIOS files and save states stay in this Chrome profile. Library
        backups contain artwork, links and settings; export save states
        separately from the player.
      </div>
      <div className="button-row">
        <Button
          onClick={() =>
            downloadWebFile(
              "Playframe-library.json",
              new Blob(
                [
                  localStorage.getItem(WEB_LIBRARY_KEY) ||
                    JSON.stringify(state),
                ],
                { type: "application/json" },
              ),
            )
          }
        >
          Export library
        </Button>
        <label className="button chrome-file-button">
          Restore library
          <input
            aria-label="Restore library"
            type="file"
            accept=".json"
            onChange={async (e) => {
              try {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 8 * 1024 * 1024)
                  throw Error("Backups must be under 8 MB.");
                const next = validateWebLibrary(JSON.parse(await file.text()));
                if (
                  !confirm(
                    "Replace your library with this backup? ROM files and saves already on this device stay in place.",
                  )
                )
                  return;
                await onRestore(next);
                setMessage("Library restored.");
              } catch (e) {
                setMessage(String(e));
              }
            }}
          />
        </label>
        <Button
          onClick={() =>
            void navigator.storage
              ?.persist?.()
              .then((granted) =>
                setMessage(
                  granted
                    ? "Persistent storage granted."
                    : "Chrome manages storage automatically. Keep exported copies of important saves.",
                ),
              )
              .catch((e) => setMessage(String(e)))
          }
        >
          Request persistent storage
        </Button>
      </div>
      <h3 className="setting-subtitle">Installed as Playframe</h3>
      <p className="muted">
        The installed app opens directly to your dashboard. To install, open the
        Playframe website and choose Install Playframe, then confirm Chrome’s
        installation dialog.
      </p>
      <a className="button" href="/">
        Visit install website
      </a>
      <div className="info-note">
        Open each console online once to cache its engine. The dashboard and
        previously cached engines then work offline. Chrome cannot scan
        installed Windows or Android apps, provide system-wide overlays or read
        CPU temperature.
      </div>
      {message && <p role="status">{message}</p>}
    </>
  );
}
