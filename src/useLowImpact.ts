import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./bridge";
export function useLowImpact() {
  const [enabled, setEnabled] = useState(false),
    [hidden, setHidden] = useState(document.hidden),
    [inactive, setInactive] = useState(document.hidden || !document.hasFocus());
  useEffect(() => {
    const visibility = () => {
      setHidden(document.hidden);
      setInactive(document.hidden || !document.hasFocus());
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", visibility);
    window.addEventListener("blur", visibility);
    let off: (() => void) | undefined,
      disposed = false;
    if (isDesktop) {
      void invoke<boolean>("impact_status")
        .then(setEnabled)
        .catch(() => {});
      void listen<boolean>("impact-mode", (e) => setEnabled(e.payload)).then(
        (fn) => {
          if (disposed) fn();
          else off = fn;
        },
      );
    }
    return () => {
      disposed = true;
      off?.();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("focus", visibility);
      window.removeEventListener("blur", visibility);
    };
  }, []);
  return { enabled, inactive, hidden };
}
