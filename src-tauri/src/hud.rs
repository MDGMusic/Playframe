//! A separate, non-activating, click-through window. Nothing is injected into games.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use windows_sys::Win32::{Foundation::*, UI::WindowsAndMessaging::*};
pub const HIDE_SHORTCUT: &str = "Ctrl+Shift+F10";
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub corner: String,
    pub expanded: bool,
    pub opacity: u8,
    pub refresh_ms: u64,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            corner: "top-left".into(),
            expanded: false,
            opacity: 90,
            refresh_ms: 2000,
        }
    }
}
impl Config {
    pub(crate) fn validate(&self) -> Result<(), String> {
        if !["top-left", "top-right", "bottom-left", "bottom-right"].contains(&self.corner.as_str())
            || !(55..=100).contains(&self.opacity)
            || ![1000, 2000, 5000].contains(&self.refresh_ms)
        {
            return Err("Invalid HUD settings.".into());
        }
        Ok(())
    }
    fn height(&self) -> f64 {
        if self.expanded {
            258.0
        } else {
            142.0
        }
    }
}
struct Session {
    id: u64,
    pid: u32,
    created: u64,
    config: Config,
    stop: Arc<AtomicBool>,
    heartbeat: Instant,
    ready: bool,
    latest: Value,
    capture_error: Option<String>,
}
#[derive(Default)]
pub struct HudState {
    session: Mutex<Option<Session>>,
    sequence: AtomicU64,
    shortcut_error: Mutex<Option<String>>,
}
pub fn setup(app: &tauri::AppHandle) {
    app.manage(HudState::default());
    if let Err(error) = app
        .global_shortcut()
        .on_shortcut(HIDE_SHORTCUT, |app, _, event| {
            if event.state() == ShortcutState::Pressed {
                hide(app);
            }
        })
    {
        *app.state::<HudState>().shortcut_error.lock().unwrap() = Some(error.to_string());
    }
}
fn status(app: &tauri::AppHandle) -> Value {
    let state = app.state::<HudState>();
    let session = state.session.lock().unwrap();
    match session.as_ref() {
        Some(s) => {
            json!({"enabled":true,"pid":s.pid,"config":s.config,"metrics":s.latest,"captureError":s.capture_error,"hideShortcut":HIDE_SHORTCUT,"shortcutError":*state.shortcut_error.lock().unwrap()})
        }
        None => {
            json!({"enabled":false,"config":Config::default(),"hideShortcut":HIDE_SHORTCUT,"shortcutError":*state.shortcut_error.lock().unwrap()})
        }
    }
}
#[tauri::command]
pub fn performance_hud_status(app: tauri::AppHandle) -> Value {
    status(&app)
}
#[tauri::command]
pub fn performance_hud_heartbeat(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    if window.label() != "performance-hud" {
        return Err("Only the performance HUD can report its renderer health.".into());
    }
    if let Some(s) = app
        .state::<HudState>()
        .session
        .lock()
        .map_err(|_| "HUD unavailable")?
        .as_mut()
    {
        s.heartbeat = Instant::now();
        s.ready = true;
    }
    Ok(status(&app))
}
pub fn hide(app: &tauri::AppHandle) {
    let removed = app
        .try_state::<HudState>()
        .and_then(|state| state.session.lock().unwrap().take());
    if let Some(s) = removed.as_ref() {
        s.stop.store(true, Ordering::SeqCst);
    }
    // Hide immediately, even if the renderer is frozen or the sampler is still busy.
    if let Some(window) = app.get_webview_window("performance-hud") {
        let _ = window.hide();
        let _ = window.emit("hud-state", json!({"enabled":false}));
    }
    if removed.is_some() {
        crate::telemetry::stop(app);
    }
    let _ = app.emit("hud-changed", false);
}
fn corner_position(
    corner: &str,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    width: u32,
    height: u32,
    margin: i32,
) -> (i32, i32) {
    let right = corner.ends_with("right");
    let bottom = corner.starts_with("bottom");
    (
        x + if right {
            (w as i64 - width as i64 - margin as i64).max(margin as i64) as i32
        } else {
            margin
        },
        y + if bottom {
            (h as i64 - height as i64 - margin as i64).max(margin as i64) as i32
        } else {
            margin
        },
    )
}
struct GameWindow {
    pid: u32,
    rect: Option<RECT>,
    area: i64,
}
unsafe extern "system" fn locate(hwnd: HWND, param: LPARAM) -> i32 {
    let data = &mut *(param as *mut GameWindow);
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == data.pid && IsWindowVisible(hwnd) != 0 && IsIconic(hwnd) == 0 {
        let mut rect = std::mem::zeroed();
        if GetWindowRect(hwnd, &mut rect) != 0 {
            let area = (rect.right - rect.left) as i64 * (rect.bottom - rect.top) as i64;
            if area > data.area {
                data.rect = Some(rect);
                data.area = area;
            }
        }
    }
    1
}
fn place(app: &tauri::AppHandle, pid: u32, config: &Config) -> Result<(), String> {
    let window = app
        .get_webview_window("performance-hud")
        .ok_or("HUD window unavailable")?;
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let mut game = GameWindow {
        pid,
        rect: None,
        area: 0,
    };
    unsafe {
        EnumWindows(Some(locate), &mut game as *mut _ as LPARAM);
    }
    let selected = game
        .rect
        .and_then(|rect| {
            let (cx, cy) = (
                rect.left as i64 + (rect.right - rect.left) as i64 / 2,
                rect.top as i64 + (rect.bottom - rect.top) as i64 / 2,
            );
            monitors
                .iter()
                .find(|m| {
                    cx >= m.position().x as i64
                        && cy >= m.position().y as i64
                        && cx < m.position().x as i64 + m.size().width as i64
                        && cy < m.position().y as i64 + m.size().height as i64
                })
                .cloned()
        })
        .or_else(|| {
            app.get_webview_window("overlay")
                .and_then(|w| w.current_monitor().ok().flatten())
        })
        .or_else(|| monitors.first().cloned())
        .ok_or("No display available")?;
    let scale = selected.scale_factor();
    let area = selected.work_area();
    let width = (304.0 * scale).round() as u32;
    let height = (config.height() * scale).round() as u32;
    let (x, y) = corner_position(
        &config.corner,
        area.position.x,
        area.position.y,
        area.size.width,
        area.size.height,
        width,
        height,
        (18.0 * scale).round() as i32,
    );
    window
        .set_size(tauri::LogicalSize::new(304.0, config.height()))
        .map_err(|e| e.to_string())?;
    window
        .set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}
pub fn create_window(app: &tauri::AppHandle, config: &Config) -> Result<(), String> {
    if app.get_webview_window("performance-hud").is_none() {
        let window = tauri::WebviewWindowBuilder::new(
            app,
            "performance-hud",
            tauri::WebviewUrl::App("index.html?hud=1".into()),
        )
        .title("Playframe performance HUD")
        .inner_size(304.0, config.height())
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focusable(false)
        .focused(false)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?;
        window
            .set_ignore_cursor_events(true)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub async fn set_performance_hud(
    enabled: bool,
    pid: Option<u32>,
    config: Option<Config>,
    app: tauri::AppHandle,
) -> Result<Value, String> {
    if !enabled {
        hide(&app);
        return Ok(status(&app));
    }
    let config = config.unwrap_or_default();
    config.validate()?;
    let pid = pid.ok_or("Choose a running game first.")?;
    let created = crate::telemetry::process_identity(pid)?;
    // Repositioning or changing density must not restart an active frame capture.
    let same = {
        let state = app.state::<HudState>();
        let mut lock = state.session.lock().map_err(|_| "HUD unavailable")?;
        if let Some(s) = lock
            .as_mut()
            .filter(|s| s.pid == pid && s.created == created)
        {
            s.config = config.clone();
            true
        } else {
            false
        }
    };
    if same {
        place(&app, pid, &config)?;
        let value = status(&app);
        if let Some(w) = app.get_webview_window("performance-hud") {
            let _ = w.emit("hud-state", &value);
        }
        return Ok(value);
    }
    hide(&app);
    create_window(&app, &config)?;
    place(&app, pid, &config)?;
    let capture_error = crate::telemetry::start_capture(pid, app.clone(), true)
        .await
        .err();
    let stop = Arc::new(AtomicBool::new(false));
    let state = app.state::<HudState>();
    let id = state.sequence.fetch_add(1, Ordering::SeqCst);
    *state.session.lock().map_err(|_| "HUD unavailable")? = Some(Session {
        id,
        pid,
        created,
        config,
        stop: stop.clone(),
        heartbeat: Instant::now(),
        ready: false,
        latest: Value::Null,
        capture_error,
    });
    let value = status(&app);
    let window = app
        .get_webview_window("performance-hud")
        .ok_or("HUD window unavailable")?;
    let _ = window.emit("hud-state", &value);
    let _ = app.emit("hud-changed", true);
    // Showing is deferred until the renderer heartbeat. A broken page never covers the game.
    std::thread::spawn(move || {
        while !stop.load(Ordering::SeqCst) {
            let (ready, delay, healthy) = {
                let state = app.state::<HudState>();
                let lock = state.session.lock().unwrap();
                let Some(s) = lock.as_ref().filter(|s| s.id == id) else {
                    break;
                };
                (
                    s.ready,
                    s.config.refresh_ms,
                    s.heartbeat.elapsed() < Duration::from_secs(20),
                )
            };
            if !healthy || crate::telemetry::process_identity(pid).ok() != Some(created) {
                hide(&app);
                break;
            }
            if ready {
                let metrics = crate::telemetry::shared_snapshot(Some(pid), &app);
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                // Serialize showing with hide(): a final sample cannot resurrect a hidden HUD.
                let state = app.state::<HudState>();
                let mut guard = state.session.lock().unwrap();
                let Some(s) = guard
                    .as_mut()
                    .filter(|s| s.id == id && !stop.load(Ordering::SeqCst))
                else {
                    break;
                };
                if let Ok(metrics) = metrics {
                    s.latest = metrics;
                }
                let packet = json!({"enabled":true,"pid":s.pid,"config":s.config,"metrics":s.latest,"captureError":s.capture_error});
                if let Some(w) = app.get_webview_window("performance-hud") {
                    let _ = w.emit("hud-state", packet);
                    let _ = w.show();
                }
            }
            for _ in 0..(if ready { delay } else { 200 }) / 100 {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    });
    Ok(value)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn corners_handle_negative_monitor_origins_and_small_displays() {
        assert_eq!(
            corner_position("top-left", -1920, 0, 1920, 1080, 304, 142, 18),
            (-1902, 18)
        );
        assert_eq!(
            corner_position("bottom-right", -1920, 0, 1920, 1040, 304, 142, 18),
            (-322, 880)
        );
        assert_eq!(
            corner_position("bottom-right", 0, 0, 200, 100, 304, 142, 18),
            (18, 18)
        );
    }
    #[test]
    fn hud_config_is_bounded_and_opt_in() {
        let mut c = Config::default();
        assert!(c.validate().is_ok());
        c.corner = "center".into();
        assert!(c.validate().is_err());
        c = Config::default();
        c.opacity = 0;
        assert!(c.validate().is_err());
        c = Config::default();
        c.refresh_ms = 1;
        assert!(c.validate().is_err());
    }
}
