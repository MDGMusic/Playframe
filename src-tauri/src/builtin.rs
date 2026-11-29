use crate::storage::Database;
use serde_json::{json, Value};
use std::{
    hash::{Hash, Hasher},
    path::PathBuf,
    sync::Mutex,
    time::Instant,
};
use tauri::{Emitter, Manager, State};
pub struct Session {
    pub id: String,
    pub started: Option<Instant>,
    pub allow_close: bool,
    pub opened: Instant,
    pub ui_ready: bool,
    pub close_requested: bool,
}
pub struct PlayerState(pub Mutex<Option<Session>>);
pub fn core_for_extension(extension: &str) -> Option<&'static str> {
    match extension.to_ascii_lowercase().as_str() {
        "nes" | "unf" | "unif" => Some("fceumm"),
        "sfc" | "smc" => Some("snes9x"),
        "gb" | "gbc" => Some("gambatte"),
        "gba" => Some("mgba"),
        "md" | "gen" | "smd" | "sms" | "32x" => Some("picodrive"),
        "n64" | "z64" | "v64" => Some("mupen64plus_next"),
        "nds" => Some("desmume2015"),
        "pbp" => Some("pcsx_rearmed"),
        "a26" => Some("stella2014"),
        _ => None,
    }
}
fn formats(core: &str) -> &'static [&'static str] {
    match core {
        "fceumm" => &["nes", "unf", "unif"],
        "snes9x" => &["sfc", "smc"],
        "gambatte" => &["gb", "gbc"],
        "mgba" => &["gba"],
        "picodrive" => &["md", "gen", "smd", "bin", "sms", "32x"],
        "mupen64plus_next" => &["n64", "z64", "v64"],
        "desmume2015" => &["nds"],
        "pcsx_rearmed" => &["pbp", "bin", "img"],
        "stella2014" => &["a26", "bin"],
        _ => &[],
    }
}
fn limit(core: &str) -> u64 {
    if ["desmume2015", "pcsx_rearmed"].contains(&core) {
        512 * 1024 * 1024
    } else {
        64 * 1024 * 1024
    }
}
pub fn core(entry: &Value) -> Result<String, String> {
    let path = PathBuf::from(
        entry["romPath"]
            .as_str()
            .ok_or("Select a ROM file first.")?,
    );
    if !path.is_absolute() || !path.is_file() {
        return Err("The ROM has moved or is missing. Reimport it from Library.".into());
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let selected = entry["builtinCore"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| core_for_extension(&ext).map(str::to_owned))
        .ok_or(
            "Choose a supported console in Add ROMs. For other systems, use an external emulator.",
        )?;
    if formats(&selected).is_empty()
        || (!formats(&selected).contains(&ext.as_str()) && ext != "zip")
    {
        return Err("This ROM format does not match the selected built-in console. PlayStation uses PBP or a single-track BIN/IMG; other disc layouts need an external emulator. Extract 7z archives before importing.".into());
    }
    if std::fs::metadata(&path).map_err(|e| e.to_string())?.len() > limit(&selected) {
        return Err(
            "The ROM exceeds this console's size limit (64 MB cartridge / 512 MB DS or PS1)."
                .into(),
        );
    }
    if let Some(bios) = entry["biosPath"].as_str().filter(|s| !s.is_empty()) {
        let bios = std::path::Path::new(bios);
        if selected != "pcsx_rearmed"
            || !bios.is_absolute()
            || !bios.is_file()
            || std::fs::metadata(bios).map_err(|e| e.to_string())?.len() > 4 * 1024 * 1024
        {
            return Err("Select an existing PlayStation BIOS file smaller than 4 MB.".into());
        }
    }
    Ok(selected)
}
fn extract_rom(
    source: &std::path::Path,
    selected: &str,
    output: &std::path::Path,
) -> Result<PathBuf, String> {
    use std::io::Read;
    let mut archive = zip::ZipArchive::new(std::fs::File::open(source).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Cannot read ROM archive: {e}"))?;
    if archive.len() > 1024 {
        return Err("The ZIP contains too many files. Extract your game before importing.".into());
    }
    let mut candidates = vec![];
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(|e| e.to_string())?;
        let ext = std::path::Path::new(file.name())
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !file.is_dir()
            && !file.name().starts_with("__MACOSX/")
            && formats(selected).contains(&ext.as_str())
        {
            candidates.push((i, ext));
        }
    }
    if candidates.len() != 1 {
        return Err("Choose a ZIP containing exactly one matching ROM. Extract multi-game or multi-track archives first.".into());
    }
    let (index, ext) = candidates.pop().unwrap();
    let file = archive.by_index(index).map_err(|e| e.to_string())?;
    if file.size() > limit(selected) {
        return Err("The uncompressed ROM exceeds this console's size limit.".into());
    }
    std::fs::create_dir_all(output).map_err(|e| e.to_string())?;
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    source.hash(&mut hash);
    let path = output.join(format!("{:016x}.{ext}", hash.finish()));
    let temp = path.with_extension("tmp");
    let written = std::io::copy(
        &mut file.take(limit(selected) + 1),
        &mut std::fs::File::create(&temp).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    if written > limit(selected) {
        let _ = std::fs::remove_file(&temp);
        return Err("Archive extraction exceeded size limit.".into());
    }
    std::fs::rename(temp, &path).map_err(|e| e.to_string())?;
    Ok(path)
}
fn entry(app: &tauri::AppHandle, id: &str) -> Result<Value, String> {
    app.state::<Database>()
        .load()?
        .and_then(|s| {
            s["entries"]
                .as_array()
                .and_then(|a| a.iter().find(|e| e["id"].as_str() == Some(id)).cloned())
        })
        .ok_or("This game is no longer in the library.".into())
}
fn save_path(app: &tauri::AppHandle, id: &str, slot: &str) -> Result<PathBuf, String> {
    if !["manual", "auto"].contains(&slot) {
        return Err("Unknown save slot".into());
    }
    let hash = crate::discovery::stable_hash(id.as_bytes());
    let folder = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("emulation/saves");
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    Ok(folder.join(format!("{hash:016x}.{slot}.state")))
}
fn authorize(window: &tauri::WebviewWindow, id: &str) -> Result<(), String> {
    if window.label() != "emulator" {
        return Err("Only the built-in player can access this session.".into());
    }
    let state = window.state::<PlayerState>();
    let session = state.0.lock().map_err(|_| "Player unavailable")?;
    if session.as_ref().is_none_or(|s| s.id != id) {
        return Err("This game session has ended.".into());
    }
    Ok(())
}
pub fn open(app: &tauri::AppHandle, entry: &Value) -> Result<Value, String> {
    core(entry)?;
    let id = entry["id"].as_str().ok_or("Missing game ID")?;
    if let Some(w) = app.get_webview_window("emulator") {
        let state = app.state::<PlayerState>();
        let session = state.0.lock().map_err(|_| "Player unavailable")?;
        if session.as_ref().is_some_and(|s| s.id == id) {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
            return Ok(json!({"tracked":true,"message":"Returned to the built-in player."}));
        }
        return Err("Exit the current emulation session before opening another game.".into());
    }
    let opened = Instant::now();
    *app.state::<PlayerState>()
        .0
        .lock()
        .map_err(|_| "Player unavailable")? = Some(Session {
        id: id.into(),
        started: None,
        allow_close: false,
        opened,
        ui_ready: false,
        close_requested: false,
    });
    let query = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("player", id)
        .finish();
    let builder = tauri::WebviewWindowBuilder::new(
        app,
        "emulator",
        tauri::WebviewUrl::App(format!("index.html?{query}").into()),
    )
    .title(entry["name"].as_str().unwrap_or("Built-in player"))
    .inner_size(1280., 800.)
    .min_inner_size(800., 600.)
    .background_color(tauri::utils::config::Color(17, 21, 24, 255))
    .visible(false)
    .focused(false);
    #[cfg(feature = "native-smoke")]
    let builder = crate::native_smoke::player_builder(app, builder);
    #[cfg(not(feature = "native-smoke"))]
    let builder = builder.fullscreen(true);
    let result = builder.build();
    match result {
        Ok(_) => {
            // Keep the dashboard available until React actually mounted. A
            // missing script or renderer crash cannot strand a blank fullscreen.
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(20));
                let failed = app.state::<PlayerState>().0.lock().ok().is_some_and(|s| {
                    s.as_ref()
                        .is_some_and(|s| s.opened == opened && !s.ui_ready)
                });
                if failed {
                    force_close(&app);
                    let _ = app.emit(
                        "builtin-launch-error",
                        "The player could not load. Return to Library and try again.",
                    );
                }
            });
            Ok(json!({"tracked":true,"message":"Opening built-in player."}))
        }
        Err(e) => {
            *app.state::<PlayerState>().0.lock().unwrap() = None;
            Err(e.to_string())
        }
    }
}
#[tauri::command]
pub fn builtin_ui_ready(
    id: String,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<(), String> {
    authorize(&window, &id)?;
    {
        let state = app.state::<PlayerState>();
        let mut sessions = state.0.lock().map_err(|_| "Player unavailable")?;
        if let Some(session) = sessions.as_mut() {
            session.ui_ready = true;
        }
    }
    #[cfg(feature = "native-smoke")]
    if crate::native_smoke::active(&app) {
        return Ok(());
    }
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())?;
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.hide();
    }
    Ok(())
}
#[tauri::command]
pub async fn builtin_prepare(
    id: String,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    authorize(&window, &id)?;
    let game = entry(&app, &id)?;
    let selected = core(&game)?;
    let original = PathBuf::from(game["romPath"].as_str().unwrap());
    let path = if original
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
    {
        let folder = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("emulation/roms");
        let selected2 = selected.clone();
        tauri::async_runtime::spawn_blocking(move || extract_rom(&original, &selected2, &folder))
            .await
            .map_err(|e| e.to_string())??
    } else {
        original
    };
    let path = path.to_string_lossy().into_owned();
    if let Some(bios) = game["biosPath"].as_str().filter(|s| !s.is_empty()) {
        app.asset_protocol_scope()
            .allow_file(bios)
            .map_err(|e| e.to_string())?;
    }
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|e| e.to_string())?;
    Ok(
        json!({"id":id,"name":game["name"],"core":selected,"romPath":path,"biosPath":game["biosPath"],"hasSave":save_path(&app,&id,"manual")?.is_file()||save_path(&app,&id,"auto")?.is_file(),"hasAuto":save_path(&app,&id,"auto")?.is_file()}),
    )
}
#[tauri::command]
pub fn builtin_started(
    id: String,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: State<PlayerState>,
) -> Result<(), String> {
    authorize(&window, &id)?;
    let mut sessions = state.0.lock().map_err(|_| "Player unavailable")?;
    if let Some(session) = sessions.as_mut() {
        if session.started.is_none() {
            app.state::<Database>()
                .record_launch(&id, crate::discovery::now())?;
            session.started = Some(Instant::now());
            let _ = app.emit(
                "entry-launched",
                json!({"id":id,"lastPlayed":crate::discovery::now()}),
            );
        }
    }
    Ok(())
}
#[tauri::command]
pub fn builtin_save(
    request: tauri::ipc::Request<'_>,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<(), String> {
    let id = request
        .headers()
        .get("x-console-deck-game")
        .and_then(|h| h.to_str().ok())
        .ok_or("Missing session ID")?;
    authorize(&window, id)?;
    let data = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes,
        _ => return Err("Save data must be binary".into()),
    };
    if data.is_empty() || data.len() > 16 * 1024 * 1024 {
        return Err("Invalid save state size.".into());
    }
    let slot = request
        .headers()
        .get("x-console-deck-slot")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("manual");
    let path = save_path(&app, id, slot)?;
    let temp = path.with_extension("tmp");
    std::fs::write(&temp, data).map_err(|e| e.to_string())?;
    std::fs::rename(temp, path).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn builtin_load(
    id: String,
    slot: Option<String>,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<tauri::ipc::Response, String> {
    authorize(&window, &id)?;
    let slot = slot
        .as_deref()
        .unwrap_or(if save_path(&app, &id, "manual")?.is_file() {
            "manual"
        } else {
            "auto"
        });
    let path = save_path(&app, &id, slot)?;
    if std::fs::metadata(&path)
        .map_err(|_| "No saved state yet")?
        .len()
        > 16 * 1024 * 1024
    {
        return Err("Save state exceeds size limit".into());
    }
    Ok(tauri::ipc::Response::new(
        std::fs::read(path).map_err(|e| e.to_string())?,
    ))
}
pub fn can_close(app: &tauri::AppHandle) -> bool {
    app.state::<PlayerState>()
        .0
        .lock()
        .ok()
        .and_then(|s| s.as_ref().map(|s| s.allow_close || s.started.is_none()))
        .unwrap_or(true)
}
pub fn playing(app: &tauri::AppHandle) -> bool {
    app.state::<PlayerState>()
        .0
        .lock()
        .ok()
        .is_some_and(|s| s.as_ref().is_some_and(|s| s.started.is_some()))
}
/// First close allows an autosave; a second close bypasses an unresponsive
/// renderer immediately. The native deadline never waits for JavaScript.
pub fn request_close(app: &tauri::AppHandle) {
    let pending = {
        let state = app.state::<PlayerState>();
        let mut sessions = match state.0.lock() {
            Ok(s) => s,
            Err(_) => return force_close(app),
        };
        sessions.as_mut().map(|s| {
            let repeat = s.close_requested;
            s.close_requested = true;
            (s.opened, repeat)
        })
    };
    let Some((opened, repeat)) = pending else {
        return force_close(app);
    };
    if repeat {
        return force_close(app);
    }
    if let Some(w) = app.get_webview_window("emulator") {
        let _ = w.emit("builtin-close-requested", ());
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(12));
        let stuck = app.state::<PlayerState>().0.lock().ok().is_some_and(|s| {
            s.as_ref()
                .is_some_and(|s| s.opened == opened && s.close_requested)
        });
        if stuck {
            force_close(&app);
        }
    });
}
pub fn force_close(app: &tauri::AppHandle) {
    if let Ok(mut sessions) = app.state::<PlayerState>().0.lock() {
        if let Some(s) = sessions.as_mut() {
            s.allow_close = true;
        }
    }
    if let Some(w) = app.get_webview_window("emulator") {
        let _ = w.destroy();
    }
    finish(app);
    if crate::resident::quitting(app) {
        app.exit(0);
    } else {
        #[cfg(feature = "native-smoke")]
        if crate::native_smoke::active(app) {
            return;
        }
        crate::resident::show(app);
    }
}
pub fn finish(app: &tauri::AppHandle) {
    if let Ok(mut current) = app.state::<PlayerState>().0.lock() {
        if let Some(session) = current.take() {
            if let Some(started) = session.started {
                if let Ok((playtime, last)) = app
                    .state::<Database>()
                    .record_exit(&session.id, started.elapsed().as_secs())
                {
                    let _ = app.emit(
                        "entry-exited",
                        json!({"id":session.id,"playtime":playtime,"lastPlayed":last,"exitCode":0}),
                    );
                }
            }
        }
    }
}
#[tauri::command]
pub fn builtin_close(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "emulator" {
        return Err("Not a player window".into());
    }
    if let Ok(mut state) = app.state::<PlayerState>().0.lock() {
        if let Some(session) = state.as_mut() {
            session.allow_close = true;
        }
    }
    window.close().map_err(|e| e.to_string())?;
    if crate::resident::quitting(&app) {
        finish(&app);
        app.exit(0);
    }
    Ok(())
}
#[tauri::command]
pub fn builtin_sources(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "emulator" {
        return Err("Only the player can open this folder".into());
    }
    let installed = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .parent()
        .ok_or("Missing app folder")?
        .join("emulation-sources");
    #[cfg(debug_assertions)]
    let installed = if installed.is_dir() {
        installed
    } else {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../third_party/emulation-sources")
    };
    if !installed.is_dir() {
        return Err(
            "The source folder is included with the installer and portable package.".into(),
        );
    }
    crate::shell_open(&installed.to_string_lossy())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn zip_import_ignores_member_paths_and_rejects_ambiguous_games() {
        use std::io::Write;
        let root = std::env::temp_dir().join(format!(
            "console-deck-zip-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&root).unwrap();
        let source = root.join("game.zip");
        let output = root.join("cache");
        let make = |names: Vec<&str>| {
            let file = std::fs::File::create(&source).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            for name in names {
                writer
                    .start_file(name, zip::write::SimpleFileOptions::default())
                    .unwrap();
                writer.write_all(b"ROM fixture").unwrap();
            }
            writer.finish().unwrap();
        };
        make(vec!["../../outside.nes"]);
        let extracted = extract_rom(&source, "fceumm", &output).unwrap();
        assert_eq!(extracted.parent(), Some(output.as_path()));
        assert_eq!(std::fs::read(&extracted).unwrap(), b"ROM fixture");
        assert!(!root.join("outside.nes").exists());
        make(vec!["first.nes", "second.nes"]);
        assert!(extract_rom(&source, "fceumm", &output)
            .unwrap_err()
            .contains("exactly one"));
        make(vec!["game.iso"]);
        assert!(extract_rom(&source, "fceumm", &output).is_err());
        std::fs::remove_file(extracted).unwrap();
        std::fs::remove_file(source).unwrap();
        std::fs::remove_dir(output).unwrap();
        std::fs::remove_dir(root).unwrap();
    }
    #[test]
    fn builtin_extensions_do_not_include_programs_or_unsupported_consoles() {
        assert_eq!(core_for_extension("GBA"), Some("mgba"));
        assert_eq!(core_for_extension("nes"), Some("fceumm"));
        for ext in ["exe", "lnk", "ps1", "iso", "bin"] {
            assert_eq!(core_for_extension(ext), None);
        }
    }
}
