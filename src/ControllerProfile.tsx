import type { Entry, InputProfile } from "./types";
import { useState } from "react";
export const mappingButtons = [
  ["a", "A / Cross"],
  ["b", "B / Circle"],
  ["x", "X / Square"],
  ["y", "Y / Triangle"],
  ["lb", "Left shoulder"],
  ["rb", "Right shoulder"],
  ["lt", "Left trigger"],
  ["rt", "Right trigger"],
  ["l3", "Left stick click"],
  ["r3", "Right stick click"],
  ["up", "D-pad up"],
  ["down", "D-pad down"],
  ["left", "D-pad left"],
  ["right", "D-pad right"],
  ["back", "Back / View"],
  ["start", "Start / Menu"],
];
export const defaultProfile: InputProfile = {
  enabled: false,
  offlineConfirmed: false,
  leftStick: true,
  rightStick: true,
  deadzone: 0.25,
  mouseSpeed: 800,
  bindings: {
    a: "Space",
    b: "Escape",
    x: "E",
    y: "R",
    lb: "Q",
    rb: "F",
    lt: "mouse-right",
    rt: "mouse-left",
    l3: "Shift",
    r3: "Ctrl",
    up: "1",
    down: "2",
    left: "3",
    right: "4",
    back: "Tab",
    start: "Enter",
  },
};
const keys = [
  "none",
  "mouse-left",
  "mouse-right",
  "mouse-middle",
  "Space",
  "Enter",
  "Escape",
  "Tab",
  "Shift",
  "Ctrl",
  "Alt",
  "Up",
  "Down",
  "Left",
  "Right",
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
];
export function controllerLabel(e: Entry) {
  if (e.romLaunchMode === "builtin" || e.controllerSupport === "native")
    return "Native controller · Game handles input";
  if (e.inputProfile?.enabled) return "Keyboard & mouse · Mapping enabled";
  if (e.controllerSupport === "keyboard")
    return "Keyboard & mouse · Mapping available";
  return "Controller support · Not specified";
}
export function ControllerBadge({ entry }: { entry: Entry }) {
  return entry.kind === "game" ? (
    <span className="controller-badge">◈ {controllerLabel(entry)}</span>
  ) : null;
}
export default function ControllerProfile({
  entry,
  onSave,
  onClose,
}: {
  entry: Entry;
  onSave: (entry: Entry) => void;
  onClose: () => void;
}) {
  const [support, setSupport] = useState(entry.controllerSupport || "unknown"),
    [profile, setProfile] = useState<InputProfile>({
      ...defaultProfile,
      ...entry.inputProfile,
      bindings: { ...defaultProfile.bindings, ...entry.inputProfile?.bindings },
    });
  const direct = /\.exe$/i.test(entry.target) && !entry.romPath;
  const patch = (p: Partial<InputProfile>) =>
    setProfile((s) => ({ ...s, ...p }));
  return (
    <div className="profile-editor">
      <p className="info-note">
        Native controller support stays in the game. Mapping is an opt-in
        profile for offline keyboard/mouse games launched directly by their
        .exe. It does not bypass game protections or suppress the game's native
        controller input.
      </p>
      <label className="field">
        <span>Controller compatibility</span>
        <select
          value={support}
          onChange={(e) => {
            setSupport(e.target.value as typeof support);
            if (e.target.value === "native") patch({ enabled: false });
          }}
        >
          <option value="unknown">Not specified</option>
          <option value="native">Native controller — game handles input</option>
          <option value="keyboard">Keyboard & mouse — mapping available</option>
        </select>
      </label>
      <label className="profile-check">
        <input
          type="checkbox"
          checked={profile.offlineConfirmed}
          onChange={(e) =>
            patch({
              offlineConfirmed: e.target.checked,
              enabled: e.target.checked ? profile.enabled : false,
            })
          }
        />{" "}
        I will use this profile for offline play only
      </label>
      <label className="profile-check">
        <input
          type="checkbox"
          checked={profile.enabled}
          disabled={
            !direct || support === "native" || !profile.offlineConfirmed
          }
          onChange={(e) => patch({ enabled: e.target.checked })}
        />{" "}
        Enable mapping for this game when launched
      </label>
      {!direct && (
        <p className="info-note">
          To enable mapping, choose the actual game .exe in Manage. Launcher
          links, shortcuts and built-in emulators keep their own input handling.
        </p>
      )}
      <div className="profile-two">
        <label className="profile-check">
          <input
            type="checkbox"
            checked={profile.leftStick}
            onChange={(e) => patch({ leftStick: e.target.checked })}
          />{" "}
          Left stick → WASD
        </label>
        <label className="profile-check">
          <input
            type="checkbox"
            checked={profile.rightStick}
            onChange={(e) => patch({ rightStick: e.target.checked })}
          />{" "}
          Right stick → mouse
        </label>
        <label className="field">
          <span>Mouse speed (pixels / second)</span>
          <input
            type="number"
            min={100}
            max={2000}
            step={50}
            value={profile.mouseSpeed}
            onChange={(e) =>
              patch({
                mouseSpeed: Math.min(
                  2000,
                  Math.max(100, Number(e.target.value) || 100),
                ),
              })
            }
          />
        </label>
        <label className="field">
          <span>Stick deadzone</span>
          <input
            type="number"
            min={0.12}
            max={0.65}
            step={0.01}
            value={profile.deadzone}
            onChange={(e) =>
              patch({
                deadzone: Math.min(
                  0.65,
                  Math.max(0.12, Number(e.target.value) || 0.12),
                ),
              })
            }
          />
        </label>
      </div>
      <div className="mapping-grid">
        {mappingButtons.map(([id, label]) => (
          <label className="field" key={id}>
            <span>{label}</span>
            <select
              aria-label={`${label} mapping`}
              value={profile.bindings[id] || "none"}
              onChange={(e) =>
                patch({
                  bindings: { ...profile.bindings, [id]: e.target.value },
                })
              }
            >
              {keys.map((k) => (
                <option key={k} value={k}>
                  {k === "none" ? "Unassigned" : k}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="info-note">
        Press Back + Start together to stop mapping. Mapping releases its keys
        when you switch away, disconnect the controller, or close the tracked
        game. XInput-compatible controllers only. Some games reject simulated
        input; elevated or protected games may not work.
      </p>
      <div className="modal-actions">
        <button
          onClick={() =>
            setProfile({
              ...defaultProfile,
              bindings: { ...defaultProfile.bindings },
            })
          }
        >
          Reset profile
        </button>
        <button onClick={onClose}>Cancel</button>
        <button
          className="primary"
          onClick={() => {
            onSave({
              ...entry,
              controllerSupport: support as Entry["controllerSupport"],
              inputProfile: {
                ...profile,
                enabled:
                  direct &&
                  support !== "native" &&
                  profile.offlineConfirmed &&
                  profile.enabled,
              },
            });
            onClose();
          }}
        >
          Save controller profile
        </button>
      </div>
    </div>
  );
}
