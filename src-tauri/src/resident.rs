use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

pub struct Lifetime {
    pub(crate) quit: AtomicBool,
}
pub fn request_quit(app: &tauri::AppHandle) {
    crate::mapping::stop_controller_mapping(app.clone());
    let repeat = app.state::<Lifetime>().quit.swap(true, Ordering::SeqCst);
    crate::sessions::flush(app);
    if repeat {
        app.exit(0);
        return;
    }
    if crate::builtin::playing(app) {
        crate::builtin::request_close(app);
        return;
    }
    app.exit(0);
}
pub fn quitting(app: &tauri::AppHandle) -> bool {
    app.state::<Lifetime>().quit.load(Ordering::SeqCst)
}
pub fn prevent_exit(explicit_quit: bool, code: Option<i32>) -> bool {
    !explicit_quit && code != Some(tauri::RESTART_EXIT_CODE)
}
pub fn keep_running(app: &tauri::AppHandle, code: Option<i32>) -> bool {
    prevent_exit(app.state::<Lifetime>().quit.load(Ordering::SeqCst), code)
}
pub fn show(app: &tauri::AppHandle) {
    let _ = super::overlay::dismiss(app);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
pub fn should_return(app: &tauri::AppHandle) -> bool {
    app.state::<crate::storage::Database>()
        .load()
        .ok()
        .flatten()
        .and_then(|s| s["settings"]["restoreOnExit"].as_bool())
        .unwrap_or(true)
}
pub fn background(args: &[String]) -> bool {
    args.iter().skip(1).any(|arg| arg == "--background")
}
pub fn setup(app: &tauri::AppHandle) -> tauri::Result<()> {
    app.manage(Lifetime {
        quit: AtomicBool::new(false),
    });
    let dashboard = MenuItem::with_id(app, "dashboard", "Open Playframe", true, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", "Quick access", true, None::<&str>)?;
    let recover = MenuItem::with_id(
        app,
        "recover",
        "Force close stuck player",
        true,
        None::<&str>,
    )?;
    let hud = MenuItem::with_id(app, "hide-hud", "Hide performance HUD", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Playframe", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&dashboard, &quick, &recover, &hud, &quit])?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| tauri::Error::AssetNotFound("tray icon".into()))?;
    TrayIconBuilder::with_id("console-deck")
        .icon(icon)
        .tooltip("Playframe — Ctrl+Shift+Space")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "dashboard" => show(app),
            "quick" => super::overlay::toggle(app),
            "recover" => super::builtin::force_close(app),
            "hide-hud" => super::hud::hide(app),
            "quit" => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
#[tauri::command]
pub fn get_autostart() -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
        .ok()
        .and_then(|k| {
            k.get_value::<String, _>("Playframe")
                .or_else(|_| k.get_value::<String, _>("ConsoleDeck"))
                .ok()
        })
        .is_some()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dashboard_close_cannot_stop_background_shortcuts() {
        assert!(prevent_exit(false, None));
        assert!(prevent_exit(false, Some(0)));
        assert!(!prevent_exit(true, Some(0)));
        assert!(!prevent_exit(false, Some(tauri::RESTART_EXIT_CODE)));
    }
    #[test]
    fn background_requires_explicit_flag() {
        assert!(background(&["app.exe".into(), "--background".into()]));
        assert!(!background(&["app.exe".into()]));
        assert!(!background(&[
            "app.exe".into(),
            "--background-other".into()
        ]));
    }
}
