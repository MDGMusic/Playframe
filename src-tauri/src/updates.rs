use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use tauri::Manager;
fn repo_name(input: &str) -> Result<String, String> {
    let input = input
        .trim()
        .trim_end_matches('/')
        .strip_prefix("https://github.com/")
        .unwrap_or(input.trim());
    let parts: Vec<_> = input.split('/').collect();
    if parts.len() != 2
        || parts.iter().any(|s| {
            s.is_empty()
                || *s == "."
                || *s == ".."
                || s.len() > 100
                || !s
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
        })
    {
        return Err("Use a public GitHub repository as owner/repository.".into());
    }
    Ok(input.into())
}
fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("Playframe-update-check")
        .timeout(std::time::Duration::from_secs(60))
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn check_release(repository: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move||{
        let repo=repo_name(&repository)?;let response=client()?.get(format!("https://api.github.com/repos/{repo}/releases/latest")).send().map_err(|e|e.to_string())?.error_for_status().map_err(|e|format!("Could not find a public stable release: {e}"))?;
        if response.content_length().unwrap_or(0)>2_000_000{return Err("Release metadata is too large".into());}
        let mut bytes=Vec::new();response.take(2_000_001).read_to_end(&mut bytes).map_err(|e|e.to_string())?;if bytes.len()>2_000_000{return Err("Release metadata too large".into());}
        let value:Value=serde_json::from_slice(&bytes).map_err(|e|e.to_string())?;
        let asset=value["assets"].as_array().and_then(|a|a.iter().find(|v|v["name"].as_str().is_some_and(|n|n.starts_with("Playframe_")&&n.ends_with("_x64-setup.exe"))));
        Ok(json!({"version":value["tag_name"],"notes":value["body"],"url":value["html_url"],"asset":asset,"current":env!("CARGO_PKG_VERSION"),"repository":repo}))
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn download_release(repository: String, app: tauri::AppHandle) -> Result<String, String> {
    // Re-read trusted release metadata instead of accepting an arbitrary executable URL/hash.
    let release = check_release(repository.clone()).await?;
    let asset = &release["asset"];
    let name = asset["name"]
        .as_str()
        .ok_or("The release has no Windows installer")?
        .to_string();
    let digest = asset["digest"]
        .as_str()
        .and_then(|d| d.strip_prefix("sha256:"))
        .filter(|d| d.len() == 64 && d.chars().all(|c| c.is_ascii_hexdigit()))
        .ok_or("This release has no SHA-256 digest. Download it manually from its release page.")?
        .to_lowercase();
    let url = asset["browser_download_url"]
        .as_str()
        .ok_or("Installer URL missing")?
        .to_string();
    if !url.starts_with(&format!(
        "https://github.com/{}/releases/download/",
        repo_name(&repository)?
    )) || !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
    {
        return Err("Installer URL does not belong to the chosen repository".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let root = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("updates");
        std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        let response = client()?
            .get(url)
            .send()
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| e.to_string())?;
        let limit = 100 * 1024 * 1024;
        let mut input = response.take(limit + 1);
        let mut hash = Sha256::new();
        let path = root.join(format!("{name}.download"));
        let mut output = std::fs::File::create(&path).map_err(|e| e.to_string())?;
        let mut total = 0;
        let mut buf = [0u8; 65536];
        loop {
            let read = input.read(&mut buf).map_err(|e| e.to_string())?;
            if read == 0 {
                break;
            }
            total += read as u64;
            if total > limit {
                return Err("Installer exceeds 100 MiB".into());
            }
            hash.update(&buf[..read]);
            output.write_all(&buf[..read]).map_err(|e| e.to_string())?;
        }
        output.sync_all().map_err(|e| e.to_string())?;
        drop(output);
        if format!("{:x}", hash.finalize()) != digest {
            return Err(
                "Installer checksum mismatch. The download was not made executable.".into(),
            );
        }
        let final_path = root.join(name);
        std::fs::rename(path, &final_path).map_err(|e| e.to_string())?;
        Ok(final_path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn open_download_folder(app: tauri::AppHandle) -> Result<(), String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("updates");
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    crate::shell_open(&root.to_string_lossy())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn update_repository_validation() {
        assert_eq!(
            repo_name("https://github.com/example/Playframe/").unwrap(),
            "example/Playframe"
        );
        for r in [
            "https://evil.test/a/b",
            "../x/y",
            "owner/repo/other",
            "owner/repo?x",
        ] {
            assert!(repo_name(r).is_err());
        }
    }
}
