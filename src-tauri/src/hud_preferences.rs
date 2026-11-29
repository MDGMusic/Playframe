use serde_json::{json, Value};
use tauri::Manager;
static WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());
use crate::hud::Config;
fn game_key(app: &tauri::AppHandle, pid: u32) -> Result<String, String> {
    if let Some(s) = app.try_state::<crate::sessions::Sessions>() {
        if let Ok(rows) = s.0.lock() {
            if let Some((id, _)) = rows
                .iter()
                .find(|(_, v)| v["pid"].as_u64() == Some(pid as u64))
            {
                return Ok(id.clone());
            }
        }
    }
    crate::sessions::snapshot()
        .into_iter()
        .find(|p| p.pid == pid)
        .map(|p| p.path.to_lowercase())
        .ok_or("Game process unavailable".into())
}
fn read(app: &tauri::AppHandle) -> Value {
    app.path()
        .app_data_dir()
        .ok()
        .and_then(|p| std::fs::read(p.join("hud-preferences.json")).ok())
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .filter(Value::is_object)
        .unwrap_or(json!({}))
}
pub fn preferences(app: &tauri::AppHandle, pid: u32) -> Value {
    let saved = read(app);
    let key = game_key(app, pid).ok();
    let entry = key.and_then(|k| saved.get(&k).cloned()).or_else(|| {
        crate::sessions::snapshot()
            .into_iter()
            .find(|p| p.pid == pid)
            .and_then(|p| saved.get(p.path.to_lowercase()).cloned())
    });
    if let Some(entry) = entry {
        if serde_json::from_value::<Config>(entry["config"].clone())
            .ok()
            .is_some_and(|config| config.validate().is_ok())
        {
            return entry;
        }
    }
    json!({"config":Config::default(),"autoPin":false})
}
pub fn remember(
    app: &tauri::AppHandle,
    pid: u32,
    config: &Config,
    auto_pin: Option<bool>,
) -> Result<(), String> {
    let _guard = WRITE.lock().map_err(|_| "HUD preferences unavailable")?;
    config.validate()?;
    let key = game_key(app, pid)?;
    let mut value = read(app);
    let automatic = auto_pin.unwrap_or(value[&key]["autoPin"].as_bool().unwrap_or(false));
    value[&key] = json!({"config":config,"autoPin":automatic});
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("hud-preferences.json");
    let temp = path.with_extension("new");
    std::fs::write(
        &temp,
        serde_json::to_vec(&value).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(temp, path).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn game_hud_preferences(pid: u32, app: tauri::AppHandle) -> Value {
    preferences(&app, pid)
}
#[tauri::command]
pub fn save_game_hud_preferences(
    pid: u32,
    config: Config,
    auto_pin: bool,
    app: tauri::AppHandle,
) -> Result<(), String> {
    remember(&app, pid, &config, Some(auto_pin))
}
pub fn auto_pin(app: &tauri::AppHandle, pid: u32) {
    let prefs = preferences(app, pid);
    if prefs["autoPin"] == true {
        let config = serde_json::from_value::<Config>(prefs["config"].clone()).ok();
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) =
                crate::hud::set_performance_hud(true, Some(pid), config, app.clone()).await
            {
                crate::recovery::log(&app, "hud", &e);
            }
        });
    }
}
