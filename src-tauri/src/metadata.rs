use serde_json::{json, Value};
use std::{
    io::Read,
    path::PathBuf,
    time::{Duration, Instant},
};
use tauri::Manager;
fn fetch(client: &reqwest::blocking::Client, id: &str) -> Result<Vec<String>, String> {
    let response = client
        .get(format!(
            "https://store.steampowered.com/api/appdetails?appids={id}&filters=genres&l=english"
        ))
        .send()
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    response
        .take(1_000_001)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > 1_000_000 {
        return Err("Metadata too large".into());
    }
    let value: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    if value[id]["success"] != true {
        return Err("Store metadata unavailable".into());
    }
    Ok(value[id]["data"]["genres"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| v["description"].as_str())
        .filter(|g| {
            [
                "Racing",
                "Action",
                "RPG",
                "Adventure",
                "Strategy",
                "Simulation",
                "Sports",
                "Puzzle",
            ]
            .contains(g)
        })
        .map(String::from)
        .collect())
}
fn enrich(saved: Value, ids: Vec<String>, root: PathBuf) -> Result<Value, String> {
    static RUNNING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = RUNNING
        .try_lock()
        .map_err(|_| "A genre lookup is already running")?;
    let entries = saved["entries"]
        .as_array()
        .ok_or("Library is unavailable")?;
    let candidates: Vec<(String, String)> = entries
        .iter()
        .filter(|entry| {
            entry["source"] == "steam"
                && entry["kind"] == "game"
                && entry.get("genres").is_none()
                && entry["id"]
                    .as_str()
                    .is_some_and(|id| ids.iter().any(|v| v == id))
        })
        .filter_map(|entry| {
            let id = entry["target"]
                .as_str()?
                .strip_prefix("steam://rungameid/")?;
            if id.is_empty() || id.len() > 15 || !id.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            Some((entry["id"].as_str()?.into(), id.into()))
        })
        .take(30)
        .collect();
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(8))
        .https_only(true)
        .user_agent("Playframe-library-metadata")
        .build()
        .map_err(|e| e.to_string())?;
    let path = root.join("genre-metadata.json");
    let mut cache: Value = std::fs::read(&path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .filter(Value::is_object)
        .unwrap_or(json!({}));
    let deadline = Instant::now() + Duration::from_secs(30);
    let results = std::thread::scope(|scope| {
        let handles: Vec<_> = candidates
            .chunks(8)
            .map(|chunk| {
                let (cache, client) = (&cache, &client);
                scope.spawn(move || {
                    chunk
                        .iter()
                        .map(|(key, id)| {
                            let cached = &cache[id];
                            let recent = cached["fetchedAt"].as_u64().is_some_and(|time| {
                                crate::discovery::now().saturating_sub(time) < 7 * 86400 * 1000
                            });
                            let genres = if recent {
                                serde_json::from_value::<Vec<String>>(cached["genres"].clone())
                                    .map_err(|e| e.to_string())
                            } else if Instant::now() > deadline {
                                Err("Lookup deadline reached".into())
                            } else {
                                fetch(client, id)
                            };
                            (key.clone(), id.clone(), genres)
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        handles
            .into_iter()
            .filter_map(|handle| handle.join().ok())
            .flatten()
            .collect::<Vec<_>>()
    });
    let mut result = json!({});
    let mut failed = 0;
    for (key, id, genres) in results {
        match genres {
            Ok(genres) => {
                cache[&id] = json!({"fetchedAt":crate::discovery::now(),"genres":genres});
                if !genres.is_empty() {
                    result[&key] = json!(genres);
                }
            }
            Err(_) => failed += 1,
        }
    }
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let temp = path.with_extension("new");
    std::fs::write(
        &temp,
        serde_json::to_vec(&cache).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(temp, path).map_err(|e| e.to_string())?;
    Ok(json!({"genres":result,"failed":failed,"source":"Steam store genres","limit":30}))
}
#[tauri::command]
pub async fn fill_library_genres(ids: Vec<String>, app: tauri::AppHandle) -> Result<Value, String> {
    if ids.len() > 30 {
        return Err("Look up at most 30 games at a time".into());
    }
    let saved = app
        .state::<crate::storage::Database>()
        .load()?
        .ok_or("Save your library first")?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || enrich(saved, ids, root))
        .await
        .map_err(|e| e.to_string())?
}
