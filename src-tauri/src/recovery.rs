use serde_json::{json, Value};
use std::{
    io::Write,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};
use tauri::Manager;
static LOG: OnceLock<PathBuf> = OnceLock::new();
static BACKUP: Mutex<()> = Mutex::new(());
#[derive(Default)]
pub struct Recovery {
    last: Mutex<Option<Instant>>,
}
pub fn setup(app: &tauri::AppHandle) -> Result<(), String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(root.join("backups")).map_err(|e| e.to_string())?;
    let _ = LOG.set(root.join("playframe.log"));
    app.manage(Recovery::default());
    std::panic::set_hook(Box::new(|info| {
        write_log("panic", &info.to_string());
    }));
    backup_if_due(app);
    Ok(())
}
fn write_log(area: &str, message: &str) {
    if let Some(path) = LOG.get() {
        if std::fs::metadata(path).is_ok_and(|m| m.len() > 262144) {
            let _ = std::fs::rename(path, path.with_extension("previous.log"));
        }
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
        {
            let _ = writeln!(
                file,
                "{} [{area}] {}",
                crate::discovery::now(),
                message.chars().take(2000).collect::<String>()
            );
        }
    }
}
pub fn log(_app: &tauri::AppHandle, area: &str, message: &str) {
    write_log(area, message);
}
fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("backups"))
}
pub fn backup_if_due(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<Recovery>() {
        if let Ok(mut last) = state.last.lock() {
            if last.is_none_or(|at| at.elapsed() > Duration::from_secs(900)) {
                match create(app) {
                    Ok(_) => *last = Some(Instant::now()),
                    Err(e) => log(app, "backup", &e),
                }
            }
        }
    }
}
fn create(app: &tauri::AppHandle) -> Result<String, String> {
    let _guard = BACKUP.lock().map_err(|_| "Backups unavailable")?;
    let value = app
        .state::<crate::storage::Database>()
        .load()?
        .ok_or("No saved library yet")?;
    crate::validation::validate_state(&value)?;
    let root = folder(app)?;
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let name = format!(
        "library-{}-{}.json",
        crate::discovery::now(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    );
    let path = root.join(&name);
    let temp = path.with_extension("new");
    std::fs::write(
        &temp,
        serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(temp, &path).map_err(|e| e.to_string())?;
    let mut files: Vec<_> = std::fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter(|e| {
            e.file_name().to_string_lossy().starts_with("library-")
                && e.path().extension().is_some_and(|s| s == "json")
        })
        .collect();
    files.sort_by_key(|f| std::cmp::Reverse(f.file_name()));
    for f in files.into_iter().skip(12) {
        let _ = std::fs::remove_file(f.path());
    }
    Ok(name)
}
#[tauri::command]
pub fn backup_library(app: tauri::AppHandle) -> Result<String, String> {
    create(&app)
}
#[tauri::command]
pub fn list_backups(app: tauri::AppHandle) -> Result<Vec<Value>, String> {
    let root = folder(&app)?;
    let mut files = Vec::new();
    for f in std::fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let name = f.file_name().to_string_lossy().into_owned();
        if name.starts_with("library-") && name.ends_with(".json") {
            files.push(json!({"name":name,"bytes":f.metadata().map(|m|m.len()).unwrap_or(0)}));
        }
    }
    files.sort_by(|a, b| b["name"].as_str().cmp(&a["name"].as_str()));
    Ok(files)
}
fn backup_name(name: &str) -> Result<(), String> {
    if !name.starts_with("library-")
        || !name.ends_with(".json")
        || Path::new(name).file_name().and_then(|s| s.to_str()) != Some(name)
        || name.contains(['/', '\\'])
    {
        return Err("Invalid backup name".into());
    }
    Ok(())
}
#[tauri::command]
pub fn restore_library(name: String, app: tauri::AppHandle) -> Result<Value, String> {
    backup_name(&name)?;
    let bytes = std::fs::read(folder(&app)?.join(name)).map_err(|e| e.to_string())?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| "This backup is damaged")?;
    crate::validation::validate_state(&value)?;
    let _ = create(&app);
    app.state::<crate::storage::Database>().save(&value)?;
    Ok(value)
}
#[tauri::command]
pub fn report_client_error(message: String) {
    static RATE: Mutex<Option<(Instant, u32)>> = Mutex::new(None);
    if let Ok(mut rate) = RATE.lock() {
        let (start, count) = rate.get_or_insert((Instant::now(), 0));
        if start.elapsed() > Duration::from_secs(60) {
            *start = Instant::now();
            *count = 0;
        }
        if *count >= 10 {
            return;
        }
        *count += 1;
        write_log("renderer", &message);
    }
}
#[tauri::command]
pub async fn export_diagnostics(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let file = rfd::AsyncFileDialog::new()
        .set_file_name("Playframe-diagnostics.txt")
        .save_file()
        .await;
    let Some(file) = file else { return Ok(None) };
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut text=format!("Playframe {}\nWindows x64\nLogical CPUs: {}\nSensors: LibreHardwareMonitor WMI optional\nHUD: borderless/windowed, no game injection\n\nRecent log (may contain file paths):\n",env!("CARGO_PKG_VERSION"),std::thread::available_parallelism().map(|n|n.get()).unwrap_or(1));
    text.push_str(
        &std::fs::read_to_string(root.join("playframe.log"))
            .unwrap_or_else(|_| "No recorded errors.".into()),
    );
    file.write(text.as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    Ok(Some(file.path().to_string_lossy().into_owned()))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backup_paths_are_constrained() {
        assert!(backup_name("library-123-2.json").is_ok());
        for name in [
            "../library-x.json",
            "library-../x.json",
            "C:\\library-x.json",
            "settings.json",
        ] {
            assert!(backup_name(name).is_err());
        }
    }
}
