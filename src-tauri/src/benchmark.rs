use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    time::{Duration, Instant},
};
use tauri::Manager;
use windows_sys::Win32::{
    Foundation::*,
    System::{ProcessStatus::*, Threading::*},
};
fn tick(value: FILETIME) -> u64 {
    ((value.dwHighDateTime as u64) << 32) | value.dwLowDateTime as u64
}
fn measure(app: tauri::AppHandle) -> Result<Value, String> {
    static RUNNING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = RUNNING
        .try_lock()
        .map_err(|_| "A performance check is already running")?;
    let started = Instant::now();
    let mut previous = HashMap::new();
    let mut readings = Vec::new();
    let logical = std::thread::available_parallelism()
        .map(|v| v.get())
        .unwrap_or(1) as f64;
    let mut at = Instant::now();
    for _ in 0..21 {
        let all = crate::sessions::snapshot();
        let mut owned = HashSet::from([std::process::id()]);
        loop {
            let old = owned.len();
            for process in &all {
                if owned.contains(&process.parent) {
                    owned.insert(process.pid);
                }
            }
            if old == owned.len() {
                break;
            }
        }
        let (mut cpu, mut private, mut working, mut measured) = (0u64, 0usize, 0usize, 0usize);
        for process in all.iter().filter(|p| owned.contains(&p.pid)) {
            unsafe {
                let handle = OpenProcess(
                    PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ,
                    0,
                    process.pid,
                );
                if handle.is_null() {
                    continue;
                }
                let (mut born, mut exited, mut kernel, mut user) = std::mem::zeroed();
                if GetProcessTimes(handle, &mut born, &mut exited, &mut kernel, &mut user) != 0 {
                    let total = tick(kernel) + tick(user);
                    if let Some(old) = previous.insert((process.pid, process.born), total) {
                        cpu += total.saturating_sub(old);
                    }
                }
                let mut memory: PROCESS_MEMORY_COUNTERS_EX = std::mem::zeroed();
                memory.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
                if GetProcessMemoryInfo(
                    handle,
                    &mut memory as *mut _ as *mut PROCESS_MEMORY_COUNTERS,
                    memory.cb,
                ) != 0
                {
                    private += memory.PrivateUsage;
                    working += memory.WorkingSetSize;
                    measured += 1;
                }
                CloseHandle(handle);
            }
        }
        let now = Instant::now();
        let seconds = now.duration_since(at).as_secs_f64();
        at = now;
        if !readings.is_empty() || started.elapsed() > Duration::from_millis(400) {
            let percent = if seconds > 0.0 {
                cpu as f64 / 10_000_000.0 / seconds / logical * 100.0
            } else {
                0.0
            };
            readings.push(json!({"cpuPercent":percent,"privateMb":private/1048576,"workingSetMb":working/1048576,"processes":measured}));
        }
        if started.elapsed() < Duration::from_secs(10) {
            std::thread::sleep(Duration::from_millis(500));
        }
    }
    let count = readings.len().max(1) as f64;
    let cpu = readings
        .iter()
        .filter_map(|v| v["cpuPercent"].as_f64())
        .sum::<f64>()
        / count;
    let value = json!({"version":env!("CARGO_PKG_VERSION"),"durationSeconds":started.elapsed().as_secs_f64(),"logicalProcessors":logical,"averageCpuPercent":cpu,"peakPrivateMb":readings.iter().filter_map(|v|v["privateMb"].as_u64()).max(),"samples":readings,"hudEnabled":crate::hud::performance_hud_status(app.clone())["enabled"],"scope":"Playframe host and readable descendant WebView processes; CPU includes the sampler. Working sets may share pages. This is not a game FPS benchmark."});
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    std::fs::write(
        root.join("last-benchmark.json"),
        serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(value)
}
#[tauri::command]
pub async fn benchmark_frontend(app: tauri::AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || measure(app))
        .await
        .map_err(|e| e.to_string())?
}
