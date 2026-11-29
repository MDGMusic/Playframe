#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    let args: Vec<_> = std::env::args().collect();
    if args.iter().any(|a| a == "--session-fixture-child") {
        std::thread::sleep(std::time::Duration::from_secs(7));
        return;
    }
    if args.iter().any(|a| a == "--session-fixture-parent") {
        use std::os::windows::process::CommandExt;
        let _child = std::process::Command::new(std::env::current_exe().unwrap())
            .arg("--session-fixture-child")
            .creation_flags(0x08000000)
            .spawn()
            .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(1500));
        return;
    }
    console_deck_lib::native_smoke::run();
}
