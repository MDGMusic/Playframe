use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager, State};
pub struct ToolsState {
    pub low_impact: AtomicBool,
    pub original_priority: u32,
}
fn folder(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    let p = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(name);
    std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}
pub fn setup(app: &tauri::AppHandle) -> Result<(), String> {
    use windows_sys::Win32::System::Threading::*;
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("low-impact.json");
    let enabled = std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice::<bool>(&b).ok())
        .unwrap_or(false);
    let original = unsafe { GetPriorityClass(GetCurrentProcess()) };
    app.manage(ToolsState {
        low_impact: AtomicBool::new(false),
        original_priority: if original == 0 {
            NORMAL_PRIORITY_CLASS
        } else {
            original
        },
    });
    if enabled {
        set_impact_mode(true, app.clone(), app.state::<ToolsState>())?;
    }
    Ok(())
}
#[tauri::command]
pub fn impact_status(state: State<ToolsState>) -> bool {
    state.low_impact.load(Ordering::Relaxed)
}
#[tauri::command]
pub fn set_impact_mode(
    enabled: bool,
    app: tauri::AppHandle,
    state: State<ToolsState>,
) -> Result<(), String> {
    use windows_sys::Win32::System::Threading::*;
    let priority = if enabled {
        BELOW_NORMAL_PRIORITY_CLASS
    } else {
        state.original_priority
    };
    if unsafe { SetPriorityClass(GetCurrentProcess(), priority) } == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("low-impact.json");
    if let Err(e) = std::fs::write(
        file,
        if enabled {
            b"true".as_slice()
        } else {
            b"false".as_slice()
        },
    ) {
        unsafe {
            SetPriorityClass(
                GetCurrentProcess(),
                if state.low_impact.load(Ordering::Relaxed) {
                    BELOW_NORMAL_PRIORITY_CLASS
                } else {
                    state.original_priority
                },
            );
        }
        return Err(e.to_string());
    }
    state.low_impact.store(enabled, Ordering::Relaxed);
    let _ = app.emit("impact-mode", enabled);
    Ok(())
}
struct ComGuard(bool);
impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.0 {
            unsafe {
                windows::Win32::System::Com::CoUninitialize();
            }
        }
    }
}
fn audio_change(volume: Option<f32>, muted: Option<bool>) -> Result<Value, String> {
    unsafe {
        use windows::Win32::{
            Media::Audio::{Endpoints::IAudioEndpointVolume, *},
            System::Com::*,
        };
        let initialized = CoInitializeEx(None, COINIT_MULTITHREADED);
        let _guard = ComGuard(initialized.is_ok());
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| e.to_string())?;
        let endpoint: IAudioEndpointVolume = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| e.to_string())?;
        if let Some(v) = volume {
            if !v.is_finite() || !(0.0..=100.0).contains(&v) {
                return Err("Volume must be between 0 and 100.".into());
            }
            endpoint
                .SetMasterVolumeLevelScalar(v / 100.0, std::ptr::null())
                .map_err(|e| e.to_string())?;
        }
        if let Some(v) = muted {
            endpoint
                .SetMute(v, std::ptr::null())
                .map_err(|e| e.to_string())?;
        }
        Ok(
            json!({"volume":(endpoint.GetMasterVolumeLevelScalar().map_err(|e|e.to_string())?*100.0).round(),"muted":endpoint.GetMute().map_err(|e|e.to_string())?.as_bool()}),
        )
    }
}
#[tauri::command]
pub async fn audio_control(volume: Option<f32>, muted: Option<bool>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || audio_change(volume, muted))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn saved_items(app: tauri::AppHandle) -> Result<Value, String> {
    let file = folder(&app, "saved")?.join("notes.json");
    let notes = match std::fs::read(file) {
        Ok(bytes) => {
            let value: Value = serde_json::from_slice(&bytes)
                .map_err(|_| "Saved notes are unreadable. The original file was preserved.")?;
            validate_notes(&value)?;
            value
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!([]),
        Err(e) => return Err(e.to_string()),
    };
    let root = folder(&app, "screenshots")?;
    let mut images = Vec::new();
    for item in std::fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let path = item.path();
        if path.extension().is_some_and(|e| e == "png") {
            images.push(
                json!({"name":item.file_name().to_string_lossy(),"path":path.to_string_lossy()}),
            );
        }
    }
    images.sort_by(|a, b| b["name"].as_str().cmp(&a["name"].as_str()));
    images.truncate(100);
    Ok(json!({"notes":notes,"screenshots":images}))
}
#[tauri::command]
pub fn save_notes(notes: Value, app: tauri::AppHandle) -> Result<(), String> {
    validate_notes(&notes)?;
    let root = folder(&app, "saved")?;
    let tmp = root.join("notes.tmp");
    std::fs::write(&tmp, serde_json::to_vec(&notes).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    std::fs::rename(tmp, root.join("notes.json")).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn open_tool_folder(kind: String, app: tauri::AppHandle) -> Result<(), String> {
    let name = match kind.as_str() {
        "screenshots" => "screenshots",
        "saved" => "saved",
        _ => return Err("Unknown folder".into()),
    };
    super::shell_open(&folder(&app, name)?.to_string_lossy())
}
#[tauri::command]
pub fn open_system_panel(panel: String) -> Result<(), String> {
    super::shell_open(match panel.as_str() {
        "sound" => "ms-settings:sound",
        "game-mode" => "ms-settings:gaming-gamemode",
        _ => return Err("Unknown settings panel".into()),
    })
}
#[tauri::command]
pub async fn capture_screenshot(app: tauri::AppHandle) -> Result<String, String> {
    let overlay = app
        .get_webview_window("overlay")
        .ok_or("Overlay unavailable")?;
    let monitor = overlay
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No display available")?;
    let (x, y, w, h) = (
        monitor.position().x,
        monitor.position().y,
        monitor.size().width,
        monitor.size().height,
    );
    if w == 0 || h == 0 || w as u64 * h as u64 > 64000000 {
        return Err("Display exceeds screenshot size limit.".into());
    }
    let destination = folder(&app, "screenshots")?.join(format!(
        "capture-{}.png",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_millis()
    ));
    super::overlay::dismiss(&app)?;
    let app2 = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(std::time::Duration::from_millis(220));
        capture_region(x, y, w, h, &destination)?;
        Ok::<_, String>(destination.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(window) = app2.get_webview_window("overlay") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("capture-finished", result.as_ref().err().cloned());
    }
    result
}
fn capture_region(x: i32, y: i32, w: u32, h: u32, path: &std::path::Path) -> Result<(), String> {
    unsafe {
        use windows_sys::Win32::Graphics::Gdi::*;
        let screen = GetDC(std::ptr::null_mut());
        if screen.is_null() {
            return Err("Cannot access display".into());
        }
        let dc = CreateCompatibleDC(screen);
        let bitmap = CreateCompatibleBitmap(screen, w as i32, h as i32);
        if dc.is_null() || bitmap.is_null() {
            if !bitmap.is_null() {
                DeleteObject(bitmap);
            }
            if !dc.is_null() {
                DeleteDC(dc);
            }
            ReleaseDC(std::ptr::null_mut(), screen);
            return Err("Cannot allocate screenshot".into());
        }
        let old = SelectObject(dc, bitmap);
        let success = BitBlt(
            dc,
            0,
            0,
            w as i32,
            h as i32,
            screen,
            x,
            y,
            SRCCOPY | CAPTUREBLT,
        );
        SelectObject(dc, old);
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w as i32;
        info.bmiHeader.biHeight = -(h as i32);
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB;
        let mut pixels = vec![0u8; (w as usize) * (h as usize) * 4];
        let rows = if success != 0 {
            GetDIBits(
                screen,
                bitmap,
                0,
                h,
                pixels.as_mut_ptr().cast(),
                &mut info,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };
        DeleteObject(bitmap);
        DeleteDC(dc);
        ReleaseDC(std::ptr::null_mut(), screen);
        if rows != h as i32 {
            return Err("Windows could not capture this display. Protected/exclusive game surfaces may be unavailable.".into());
        }
        for p in pixels.chunks_exact_mut(4) {
            p.swap(0, 2);
            p[3] = 255;
        }
        image::save_buffer(path, &pixels, w, h, image::ColorType::Rgba8).map_err(|e| e.to_string())
    }
}

fn validate_notes(notes: &Value) -> Result<(), String> {
    let list = notes.as_array().ok_or("Notes must be a list")?;
    if list.len() > 200
        || list
            .iter()
            .any(|n| !n["id"].is_string() || !n["text"].as_str().is_some_and(|s| s.len() <= 20000))
    {
        return Err("Invalid note data.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_notes_before_replacing_saved_data() {
        for value in [
            json!({}),
            json!([{"id":1,"text":"valid"}]),
            json!([{"id":"x","text":false}]),
            json!([{"id":"x","text":"x".repeat(20001)}]),
            Value::Array(vec![json!({"id":"x","text":"a"}); 201]),
        ] {
            assert!(validate_notes(&value).is_err());
        }
        assert!(validate_notes(&json!([])).is_ok());
        assert!(
            validate_notes(&json!([{"id":"note-1","text":"Line one\nUnicode: \u{03bb}"}])).is_ok()
        );
    }
}
