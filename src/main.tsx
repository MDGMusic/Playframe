import React from "react";
import { isChromeApp } from "./platform";
import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./bridge";
import Maintenance from "./Maintenance";
const report = (message: string) => {
  if (isDesktop)
    void invoke("report_client_error", {
      message: message.slice(0, 4000),
    }).catch(() => {});
};
window.addEventListener("error", (event) =>
  report(event.error?.stack || event.message),
);
window.addEventListener("unhandledrejection", (event) =>
  report(String(event.reason?.stack || event.reason)),
);
import { createRoot } from "react-dom/client";
const App = React.lazy(() => import("./App"));
const InstallSite = React.lazy(() => import("./InstallSite"));
const chromeDashboard =
  new URLSearchParams(location.search).has("app") ||
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone;
const QuickOverlay = React.lazy(() => import("./QuickOverlay"));
const BuiltinPlayer = React.lazy(() => import("./BuiltinPlayer"));
const PerformanceHUD = React.lazy(() => import("./PerformanceHUD"));
import "./styles.css";
if (isChromeApp && "serviceWorker" in navigator) {
  window.addEventListener(
    "load",
    () =>
      void navigator.serviceWorker
        .register(
          new URL("sw.js", new URL(import.meta.env.BASE_URL, location.origin))
            .href,
          { updateViaCache: "none" },
        )
        .catch((error) =>
          console.warn("Offline setup could not finish", error),
        ),
  );
}

if (new URLSearchParams(location.search).has("hud"))
  document.documentElement.classList.add("hud-document");

class ErrorBoundary extends React.Component<
  React.PropsWithChildren,
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    report(error.stack + "\n" + info.componentStack);
  }
  render() {
    if (this.state.error && new URLSearchParams(location.search).has("hud"))
      return null;
    return this.state.error ? (
      <main
        style={{
          padding: 64,
          color: "#eaf4ff",
          background: "#0a1020",
          minHeight: "100vh",
          fontFamily: "Segoe UI,sans-serif",
        }}
      >
        <h1>Something interrupted your session.</h1>
        <p>{this.state.error}</p>
        <button onClick={() => location.reload()}>Reload Playframe</button>
        {new URLSearchParams(location.search).has("overlay") ? (
          <button
            onClick={() =>
              void invoke("overlay_action", { action: "hide" }).catch(() => {})
            }
          >
            Close Quick Access
          </button>
        ) : (
          !isChromeApp &&
          !new URLSearchParams(location.search).has("player") && (
            <Maintenance onRestored={() => location.reload()} />
          )
        )}
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <React.Suspense
      fallback={
        new URLSearchParams(location.search).has("hud") ? null : (
          <div className="boot-screen" role="status">
            Loading Playframe…
          </div>
        )
      }
    >
      {new URLSearchParams(location.search).has("hud") ? (
        <PerformanceHUD />
      ) : new URLSearchParams(location.search).has("player") ? (
        <BuiltinPlayer />
      ) : new URLSearchParams(location.search).has("overlay") ? (
        <QuickOverlay />
      ) : isChromeApp && !chromeDashboard ? (
        <InstallSite />
      ) : (
        <App />
      )}
    </React.Suspense>
  </ErrorBoundary>,
);
