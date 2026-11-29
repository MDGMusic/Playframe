import { useEffect, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Pin, PinOff } from "lucide-react";
import { isDesktop } from "./bridge";
import { defaultHud, type HudStatus, type HudConfig } from "./PerformanceHUD";
export default function HudControls({
  pid,
  onChange,
}: {
  pid: number | null;
  onChange: (enabled: boolean) => void;
}) {
  const [hud, setHud] = useState<HudStatus>({
      enabled: false,
      config: defaultHud,
    }),
    [config, setConfig] = useState(defaultHud),
    [automatic, setAutomatic] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    if (!isDesktop) return;
    const value = await invoke<HudStatus>("performance_hud_status");
    if (value) {
      setHud(value);
      setConfig(value.config || defaultHud);
      onChange(value.enabled);
    }
  };
  useEffect(() => {
    void load().catch((e) => setError(String(e)));
    let off: (() => void) | undefined,
      done = false;
    if (isDesktop)
      void listen("hud-changed", () => void load()).then((fn) => {
        if (done) fn();
        else off = fn;
      });
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!isDesktop || !pid) return;
    let done = false;
    void invoke<{ config: HudConfig; autoPin: boolean }>(
      "game_hud_preferences",
      { pid },
    )
      .then((p) => {
        if (!done) {
          setAutomatic(p?.autoPin || false);
          if (!hud.enabled) setConfig(p?.config || defaultHud);
        }
      })
      .catch((e) => setError(String(e)));
    return () => {
      done = true;
    };
  }, [pid]);
  const remember = async (next: HudConfig, auto = automatic) => {
    const target = hud.enabled ? hud.pid : pid;
    if (target && isDesktop)
      await invoke("save_game_hud_preferences", {
        pid: target,
        config: next,
        autoPin: auto,
      });
  };
  const update = async (enabled: boolean, next = config) => {
    setBusy(true);
    setError("");
    try {
      const value = await invoke<HudStatus>("set_performance_hud", {
        enabled,
        pid: hud.enabled ? hud.pid : pid,
        config: next,
      });
      await remember(next);
      setHud(value);
      onChange(value.enabled);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const patch = (values: Partial<HudConfig>) => {
    const next = { ...config, ...values };
    setConfig(next);
    if (hud.enabled) void update(true, next);
    else void remember(next).catch((e) => setError(String(e)));
  };
  return (
    <section
      className="hud-controls"
      aria-label="In-game performance HUD settings"
    >
      <div className="hud-controls-heading">
        <div>
          <span className="telemetry-eyebrow">IN-GAME DISPLAY</span>
          <h3>Performance HUD</h3>
        </div>
        <button
          className={hud.enabled ? "hud-hide" : "hud-pin"}
          disabled={!isDesktop || busy || (!hud.enabled && !pid)}
          onClick={() => void update(!hud.enabled)}
        >
          {hud.enabled ? <PinOff size={15} /> : <Pin size={15} />}
          {busy ? "Updating…" : hud.enabled ? "Hide HUD" : "Pin over game"}
        </button>
      </div>
      <label className="auto-hud-choice">
        <input
          type="checkbox"
          checked={automatic}
          disabled={!pid || busy || !isDesktop}
          onChange={(e) => {
            const value = e.target.checked;
            setAutomatic(value);
            void remember(config, value).catch((e) => setError(String(e)));
          }}
        />
        <span>
          Show HUD automatically for this game
          <small>Remembers this corner, detail level and refresh rate.</small>
        </span>
      </label>
      <div className="hud-options">
        <fieldset>
          <legend>Screen corner</legend>
          <div className="hud-corners">
            {[
              { value: "top-left", label: "Top left", icon: "↖" },
              { value: "top-right", label: "Top right", icon: "↗" },
              { value: "bottom-left", label: "Bottom left", icon: "↙" },
              { value: "bottom-right", label: "Bottom right", icon: "↘" },
            ].map((c) => (
              <button
                key={c.value}
                aria-label={`HUD ${c.label.toLowerCase()}`}
                aria-pressed={config.corner === c.value}
                disabled={busy}
                onClick={() => patch({ corner: c.value })}
              >
                <span>{c.icon}</span>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Detail level
          <select
            aria-label="HUD detail level"
            value={config.expanded ? "detailed" : "compact"}
            disabled={busy}
            onChange={(e) => patch({ expanded: e.target.value === "detailed" })}
          >
            <option value="compact">Compact</option>
            <option value="detailed">Detailed + graph</option>
          </select>
        </label>
        <label>
          Update every
          <select
            aria-label="HUD refresh interval"
            value={config.refreshMs}
            disabled={busy}
            onChange={(e) => patch({ refreshMs: Number(e.target.value) })}
          >
            <option value={1000}>1 second</option>
            <option value={2000}>2 seconds</option>
            <option value={5000}>5 seconds</option>
          </select>
        </label>
        <label className="hud-opacity">
          Background <b>{config.opacity}%</b>
          <input
            aria-label="HUD background opacity"
            type="range"
            min={55}
            max={100}
            value={config.opacity}
            disabled={busy}
            style={
              {
                "--range-progress": `${((config.opacity - 55) / 45) * 100}%`,
              } as CSSProperties
            }
            onChange={(e) =>
              setConfig((v) => ({ ...v, opacity: Number(e.target.value) }))
            }
            onPointerUp={() => {
              if (hud.enabled) void update(true);
              else void remember(config).catch((e) => setError(String(e)));
            }}
            onKeyUp={(e) => {
              if (
                hud.enabled &&
                ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
              )
                void update(true);
            }}
          />
        </label>
      </div>
      <p className="telemetry-caption">
        Click-through. Stays over your game after this menu closes.{" "}
        {hud.shortcutError
          ? "Hide it here or from the tray menu."
          : "Ctrl+Shift+F10 hides it."}{" "}
        Use borderless or windowed mode.
      </p>
      {(error || hud.captureError || hud.shortcutError) && (
        <p className="overlay-error" role="alert">
          {error ||
            hud.captureError ||
            (hud.shortcutError &&
              "The HUD hide shortcut is in use by another app. Quick Access and the tray menu can still hide it.")}
        </p>
      )}
    </section>
  );
}
