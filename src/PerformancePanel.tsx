import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Cpu,
  Gauge,
  Play,
  Square,
  Thermometer,
  RefreshCw,
  ChevronDown,
} from "lucide-react";
import { isDesktop } from "./bridge";
import { useLowImpact } from "./useLowImpact";
import "./performance.css";
import HudControls from "./HudControls";
type Target = { pid: number; name: string; title: string; suggested: boolean };
export type Metrics = {
  cpuPercent: number | null;
  memoryUsedMb: number;
  memoryTotalMb: number;
  commitUsedMb: number;
  commitLimitMb: number;
  cpuName: string | null;
  clockMhz: number | null;
  logicalProcessors: number;
  gpuPercent: number | null;
  gpuDedicatedMb: number | null;
  gpuSharedMb: number | null;
  game: null | {
    pid: number;
    name: string;
    cpuPercent: number | null;
    memoryMb: number | null;
    privateMb: number | null;
    readMbSec: number | null;
    writeMbSec: number | null;
  };
  sensors: {
    cpuTemperature: number | null;
    gpuTemperature: number | null;
    cpuPowerW: number | null;
    gpuPowerW: number | null;
    provider: boolean;
    fans: { name: string; rpm: number }[];
  };
  frames: {
    fps: number | null;
    frameMs?: number;
    low1?: number | null;
    p99Ms?: number | null;
    sampleCount?: number;
    history?: number[];
    status: string;
    running: boolean;
    ageSeconds?: number;
  };
};
const number = (n: number | null | undefined, digits = 1) =>
  n == null || !Number.isFinite(n) ? "—" : n.toFixed(digits);
function Metric({
  label,
  value,
  unit,
  hint,
  level,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  level?: number | null;
}) {
  return (
    <div className="telemetry-metric">
      <span>{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      {level != null && (
        <div className="telemetry-meter">
          <i style={{ width: `${Math.max(0, Math.min(100, level))}%` }} />
        </div>
      )}
      {hint && <p>{hint}</p>}
    </div>
  );
}
export default function PerformancePanel() {
  const [hudPinned, setHudPinned] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]),
    [pid, setPid] = useState<number | null>(null),
    [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [paused, setPaused] = useState(false),
    [interval, setIntervalMs] = useState(2000),
    [details, setDetails] = useState(false);
  const [history, setHistory] = useState<number[]>([]),
    [cost, setCost] = useState(0);
  const impact = useLowImpact(),
    selection = useRef(0),
    manualSelection = useRef(false);
  const refreshTargets = async () => {
    if (!isDesktop) return;
    try {
      const values = await invoke<Target[]>("performance_targets");
      setTargets(values || []);
      if (!manualSelection.current) {
        const suggested = (values || []).find((v) => v.suggested);
        if (suggested) {
          selection.current = suggested.pid;
          setPid(suggested.pid);
        }
      }
    } catch (e) {
      setError(String(e));
    }
  };
  useEffect(() => {
    void refreshTargets();
    let done = false,
      off: (() => void) | undefined;
    if (isDesktop)
      void listen("game-session", () => {
        if (!document.hidden && !manualSelection.current) void refreshTargets();
      }).then((fn) => {
        if (done) fn();
        else off = fn;
      });
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!isDesktop || paused) return;
    let done = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const sample = async () => {
      if (document.hidden) {
        timer = setTimeout(sample, interval);
        return;
      }
      const began = performance.now();
      try {
        const value = await invoke<Metrics>("telemetry_snapshot", { pid });
        if (done) return;
        setMetrics(value);
        setCost(performance.now() - began);
        setError("");
        if (value.cpuPercent != null)
          setHistory((h) => [...h.slice(-59), value.cpuPercent!]);
      } catch (e) {
        if (!done) setError(String(e));
      }
      if (!done) timer = setTimeout(sample, interval);
    };
    void sample();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [pid, interval, paused]);
  const run = async (fn: () => Promise<unknown>) => {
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
  const frames = metrics?.frames,
    sensors = metrics?.sensors;
  const frameHistory = frames?.history || [],
    maxMs = Math.max(33.3, ...frameHistory);
  const points = frameHistory
    .map(
      (v, i) =>
        `${(i * 600) / Math.max(1, frameHistory.length - 1)},${100 - Math.min(v / maxMs, 1) * 95}`,
    )
    .join(" ");
  const cpuPoints = history
    .map((v, i) => `${(i * 600) / Math.max(1, history.length - 1)},${100 - v}`)
    .join(" ");
  const choose = (value: string) => {
    manualSelection.current = true;
    selection.current = Number(value) || 0;
    setPid(selection.current || null);
    setMetrics(null);
    setHistory([]);
    void run(() => invoke("stop_frame_capture"));
  };
  return (
    <div className="performance-panel">
      <header className="telemetry-heading">
        <div>
          <span className="telemetry-eyebrow">
            <Activity size={14} />
            SYSTEM TELEMETRY
          </span>
          <h2>Performance</h2>
          <p>Know how your game is running.</p>
        </div>
        <span className={`telemetry-live ${paused ? "paused" : ""}`}>
          <i />
          {paused ? "PAUSED" : "LIVE"}
        </span>
      </header>
      {error && (
        <p className="overlay-error" role="alert">
          {error}
        </p>
      )}
      {!isDesktop && (
        <p className="tool-note">
          Real metrics are available in the Windows desktop app.
        </p>
      )}
      <div className="telemetry-target">
        <label>
          <span>MONITOR A RUNNING GAME</span>
          <select
            aria-label="Performance game process"
            disabled={hudPinned}
            value={pid || ""}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">System overview</option>
            {targets.map((t) => (
              <option key={t.pid} value={t.pid}>
                {t.title} · {t.name} ({t.pid})
                {t.suggested ? " · detected game" : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          aria-label="Refresh running processes"
          onClick={() => void refreshTargets()}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      <details className="telemetry-setup">
        <summary>Set up FPS and temperature readings</summary>
        <div>
          <p>
            <strong>1 · Choose your game.</strong> A tracked session is selected
            automatically. Refresh or choose another process if the launcher
            opened a different window.
          </p>
          <p>
            <strong>2 · Pin the HUD.</strong> Frame capture starts with the HUD.
            Use a borderless or windowed game. Missing or blocked readings stay
            blank.
          </p>
          <p>
            <strong>3 · Enable temperatures.</strong> Run LibreHardwareMonitor
            and enable its WMI interface. Sensor availability depends on your
            hardware.
          </p>
          <button
            disabled={!isDesktop}
            onClick={() =>
              void invoke("sensor_help").catch((e) => setError(String(e)))
            }
          >
            Open sensor setup help
          </button>
          <p className="telemetry-caption">
            {metrics?.sensors.provider
              ? "Temperature provider detected."
              : "Temperature provider not detected."}{" "}
            {metrics?.frames.running
              ? "Frame capture active."
              : "Frame capture starts on demand."}{" "}
            If Windows denies frame capture, follow the displayed error;
            Playframe does not silently elevate permissions.
          </p>
        </div>
      </details>
      <HudControls pid={pid} onChange={setHudPinned} />
      <div className="telemetry-main-grid">
        <section className="frame-card">
          <div className="telemetry-section-heading">
            <span>
              <Gauge size={17} />
              FRAME TIMING
            </span>
            <span>{frames?.running ? "CAPTURING" : "ON DEMAND"}</span>
          </div>
          <div className="fps-readout">
            <strong>{number(frames?.fps, 0)}</strong>
            <span>
              FPS
              <small>
                {frames?.ageSeconds != null && frames.ageSeconds > 2
                  ? `Last sample · ${Math.round(frames.ageSeconds)}s ago`
                  : "Presented frames / sec"}
              </small>
            </span>
          </div>
          <div className="frame-secondary">
            <div>
              <span>1% LOW</span>
              <b>
                {number(frames?.low1, 0)} <small>FPS</small>
              </b>
            </div>
            <div>
              <span>FRAME TIME</span>
              <b>
                {number(frames?.frameMs)} <small>ms</small>
              </b>
            </div>
            <div>
              <span>P99</span>
              <b>
                {number(frames?.p99Ms)} <small>ms</small>
              </b>
            </div>
          </div>
          <div className="telemetry-chart" aria-label="Recent frame time graph">
            <svg
              viewBox="0 0 600 110"
              preserveAspectRatio="none"
              role="img"
              aria-label="Presented frame time history"
            >
              <path d="M0 30H600 M0 65H600 M0 100H600" className="chart-grid" />
              {points && <polyline points={points} />}
            </svg>
            <span>
              {frameHistory.length
                ? `${frameHistory.length} recent frames · scale ${maxMs.toFixed(0)} ms`
                : "Start a capture to see frame timing"}
            </span>
          </div>
          <div className="capture-controls">
            <button
              className="capture-start"
              disabled={
                hudPinned || !pid || busy || !isDesktop || !!frames?.running
              }
              onClick={() =>
                void run(() => invoke("start_frame_capture", { pid }))
              }
            >
              <Play size={15} />
              Capture 60 seconds
            </button>
            <button
              disabled={hudPinned || !isDesktop || busy || !frames?.running}
              onClick={() => void run(() => invoke("stop_frame_capture"))}
            >
              <Square size={14} />
              Stop
            </button>
          </div>
          <p className="telemetry-caption">
            {frames?.status || "Frame capture is off."}
          </p>
          <p className="telemetry-caption">
            Start, return to your game, then reopen Quick Access. Capture stops
            after 60 seconds. 1% low needs 100 frames. ETW access and a
            supported graphics API are required.
          </p>
        </section>
        <section className="system-card">
          <div className="telemetry-section-heading">
            <span>
              <Cpu size={17} />
              SYSTEM HEALTH
            </span>
            <span>{interval / 1000}s interval</span>
          </div>
          <div className="telemetry-stats">
            <Metric
              label="CPU USAGE"
              value={number(metrics?.cpuPercent)}
              unit="%"
              level={metrics?.cpuPercent}
            />
            <Metric
              label="CPU TEMPERATURE"
              value={number(sensors?.cpuTemperature, 0)}
              unit="°C"
              hint={
                sensors?.cpuTemperature != null
                  ? "Hottest reported CPU sensor"
                  : "Sensor provider required"
              }
            />
            <Metric
              label="MEMORY"
              value={number(metrics ? metrics.memoryUsedMb / 1024 : null)}
              unit="GB"
              hint={
                metrics
                  ? `of ${(metrics.memoryTotalMb / 1024).toFixed(1)} GB installed`
                  : undefined
              }
              level={
                metrics
                  ? (metrics.memoryUsedMb / metrics.memoryTotalMb) * 100
                  : null
              }
            />
            <Metric
              label="GPU TEMPERATURE"
              value={number(sensors?.gpuTemperature, 0)}
              unit="°C"
              hint={
                sensors?.gpuTemperature != null
                  ? "Hottest reported GPU sensor"
                  : "Sensor provider required"
              }
            />
          </div>
          <div
            className="telemetry-chart cpu-chart"
            aria-label="CPU load history"
          >
            <svg
              viewBox="0 0 600 100"
              preserveAspectRatio="none"
              role="img"
              aria-label="System CPU load history"
            >
              <path d="M0 25H600 M0 60H600 M0 95H600" className="chart-grid" />
              {cpuPoints && <polyline points={cpuPoints} />}
            </svg>
            <span>CPU history · 0–100% · last {history.length} readings</span>
          </div>
        </section>
      </div>
      <section className="game-telemetry">
        <div className="telemetry-section-heading">
          <span>
            <Activity size={17} />
            GAME PROCESS
          </span>
          <span>
            {metrics?.game?.name ||
              (pid ? "Process unavailable" : "Choose a process above")}
          </span>
        </div>
        <div className="telemetry-stats game-stats">
          <Metric
            label="GAME CPU"
            value={number(metrics?.game?.cpuPercent)}
            unit="%"
            hint="Share of all logical CPUs"
          />
          <Metric
            label="GAME MEMORY"
            value={number(metrics?.game?.memoryMb, 0)}
            unit="MB"
            hint="Working set"
          />
          <Metric
            label="GAME GPU"
            value={number(metrics?.gpuPercent, 0)}
            unit="%"
            hint="Busiest GPU engine"
          />
          <Metric
            label="DEDICATED GPU MEMORY"
            value={number(metrics?.gpuDedicatedMb, 0)}
            unit="MB"
            hint="Across reported adapters"
          />
        </div>
      </section>
      <details
        className="telemetry-details"
        open={details}
        onToggle={(e) => setDetails(e.currentTarget.open)}
      >
        <summary>
          Detailed counters & sensors
          <ChevronDown size={17} />
        </summary>
        <div className="telemetry-stats details-stats">
          <Metric
            label="PRIVATE MEMORY"
            value={number(metrics?.game?.privateMb, 0)}
            unit="MB"
          />
          <Metric
            label="PROCESS READ I/O"
            value={number(metrics?.game?.readMbSec, 2)}
            unit="MB/s"
          />
          <Metric
            label="PROCESS WRITE I/O"
            value={number(metrics?.game?.writeMbSec, 2)}
            unit="MB/s"
          />
          <Metric
            label="SHARED GPU MEMORY"
            value={number(metrics?.gpuSharedMb, 0)}
            unit="MB"
          />
          <Metric
            label="CPU CLOCK (WMI)"
            value={number(metrics?.clockMhz, 0)}
            unit="MHz"
            hint="Reported clock, not per-core boost"
          />
          <Metric
            label="CPU PACKAGE POWER"
            value={number(sensors?.cpuPowerW)}
            unit="W"
          />
          <Metric
            label="GPU POWER"
            value={number(sensors?.gpuPowerW)}
            unit="W"
          />
          <Metric
            label="SYSTEM COMMIT"
            value={number(metrics ? metrics.commitUsedMb / 1024 : null)}
            unit="GB"
            hint={
              metrics
                ? `Limit ${(metrics.commitLimitMb / 1024).toFixed(1)} GB`
                : undefined
            }
          />
          {sensors?.fans?.map((fan, i) => (
            <Metric
              key={i}
              label={fan.name.toUpperCase()}
              value={number(fan.rpm, 0)}
              unit="RPM"
            />
          ))}
        </div>
        <p className="telemetry-caption">
          {metrics?.cpuName || "CPU model unavailable"} ·{" "}
          {metrics?.logicalProcessors || "—"} logical CPUs. I/O includes file,
          network and device transfers. Graphics-driver counters may be
          unavailable.
        </p>
      </details>
      <details className="sensor-setup">
        <summary>
          <Thermometer size={17} />
          Temperature setup
          <ChevronDown size={17} />
        </summary>
        <p>
          Windows does not expose reliable CPU temperature on every PC. Install
          and run LibreHardwareMonitor from its official project, enable its WMI
          provider if needed, and keep it running. Playframe reads its local
          sensors every five seconds. Some sensors require administrator access
          in the sensor app.
        </p>
        <button
          disabled={!isDesktop}
          onClick={() => void run(() => invoke("sensor_help"))}
        >
          Open official sensor downloads
        </button>
        <p>
          No sensor drivers are installed or started by Playframe. An
          unavailable sensor displays —.
        </p>
      </details>
      <footer className="telemetry-footer">
        <label>
          Refresh
          <select
            aria-label="Performance refresh interval"
            value={interval}
            onChange={(e) => setIntervalMs(Number(e.target.value))}
          >
            <option value={1000}>1 second</option>
            <option value={2000}>2 seconds</option>
            <option value={5000}>5 seconds</option>
          </select>
        </label>
        <button onClick={() => setPaused((v) => !v)}>
          {paused ? "Resume readings" : "Pause readings"}
        </button>
        <label className="telemetry-impact">
          <input
            type="checkbox"
            aria-label="Low impact mode"
            checked={impact.enabled}
            disabled={!isDesktop || busy}
            onChange={(e) =>
              void run(() =>
                invoke("set_impact_mode", { enabled: e.target.checked }),
              )
            }
          />
          Low impact
        </label>
        <span>{cost ? `${Math.round(cost)} ms / sample` : "On demand"}</span>
      </footer>
      <div className="telemetry-system-actions">
        <button
          disabled={!isDesktop || busy}
          onClick={() =>
            void run(() => invoke("open_system_panel", { panel: "game-mode" }))
          }
        >
          Windows Game Mode
        </button>
        <button
          disabled={!isDesktop || busy}
          onClick={() => void run(() => invoke("stop_controller_mapping"))}
        >
          Stop controller mapping
        </button>
      </div>
      <p className="telemetry-caption">
        Panel sampling pauses when closed. A pinned HUD keeps updating until
        hidden or the game exits. A standalone capture lasts 60 seconds. Low
        impact reduces Playframe’s own background work; an FPS increase is not
        guaranteed.
      </p>
    </div>
  );
}
