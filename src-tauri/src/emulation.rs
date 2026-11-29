use serde_json::Value;
#[tauri::command]
pub async fn choose_emulation_file(kind: String) -> Result<Vec<String>, String> {
    let picker = rfd::AsyncFileDialog::new();
    let files = match kind.as_str() {
        "emulator" => picker
            .set_title("Choose emulator executable")
            .add_filter("Windows emulator", &["exe"])
            .pick_file()
            .await
            .into_iter()
            .collect(),
        "bios" => picker
            .set_title("Choose your PlayStation BIOS")
            .add_filter("BIOS", &["bin", "rom"])
            .pick_file()
            .await
            .into_iter()
            .collect(),
        "core" => picker
            .set_title("Choose RetroArch core")
            .add_filter("RetroArch core", &["dll"])
            .pick_file()
            .await
            .into_iter()
            .collect(),
        "rom" => picker
            .set_title("Choose ROM or disc files")
            .add_filter(
                "ROMs and disc images",
                &[
                    "nes", "unf", "unif", "sfc", "smc", "gb", "gbc", "gba", "nds", "3ds", "n64",
                    "z64", "v64", "iso", "cue", "chd", "cso", "gcm", "rvz", "wbfs", "wad", "bin",
                    "md", "sms", "gg", "pce", "a26", "pbp", "img", "gen", "smd", "32x", "zip",
                    "7z", "m3u",
                ],
            )
            .add_filter("All files", &["*"])
            .pick_files()
            .await
            .unwrap_or_default(),
        _ => return Err("Unknown emulator file type".into()),
    };
    Ok(files
        .iter()
        .map(|f| f.path().to_string_lossy().into_owned())
        .collect())
}
pub const ROM_EXTENSIONS: &[&str] = &[
    "nes", "unf", "unif", "sfc", "smc", "gb", "gbc", "gba", "nds", "3ds", "n64", "z64", "v64",
    "iso", "cue", "chd", "cso", "gcm", "rvz", "wbfs", "wad", "bin", "md", "sms", "gg", "pce",
    "a26", "pbp", "img", "gen", "smd", "32x", "zip", "7z", "m3u",
];
pub fn system_rom(entry: &Value) -> bool {
    entry["romLaunchMode"] == "system"
}
pub fn launch_kind(entry: &Value) -> Result<&'static str, String> {
    validate_rom(entry)?;
    if system_rom(entry) {
        return Ok("rom");
    }
    super::validation::target_kind(entry["target"].as_str().ok_or("Missing launch target")?)
}
pub fn validate_rom(entry: &Value) -> Result<(), String> {
    if let Some(mode) = entry.get("romLaunchMode") {
        if mode != "system" && mode != "emulator" {
            return Err("Invalid ROM launch mode".into());
        }
    }
    if system_rom(entry) {
        let target = entry["target"].as_str().ok_or("Missing ROM target")?;
        let path = std::path::Path::new(target);
        if !path.is_absolute()
            || !path.is_file()
            || target.contains('\0')
            || entry["romPath"].as_str() != Some(target)
        {
            return Err("This ROM file has moved or is missing. Reimport it from Library > Add emulator / ROMs.".into());
        }
        let extension = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !ROM_EXTENSIONS.contains(&extension.as_str()) {
            return Err(
                "Choose a supported ROM or disc image, not an executable or shortcut.".into(),
            );
        }
        if !entry["args"].as_array().is_some_and(|args| args.is_empty())
            || entry.get("corePath").is_some()
        {
            return Err(
                "Windows default-app launches do not accept emulator arguments or cores.".into(),
            );
        }
        return Ok(());
    }
    if let Some(rom) = entry.get("romPath") {
        let rom = rom.as_str().ok_or("Invalid ROM path")?;
        if !std::path::Path::new(rom).is_file() {
            return Err(
                "This ROM file has moved or is missing. Reimport it from Library > Add emulator / ROMs."
                    .into(),
            );
        }
        if !entry["args"]
            .as_array()
            .is_some_and(|args| args.iter().any(|arg| arg.as_str() == Some(rom)))
        {
            return Err("The launch arguments must include the ROM path.".into());
        }
        if let Some(core) = entry.get("corePath") {
            if !core
                .as_str()
                .is_some_and(|p| std::path::Path::new(p).is_file())
            {
                return Err(
                    "The selected RetroArch core is missing. Reimport with the installed core."
                        .into(),
                );
            }
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rom_only_launch_accepts_only_data_files_and_no_extra_arguments() {
        let root = std::env::temp_dir().join(format!(
            "console-deck-rom-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&root).unwrap();
        for (extension, allowed) in [
            ("gba", true),
            ("exe", false),
            ("lnk", false),
            ("ps1", false),
        ] {
            let path = root.join(format!("game file.{extension}"));
            std::fs::write(&path, b"test fixture").unwrap();
            let mut entry = serde_json::json!({"target":path,"romPath":path,"romLaunchMode":"system","args":[]});
            assert_eq!(launch_kind(&entry).is_ok(), allowed);
            if allowed {
                assert_eq!(launch_kind(&entry).unwrap(), "rom");
                entry["args"] = serde_json::json!(["--unsafe"]);
                assert!(launch_kind(&entry).is_err());
            }
            std::fs::remove_file(path).unwrap();
        }
        std::fs::remove_dir(root).unwrap();
    }
    #[test]
    fn missing_rom_is_rejected_before_launch() {
        assert!(validate_rom(
            &serde_json::json!({"romPath":"C:\\missing-console-deck-rom.nes","args":[]})
        )
        .unwrap_err()
        .contains("ROM"));
        assert!(validate_rom(&serde_json::json!({"target":"app.exe"})).is_ok());
    }
}
