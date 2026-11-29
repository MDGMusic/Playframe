//! On-demand telemetry. No game hooks, injected DLLs, or automatic sensor drivers.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    io::{BufRead, BufReader},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::Manager;
use windows_sys::Win32::{
    Foundation::*,
    System::{ProcessStatus::*, SystemInformation::*, Threading::*},
    UI::WindowsAndMessaging::*,
};
const HIDDEN: u32 = 0x08000000;
const MAX_FRAMES: usize = 600;
#[derive(Default)]
pub struct TelemetryState {
    frames: Mutex<Option<Capture>>,
    samples: Mutex<Samples>,
    cached: Mutex<Option<(Instant, Option<u32>, Value)>>,
}
#[derive(Default)]
struct Samples {
    last: Option<(Instant, u64, u64)>,
    process: Option<(u32, u64, Instant, u64, u64, u64)>,
    sensors: Option<(Instant, Value)>,
}
struct Handle(HANDLE);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}
fn open_process(pid: u32) -> Result<Handle, String> {
    if pid == 0 {
        return Err("Choose a running game first.".into());
    }
    let handle =
        unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, pid) };
    if handle.is_null() {
        return Err(
            "This process exited or Windows denied access. Choose another running game.".into(),
        );
    }
    Ok(Handle(handle))
}
fn tick(f: FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}
pub fn process_identity(pid: u32) -> Result<u64, String> {
    let h = open_process(pid)?;
    let mut code = 0;
    unsafe {
        GetExitCodeProcess(h.0, &mut code);
    }
    if code != 259 {
        return Err("The selected game has exited.".into());
    }
    process_times(h.0)
        .map(|(created, _)| created)
        .ok_or("Cannot read game process identity".into())
}
fn process_times(h: HANDLE) -> Option<(u64, u64)> {
    unsafe {
        let (mut created, mut exited, mut kernel, mut user) = std::mem::zeroed();
        if GetProcessTimes(h, &mut created, &mut exited, &mut kernel, &mut user) == 0 {
            return None;
        }
        Some((tick(created), tick(kernel) + tick(user)))
    }
}
fn process_name(h: HANDLE) -> String {
    unsafe {
        let mut buf = [0u16; 32768];
        let mut len = buf.len() as u32;
        if QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) == 0 {
            return "Process".into();
        }
        String::from_utf16_lossy(&buf[..len as usize])
            .rsplit('\\')
            .next()
            .unwrap_or("Process")
            .to_string()
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pid: u32,
    name: String,
    title: String,
    suggested: bool,
}
unsafe extern "system" fn visit_window(hwnd: HWND, param: LPARAM) -> i32 {
    if IsWindowVisible(hwnd) == 0 || GetWindowTextLengthW(hwnd) == 0 {
        return 1;
    }
    let targets = &mut *(param as *mut Vec<Target>);
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == std::process::id() || targets.iter().any(|t| t.pid == pid) {
        return 1;
    }
    if let Ok(h) = open_process(pid) {
        let mut title = [0u16; 256];
        let len = GetWindowTextW(hwnd, title.as_mut_ptr(), 256);
        targets.push(Target {
            pid,
            name: process_name(h.0),
            title: String::from_utf16_lossy(&title[..len.max(0) as usize]),
            suggested: false,
        });
    }
    1
}
#[tauri::command]
pub fn performance_targets(app: tauri::AppHandle) -> Vec<Target> {
    let mut targets: Vec<Target> = Vec::new();
    unsafe {
        EnumWindows(Some(visit_window), &mut targets as *mut _ as LPARAM);
    }
    let mut previous_pid = 0;
    if let Some(state) = app.try_state::<crate::overlay::OverlayState>() {
        if let Ok(previous) = state.previous.lock() {
            unsafe {
                GetWindowThreadProcessId(*previous as HWND, &mut previous_pid);
            }
        }
    }
    if let Some(state) = app.try_state::<TelemetryState>() {
        if let Ok(lock) = state.frames.lock() {
            if let Some(capture) = lock.as_ref() {
                previous_pid = capture.pid;
            }
        }
    }
    if let Some(pid) = crate::sessions::active_pid(&app) {
        previous_pid = pid;
    }
    for target in &mut targets {
        target.suggested = target.pid == previous_pid;
    }
    targets.sort_by(|a, b| b.suggested.cmp(&a.suggested).then(a.title.cmp(&b.title)));
    targets
}
#[derive(Default)]
struct FrameData {
    chains: HashMap<String, VecDeque<(Instant, f64)>>,
    error: Option<String>,
    ended: bool,
}
struct Capture {
    child: Child,
    data: Arc<Mutex<FrameData>>,
    pid: u32,
    created: u64,
    binary: PathBuf,
    session: String,
}
impl Capture {
    fn stop(&mut self) {
        // Stop only our unique ETW session. Never stop a user's PresentMon session.
        if self.child.try_wait().ok().flatten().is_none() {
            if let Ok(mut stop) = Command::new(&self.binary)
                .args([
                    "--session_name",
                    &self.session,
                    "--terminate_existing_session",
                ])
                .creation_flags(HIDDEN)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
            {
                let deadline = Instant::now() + Duration::from_millis(1500);
                while stop.try_wait().ok().flatten().is_none() && Instant::now() < deadline {
                    std::thread::sleep(Duration::from_millis(20));
                }
                let _ = stop.kill();
                let _ = stop.wait();
            }
            let deadline = Instant::now() + Duration::from_millis(500);
            while self.child.try_wait().ok().flatten().is_none() && Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(20));
            }
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}
impl Drop for Capture {
    fn drop(&mut self) {
        self.stop();
    }
}
fn csv_fields(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' => {
                if quoted && chars.peek() == Some(&'"') {
                    current.push('"');
                    chars.next();
                } else {
                    quoted = !quoted;
                }
            }
            ',' if !quoted => {
                fields.push(std::mem::take(&mut current));
            }
            _ => current.push(c),
        }
    }
    fields.push(current);
    fields
}
fn accept_csv(fields: &[String], header: &[String], pid: u32) -> Option<(String, f64)> {
    let get = |name: &str| {
        header
            .iter()
            .position(|v| v == name)
            .and_then(|i| fields.get(i))
    };
    if get("ProcessID")?.parse::<u32>().ok()? != pid {
        return None;
    }
    let ms = get("MsBetweenPresents")?.parse::<f64>().ok()?;
    if !ms.is_finite() || ms <= 0.0 || ms > 10000.0 {
        return None;
    }
    Some((get("SwapChainAddress")?.to_string(), ms))
}
fn frame_summary(data: &FrameData) -> Value {
    let now = Instant::now();
    let chain = data
        .chains
        .iter()
        .filter(|(_, v)| !v.is_empty())
        .max_by_key(|(_, v)| {
            (
                v.iter()
                    .filter(|(at, _)| now.duration_since(*at) < Duration::from_secs(3))
                    .count(),
                v.back().map(|(at, _)| *at),
            )
        });
    let Some((key, values)) = chain else {
        return json!({"fps":null,"status":data.error.as_deref().unwrap_or(if data.ended{"Capture ended. The game exited or capture permission was denied."}else{"Waiting for game frames. Return to the game; some graphics APIs are unsupported."}),"running":!data.ended});
    };
    let last = values.back().map(|(at, _)| *at).unwrap_or(now);
    let history: Vec<f64> = values
        .iter()
        .filter(|(at, _)| last.duration_since(*at) < Duration::from_secs(30))
        .map(|(_, ms)| *ms)
        .collect();
    let recent: Vec<f64> = values
        .iter()
        .filter(|(at, _)| last.duration_since(*at) < Duration::from_secs(2))
        .map(|(_, ms)| *ms)
        .collect();
    if recent.len() < 2 {
        return json!({"fps":null,"status":"Gathering frame timing…","running":!data.ended});
    }
    let mean = recent.iter().sum::<f64>() / recent.len() as f64;
    let mut sorted = history.clone();
    sorted.sort_by(f64::total_cmp);
    let count = ((sorted.len() as f64 * 0.01).ceil() as usize).max(1);
    let slow = sorted[sorted.len() - count..].iter().sum::<f64>() / count as f64;
    json!({"fps":1000.0/mean,"ageSeconds":now.duration_since(last).as_secs_f64(),"frameMs":mean,"low1":if history.len()>=100{Some(1000.0/slow)}else{None},"p99Ms":if history.len()>=100{Some(sorted[((sorted.len()-1) as f64*0.99).ceil() as usize])}else{None},"sampleCount":history.len(),"history":history.iter().rev().take(120).rev().collect::<Vec<_>>(),"swapchain":key,"status":if data.ended{"Last capture · presented frames · busiest swap chain"}else{"PresentMon · presented frames · busiest swap chain"},"running":!data.ended})
}
pub fn stop(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<TelemetryState>() {
        if let Ok(mut capture) = state.frames.lock() {
            capture.take();
        }
    }
}
#[tauri::command]
pub async fn stop_frame_capture(app: tauri::AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || stop(&app))
        .await
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn start_frame_capture(pid: u32, app: tauri::AppHandle) -> Result<(), String> {
    start_capture(pid, app, false).await
}
pub async fn start_capture(pid: u32, app: tauri::AppHandle, live: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move||{
        let h=open_process(pid)?;if pid==std::process::id(){return Err("Select the game process, not Playframe.".into());}
        let(created,_)=process_times(h.0).ok_or("The selected process exited.")?;
        let binary=app.path().resource_dir().map_err(|e|e.to_string())?.join("presentmon/PresentMon.exe");
        if !binary.is_file(){return Err("The bundled PresentMon component is missing. Reinstall Playframe with the full installer.".into());}
        let state=app.state::<TelemetryState>();let mut lock=state.frames.lock().map_err(|_|"Capture state unavailable")?;lock.take();
        let session=format!("Playframe-{}-{}",std::process::id(),pid);
        let mut command=Command::new(&binary);command.args(["--process_id",&pid.to_string(),"--output_stdout","--v1_metrics","--no_console_stats","--session_name",&session,"--terminate_on_proc_exit"]);if !live{command.args(["--timed","60","--terminate_after_timed"]);}
        let mut child=command.creation_flags(HIDDEN).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e|format!("Could not start frame capture: {e}"))?;
        let stdout=child.stdout.take().ok_or("Frame output is unavailable")?;let stderr=child.stderr.take().ok_or("Frame diagnostics unavailable")?;
        let data=Arc::new(Mutex::new(FrameData::default()));let reader_data=data.clone();
        std::thread::spawn(move||{
            let mut header=Vec::new();
            for line in BufReader::new(stdout).lines().map_while(Result::ok){
                if line.len()>16384{continue;}let fields=csv_fields(&line);
                if fields.iter().any(|s|s=="MsBetweenPresents"){header=fields;continue;}
                if let Some((key,ms))=accept_csv(&fields,&header,pid){if let Ok(mut d)=reader_data.lock(){
                    if !d.chains.contains_key(&key)&&d.chains.len()>=8{continue;}
                    let queue=d.chains.entry(key).or_default();queue.push_back((Instant::now(),ms));while queue.len()>MAX_FRAMES{queue.pop_front();}
                }}
            }
            if let Ok(mut d)=reader_data.lock(){d.ended=true;}
        });let error_data=data.clone();
        std::thread::spawn(move||{for line in BufReader::new(stderr).lines().map_while(Result::ok){if line.to_lowercase().contains("error")||line.to_lowercase().contains("denied"){if let Ok(mut d)=error_data.lock(){d.error=Some(line.chars().take(350).collect());}}}});
        *lock=Some(Capture{child,data,pid,created,binary,session});Ok(())
    }).await.map_err(|e|e.to_string())?
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Sensor {
    name: String,
    sensor_type: String,
    identifier: String,
    value: Option<f64>,
}
fn sensor_snapshot() -> Value {
    let mut result = json!({"cpuTemperature":null,"gpuTemperature":null,"cpuPowerW":null,"gpuPowerW":null,"fans":[],"provider":false});
    if let Ok(connection) = wmi::WMIConnection::with_namespace_path("ROOT\\LibreHardwareMonitor") {
        if let Ok(sensors) =
            connection.raw_query::<Sensor>("SELECT Name, SensorType, Identifier, Value FROM Sensor")
        {
            result["provider"] = json!(true);
            let mut cpu = Vec::new();
            let mut gpu = Vec::new();
            let mut fans = Vec::new();
            for s in sensors {
                let Some(v) = s.value.filter(|v| v.is_finite()) else {
                    continue;
                };
                let cpu_sensor = s.identifier.contains("/cpu/")
                    || s.identifier.contains("/intelcpu/")
                    || s.identifier.contains("/amdcpu/");
                let gpu_sensor = s.identifier.contains("/gpu-");
                if s.sensor_type == "Temperature" && (-20.0..=150.0).contains(&v) {
                    if cpu_sensor {
                        cpu.push(v);
                    }
                    if gpu_sensor {
                        gpu.push(v);
                    }
                }
                if s.sensor_type == "Power" && (0.0..=2000.0).contains(&v) {
                    if cpu_sensor && s.name.to_lowercase().contains("package") {
                        result["cpuPowerW"] = json!(v);
                    }
                    if gpu_sensor
                        && (s.name.to_lowercase().contains("package")
                            || s.name.to_lowercase().contains("total"))
                    {
                        result["gpuPowerW"] = json!(v);
                    }
                }
                if s.sensor_type == "Fan" && (0.0..=50000.0).contains(&v) {
                    fans.push(json!({"name":s.name,"rpm":v}));
                }
            }
            result["cpuTemperature"] = json!(cpu.into_iter().max_by(f64::total_cmp));
            result["gpuTemperature"] = json!(gpu.into_iter().max_by(f64::total_cmp));
            result["fans"] = json!(fans.into_iter().take(8).collect::<Vec<_>>());
        }
    }
    result
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Cpu {
    name: String,
    current_clock_speed: Option<u32>,
    number_of_logical_processors: Option<u32>,
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct GpuEngine {
    name: String,
    utilization_percentage: u64,
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct GpuMemory {
    name: String,
    dedicated_usage: u64,
    shared_usage: u64,
}
#[tauri::command]
pub async fn telemetry_snapshot(pid: Option<u32>, app: tauri::AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || shared_snapshot(pid, &app))
        .await
        .map_err(|e| e.to_string())?
}
pub fn shared_snapshot(pid: Option<u32>, app: &tauri::AppHandle) -> Result<Value, String> {
    let state = app.state::<TelemetryState>();
    let mut cached = state
        .cached
        .lock()
        .map_err(|_| "Performance sampler unavailable")?;
    if let Some((at, old_pid, value)) = cached.as_ref() {
        if *old_pid == pid && at.elapsed() < Duration::from_millis(800) {
            return Ok(value.clone());
        }
    }
    let value = sample(pid, &state)?;
    *cached = Some((Instant::now(), pid, value.clone()));
    Ok(value)
}
fn sample(pid: Option<u32>, state: &TelemetryState) -> Result<Value, String> {
    unsafe {
        let mut cache = state
            .samples
            .lock()
            .map_err(|_| "Performance sampler unavailable")?;
        let now = Instant::now();
        let (mut idle, mut kernel, mut user) = std::mem::zeroed();
        if GetSystemTimes(&mut idle, &mut kernel, &mut user) == 0 {
            return Err("Windows CPU counters unavailable".into());
        }
        let (total, idle) = (tick(kernel) + tick(user), tick(idle));
        let cpu = cache.last.and_then(|(at, t, i)| {
            let dt = total.saturating_sub(t);
            (dt > 0 && now.duration_since(at) < Duration::from_secs(15))
                .then(|| 100.0 * (dt.saturating_sub(idle.saturating_sub(i))) as f64 / dt as f64)
        });
        cache.last = Some((now, total, idle));
        let mut memory: MEMORYSTATUSEX = std::mem::zeroed();
        memory.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut memory) == 0 {
            return Err("Windows memory counters unavailable".into());
        }
        let mut result = json!({"cpuPercent":cpu,"memoryUsedMb":(memory.ullTotalPhys-memory.ullAvailPhys)/1048576,"memoryTotalMb":memory.ullTotalPhys/1048576,"commitUsedMb":(memory.ullTotalPageFile-memory.ullAvailPageFile)/1048576,"commitLimitMb":memory.ullTotalPageFile/1048576,"game":null,"sensors":null,"cpuName":null,"clockMhz":null,"logicalProcessors":std::thread::available_parallelism().map(|n|n.get()).unwrap_or(1),"gpuPercent":null,"gpuDedicatedMb":null,"gpuSharedMb":null,"frames":{"fps":null,"running":false,"status":"Frame capture is off."}});
        if let Some(pid) = pid {
            if let Ok(h) = open_process(pid) {
                if let Some((created, cpu_ticks)) = process_times(h.0) {
                    let mut m: PROCESS_MEMORY_COUNTERS_EX = std::mem::zeroed();
                    m.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
                    let has_memory = GetProcessMemoryInfo(
                        h.0,
                        &mut m as *mut _ as *mut PROCESS_MEMORY_COUNTERS,
                        m.cb,
                    ) != 0;
                    let mut io: IO_COUNTERS = std::mem::zeroed();
                    let has_io = GetProcessIoCounters(h.0, &mut io) != 0;
                    let mut game_cpu = None;
                    let mut read = None;
                    let mut write = None;
                    if let Some((old_pid, old_created, at, old_ticks, r, w)) = cache.process {
                        if old_pid == pid && created == old_created {
                            let secs = now.duration_since(at).as_secs_f64();
                            if secs > 0.0 && secs < 15.0 {
                                game_cpu = Some(
                                    (cpu_ticks.saturating_sub(old_ticks) as f64
                                        / 10_000_000.0
                                        / secs
                                        / result["logicalProcessors"].as_f64().unwrap_or(1.0)
                                        * 100.0)
                                        .clamp(0.0, 100.0),
                                );
                                if has_io {
                                    read = Some(
                                        io.ReadTransferCount.saturating_sub(r) as f64
                                            / secs
                                            / 1048576.0,
                                    );
                                    write = Some(
                                        io.WriteTransferCount.saturating_sub(w) as f64
                                            / secs
                                            / 1048576.0,
                                    );
                                }
                            }
                        }
                    }
                    cache.process = Some((
                        pid,
                        created,
                        now,
                        cpu_ticks,
                        io.ReadTransferCount,
                        io.WriteTransferCount,
                    ));
                    result["game"] = json!({"pid":pid,"name":process_name(h.0),"cpuPercent":game_cpu,"memoryMb":if has_memory{Some(m.WorkingSetSize/1048576)}else{None},"privateMb":if has_memory{Some(m.PrivateUsage/1048576)}else{None},"readMbSec":read,"writeMbSec":write});
                }
            } else {
                cache.process = None;
            }
        } else {
            cache.process = None;
        }
        if cache
            .sensors
            .as_ref()
            .is_none_or(|(at, _)| now.duration_since(*at) > Duration::from_secs(5))
        {
            let mut sensors = sensor_snapshot();
            if let Ok(connection) = wmi::WMIConnection::new() {
                if let Ok(cpus)=connection.raw_query::<Cpu>("SELECT Name, CurrentClockSpeed, NumberOfLogicalProcessors FROM Win32_Processor"){if let Some(cpu)=cpus.first(){sensors["cpuName"]=json!(cpu.name);sensors["clockMhz"]=json!(cpu.current_clock_speed);sensors["logicalProcessors"]=json!(cpus.iter().filter_map(|c|c.number_of_logical_processors).sum::<u32>());}}
            }
            cache.sensors = Some((now, sensors));
        }
        result["sensors"] = cache
            .sensors
            .as_ref()
            .map(|(_, v)| v.clone())
            .unwrap_or(Value::Null);
        result["cpuName"] = result["sensors"]["cpuName"].clone();
        result["clockMhz"] = result["sensors"]["clockMhz"].clone();
        if let Some(pid) = pid {
            if let Ok(connection) = wmi::WMIConnection::new() {
                let prefix = format!("pid_{pid}_");
                if let Ok(engines)=connection.raw_query::<GpuEngine>(format!("SELECT Name, UtilizationPercentage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine WHERE Name LIKE 'pid_{pid}_%'")){
                // Windows reports many engines. Show the busiest engine, not an invalid sum over adapters.
                result["gpuPercent"]=json!(engines.iter().filter(|e|e.name.starts_with(&prefix)).map(|e|e.utilization_percentage.min(100)).max());
            }
                if let Ok(mem)=connection.raw_query::<GpuMemory>(format!("SELECT Name, DedicatedUsage, SharedUsage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory WHERE Name LIKE 'pid_{pid}_%'")){
                let matched:Vec<_>=mem.iter().filter(|m|m.name.starts_with(&prefix)).collect();if !matched.is_empty(){result["gpuDedicatedMb"]=json!(matched.iter().map(|m|m.dedicated_usage).sum::<u64>()/1048576);result["gpuSharedMb"]=json!(matched.iter().map(|m|m.shared_usage).sum::<u64>()/1048576);}
            }
            }
        }
        drop(cache);
        if let Ok(mut lock) = state.frames.lock() {
            if let Some(capture) = lock.as_mut() {
                let matching = pid == Some(capture.pid)
                    && open_process(capture.pid)
                        .ok()
                        .and_then(|h| process_times(h.0))
                        .is_some_and(|(created, _)| created == capture.created);
                if matching || pid.is_none() {
                    if let Ok(data) = capture.data.lock() {
                        result["frames"] = frame_summary(&data);
                    }
                }
            }
        }
        Ok(result)
    }
}
#[tauri::command]
pub fn sensor_help() -> Result<(), String> {
    crate::shell_open("https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn real_windows_counters_return_memory_and_current_process_without_capture() {
        let state = TelemetryState::default();
        let first = sample(Some(std::process::id()), &state).unwrap();
        assert!(first["memoryTotalMb"].as_u64().unwrap() > 0);
        assert!(first["game"]["memoryMb"].as_u64().unwrap() > 0);
        assert_eq!(first["game"]["pid"], std::process::id());
        assert!(first["frames"]["fps"].is_null());
        std::thread::sleep(Duration::from_millis(30));
        let next = sample(Some(std::process::id()), &state).unwrap();
        assert!((0.0..=100.0).contains(&next["cpuPercent"].as_f64().unwrap()));
        assert!((0.0..=100.0).contains(&next["game"]["cpuPercent"].as_f64().unwrap()));
        assert!(state.frames.lock().unwrap().is_none());
    }
    #[test]
    fn csv_handles_quotes_and_rejects_wrong_process_and_invalid_time() {
        let header = csv_fields("Application,ProcessID,SwapChainAddress,MsBetweenPresents");
        let row = csv_fields("\"A, B.exe\",42,0x123,16.667");
        assert_eq!(row[0], "A, B.exe");
        assert_eq!(
            accept_csv(&row, &header, 42),
            Some(("0x123".into(), 16.667))
        );
        assert!(accept_csv(&row, &header, 43).is_none());
        for n in ["NaN", "inf", "0", "-1", "10001"] {
            assert!(accept_csv(&csv_fields(&format!("A,42,0x1,{n}")), &header, 42).is_none());
        }
    }
    #[test]
    fn frame_stats_choose_busiest_chain_and_label_older_readings() {
        let mut d = FrameData::default();
        let now = Instant::now();
        d.chains
            .insert("game".into(), (0..200).map(|_| (now, 10.0)).collect());
        d.chains
            .insert("launcher".into(), (0..3).map(|_| (now, 40.0)).collect());
        let value = frame_summary(&d);
        assert_eq!(value["fps"], 100.0);
        assert_eq!(value["low1"], 100.0);
        assert_eq!(value["swapchain"], "game");
        for chain in d.chains.values_mut() {
            for item in chain {
                item.0 = now - Duration::from_secs(3);
            }
        }
        assert!(frame_summary(&d)["ageSeconds"].as_f64().unwrap() >= 3.0);
    }
}
