use std::sync::Mutex;
use tauri::{Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const DEFAULT_SHORTCUT: &str = "Ctrl+Shift+Space";
pub struct OverlayState {
    pub shortcut: Mutex<String>,
    pub previous: Mutex<isize>,
}

pub fn toggle(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("overlay") {
        if window.is_visible().unwrap_or(false) {
            let _ = dismiss(app);
            return;
        }
        #[cfg(windows)]
        unsafe {
            use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow};
            let hwnd = GetForegroundWindow();
            if let Ok(mut previous) = app.state::<OverlayState>().previous.lock() {
                *previous = hwnd as isize;
            }
            let mut point = windows_sys::Win32::Foundation::POINT { x: 0, y: 0 };
            if GetCursorPos(&mut point) != 0 {
                if let Ok(monitors) = window.available_monitors() {
                    if let Some(m) = monitors.iter().find(|m| {
                        point.x >= m.position().x
                            && point.y >= m.position().y
                            && point.x < m.position().x + m.size().width as i32
                            && point.y < m.position().y + m.size().height as i32
                    }) {
                        let _ = window.set_fullscreen(false);
                        let _ = window.set_position(*m.position());
                        let _ = window.set_fullscreen(true);
                    }
                }
            }
        }
        let _ = window.show();
        let _ = window.set_always_on_top(true);
        let _ = window.set_focus();
        let _ = tauri::Emitter::emit(&window, "overlay-opened", ());
    }
}
pub fn dismiss(app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = tauri::Emitter::emit(&w, "overlay-hidden", ());
        w.hide().map_err(|e| e.to_string())?;
    }
    #[cfg(windows)]
    unsafe {
        if let Ok(previous) = app.state::<OverlayState>().previous.lock() {
            if *previous != 0 {
                let _ = windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow(
                    *previous as *mut core::ffi::c_void,
                );
            }
        }
    }
    Ok(())
}
pub fn setup(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let file = app.path().app_data_dir()?.join("overlay-shortcut.json");
    let shortcut = std::fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str::<String>(&s).ok())
        .filter(|s| validate(s).is_ok())
        .unwrap_or(DEFAULT_SHORTCUT.into());
    app.manage(OverlayState {
        shortcut: Mutex::new(shortcut.clone()),
        previous: Mutex::new(0),
    });
    tauri::WebviewWindowBuilder::new(
        app,
        "overlay",
        tauri::WebviewUrl::App("index.html?overlay=1".into()),
    )
    .title("Quick access")
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .fullscreen(true)
    .focused(false)
    .visible(false)
    .build()?;
    // Preserve an error for the UI if another application already owns the chord.
    let registration = app.global_shortcut().register(shortcut.as_str());
    app.manage(ShortcutError(Mutex::new(
        registration.err().map(|e| e.to_string()),
    )));
    Ok(())
}
pub struct ShortcutError(pub Mutex<Option<String>>);
pub fn validate(value: &str) -> Result<Shortcut, String> {
    if value.len() > 80
        || !value.split('+').any(|p| {
            ["ctrl", "control", "alt", "super", "meta", "command"]
                .contains(&p.trim().to_ascii_lowercase().as_str())
        })
    {
        return Err("Use a modifier such as Ctrl or Alt with your shortcut.".into());
    }
    if value.parse::<Shortcut>().ok() == crate::hud::HIDE_SHORTCUT.parse::<Shortcut>().ok() {
        return Err("Ctrl+Shift+F10 is reserved for hiding the performance HUD.".into());
    }
    value
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid shortcut: {e}"))
}
#[tauri::command]
pub fn overlay_status(
    state: State<OverlayState>,
    error: State<ShortcutError>,
) -> serde_json::Value {
    serde_json::json!({"shortcut":state.shortcut.lock().ok().map(|s|s.clone()),"error":error.0.lock().ok().and_then(|e|e.clone())})
}
#[tauri::command]
pub fn set_overlay_shortcut(
    shortcut: String,
    app: tauri::AppHandle,
    state: State<OverlayState>,
) -> Result<(), String> {
    let parsed = validate(&shortcut)?;
    let mut old = state
        .shortcut
        .lock()
        .map_err(|_| "Shortcut settings unavailable")?;
    if *old == shortcut {
        return Ok(());
    }
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("overlay-shortcut.json");
    app.global_shortcut()
        .register(parsed)
        .map_err(|e| format!("Shortcut is unavailable: {e}"))?;
    if let Err(e) = std::fs::write(file, serde_json::to_vec(&shortcut).unwrap()) {
        let _ = app.global_shortcut().unregister(parsed);
        return Err(e.to_string());
    }
    let _ = app.global_shortcut().unregister(old.as_str());
    *old = shortcut;
    if let Ok(mut error) = app.state::<ShortcutError>().0.lock() {
        *error = None;
    }
    Ok(())
}
#[tauri::command]
pub fn overlay_action(action: String, app: tauri::AppHandle) -> Result<(), String> {
    match action.as_str() {
        "hide" => dismiss(&app),
        "toggle" => {
            toggle(&app);
            Ok(())
        }
        "main" => {
            dismiss(&app)?;
            let w = app
                .get_webview_window("main")
                .ok_or("Dashboard unavailable")?;
            w.unminimize().map_err(|e| e.to_string())?;
            w.show().map_err(|e| e.to_string())?;
            w.set_focus().map_err(|e| e.to_string())
        }
        _ => Err("Unknown overlay action".into()),
    }
}
pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() == ShortcutState::Pressed
                && Some(*shortcut) != crate::hud::HIDE_SHORTCUT.parse::<Shortcut>().ok()
            {
                toggle(app);
            }
        })
        .build()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shortcut_validation() {
        assert!(validate(DEFAULT_SHORTCUT).is_ok());
        assert!(validate("A").is_err());
        assert!(validate("Ctrl+NotAKey").is_err());
    }
}
