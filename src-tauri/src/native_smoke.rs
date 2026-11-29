//! Opt-in integration executable. Uses real bundled assets, CSP and Windows
//! WebView2 IPC, with no visible windows, tray, hotkeys or user library access.
use crate::{builtin, resident, storage::Database};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{atomic::AtomicBool, Mutex},
};
use tauri::{Manager, WebviewWindowBuilder};

pub struct SmokeState {
    root: PathBuf,
    events: Mutex<Vec<Value>>,
}
pub fn active(app: &tauri::AppHandle) -> bool {
    app.try_state::<SmokeState>().is_some()
}
pub fn player_builder<'a>(
    app: &'a tauri::AppHandle,
    builder: WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle>,
) -> WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle> {
    if let Some(state) = app.try_state::<SmokeState>() {
        builder.fullscreen(false).visible(false).focused(false).skip_taskbar(true)
            .data_directory(state.root.join("webview"))
            .additional_browser_args("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding")
            .initialization_script(include_str!("../tests/native-player-smoke.js"))
    } else {
        builder.fullscreen(true)
    }
}
#[tauri::command]
fn smoke_report(stage: String, detail: Value, app: tauri::AppHandle, window: tauri::WebviewWindow) {
    let state = app.state::<SmokeState>();
    {
        let mut events = state.events.lock().unwrap();
        events.push(json!({"stage":stage,"window":window.label(),"detail":detail}));
        let _ = std::fs::write(
            state.root.join("report.json"),
            serde_json::to_vec_pretty(&*events).unwrap(),
        );
    }
    if stage == "error" {
        app.exit(1);
    }
    if stage == "playing" {
        // The renderer deliberately ignores the close event. Prove the real
        // native deadline releases a player without a JavaScript response.
        builtin::request_close(&app);
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(14));
            let closed = app.get_webview_window("emulator").is_none();
            let state = app.state::<SmokeState>();
            let mut events = state.events.lock().unwrap();
            events.push(json!({"stage":"native-close-deadline","closed":closed}));
            let _ = std::fs::write(
                state.root.join("report.json"),
                serde_json::to_vec_pretty(&*events).unwrap(),
            );
            app.exit(if closed { 0 } else { 1 });
        });
    }
}
#[tauri::command]
async fn smoke_hud_window(app: tauri::AppHandle) -> Result<Value, String> {
    crate::hud::create_window(&app, &crate::hud::Config::default())?;
    let window = app
        .get_webview_window("performance-hud")
        .ok_or("Hidden HUD missing")?;
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;
    let ex = unsafe { GetWindowLongPtrW(hwnd.0 as _, GWL_EXSTYLE) } as u32;
    // Tao uses WM_NCCALCSIZE to remove chrome; WS_THICKFRAME alone is not a decoration test.
    let result = json!({"hidden":!window.is_visible().unwrap_or(true),"clickThrough":ex&WS_EX_TRANSPARENT!=0,"noActivate":ex&WS_EX_NOACTIVATE!=0,"topmost":ex&WS_EX_TOPMOST!=0,"borderless":!window.is_decorated().unwrap_or(true) && !window.is_resizable().unwrap_or(true)});
    if result.as_object().unwrap().values().any(|v| v != true) {
        return Err(format!("Hidden HUD window flags failed: {result}"));
    }
    crate::hud::hide(&app);
    Ok(result)
}
#[tauri::command]
async fn smoke_session_tracking(app: tauri::AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move||{
        let main=app.get_webview_window("main").ok_or("Hidden main missing")?;
        let launch=crate::launch_entry_inner("session-fixture".into(),app.clone(),main.clone())?;
        let mut pids=std::collections::BTreeSet::new();
        let began=std::time::Instant::now();
        while began.elapsed()<std::time::Duration::from_secs(22) {
            let sessions=crate::sessions::game_sessions(app.clone());
            if let Some(row)=sessions.iter().find(|v|v["id"]=="session-fixture") {
                if let Some(pid)=row["pid"].as_u64(){pids.insert(pid);}
            } else if !pids.is_empty() {break;}
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let db=app.state::<Database>();
        let (seconds,last):(i64,i64)=db.connection.lock().map_err(|_|"Fixture DB unavailable")?.query_row("SELECT playtime,last_played FROM play_stats WHERE id='session-fixture'",[],|row|Ok((row.get(0)?,row.get(1)?))).map_err(|e|e.to_string())?;
        let finished=!crate::sessions::game_sessions(app.clone()).iter().any(|v|v["id"]=="session-fixture");
        if pids.len()<2||seconds<4||last==0||!finished||main.is_visible().unwrap_or(true){return Err(format!("Hidden handoff failed: pids={pids:?} seconds={seconds} finished={finished}"));}
        Ok(json!({"launch":launch,"pids":pids,"playtime":seconds,"finished":finished,"mainHidden":true}))
    }).await.map_err(|e|e.to_string())?
}
pub fn run() {
    let root = PathBuf::from(
        std::env::var_os("CONSOLE_DECK_SMOKE_DIR").expect("Set isolated smoke output directory"),
    );
    std::fs::create_dir_all(&root).unwrap();
    let rom = root.join("fixture.nes");
    std::fs::write(
        &rom,
        include_bytes!("../../tests/fixtures/console-deck-test.nes"),
    )
    .unwrap();
    let mut context = crate::app_context();
    context.config_mut().identifier = "com.consoledeck.native-smoke".into();
    context.config_mut().app.windows.clear();
    tauri::Builder::default()
        .setup(move |app| {
            let db = Database::open(&root.join("test.sqlite3")).unwrap();
            let fixture = json!({"entries":[{"id":"smoke","name":"CC0 native fixture","target":rom,"romPath":rom,"romLaunchMode":"builtin","builtinCore":"fceumm"}],"settings":{"minimizeOnLaunch":false,"restoreOnExit":false}});
            let mut fixture=fixture;
            fixture["entries"].as_array_mut().unwrap().push(json!({"id":"session-fixture","name":"Hidden child handoff fixture","kind":"game","source":"manual","target":std::env::current_exe().unwrap(),"args":["--session-fixture-parent"],"playtime":0,"categories":[],"collections":[]}));
            db.connection.lock().unwrap().execute("INSERT INTO app_state(id,value) VALUES(1,?1)", [fixture.to_string()]).unwrap();
            app.manage(db);
            app.manage(crate::sessions::Sessions::default());
            app.manage(crate::hud::HudState::default());
            app.manage(builtin::PlayerState(Mutex::new(None)));
            app.manage(resident::Lifetime { quit: AtomicBool::new(false) });
            app.manage(SmokeState { root: root.clone(), events: Mutex::new(vec![]) });
            WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("emulator/player.html".into()))
                .visible(false).focused(false).skip_taskbar(true).data_directory(root.join("webview"))
                .additional_browser_args("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding")
                .initialization_script(include_str!("../tests/native-launch-smoke.js")).build()?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(90));
                let state = handle.state::<SmokeState>();
                let mut events = state.events.lock().unwrap();
                events.push(json!({"stage":"timeout"}));
                let _ = std::fs::write(state.root.join("report.json"), serde_json::to_vec_pretty(&*events).unwrap());
                handle.exit(2);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![smoke_session_tracking,crate::benchmark::benchmark_frontend,smoke_hud_window,crate::hud::performance_hud_status,crate::hud::performance_hud_heartbeat,crate::launch_entry,builtin::builtin_ui_ready,builtin::builtin_prepare,builtin::builtin_started,builtin::builtin_save,builtin::builtin_load,builtin::builtin_close,smoke_report])
        .run(context).expect("Hidden native smoke test failed");
}
