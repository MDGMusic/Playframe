// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
vi.mock("../src/bridge", () => ({
  isDesktop: true,
  artUrl: (path: string) => path,
}));
import OverlayTools from "../src/OverlayTools";
import { useLowImpact } from "../src/useLowImpact";
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  clearMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("polls only while the performance panel is mounted and sampling is enabled", async () => {
  const calls: string[] = [];
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: false,
  });
  mockIPC(
    (cmd) => {
      calls.push(cmd);
      if (cmd === "performance_targets") return [];
      if (cmd === "impact_status") return false;
      if (cmd === "telemetry_snapshot")
        return {
          cpuPercent: 12,
          memoryUsedMb: 4096,
          memoryTotalMb: 16384,
          commitUsedMb: 5000,
          commitLimitMb: 32000,
          logicalProcessors: 8,
          game: null,
          sensors: { fans: [] },
          frames: {
            fps: null,
            running: false,
            status: "Frame capture is off.",
          },
        };
    },
    { shouldMockEvents: true },
  );
  vi.useFakeTimers();
  await act(async () =>
    root.render(
      <OverlayTools panel="performance" entries={[]} onLaunch={() => {}} />,
    ),
  );
  expect(host.textContent).toContain("12.0");
  await act(async () => vi.advanceTimersByTime(2000));
  expect(calls.filter((c) => c === "telemetry_snapshot")).toHaveLength(2);
  expect(calls).not.toContain("start_frame_capture");
  const pause = Array.from(host.querySelectorAll("button")).find(
    (b) => b.textContent === "Pause readings",
  )!;
  await act(async () => pause.click());
  await act(async () => vi.advanceTimersByTime(10000));
  expect(calls.filter((c) => c === "telemetry_snapshot")).toHaveLength(2);
  await act(async () => pause.click());
  expect(calls.filter((c) => c === "telemetry_snapshot")).toHaveLength(3);
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => vi.advanceTimersByTime(60000));
  expect(calls.filter((c) => c === "telemetry_snapshot")).toHaveLength(3);
});
it("tracks native low-impact changes and focus for inactive rendering without polling", async () => {
  let focused = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: false,
  });
  mockIPC((cmd) => (cmd === "impact_status" ? false : undefined), {
    shouldMockEvents: true,
  });
  function Probe() {
    const state = useLowImpact();
    return <output>{JSON.stringify(state)}</output>;
  }
  await act(async () => root.render(<Probe />));
  expect(JSON.parse(host.textContent!)).toEqual({
    enabled: false,
    inactive: false,
    hidden: false,
  });
  await act(async () => emit("impact-mode", true));
  focused = false;
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(JSON.parse(host.textContent!)).toEqual({
    enabled: true,
    inactive: true,
    hidden: false,
  });
  focused = true;
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(JSON.parse(host.textContent!)).toEqual({
    enabled: true,
    inactive: false,
    hidden: false,
  });
  await act(async () => emit("impact-mode", false));
  expect(JSON.parse(host.textContent!)).toEqual({
    enabled: false,
    inactive: false,
    hidden: false,
  });
});
