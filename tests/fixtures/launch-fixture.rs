//! Benign desktop launch fixture. It opens no window and touches no user files.
//! Build: rustc launch-fixture.rs -o "Console Deck QA.exe"
#![windows_subsystem = "windows"]

fn main() {
    std::thread::sleep(std::time::Duration::from_secs(3));
    if std::env::args().any(|arg| arg == "--fail") {
        std::process::exit(7);
    }
}
