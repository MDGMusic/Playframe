mod benchmark;
mod builtin;
mod desktop_tools;
mod discovery;
mod emulation;
mod hud;
mod hud_preferences;
mod mapping;
mod metadata;
#[cfg(feature = "native-smoke")]
pub mod native_smoke;
mod overlay;
mod recovery;
mod resident;
mod rom_inspection;
mod sessions;
mod storage;
mod telemetry;
mod updates;
mod validation;

use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    process::{Child, Command},
    time::Instant,
};
use storage::Database;
use tauri::{Emitter, Manager, State};

fn app_cache(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let p = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("artwork");
    std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}
#[tauri::command]
fn load_state(db: State<Database>, app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let mut saved = db.load()?;
    if let Ok(cache) = app_cache(&app) {
        if let Ok(raw) = std::fs::read(cache.join("app-artwork.json")) {
            if let Ok(art) = serde_json::from_slice::<Value>(&raw) {
                if let Some(entries) = saved.as_mut().and_then(|s| s["entries"].as_array_mut()) {
                    for entry in entries {
                        if entry["kind"] == "app"
                            && entry
                                .get("cover")
                                .and_then(Value::as_str)
                                .is_none_or(|s| s.is_empty())
                        {
                            let key = entry["name"].as_str().unwrap_or("");
                            if let Some(file) = art[key]["file"].as_str() {
                                let path = cache.join(file);
                                if !file.contains(['/', '\\'])
                                    && path.is_file()
                                    && image::image_dimensions(&path)
                                        .is_ok_and(|(w, h)| h > 0 && w as f64 / h as f64 >= 1.2)
                                {
                                    entry["cover"] = path.to_string_lossy().into_owned().into();
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(saved)
}
#[tauri::command]
fn save_state(
    state: Value,
    db: State<Database>,
    window: tauri::WebviewWindow,
) -> Result<(), String> {
    recovery::backup_if_due(window.app_handle());
    db.save(&state)?;
    if let Some(name) = state["settings"]["appName"].as_str() {
        window.set_title(name).map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
async fn scan_library(app: tauri::AppHandle) -> Result<Value, String> {
    let cache = app_cache(&app)?;
    tauri::async_runtime::spawn_blocking(move || discovery::scan(&cache))
        .await
        .map_err(|e| e.to_string())
}
#[tauri::command]
async fn choose_target() -> Result<Option<String>, String> {
    Ok(rfd::AsyncFileDialog::new()
        .set_title("Choose a game or application")
        .add_filter("Windows application or shortcut", &["exe", "lnk", "url"])
        .pick_file()
        .await
        .map(|f| f.path().to_string_lossy().into_owned()))
}
#[tauri::command]
async fn choose_artwork(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Choose artwork — stored locally")
        .add_filter("Image", &["png", "jpg", "jpeg", "webp"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let source = file.path().to_owned();
    let cache = app_cache(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = std::fs::metadata(&source).map_err(|e| e.to_string())?;
        if metadata.len() > 32 * 1024 * 1024 {
            return Err("Artwork must be smaller than 32 MB.".into());
        }
        let reader = image::ImageReader::open(&source)
            .map_err(|e| format!("Cannot open artwork: {e}"))?
            .with_guessed_format()
            .map_err(|e| e.to_string())?;
        let format = reader.format().ok_or("Unsupported image format.")?;
        let (width, height) = reader
            .into_dimensions()
            .map_err(|e| format!("This image is damaged or unsupported: {e}"))?;
        if width == 0 || height == 0 || width > 16384 || height > 16384 {
            return Err("Artwork dimensions must be between 1 and 16,384 pixels.".into());
        }
        let extension = match format {
            image::ImageFormat::Png => "png",
            image::ImageFormat::Jpeg => "jpg",
            image::ImageFormat::WebP => "webp",
            _ => return Err("Choose PNG, JPEG or WebP artwork.".into()),
        };
        let destination = cache.join(format!(
            "custom-{}-{}.{}",
            discovery::now(),
            std::process::id(),
            extension
        ));
        std::fs::copy(&source, &destination)
            .map_err(|e| format!("Could not cache artwork: {e}"))?;
        Ok(Some(destination.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn shell_open(target: &str) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    let operation: Vec<u16> = std::ffi::OsStr::new("open")
        .encode_wide()
        .chain(Some(0))
        .collect();
    let path: Vec<u16> = std::ffi::OsStr::new(target)
        .encode_wide()
        .chain(Some(0))
        .collect();
    let result = unsafe {
        use windows_sys::Win32::System::Threading::*;
        let process = GetCurrentProcess();
        let old_priority = GetPriorityClass(process);
        if old_priority == BELOW_NORMAL_PRIORITY_CLASS {
            SetPriorityClass(process, NORMAL_PRIORITY_CLASS);
        }
        let result = windows_sys::Win32::UI::Shell::ShellExecuteW(
            std::ptr::null_mut(),
            operation.as_ptr(),
            path.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL,
        );
        if old_priority == BELOW_NORMAL_PRIORITY_CLASS {
            SetPriorityClass(process, old_priority);
        }
        result
    };
    if result as isize <= 32 {
        Err(format!("Windows could not open this launcher or shortcut (error {}). Confirm its launcher is installed.",result as isize))
    } else {
        Ok(())
    }
}
#[cfg(not(windows))]
fn shell_open(_: &str) -> Result<(), String> {
    Err("Windows launcher support requires Windows.".into())
}

fn spawn_executable(entry: &Value) -> Result<Child, String> {
    let target = entry["target"]
        .as_str()
        .ok_or("Missing executable target.")?;
    if validation::target_kind(target)? != "exe" {
        return Err("Direct launches require a verified .exe file.".into());
    }
    let args = entry["args"]
        .as_array()
        .ok_or("Arguments must be a list.")?;
    let args: Vec<&str> = args
        .iter()
        .map(|v| {
            v.as_str()
                .filter(|s| !s.contains('\0'))
                .ok_or("Each argument must be text without null characters.")
        })
        .collect::<Result<_, _>>()?;
    let mut command = Command::new(target);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(windows_sys::Win32::System::Threading::NORMAL_PRIORITY_CLASS);
    }
    command.args(args);
    if let Some(dir) = entry.get("workingDir").filter(|v| !v.is_null()) {
        let dir = dir.as_str().ok_or("Working directory must be a path.")?;
        if !dir.is_empty() {
            if !Path::new(dir).is_dir() {
                return Err("The configured working directory no longer exists.".into());
            }
            command.current_dir(dir);
        } else if let Some(parent) = Path::new(target).parent() {
            command.current_dir(parent);
        }
    } else if let Some(parent) = Path::new(target).parent() {
        command.current_dir(parent);
    }
    command.spawn().map_err(|e| {
        format!(
            "Windows could not launch {}: {e}",
            entry["name"].as_str().unwrap_or("this application")
        )
    })
}

#[tauri::command]
async fn launch_entry(
    id: String,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    // WebView2 creation must never run inside a synchronous IPC callback on
    // Windows: its nested message loop otherwise deadlocks the whole app.
    tauri::async_runtime::spawn_blocking(move || launch_entry_inner(id, app, window))
        .await
        .map_err(|e| format!("Launch failed: {e}"))?
}
fn launch_entry_inner(
    id: String,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    let db = app.state::<Database>();
    let window = app.get_webview_window("main").unwrap_or(window);
    let state = db.load()?.ok_or("Save your library before launching.")?;
    let entry = state["entries"]
        .as_array()
        .and_then(|e| e.iter().find(|e| e["id"].as_str() == Some(&id)))
        .ok_or("This entry is no longer in the library.")?
        .clone();
    let target = entry["target"].as_str().ok_or("Missing launch target.")?;
    if entry.get("romPath").is_some()
        && [Some("builtin"), Some("system")].contains(&entry["romLaunchMode"].as_str())
    {
        return builtin::open(&app, &entry);
    }
    let kind = emulation::launch_kind(&entry)?;
    let profile: mapping::Profile = entry
        .get("inputProfile")
        .map(|p| serde_json::from_value(p.clone()))
        .transpose()
        .map_err(|e| format!("Invalid controller profile: {e}"))?
        .unwrap_or_default();
    mapping::validate(&profile)?;
    if profile.enabled && (entry["controllerSupport"] == "native" || entry["kind"] != "game") {
        return Err("Native controller games and applications keep their own controls. Disable this mapping profile.".into());
    }
    let minimize = state["settings"]["minimizeOnLaunch"]
        .as_bool()
        .unwrap_or(true);
    let now = discovery::now();
    if entry["kind"] == "game" {
        static LAUNCH_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _launch_guard = LAUNCH_LOCK
            .lock()
            .map_err(|_| "Launch service unavailable")?;
        if app
            .state::<sessions::Sessions>()
            .0
            .lock()
            .map_err(|_| "Session tracker unavailable")?
            .get(&id)
            .is_some_and(|s| s["status"] == "running" || s["status"] == "starting")
        {
            return Err("This game already has an active session.".into());
        }
        let pid = if kind == "exe" {
            let child = spawn_executable(&entry)?;
            Some(child.id())
        } else {
            if !entry["args"].as_array().is_none_or(|a| a.is_empty()) {
                return Err("Launcher links manage their own arguments.".into());
            }
            shell_open(target)?;
            None
        };
        sessions::start(app.clone(), entry, pid)?;
        if minimize {
            let _ = window.minimize();
        }
        return Ok(
            json!({"tracked":true,"message":"Starting game. Session tracking will confirm the game process."}),
        );
    }
    if kind == "exe" {
        let _ = spawn_executable(&entry)?;
    } else {
        shell_open(target)?;
    }
    db.record_launch(&id, now)?;
    let _ = app.emit("entry-launched", json!({"id":id,"lastPlayed":now}));
    if minimize {
        let _ = window.minimize();
    }
    Ok(json!({"tracked":false,"message":"Application started."}))
}

#[tauri::command]
fn window_action(action: String, window: tauri::WebviewWindow) -> Result<(), String> {
    match action.as_str() {
        "fullscreen" => window.set_fullscreen(true),
        "windowed" => window.set_fullscreen(false),
        "minimize" => window.minimize(),
        "background" => window.hide(),
        "restore" => {
            window.unminimize().map_err(|e| e.to_string())?;
            window.show().map_err(|e| e.to_string())?;
            window.set_focus()
        }
        "exit" => window.hide(),
        _ => return Err("Unknown window action.".into()),
    }
    .map_err(|e| e.to_string())
}
#[tauri::command]
fn list_monitors(window: tauri::WebviewWindow) -> Result<Value, String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    Ok(Value::Array(monitors.iter().enumerate().map(|(index,m)|json!({"index":index,"name":m.name().cloned().unwrap_or_else(||format!("Display {}",index+1)),"width":m.size().width,"height":m.size().height})).collect()))
}
#[tauri::command]
fn select_monitor(index: usize, window: tauri::WebviewWindow) -> Result<(), String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let monitor = monitors
        .get(index)
        .ok_or("That display is no longer connected.")?;
    let fullscreen = window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(false).map_err(|e| e.to_string())?;
    window
        .set_position(*monitor.position())
        .map_err(|e| e.to_string())?;
    if fullscreen {
        window.set_fullscreen(true).map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
fn set_autostart(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::{enums::*, RegKey};
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
            .create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
            .map_err(|e| format!("Could not update startup preference: {e}"))?;
        if enabled {
            let _ = key.delete_value("ConsoleDeck");
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            key.set_value("Playframe", &format!("\"{}\" --startup", exe.display()))
                .map_err(|e| e.to_string())?;
        } else {
            let _ = key.delete_value("ConsoleDeck");
            match key.delete_value("Playframe") {
                Ok(_) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.to_string()),
            }
        }
        let (preference, _) = RegKey::predef(HKEY_CURRENT_USER)
            .create_subkey("Software\\ConsoleDeck")
            .map_err(|e| e.to_string())?;
        preference
            .set_value("StartupEnabled", &(if enabled { 1u32 } else { 0u32 }))
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Err("Start with Windows requires Windows.".into())
    }
}
#[tauri::command]
async fn import_theme() -> Result<Option<Value>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Import a Playframe theme")
        .add_filter("Playframe theme", &["json"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    if std::fs::metadata(file.path())
        .map_err(|e| e.to_string())?
        .len()
        > 950 * 1024
    {
        return Err("Theme files must be smaller than 1 MB.".into());
    }
    let theme: Value = serde_json::from_slice(&file.read().await)
        .map_err(|e| format!("Invalid theme JSON: {e}"))?;
    validation::validate_theme(&theme)?;
    Ok(Some(theme))
}
#[tauri::command]
async fn export_theme(theme: Value) -> Result<Option<String>, String> {
    validation::validate_theme(&theme)?;
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Export theme")
        .set_file_name("Playframe-theme.json")
        .add_filter("JSON theme", &["json"])
        .save_file()
        .await
    else {
        return Ok(None);
    };
    file.write(&serde_json::to_vec_pretty(&theme).map_err(|e| e.to_string())?)
        .await
        .map_err(|e| format!("Could not export theme: {e}"))?;
    Ok(Some(file.path().to_string_lossy().into_owned()))
}

fn remember_window(window: &tauri::Window) {
    if window.is_fullscreen().unwrap_or(true) || window.is_minimized().unwrap_or(false) {
        return;
    }
    if let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) {
        if size.width >= 800 && size.height >= 600 {
            if let Some(db) = window.try_state::<Database>() {
                db.save_geometry(
                    json!({"x":position.x,"y":position.y,"width":size.width,"height":size.height}),
                );
            }
        }
    }
}

pub(crate) fn app_context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app,args,_|{if !resident::background(&args)&&!args.iter().any(|a|a=="--startup"){resident::show(app);}}))
        .plugin(overlay::plugin())
        .setup(|app|{
            let data=app.path().app_data_dir()?;std::fs::create_dir_all(&data)?;
            let db=Database::open(&data.join("library.sqlite3")).map_err(std::io::Error::other)?;
            // Keep the UI available if library JSON is damaged; load_state reports the error
            // to the frontend without replacing the user's database.
            let saved=db.load().unwrap_or(None);let geometry=db.geometry();
            let startup=std::env::args().any(|a|a=="--startup");
            let startup_mode=saved.as_ref().and_then(|s|s["settings"]["startupMode"].as_str()).unwrap_or("background").to_string();
            app.manage(db);
            app.manage(sessions::Sessions::default());
            recovery::setup(app.handle()).map_err(std::io::Error::other)?;
            app.manage(builtin::PlayerState(std::sync::Mutex::new(None)));
            app.manage(telemetry::TelemetryState::default());
            mapping::setup(app.handle());
            desktop_tools::setup(app.handle()).map_err(std::io::Error::other)?;
            overlay::setup(app.handle())?;
            resident::setup(app.handle())?;
            hud::setup(app.handle());
            if let Some(window)=app.get_webview_window("main"){
                if let Some(s)=saved{
                    if let Some(name)=s["settings"]["appName"].as_str(){let _=window.set_title(name);}
                    let fullscreen=if startup{s["settings"]["startupFullscreen"].as_bool().unwrap_or(true)}else{s["settings"]["fullscreen"].as_bool().unwrap_or(true)};
                    let _=window.set_fullscreen(false);
                    if let Some(g)=geometry{
                        if let (Some(w),Some(h))=(g["width"].as_u64(),g["height"].as_u64()){let _=window.set_size(tauri::PhysicalSize::new(w as u32,h as u32));}
                        if let (Some(x),Some(y))=(g["x"].as_i64(),g["y"].as_i64()){
                            if let Ok(monitors)=window.available_monitors(){if monitors.iter().any(|m|x>=m.position().x as i64 && y>=m.position().y as i64 && x<(m.position().x as i64+m.size().width as i64) && y<(m.position().y as i64+m.size().height as i64)){let _=window.set_position(tauri::PhysicalPosition::new(x as i32,y as i32));}}
                        }
                    }
                    if fullscreen{if let Some(index)=s["settings"]["monitor"].as_u64(){if let Ok(monitors)=window.available_monitors(){if let Some(m)=monitors.get(index as usize){let _=window.set_position(*m.position());}}}let _=window.set_fullscreen(true);}
                }
                if !resident::background(&std::env::args().collect::<Vec<_>>()) && (!startup || startup_mode!="background"){window.show()?; if startup && startup_mode=="minimized"{window.minimize()?;}}
            }
            Ok(())
        })
        .on_window_event(|window,event|{
            if window.label()=="emulator"{match event{tauri::WindowEvent::CloseRequested{api,..}=>{if builtin::can_close(window.app_handle()){builtin::finish(window.app_handle());if !resident::quitting(window.app_handle())&&resident::should_return(window.app_handle()){resident::show(window.app_handle());}}else{api.prevent_close();builtin::request_close(window.app_handle());}},tauri::WindowEvent::Destroyed=>builtin::finish(window.app_handle()),_=>{}}return;}
            if window.label()=="performance-hud" {if let tauri::WindowEvent::CloseRequested{api,..}=event{api.prevent_close();hud::hide(window.app_handle());}return;}
            if window.label()=="overlay" {if let tauri::WindowEvent::CloseRequested{api,..}=event{api.prevent_close();let _=overlay::dismiss(window.app_handle());}return;}
            match event{tauri::WindowEvent::CloseRequested{api,..}=>{remember_window(window);api.prevent_close();let _=window.hide();},tauri::WindowEvent::Moved(_)|tauri::WindowEvent::Resized(_)=>remember_window(window),_=>{}}
        })
        .invoke_handler(tauri::generate_handler![recovery::report_client_error,metadata::fill_library_genres,rom_inspection::inspect_roms,hud_preferences::game_hud_preferences,hud_preferences::save_game_hud_preferences,updates::check_release,updates::download_release,updates::open_download_folder,benchmark::benchmark_frontend,sessions::game_sessions,sessions::forget_session,recovery::backup_library,recovery::list_backups,recovery::restore_library,recovery::export_diagnostics,hud::performance_hud_status,hud::performance_hud_heartbeat,hud::set_performance_hud,telemetry::performance_targets,telemetry::telemetry_snapshot,telemetry::start_frame_capture,telemetry::stop_frame_capture,telemetry::sensor_help,mapping::stop_controller_mapping,builtin::builtin_ui_ready,builtin::builtin_sources,builtin::builtin_prepare,builtin::builtin_started,builtin::builtin_save,builtin::builtin_load,builtin::builtin_close,resident::get_autostart,emulation::choose_emulation_file,load_state,save_state,scan_library,choose_target,choose_artwork,launch_entry,window_action,list_monitors,select_monitor,set_autostart,import_theme,export_theme,overlay::overlay_action,overlay::overlay_status,overlay::set_overlay_shortcut,desktop_tools::impact_status,desktop_tools::set_impact_mode,desktop_tools::audio_control,desktop_tools::saved_items,desktop_tools::save_notes,desktop_tools::open_tool_folder,desktop_tools::capture_screenshot,desktop_tools::open_system_panel])
        .build(app_context())
        .expect("Playframe could not start. Check Windows WebView2 is installed and app data is writable.")
        .run(|app,event|{if let tauri::RunEvent::Exit=event{hud::hide(app);telemetry::stop(app);}if let tauri::RunEvent::ExitRequested{api,code,..}=event{if resident::keep_running(app,code){api.prevent_exit();}}});
}

#[cfg(test)]
mod native_tests {
    use super::*;
    #[test]
    #[ignore = "Child-process fixture; invoked explicitly by selected_executable_tracks_real_exit"]
    fn fixture_exit() {
        std::thread::sleep(std::time::Duration::from_millis(1100));
        std::process::exit(7);
    }

    #[test]
    fn selected_executable_tracks_real_exit() {
        let folder = std::env::temp_dir().join(format!(
            "Playframe launch fixture {}-{}",
            std::process::id(),
            discovery::now()
        ));
        std::fs::create_dir(&folder).unwrap();
        let exe = folder.join("launch fixture.exe");
        let original = std::env::current_exe().unwrap();
        std::fs::copy(&original, &exe).unwrap();
        let loader = original
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .join("WebView2Loader.dll");
        if loader.is_file() {
            std::fs::copy(loader, folder.join("WebView2Loader.dll")).unwrap();
        }
        let entry = json!({"name":"Native launch fixture", "target":exe.to_string_lossy(),"args":["--exact","native_tests::fixture_exit","--ignored"]});
        let db = Database::open(Path::new(":memory:")).unwrap();
        db.record_launch("fixture", discovery::now()).unwrap();
        let started = Instant::now();
        let mut child = spawn_executable(&entry)
            .expect("The selected .exe must start even when its path contains spaces");
        let exit = child.wait().unwrap().code();
        std::fs::remove_file(&exe).unwrap();
        let loader = folder.join("WebView2Loader.dll");
        if loader.is_file() {
            std::fs::remove_file(loader).unwrap();
        }
        std::fs::remove_dir(&folder).unwrap();
        assert_eq!(exit, Some(7));
        assert!(
            db.record_exit("fixture", started.elapsed().as_secs())
                .unwrap()
                .0
                >= 1
        );
    }

    #[test]
    fn malformed_arguments_and_working_directory_are_rejected() {
        let exe = std::env::current_exe().unwrap();
        assert!(
            spawn_executable(&json!({"target":exe.to_string_lossy(),"args":[42]}))
                .unwrap_err()
                .contains("argument")
        );
        assert!(spawn_executable(&json!({"target":exe.to_string_lossy(),"args":[],"workingDir":"C:\\missing-console-deck-directory"})).unwrap_err().contains("working directory"));
    }
}
