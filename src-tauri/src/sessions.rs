//! Process identity based game sessions. Polling exists only while a launch is active.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};
use windows_sys::Win32::{
    Foundation::*,
    System::{Diagnostics::ToolHelp::*, Threading::*},
};
#[derive(Clone, Debug)]
pub struct Process {
    pub pid: u32,
    pub parent: u32,
    pub born: u64,
    pub path: String,
}
#[derive(Default)]
pub struct Sessions(pub Mutex<HashMap<String, Value>>);
fn key(path: &str) -> String {
    path.replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}
fn helper(path: &str) -> bool {
    let name = path.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase();
    [
        "crash",
        "reporter",
        "setup",
        "unins",
        "webhelper",
        "bootstrap",
        "launcher",
    ]
    .iter()
    .any(|s| name.contains(s))
}
pub fn snapshot() -> Vec<Process> {
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return vec![];
        }
        let mut result = Vec::new();
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(snap, &mut entry);
        while more != 0 {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, entry.th32ProcessID);
            if !h.is_null() {
                let (mut born, mut exit, mut kernel, mut user) = std::mem::zeroed();
                let mut buf = [0u16; 32768];
                let mut len = buf.len() as u32;
                if GetProcessTimes(h, &mut born, &mut exit, &mut kernel, &mut user) != 0
                    && QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0
                {
                    result.push(Process {
                        pid: entry.th32ProcessID,
                        parent: entry.th32ParentProcessID,
                        born: ((born.dwHighDateTime as u64) << 32) | born.dwLowDateTime as u64,
                        path: String::from_utf16_lossy(&buf[..len as usize]),
                    });
                }
                CloseHandle(h);
            }
            more = Process32NextW(snap, &mut entry);
        }
        CloseHandle(snap);
        result
    }
}
pub fn select(
    processes: &[Process],
    known: &HashMap<u32, u64>,
    root_pid: Option<u32>,
    folder: Option<&str>,
    exe: Option<&str>,
) -> HashMap<u32, u64> {
    let mut found = HashMap::new();
    let folder = folder.map(|p| key(p) + "\\");
    let exe = exe.map(key);
    for p in processes {
        let path = key(&p.path);
        if p.pid == std::process::id() {
            continue;
        }
        if known.get(&p.pid) == Some(&p.born)
            || root_pid == Some(p.pid)
            || exe.as_ref().is_some_and(|e| *e == path)
            || folder
                .as_ref()
                .is_some_and(|f| path.starts_with(f) && !helper(&path))
        {
            found.insert(p.pid, p.born);
        }
    }
    // Follow descendants even after a bootstrap process exits. Creation time prevents PID reuse.
    let mut parents: HashMap<u32, u64> = known
        .iter()
        .filter(|(pid, born)| !processes.iter().any(|p| p.pid == **pid && p.born != **born))
        .map(|(p, b)| (*p, *b))
        .collect();
    parents.extend(found.clone());
    loop {
        let count = found.len();
        for p in processes {
            if parents.get(&p.parent).is_some_and(|born| p.born >= *born)
                && !helper(&p.path)
                && p.pid != std::process::id()
            {
                found.insert(p.pid, p.born);
            }
        }
        parents.extend(found.clone());
        if count == found.len() {
            break;
        }
    }
    found
}
fn best_target(rows: &[Process], found: &HashMap<u32, u64>, previous: Option<u32>) -> Option<u32> {
    use windows_sys::Win32::UI::WindowsAndMessaging::*;
    unsafe extern "system" fn window(hwnd: HWND, data: LPARAM) -> i32 {
        let scores = &mut *(data as *mut HashMap<u32, i64>);
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if IsWindowVisible(hwnd) != 0 && GetWindow(hwnd, GW_OWNER).is_null() {
            let mut rect = std::mem::zeroed();
            if GetWindowRect(hwnd, &mut rect) != 0 {
                let area =
                    (rect.right - rect.left).max(0) as i64 * (rect.bottom - rect.top).max(0) as i64;
                scores
                    .entry(pid)
                    .and_modify(|v| *v = (*v).max(area))
                    .or_insert(area);
            }
        }
        1
    }
    let mut scores: HashMap<u32, i64> = HashMap::new();
    unsafe {
        EnumWindows(Some(window), &mut scores as *mut _ as LPARAM);
        let mut foreground = 0;
        GetWindowThreadProcessId(GetForegroundWindow(), &mut foreground);
        if found.contains_key(&foreground) {
            return Some(foreground);
        }
    }
    rows.iter()
        .filter(|p| found.contains_key(&p.pid))
        .max_by_key(|p| {
            (
                scores.get(&p.pid).copied().unwrap_or(0),
                Some(p.pid) == previous,
                std::cmp::Reverse(p.born),
            )
        })
        .map(|p| p.pid)
}
pub fn active_pid(app: &tauri::AppHandle) -> Option<u32> {
    app.try_state::<Sessions>()?
        .0
        .lock()
        .ok()?
        .values()
        .filter(|v| v["status"] == "running")
        .max_by_key(|v| v["startedAt"].as_u64().unwrap_or(0))?["pid"]
        .as_u64()
        .map(|v| v as u32)
}
#[tauri::command]
pub fn game_sessions(app: tauri::AppHandle) -> Vec<Value> {
    app.state::<Sessions>()
        .0
        .lock()
        .map(|m| m.values().cloned().collect())
        .unwrap_or_default()
}
#[tauri::command]
pub fn forget_session(id: String, app: tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<Sessions>();
    let mut m = state.0.lock().map_err(|_| "Session tracker unavailable")?;
    if m.get(&id).is_some_and(|s| s["status"] == "running") {
        return Err("This game is still running. Close it normally to finish tracking.".into());
    }
    m.remove(&id);
    Ok(())
}
pub fn start(app: tauri::AppHandle, entry: Value, root_pid: Option<u32>) -> Result<(), String> {
    let id = entry["id"].as_str().ok_or("Missing game ID")?.to_string();
    let state = app.state::<Sessions>();
    {
        let mut m = state.0.lock().map_err(|_| "Session tracker unavailable")?;
        if m.get(&id)
            .is_some_and(|s| s["status"] == "running" || s["status"] == "starting")
        {
            return Err("This game already has an active session.".into());
        }
        m.insert(id.clone(),json!({"id":id,"name":entry["name"],"status":"starting","pid":null,"message":"Waiting for the game process…"}));
    }
    let _ = app.emit("game-session", json!({"id":id,"status":"starting"}));
    let folder =
        crate::discovery::installation_dir(&entry).map(|p| p.to_string_lossy().into_owned());
    let exe = entry["trackingTarget"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| {
            entry["target"]
                .as_str()
                .filter(|s| s.to_lowercase().ends_with(".exe"))
                .map(String::from)
        });
    let baseline = entry["playtime"].as_u64().unwrap_or(0);
    let identity = root_pid.and_then(|pid| {
        crate::telemetry::process_identity(pid)
            .ok()
            .map(|born| (pid, born))
    });
    std::thread::spawn(move || {
        let waiting = Instant::now();
        let started_at = crate::discovery::now();
        let mut known = HashMap::new();
        if let Some((pid, born)) = identity {
            known.insert(pid, born);
        }
        let mut mapping = None;
        let mut mapped_pid = None;
        let mut started = None;
        let mut checkpoint = Instant::now();
        let mut last_seen = 0;
        let mut credited = 0;
        let mut empty = 0;
        loop {
            if crate::resident::quitting(&app) {
                break;
            }
            let rows = snapshot();
            let found = select(&rows, &known, None, folder.as_deref(), exe.as_deref());
            known.extend(found.clone());
            let found: HashMap<_, _> = found
                .into_iter()
                .filter(|(pid, _)| rows.iter().any(|p| p.pid == *pid && !helper(&p.path)))
                .collect();
            if !found.is_empty() {
                known.extend(found.clone());
                empty = 0;
                let now = crate::discovery::now();
                if started.is_none() {
                    started = Some(Instant::now());
                    if let Err(e) = app
                        .state::<crate::storage::Database>()
                        .record_launch(&id, now)
                    {
                        crate::recovery::log(&app, "session", &e);
                    }
                    let _ = app.emit("entry-launched", json!({"id":id,"lastPlayed":now}));
                }
                let pid = best_target(&rows, &found, mapped_pid);
                last_seen = started.unwrap().elapsed().as_secs();
                let target_changed = pid != mapped_pid;
                if target_changed {
                    mapping.take();
                    if let Some(pid) = pid {
                        let profile = entry
                            .get("inputProfile")
                            .and_then(|v| {
                                serde_json::from_value::<crate::mapping::Profile>(v.clone()).ok()
                            })
                            .unwrap_or_default();
                        mapping = crate::mapping::start(&app, pid, profile);
                    }
                    mapped_pid = pid;
                }
                let value = json!({"id":id,"name":entry["name"],"status":"running","pid":pid,"startedAt":started_at,"seconds":last_seen,"baseline":baseline,"message":"Tracking game and child processes"});
                if let Ok(mut m) = app.state::<Sessions>().0.lock() {
                    m.insert(id.clone(), value.clone());
                }
                if target_changed {
                    if let Some(pid) = pid {
                        crate::hud_preferences::auto_pin(&app, pid);
                    }
                }
                let _ = app.emit("game-session", value);
            } else if started.is_some() {
                empty += 1;
                if empty >= 3 {
                    break;
                }
            } else if waiting.elapsed() > Duration::from_secs(90) {
                let value = json!({"id":id,"name":entry["name"],"status":"unconfirmed","message":"No matching game process was found. In Manage, choose the game executable under Session tracking. No playtime was added."});
                if let Ok(mut m) = app.state::<Sessions>().0.lock() {
                    m.insert(id.clone(), value.clone());
                }
                let _ = app.emit("game-session", value);
                let another = app
                    .state::<Sessions>()
                    .0
                    .lock()
                    .map(|rows| {
                        rows.values()
                            .any(|v| v["status"] == "running" || v["status"] == "starting")
                    })
                    .unwrap_or(true);
                if !another
                    && !crate::resident::quitting(&app)
                    && crate::resident::should_return(&app)
                {
                    crate::resident::show(&app);
                }
                return;
            }
            if started.is_some() {
                if checkpoint.elapsed() >= Duration::from_secs(15) {
                    let elapsed = last_seen;
                    if elapsed > credited {
                        if app
                            .state::<crate::storage::Database>()
                            .record_session(&id, baseline.saturating_add(elapsed))
                            .is_ok()
                        {
                            credited = elapsed;
                        }
                    }
                    checkpoint = Instant::now();
                }
            }
            std::thread::sleep(Duration::from_secs(2));
        }
        if started.is_some() {
            let elapsed = last_seen;
            if let Ok((playtime, last)) = app
                .state::<crate::storage::Database>()
                .record_session(&id, baseline.saturating_add(elapsed))
            {
                let _ = app.emit(
                    "entry-exited",
                    json!({"id":id,"playtime":playtime,"lastPlayed":last}),
                );
            }
            if let Ok(mut m) = app.state::<Sessions>().0.lock() {
                m.remove(&id);
            }
            let _ = app.emit("game-session", json!({"id":id,"status":"ended"}));
            let another = app
                .state::<Sessions>()
                .0
                .lock()
                .map(|m| {
                    m.values()
                        .any(|s| s["status"] == "running" || s["status"] == "starting")
                })
                .unwrap_or(true);
            if !another && !crate::resident::quitting(&app) && crate::resident::should_return(&app)
            {
                crate::resident::show(&app);
            }
        }
    });
    Ok(())
}
pub fn flush(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<Sessions>() {
        if let Ok(rows) = state.0.lock() {
            for (id, value) in rows.iter().filter(|(_, v)| v["status"] == "running") {
                let total = value["baseline"]
                    .as_u64()
                    .unwrap_or(0)
                    .saturating_add(value["seconds"].as_u64().unwrap_or(0));
                if let Err(e) = app
                    .state::<crate::storage::Database>()
                    .record_session(id, total)
                {
                    crate::recovery::log(app, "session-flush", &e);
                }
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn p(pid: u32, parent: u32, born: u64, path: &str) -> Process {
        Process {
            pid,
            parent,
            born,
            path: path.into(),
        }
    }
    #[test]
    fn follows_child_after_bootstrap_exit_without_tracking_unrelated_apps() {
        let old = HashMap::from([(10, 100)]);
        let rows = vec![
            p(11, 10, 101, "C:\\Games\\game.exe"),
            p(12, 99, 102, "C:\\Other\\game.exe"),
        ];
        assert_eq!(
            select(&rows, &old, None, None, None),
            HashMap::from([(11, 101)])
        );
    }
    #[test]
    fn follows_nested_handoff_but_rejects_reused_parent() {
        let known = HashMap::from([(10, 100)]);
        let rows = vec![
            p(10, 0, 200, "C:\\Other\\new.exe"),
            p(11, 10, 201, "C:\\Other\\child.exe"),
        ];
        assert!(select(&rows, &known, None, None, None).is_empty());
        let rows = vec![
            p(11, 10, 101, "C:\\Game\\game.exe"),
            p(12, 11, 102, "C:\\Game\\render.exe"),
        ];
        assert_eq!(select(&rows, &known, None, None, None).len(), 2);
    }
    #[test]
    fn rejects_pid_reuse_and_folder_prefix_collisions() {
        let rows = vec![
            p(10, 0, 99, "C:\\Other\\x.exe"),
            p(11, 0, 101, "C:\\Games2\\x.exe"),
            p(12, 0, 102, "C:\\Games\\game.exe"),
            p(13, 0, 103, "C:\\Games\\crashreporter.exe"),
        ];
        assert_eq!(
            select(
                &rows,
                &HashMap::from([(10, 100)]),
                None,
                Some("C:\\Games"),
                None
            ),
            HashMap::from([(12, 102)])
        );
    }
}
