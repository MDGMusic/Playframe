//! Opt-in XInput -> keyboard/mouse translation for one tracked game process.
//! No driver, hooks, input suppression or process injection are installed.
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Profile {
    pub enabled: bool,
    pub offline_confirmed: bool,
    pub left_stick: bool,
    pub right_stick: bool,
    pub deadzone: f64,
    pub mouse_speed: f64,
    pub bindings: BTreeMap<String, String>,
}
impl Default for Profile {
    fn default() -> Self {
        Self {
            enabled: false,
            offline_confirmed: false,
            left_stick: true,
            right_stick: true,
            deadzone: 0.25,
            mouse_speed: 800.,
            bindings: BTreeMap::new(),
        }
    }
}
pub const BUTTONS: [(&str, u16); 14] = [
    ("a", 0x1000),
    ("b", 0x2000),
    ("x", 0x4000),
    ("y", 0x8000),
    ("lb", 0x100),
    ("rb", 0x200),
    ("back", 0x20),
    ("start", 0x10),
    ("l3", 0x40),
    ("r3", 0x80),
    ("up", 1),
    ("down", 2),
    ("left", 4),
    ("right", 8),
];
pub fn action(value: &str) -> Option<u16> {
    match value {
        "none" => Some(0),
        "mouse-left" => Some(256),
        "mouse-right" => Some(257),
        "mouse-middle" => Some(258),
        "Space" => Some(32),
        "Enter" => Some(13),
        "Escape" => Some(27),
        "Tab" => Some(9),
        "Shift" => Some(16),
        "Ctrl" => Some(17),
        "Alt" => Some(18),
        "Up" => Some(38),
        "Down" => Some(40),
        "Left" => Some(37),
        "Right" => Some(39),
        _ => {
            let b = value.as_bytes();
            if b.len() == 1 && (b[0].is_ascii_uppercase() || b[0].is_ascii_digit()) {
                Some(b[0] as u16)
            } else {
                None
            }
        }
    }
}
pub fn validate(p: &Profile) -> Result<(), String> {
    if !p.deadzone.is_finite()
        || !(0.12..=0.65).contains(&p.deadzone)
        || !p.mouse_speed.is_finite()
        || !(100.0..=2000.).contains(&p.mouse_speed)
    {
        return Err("Invalid controller sensitivity or deadzone.".into());
    }
    if p.bindings.len() > 16
        || p.bindings.iter().any(|(k, v)| {
            !BUTTONS.iter().any(|(b, _)| b == k) && k != "lt" && k != "rt" || action(v).is_none()
        })
    {
        return Err("Unsupported controller button or key.".into());
    }
    if p.enabled && !p.offline_confirmed {
        return Err(
            "Confirm that this mapping profile is for offline play before enabling it.".into(),
        );
    }
    Ok(())
}
#[derive(Default, Clone, Copy)]
pub struct Pad {
    pub buttons: u16,
    pub lx: f64,
    pub ly: f64,
    pub rx: f64,
    pub ry: f64,
    pub lt: u8,
    pub rt: u8,
}
pub fn axis(value: f64, zone: f64) -> f64 {
    if value.abs() <= zone {
        0.
    } else {
        value.signum() * ((value.abs() - zone) / (1. - zone)).clamp(0., 1.)
    }
}
pub fn can_map(pid: u32, foreground: u32, connected: bool, stopping: bool) -> bool {
    pid != 0 && pid == foreground && connected && !stopping
}
pub fn frame(p: &Profile, s: Pad, seconds: f64) -> (BTreeSet<u16>, f64, f64) {
    let mut keys = BTreeSet::new();
    if p.left_stick {
        for (pressed, key) in [
            (s.lx < -p.deadzone, 65),
            (s.lx > p.deadzone, 68),
            (s.ly > p.deadzone, 87),
            (s.ly < -p.deadzone, 83),
        ] {
            if pressed {
                keys.insert(key);
            }
        }
    }
    for (name, mask) in BUTTONS {
        if s.buttons & mask != 0 {
            if let Some(k) = p
                .bindings
                .get(name)
                .and_then(|v| action(v))
                .filter(|k| *k != 0)
            {
                keys.insert(k);
            }
        }
    }
    for (name, value) in [("lt", s.lt), ("rt", s.rt)] {
        if value > 30 {
            if let Some(k) = p
                .bindings
                .get(name)
                .and_then(|v| action(v))
                .filter(|k| *k != 0)
            {
                keys.insert(k);
            }
        }
    }
    let dt = seconds.clamp(0., 0.05);
    let (x, y) = if p.right_stick {
        (
            axis(s.rx, p.deadzone) * p.mouse_speed * dt,
            -axis(s.ry, p.deadzone) * p.mouse_speed * dt,
        )
    } else {
        (0., 0.)
    };
    (keys, x, y)
}
#[derive(Clone)]
pub struct MappingGuard {
    stop: Arc<AtomicBool>,
    join: Arc<std::sync::Mutex<Option<std::thread::JoinHandle<()>>>>,
}
impl Drop for MappingGuard {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Ok(mut slot) = self.join.lock() {
            if let Some(worker) = slot.take() {
                let _ = worker.join();
            }
        }
    }
}
pub struct MappingState(pub std::sync::Mutex<Option<MappingGuard>>);
pub fn setup(app: &tauri::AppHandle) {
    app.manage(MappingState(std::sync::Mutex::new(None)));
}
#[tauri::command]
pub fn stop_controller_mapping(app: tauri::AppHandle) {
    let previous = app
        .try_state::<MappingState>()
        .and_then(|state| state.0.lock().ok().and_then(|mut active| active.take()));
    drop(previous);
}
// The worker only exists during an explicitly mapped game session. XInput input
// is read natively, so a hidden/throttled dashboard is not required for mapping.
pub fn start(app: &tauri::AppHandle, pid: u32, p: Profile) -> Option<MappingGuard> {
    if !p.enabled {
        return None;
    }
    stop_controller_mapping(app.clone());
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let handle = app.clone();
    let worker = std::thread::spawn(move || {
        use windows_sys::Win32::UI::{
            Input::{KeyboardAndMouse::*, XboxController::*},
            WindowsAndMessaging::*,
        };
        let mut held = BTreeSet::new();
        let mut last = Instant::now();
        let (mut rest_x, mut rest_y) = (0., 0.);
        let mut controller = None;
        while !flag.load(Ordering::SeqCst) {
            let now = Instant::now();
            let seconds = now.duration_since(last).as_secs_f64();
            last = now;
            let mut foreground = 0;
            unsafe {
                GetWindowThreadProcessId(GetForegroundWindow(), &mut foreground);
            }
            let mut state: XINPUT_STATE = unsafe { std::mem::zeroed() };
            // Keep ownership of the first connected controller until it disconnects.
            let mut connected = false;
            if let Some(index) = controller {
                connected = unsafe { XInputGetState(index, &mut state) } == 0;
            }
            if !connected {
                controller = None;
                for index in 0..4 {
                    if unsafe { XInputGetState(index, &mut state) } == 0 {
                        controller = Some(index);
                        connected = true;
                        break;
                    }
                }
            }
            let mut desired = BTreeSet::new();
            if connected && state.Gamepad.wButtons & 0x30 == 0x30 {
                flag.store(true, Ordering::SeqCst);
                let _ = handle.emit(
                    "mapping-stopped",
                    "Controller mapping stopped with Back + Start.",
                );
            }
            if can_map(pid, foreground, connected, flag.load(Ordering::SeqCst)) {
                let g = state.Gamepad;
                let (keys, x, y) = frame(
                    &p,
                    Pad {
                        buttons: g.wButtons,
                        lx: g.sThumbLX as f64 / 32768.,
                        ly: g.sThumbLY as f64 / 32768.,
                        rx: g.sThumbRX as f64 / 32768.,
                        ry: g.sThumbRY as f64 / 32768.,
                        lt: g.bLeftTrigger,
                        rt: g.bRightTrigger,
                    },
                    seconds,
                );
                desired = keys;
                rest_x += x;
                rest_y += y;
                let (dx, dy) = (rest_x.trunc() as i32, rest_y.trunc() as i32);
                rest_x -= dx as f64;
                rest_y -= dy as f64;
                if dx != 0 || dy != 0 {
                    unsafe {
                        let input = INPUT {
                            r#type: INPUT_MOUSE,
                            Anonymous: INPUT_0 {
                                mi: MOUSEINPUT {
                                    dx,
                                    dy,
                                    mouseData: 0,
                                    dwFlags: MOUSEEVENTF_MOVE,
                                    time: 0,
                                    dwExtraInfo: 0,
                                },
                            },
                        };
                        if SendInput(1, &input, std::mem::size_of::<INPUT>() as i32) == 0 {
                            flag.store(true, Ordering::SeqCst);
                            let _=handle.emit("mapping-stopped","Windows blocked simulated mouse input. Mapping stopped; this game may require native controller support.");
                        }
                    }
                }
            } else {
                rest_x = 0.;
                rest_y = 0.;
            }
            if flag.load(Ordering::SeqCst) {
                desired.clear();
            }
            let mut applied = held.clone();
            for key in held.difference(&desired) {
                if send(*key, false) {
                    applied.remove(key);
                } else {
                    flag.store(true, Ordering::SeqCst);
                }
            }
            for key in desired.difference(&held) {
                if flag.load(Ordering::SeqCst) {
                    break;
                }
                if send(*key, true) {
                    applied.insert(*key);
                } else {
                    flag.store(true, Ordering::SeqCst);
                    let _=handle.emit("mapping-stopped","Windows blocked simulated input. Mapping stopped; elevated or protected games may reject it.");
                }
            }
            held = applied;
            std::thread::sleep(Duration::from_millis(if foreground == pid {
                8
            } else {
                40
            }));
        }
        for key in held {
            send(key, false);
        }
    });
    let guard = MappingGuard {
        stop,
        join: Arc::new(std::sync::Mutex::new(Some(worker))),
    };
    *app.state::<MappingState>().0.lock().ok()? = Some(guard.clone());
    Some(guard)
}
fn send(key: u16, down: bool) -> bool {
    unsafe {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
        let input = if key >= 256 {
            let flags = match (key, down) {
                (256, true) => MOUSEEVENTF_LEFTDOWN,
                (256, false) => MOUSEEVENTF_LEFTUP,
                (257, true) => MOUSEEVENTF_RIGHTDOWN,
                (257, false) => MOUSEEVENTF_RIGHTUP,
                (258, true) => MOUSEEVENTF_MIDDLEDOWN,
                _ => MOUSEEVENTF_MIDDLEUP,
            };
            INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        dx: 0,
                        dy: 0,
                        mouseData: 0,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            }
        } else {
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: 0,
                        wScan: MapVirtualKeyW(key as u32, MAPVK_VK_TO_VSC) as u16,
                        dwFlags: KEYEVENTF_SCANCODE
                            | if down { 0 } else { KEYEVENTF_KEYUP }
                            | if (33..=40).contains(&key) {
                                KEYEVENTF_EXTENDEDKEY
                            } else {
                                0
                            },
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            }
        };
        SendInput(1, &input, std::mem::size_of::<INPUT>() as i32) == 1
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mapping_only_runs_for_the_game_in_foreground() {
        assert!(can_map(100, 100, true, false));
        assert!(!can_map(100, 200, true, false));
        assert!(!can_map(100, 100, false, false));
        assert!(!can_map(100, 100, true, true));
    }
    #[test]
    fn stopping_waits_for_worker_release_before_return() {
        let stop = Arc::new(AtomicBool::new(false));
        let released = Arc::new(AtomicBool::new(false));
        let signal = stop.clone();
        let done = released.clone();
        let worker = std::thread::spawn(move || {
            while !signal.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(1));
            }
            done.store(true, Ordering::SeqCst);
        });
        let guard = MappingGuard {
            stop,
            join: Arc::new(std::sync::Mutex::new(Some(worker))),
        };
        drop(guard);
        assert!(released.load(Ordering::SeqCst));
    }
    #[test]
    fn mapping_is_opt_in_and_requires_offline_consent() {
        let mut p = Profile::default();
        assert!(!p.enabled);
        p.enabled = true;
        assert!(validate(&p).is_err());
        p.offline_confirmed = true;
        assert!(validate(&p).is_ok());
        p.mouse_speed = f64::NAN;
        assert!(validate(&p).is_err());
    }
    #[test]
    fn sticks_buttons_and_triggers_merge_without_duplicate_keys() {
        let mut p = Profile::default();
        p.bindings.insert("a".into(), "W".into());
        p.bindings.insert("rt".into(), "mouse-left".into());
        let (keys, x, y) = frame(
            &p,
            Pad {
                ly: 1.,
                rx: 1.,
                ry: -1.,
                buttons: 0x1000,
                rt: 255,
                ..Pad::default()
            },
            0.01,
        );
        assert_eq!(keys.into_iter().collect::<Vec<_>>(), vec![87, 256]);
        assert_eq!((x, y), (8., 8.));
    }
    #[test]
    fn deadzone_and_releases_do_not_keep_inputs_held() {
        let p = Profile::default();
        let (held, _, _) = frame(
            &p,
            Pad {
                lx: 1.,
                ..Pad::default()
            },
            0.02,
        );
        let (now, x, y) = frame(
            &p,
            Pad {
                lx: 0.1,
                ry: 0.1,
                ..Pad::default()
            },
            0.02,
        );
        assert_eq!(held.difference(&now).copied().collect::<Vec<_>>(), vec![68]);
        assert!(now.is_empty());
        assert_eq!((x, y), (0., 0.));
    }
    #[test]
    fn rejects_system_commands_and_unknown_bindings() {
        let mut p = Profile::default();
        p.bindings.insert("a".into(), "Win".into());
        assert!(validate(&p).is_err());
        p.bindings.insert("a".into(), "A".into());
        p.bindings.insert("unknown".into(), "A".into());
        assert!(validate(&p).is_err());
    }
}
