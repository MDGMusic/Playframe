import { useEffect, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./bridge";
import type { Metrics } from "./PerformancePanel";
import "./hud.css";
export type HudConfig = {
  corner: string;
  expanded: boolean;
  opacity: number;
  refreshMs: number;
};
export type HudStatus = {
  enabled: boolean;
  pid?: number;
  config: HudConfig;
  metrics?: Metrics | null;
  captureError?: string | null;
  hideShortcut?: string;
  shortcutError?: string | null;
};
export const defaultHud: HudConfig = {
  corner: "top-left",
  expanded: false,
  opacity: 90,
  refreshMs: 2000,
};
const n = (v: number | null | undefined, d = 0) =>
  v == null || !Number.isFinite(v) ? "—" : v.toFixed(d);
export function HudReadout({ status }: { status: HudStatus }) {
  const m = status.metrics,
    f = m?.frames,
    stale = f?.ageSeconds != null && f.ageSeconds > 3,
    values = f?.history?.slice(-60) || [];
  const scale = Math.max(25, ...values),
    points = values
      .map(
        (v, i) =>
          `${(i * 270) / Math.max(1, values.length - 1)},${40 - Math.min(v / scale, 1) * 38}`,
      )
      .join(" ");
  return (
    <aside
      className={`performance-hud ${status.config.expanded ? "hud-expanded" : ""}`}
      style={{ "--hud-opacity": status.config.opacity / 100 } as CSSProperties}
      aria-label="Pinned game performance"
    >
      <header>
        <span>
          <i />
          {m?.game?.name || "GAME TELEMETRY"}
        </span>
        <b>
          {stale ? "LAST SAMPLE" : f?.running ? "LIVE / FPS" : "SYSTEM LIVE"}
        </b>
      </header>
      <div className="hud-fps">
        <strong>{n(stale ? null : f?.fps)}</strong>
        <span>FPS</span>
        <div>
          <b>
            {n(stale ? null : f?.frameMs, 1)}
            <small> ms</small>
          </b>
          <span>FRAME TIME</span>
        </div>
      </div>
      <div className="hud-row">
        <span className="hud-cpu">CPU</span>
        <b>
          {n(m?.cpuPercent)}
          <small>%</small>
        </b>
        <span>
          {n(m?.sensors?.cpuTemperature)}
          <small>°C</small>
        </span>
        <span className="hud-gpu">GPU</span>
        <b>
          {n(m?.gpuPercent)}
          <small>%</small>
        </b>
        <span>
          {n(m?.sensors?.gpuTemperature)}
          <small>°C</small>
        </span>
      </div>
      <div className="hud-row hud-memory">
        <span>RAM</span>
        <b>
          {n(m ? m.memoryUsedMb / 1024 : null, 1)}
          <small> GB</small>
        </b>
        <span>VRAM</span>
        <b>
          {n(m?.gpuDedicatedMb != null ? m.gpuDedicatedMb / 1024 : null, 1)}
          <small> GB</small>
        </b>
        <span className="hud-status">
            {status.captureError || (m && !f?.running && f?.fps == null)
            ? "FPS UNAVAILABLE"
            : stale
              ? "NO NEW FRAMES"
              : "CTRL+SHIFT+F10 / HIDE"}
        </span>
      </div>
      {status.config.expanded && (
        <div className="hud-extra">
          <div>
            <span>
              1% LOW
              <b>
                {n(stale ? null : f?.low1)}
                <small> FPS</small>
              </b>
            </span>
            <span>
              P99
              <b>
                {n(stale ? null : f?.p99Ms, 1)}
                <small> ms</small>
              </b>
            </span>
            <span>
              GAME CPU
              <b>
                {n(m?.game?.cpuPercent)}
                <small>%</small>
              </b>
            </span>
          </div>
          <svg
            viewBox="0 0 270 44"
            preserveAspectRatio="none"
            aria-label="HUD frame time history"
          >
            <path d="M0 15H270 M0 35H270" />
            {points && <polyline points={points} />}
          </svg>
          <div className="hud-extra-footer">
            <span>CPU {n(m?.sensors?.cpuPowerW)} W</span>
            <span>GPU {n(m?.sensors?.gpuPowerW)} W</span>
            <span>
              {stale ? `${n(f?.ageSeconds)}s ago` : `${values.length} FRAMES`}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
export default function PerformanceHUD() {
  const [status, setStatus] = useState<HudStatus>({
    enabled: false,
    config: defaultHud,
  });
  useEffect(() => {
    let off: (() => void) | undefined,
      done = false;
    if (!isDesktop) return;
    void listen<HudStatus>("hud-state", (event) => {
      if (!done) setStatus((s) => ({ ...s, ...event.payload }));
    }).then((fn) => {
      if (done) fn();
      else off = fn;
    });
    void invoke<HudStatus>("performance_hud_status").then((s) => {
      if (!done && s) setStatus(s);
    });
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!status.enabled || !isDesktop) return;
    const heartbeat = () =>
      void invoke<HudStatus>("performance_hud_heartbeat").catch(() => {});
    heartbeat();
    const timer = setInterval(heartbeat, 5000);
    return () => clearInterval(timer);
  }, [status.enabled]);
  return status.enabled ? <HudReadout status={status} /> : null;
}
