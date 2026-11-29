import "./refinements.css";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { bridge, isDesktop } from "./bridge";
type Backup = { name: string; bytes: number };
export default function Maintenance({
  onRestored,
}: {
  onRestored: () => void;
}) {
  const [backups, setBackups] = useState<Backup[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState("");
  const [repo, setRepo] = useState(
      () => localStorage.getItem("playframe-update-repo") || "",
    ),
    [release, setRelease] = useState<any>(null),
    [bench, setBench] = useState<any>(null);
  const load = async () => {
    if (isDesktop) setBackups((await invoke<Backup[]>("list_backups")) || []);
  };
  useEffect(() => {
    void load().catch((e) => setMessage(String(e)));
  }, []);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="maintenance">
      <h2>Recovery & updates</h2>
      <p>Keep your library safe and your installation current.</p>
      {message && (
        <p role="status" className="info-note">
          {message}
        </p>
      )}
      <section>
        <h3>Library backups</h3>
        <p>
          Automatic snapshots retain your library, themes and recorded playtime.
          ROM files, artwork files and emulator saves stay in their original
          folders. The latest 12 library snapshots are retained.
        </p>
        <button
          disabled={!isDesktop || busy}
          onClick={() =>
            void run(async () => {
              await invoke("backup_library");
              await load();
              setMessage("Library snapshot saved.");
            })
          }
        >
          Back up library now
        </button>
        <div className="backup-list">
          {backups.map((b) => (
            <div key={b.name}>
              <span>
                <span title={b.name}>
                  {new Date(Number(b.name.split("-")[1])).toLocaleString()}
                </span>
                <small>{Math.round(b.bytes / 1024)} KB</small>
              </span>
              <button disabled={busy} onClick={() => setConfirm(b.name)}>
                Restore
              </button>
            </div>
          ))}
        </div>
        {!backups.length && <p>No snapshots yet.</p>}
        {confirm && (
          <div className="restore-confirm" role="alert">
            <p>
              Restore this library snapshot? A snapshot of the current library
              is created first when readable. Current playtime totals are
              preserved.
            </p>
            <button onClick={() => setConfirm("")}>Cancel</button>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await bridge.restoreBackup(confirm);
                  setConfirm("");
                  onRestored();
                })
              }
            >
              Confirm restore
            </button>
          </div>
        )}
      </section>
      <section>
        <h3>Diagnostics & performance check</h3>
        <p>
          Export recent errors for troubleshooting. Logs may contain local file
          paths; review before sharing. The ten-second check measures
          Playframe’s own CPU and host memory without launching a game or
          changing system settings.
        </p>
        <div className="button-row">
          <button
            disabled={!isDesktop || busy}
            onClick={() =>
              void run(async () => {
                const path = await invoke<string | null>("export_diagnostics");
                setMessage(
                  path ? "Diagnostics exported." : "Export cancelled.",
                );
              })
            }
          >
            Export diagnostics
          </button>
          <button
            disabled={!isDesktop || busy}
            onClick={() =>
              void run(async () => {
                setBench(await invoke("benchmark_frontend"));
              })
            }
          >
            {busy ? "Working…" : "Measure frontend (10 seconds)"}
          </button>
        </div>
        {bench && (
          <div className="benchmark-result">
            <div>
              <span>AVERAGE CPU</span>
              <strong>
                {Number(bench.averageCpuPercent).toFixed(2)}
                <small>%</small>
              </strong>
            </div>
            <div>
              <span>PEAK PRIVATE MEMORY</span>
              <strong>
                {bench.peakPrivateMb}
                <small>MB</small>
              </strong>
            </div>
            <p>{bench.scope}</p>
            <details>
              <summary>Measurement details</summary>
              <pre>{JSON.stringify(bench, null, 2)}</pre>
            </details>
          </div>
        )}
      </section>
      <section>
        <h3>Check for updates</h3>
        <p>
          Choose the public GitHub repository you trust. Checks run only when
          requested. Installers are downloaded over HTTPS and checked against
          GitHub’s SHA-256 digest, then opened manually. A checksum does not
          establish publisher identity; Windows code signing needs the
          publisher’s certificate.
        </p>
        <label className="field">
          <span>Release repository</span>
          <input
            aria-label="Release repository"
            placeholder="owner/Playframe"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
          />
        </label>
        <button
          disabled={!isDesktop || !repo || busy}
          onClick={() =>
            void run(async () => {
              localStorage.setItem("playframe-update-repo", repo);
              setRelease(await invoke("check_release", { repository: repo }));
            })
          }
        >
          Check latest release
        </button>
        {release && (
          <div className="release-result">
            <strong>
              Installed {release.current} · Latest {release.version}
            </strong>
            <p>{String(release.notes || "No release notes.").slice(0, 3000)}</p>
            <button
              disabled={busy || !release.asset}
              onClick={() =>
                void run(async () => {
                  await invoke("download_release", { repository: repo });
                  setMessage(
                    "Installer checksum verified. Quit Playframe, then run the downloaded installer.",
                  );
                  await invoke("open_download_folder");
                })
              }
            >
              Download verified installer
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
