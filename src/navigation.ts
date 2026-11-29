import { useEffect, useRef, useState } from "react";
import type { Settings } from "./types";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export function directionalScore(
  origin: Rect,
  target: Rect,
  direction: string,
): number {
  const dx = target.left + target.width / 2 - origin.left - origin.width / 2;
  const dy = target.top + target.height / 2 - origin.top - origin.height / 2;
  const horizontal = direction === "ArrowLeft" || direction === "ArrowRight";
  const forward =
    (horizontal ? dx : dy) *
    (direction === "ArrowLeft" || direction === "ArrowUp" ? -1 : 1);
  if (forward < 5) return Infinity;
  const cross = Math.abs(horizontal ? dy : dx);
  const aligned = horizontal
    ? target.top < origin.top + origin.height &&
      target.top + target.height > origin.top
    : target.left < origin.left + origin.width &&
      target.left + target.width > origin.left;
  return forward + cross * (aligned ? 0.3 : 4);
}
const selector =
  'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]';
function focusables(): HTMLElement[] {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="dialog"][aria-modal="true"]',
    ),
  );
  const root = dialogs.at(-1) || document;
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (el) =>
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden" &&
      !el.closest("[inert]"),
  );
}
function moveFocus(direction: string) {
  const elements = focusables();
  if (!elements.length) return;
  const active = document.activeElement as HTMLElement;
  if (!elements.includes(active)) {
    elements[0].focus();
    return;
  }
  const origin = active.getBoundingClientRect();
  const target = elements
    .filter((el) => el !== active)
    .map((el) => ({
      el,
      score: directionalScore(origin, el.getBoundingClientRect(), direction),
    }))
    .sort((a, b) => a.score - b.score)[0];
  if (target && Number.isFinite(target.score)) {
    target.el.focus({ preventScroll: true });
    target.el.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
}
export function useConsoleNavigation(
  settings: Settings,
  onBack: () => void,
  onNavigate?: (direction: -1 | 1) => void,
) {
  const [controllerConnected, setControllerConnected] = useState(false);
  const [inputMode, setInputMode] = useState<
    "mouse" | "keyboard" | "controller"
  >("mouse");
  useEffect(() => {
    document.documentElement.dataset.inputMode = inputMode;
  }, [inputMode]);
  const latest = useRef({ settings, onBack, onNavigate });
  latest.current = { settings, onBack, onNavigate };
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement;
      const editing = active?.matches(
        "input,textarea,select,[contenteditable=true]",
      );
      setInputMode("keyboard");
      if (e.key === "Escape") {
        e.preventDefault();
        latest.current.onBack();
        return;
      }
      if (
        e.key === "Tab" &&
        document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        const items = focusables();
        if (!items.length) return;
        const first = items[0],
          last = items.at(-1)!;
        if (e.shiftKey && (active === first || !items.includes(active))) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (active === last || !items.includes(active))
        ) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (!editing && e.key.startsWith("Arrow")) {
        e.preventDefault();
        moveFocus(e.key);
      }
    };
    const pointer = () => setInputMode("mouse");
    window.addEventListener("keydown", keyboard);
    window.addEventListener("pointerdown", pointer);
    let raf = 0,
      idleTimer: number | undefined,
      lastDirection = "",
      lastMove = 0,
      lastButtons: boolean[] = [],
      connected = false;
    const poll = (now: number) => {
      if (
        document.hidden ||
        !document.hasFocus() ||
        !latest.current.settings.controllerEnabled
      ) {
        return;
      }
      const pad = Array.from(navigator.getGamepads?.() || []).find(
        (p) => p?.connected && p.mapping === "standard",
      );
      if (Boolean(pad) !== connected) {
        connected = Boolean(pad);
        setControllerConnected(connected);
      }
      if (pad) {
        const button = (index: number) => Boolean(pad.buttons[index]?.pressed);
        const dead = latest.current.settings.controllerDeadzone;
        const x = pad.axes[0] || 0,
          y = pad.axes[1] || 0;
        const direction = button(12)
          ? "ArrowUp"
          : button(13)
            ? "ArrowDown"
            : button(14)
              ? "ArrowLeft"
              : button(15)
                ? "ArrowRight"
                : Math.max(Math.abs(x), Math.abs(y)) > dead
                  ? Math.abs(x) > Math.abs(y)
                    ? x < 0
                      ? "ArrowLeft"
                      : "ArrowRight"
                    : y < 0
                      ? "ArrowUp"
                      : "ArrowDown"
                  : "";
        if (
          direction &&
          (direction !== lastDirection ||
            now - lastMove > (lastMove === 0 ? 350 : 170))
        ) {
          setInputMode("controller");
          const active = document.activeElement as HTMLInputElement;
          if (
            active?.matches('input[type="range"]') &&
            (direction === "ArrowLeft" || direction === "ArrowRight")
          ) {
            const delta = direction === "ArrowLeft" ? -1 : 1;
            const setter = Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            )?.set;
            setter?.call(
              active,
              String(
                Math.min(
                  Number(active.max) || 100,
                  Math.max(
                    Number(active.min) || 0,
                    Number(active.value) + delta * (Number(active.step) || 1),
                  ),
                ),
              ),
            );
            active.dispatchEvent(new Event("input", { bubbles: true }));
            active.dispatchEvent(new Event("change", { bubbles: true }));
          } else if (
            active?.matches("select") &&
            (direction === "ArrowUp" || direction === "ArrowDown")
          ) {
            const select = active as unknown as HTMLSelectElement;
            const delta = direction === "ArrowUp" ? -1 : 1;
            select.selectedIndex = Math.min(
              select.options.length - 1,
              Math.max(0, select.selectedIndex + delta),
            );
            select.dispatchEvent(new Event("change", { bubbles: true }));
          } else moveFocus(direction);
          lastMove = now;
        }
        if (!direction) lastMove = 0;
        lastDirection = direction;
        const a = latest.current.settings.controllerSwapAB ? 1 : 0,
          b = latest.current.settings.controllerSwapAB ? 0 : 1;
        for (const index of [a, b, 4, 5]) {
          if (button(index) && !lastButtons[index]) {
            setInputMode("controller");
            if (index === a) {
              const active = document.activeElement as HTMLElement;
              if (active && focusables().includes(active)) active.click();
              else focusables()[0]?.focus();
            } else if (index === b) latest.current.onBack();
            else if (
              !document.querySelector('[role="dialog"][aria-modal="true"]')
            )
              latest.current.onNavigate?.(index === 4 ? -1 : 1);
          }
        }
        lastButtons = pad.buttons.map((b) => b.pressed);
      } else {
        lastButtons = [];
        lastDirection = "";
      }
      if (pad) raf = requestAnimationFrame(poll);
      else
        idleTimer = window.setTimeout(() => {
          raf = requestAnimationFrame(poll);
        }, 250);
    };
    const resume = () => {
      cancelAnimationFrame(raf);
      clearTimeout(idleTimer);
      if (!document.hidden && document.hasFocus())
        raf = requestAnimationFrame(poll);
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("gamepadconnected", resume);
    raf = requestAnimationFrame(poll);
    const observer = new MutationObserver(() => {
      const modal = document.querySelector(
        '[role="dialog"][aria-modal="true"]',
      );
      if (modal && !modal.contains(document.activeElement)) {
        focusables()[0]?.focus();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(idleTimer);
      observer.disconnect();
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("pointerdown", pointer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("gamepadconnected", resume);
    };
  }, [settings.controllerEnabled]);
  return { controllerConnected, inputMode };
}
