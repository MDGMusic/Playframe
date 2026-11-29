use serde_json::{json, Value};
use std::{io::Read, path::Path};
fn extension_core(name: &str) -> Option<&'static str> {
    match Path::new(name)
        .extension()?
        .to_str()?
        .to_ascii_lowercase()
        .as_str()
    {
        "nes" | "unf" | "unif" => Some("fceumm"),
        "smc" | "sfc" => Some("snes9x"),
        "gb" | "gbc" => Some("gambatte"),
        "gba" => Some("mgba"),
        "md" | "gen" | "smd" | "sms" | "32x" => Some("picodrive"),
        "z64" | "n64" | "v64" => Some("mupen64plus_next"),
        "nds" => Some("desmume2015"),
        "img" | "pbp" => Some("pcsx_rearmed"),
        "a26" => Some("stella2014"),
        _ => None,
    }
}
fn inspect(path: &str) -> Result<Value, String> {
    let source = Path::new(path);
    if !source.is_absolute() || !source.is_file() {
        return Err("Choose an existing ROM file".into());
    }
    let mut file = std::fs::File::open(source).map_err(|e| e.to_string())?;
    if source
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
    {
        let mut zip = zip::ZipArchive::new(file).map_err(|_| "Could not read this ZIP")?;
        if zip.len() > 1024 {
            return Err("Extract archives with more than 1,024 files first".into());
        }
        let mut cores = Vec::new();
        let mut unknown_rom = false;
        for i in 0..zip.len() {
            let item = zip.by_index(i).map_err(|e| e.to_string())?;
            if item.is_dir() || item.name().starts_with("__MACOSX/") {
                continue;
            }
            if let Some(core) = extension_core(item.name()) {
                cores.push(core);
            } else if item.name().to_ascii_lowercase().ends_with(".bin") {
                unknown_rom = true;
            }
        }
        return Ok(if cores.len() == 1 && !unknown_rom {
            json!({"core":cores[0],"note":"Single ROM archive detected"})
        } else {
            json!({"core":null,"note":"Extract multi-game archives, or choose the console for an ambiguous ROM"})
        });
    }
    let mut header = [0u8; 512];
    let len = file.read(&mut header).map_err(|e| e.to_string())?;
    let core = if header.starts_with(b"NES\x1a") {
        Some("fceumm")
    } else if len >= 260 && &header[256..260] == b"SEGA" {
        Some("picodrive")
    } else {
        extension_core(path)
    };
    Ok(
        json!({"core":core,"note":if core==Some("pcsx_rearmed"){"PlayStation: BIOS recommended; disc compatibility varies"}else if core.is_some(){"Console detected; compatibility varies by game"}else{"Choose a console or use an external player"}}),
    )
}
#[tauri::command]
pub async fn inspect_roms(paths: Vec<String>) -> Result<Value, String> {
    if paths.len() > 100 {
        return Err("Import up to 100 files at a time".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut result = json!({});
        for path in paths {
            result[&path] = inspect(&path).unwrap_or_else(|e| json!({"core":null,"note":e}));
        }
        Ok(result)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ambiguous_bin_requires_explicit_console() {
        assert_eq!(extension_core("game.bin"), None);
        assert_eq!(extension_core("Game.NES"), Some("fceumm"));
        assert_eq!(extension_core("unknown.iso"), None);
    }
}
