import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./bridge";
type Session = {
  id: string;
  name: string;
  status: string;
  pid?: number;
  message: string;
};
export default function SessionStatus() {
  const [rows, setRows] = useState<Session[]>([]);
  useEffect(() => {
    if (!isDesktop) return;
    let off: (() => void) | undefined,
      done = false;
    const refresh = () => {
      if (document.hidden || done) return;
      void invoke<Session[]>("game_sessions")
        .then((v) => {
          if (!done) setRows(v || []);
        })
        .catch(() => {});
    };
    refresh();
    void listen("game-session", refresh).then((fn) => {
      if (done) fn();
      else off = fn;
    });
    const exit = listen("entry-exited", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      done = true;
      off?.();
      void exit.then((fn) => fn());
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!rows.length) return null;
  return (
    <div className="session-status" aria-label="Game sessions">
      {rows.map((s) => (
        <div key={s.id} className={`session-${s.status}`}>
          <i />
          <span>
            <strong>{s.name}</strong>
            <small>
              {s.status === "running" ? "Playing · session tracked" : s.message}
            </small>
          </span>
          {s.status === "unconfirmed" && (
            <button
              onClick={() =>
                void invoke("forget_session", { id: s.id }).then(() =>
                  setRows((r) => r.filter((v) => v.id !== s.id)),
                )
              }
            >
              Dismiss
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
