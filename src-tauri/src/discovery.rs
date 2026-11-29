use serde_json::{json, Value};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// Valve KeyValues tokenizer preserves quoted Windows paths and nested objects.
pub fn parse_vdf(input: &str) -> Result<Value, String> {
    let mut tokens = Vec::new();
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        match ch {
            '/' if chars.peek() == Some(&'/') => {
                for c in chars.by_ref() {
                    if c == '\n' {
                        break;
                    }
                }
            }
            '{' | '}' => tokens.push(ch.to_string()),
            '"' => {
                let mut token = String::new();
                let mut closed = false;
                while let Some(c) = chars.next() {
                    if c == '"' {
                        closed = true;
                        break;
                    }
                    if c == '\\' {
                        match chars.peek() {
                            Some('\\' | '"') => token.push(chars.next().unwrap()),
                            _ => token.push(c),
                        }
                    } else {
                        token.push(c);
                    }
                }
                if !closed {
                    return Err("Unclosed Valve manifest string.".into());
                }
                tokens.push(token);
            }
            c if c.is_whitespace() => {}
            c => {
                let mut token = c.to_string();
                while chars
                    .peek()
                    .is_some_and(|c| !c.is_whitespace() && *c != '{' && *c != '}')
                {
                    token.push(chars.next().unwrap());
                }
                tokens.push(token);
            }
        }
    }
    fn object(tokens: &[String], index: &mut usize, nested: bool) -> Result<Value, String> {
        let mut out = serde_json::Map::new();
        while *index < tokens.len() {
            if tokens[*index] == "}" {
                *index += 1;
                if nested {
                    return Ok(Value::Object(out));
                }
                return Err("Unexpected manifest brace.".into());
            }
            let key = tokens[*index].clone();
            *index += 1;
            let value = tokens.get(*index).ok_or("Missing manifest value.")?;
            *index += 1;
            if value == "{" {
                out.insert(key, object(tokens, index, true)?);
            } else {
                out.insert(key, Value::String(value.clone()));
            }
        }
        if nested {
            Err("Unclosed manifest object.".into())
        } else {
            Ok(Value::Object(out))
        }
    }
    object(&tokens, &mut 0, false)
}

fn read_small(path: &Path) -> Result<String, String> {
    if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > 4 * 1024 * 1024 {
        return Err("Manifest exceeds 4 MB.".into());
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}
fn entry(id: String, name: String, source: &str, kind: &str, target: String) -> Value {
    json!({"id":id,"name":name,"kind":kind,"source":source,"target":target,"args":[],"description":"","categories":[],"collections":[],"favorite":false,"addedAt":now(),"playtime":0})
}
#[cfg(windows)]
fn steam_roots() -> Vec<PathBuf> {
    use winreg::{enums::*, RegKey};
    let mut roots = vec![];
    if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
        if let Ok(p) = k.get_value::<String, _>("SteamPath") {
            roots.push(p.into());
        }
    }
    for key in [
        "SOFTWARE\\WOW6432Node\\Valve\\Steam",
        "SOFTWARE\\Valve\\Steam",
    ] {
        if let Ok(k) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(key) {
            if let Ok(p) = k.get_value::<String, _>("InstallPath") {
                roots.push(p.into());
            }
        }
    }
    roots
}
#[cfg(not(windows))]
fn steam_roots() -> Vec<PathBuf> {
    vec![]
}

fn cached_art(root: &Path, id: &str, portrait: bool) -> Option<PathBuf> {
    let cache = root.join("appcache/librarycache");
    let names = if portrait {
        vec![
            format!("{id}_library_600x900.jpg"),
            format!("{id}_library_600x900.png"),
        ]
    } else {
        vec![
            format!("{id}_library_hero.jpg"),
            format!("{id}_library_hero.png"),
            format!("{id}_header.jpg"),
        ]
    };
    names
        .into_iter()
        .map(|n| cache.join(n))
        .find(|p| p.is_file())
}
fn cache_copy(source: &Path, cache: &Path, stem: &str) -> Option<String> {
    let extension = source.extension()?.to_str()?.to_ascii_lowercase();
    if !["jpg", "jpeg", "png", "webp"].contains(&extension.as_str())
        || std::fs::metadata(source).ok()?.len() > 32 * 1024 * 1024
    {
        return None;
    }
    let destination = cache.join(format!("{stem}.{extension}"));
    if !destination.is_file() {
        std::fs::copy(source, &destination).ok()?;
    }
    Some(destination.to_string_lossy().into_owned())
}

pub fn scan(cache: &Path) -> Value {
    let _ = std::fs::create_dir_all(cache);
    let mut entries = vec![];
    let mut warnings = vec![];
    let mut seen = HashSet::new();
    let roots = steam_roots();
    for root in &roots {
        let mut libraries = vec![root.clone()];
        let library_file = root.join("steamapps/libraryfolders.vdf");
        if library_file.is_file() {
            match read_small(&library_file).and_then(|s| parse_vdf(&s)) {
                Ok(v) => {
                    if let Some(libs) = v["libraryfolders"].as_object() {
                        for (key, value) in libs {
                            if key.chars().all(|c| c.is_ascii_digit()) {
                                if let Some(p) = value
                                    .get("path")
                                    .and_then(Value::as_str)
                                    .or_else(|| value.as_str())
                                {
                                    libraries.push(p.into());
                                }
                            }
                        }
                    }
                }
                Err(e) => warnings.push(format!("Steam library index: {e}")),
            }
        }
        for library in libraries {
            let Ok(files) = std::fs::read_dir(library.join("steamapps")) else {
                continue;
            };
            for file in files.flatten() {
                let path = file.path();
                if path.extension().and_then(|s| s.to_str()) != Some("acf") {
                    continue;
                }
                let result = (|| -> Result<(), String> {
                    let v = parse_vdf(&read_small(&path)?)?;
                    let a = &v["AppState"];
                    let id = a["appid"].as_str().ok_or("Missing appid")?;
                    if id == "228980" {
                        return Ok(());
                    }
                    if !id.chars().all(|c| c.is_ascii_digit())
                        || !seen.insert(format!("steam:{id}"))
                    {
                        return Ok(());
                    }
                    let name = a["name"].as_str().ok_or("Missing name")?;
                    if let Some(flags) =
                        a["StateFlags"].as_str().and_then(|s| s.parse::<u64>().ok())
                    {
                        if flags & 4 == 0 {
                            return Ok(());
                        }
                    }
                    let install = a["installdir"]
                        .as_str()
                        .ok_or("Missing installation folder")?;
                    if !library.join("steamapps/common").join(install).is_dir() {
                        return Ok(());
                    }
                    let mut e = entry(
                        format!("steam:{id}"),
                        name.into(),
                        "steam",
                        "game",
                        format!("steam://rungameid/{id}"),
                    );
                    e["installDir"] = library
                        .join("steamapps/common")
                        .join(install)
                        .to_string_lossy()
                        .into_owned()
                        .into();
                    if let Some(src) = cached_art(root, id, true) {
                        if let Some(p) = cache_copy(&src, cache, &format!("steam-{id}-cover")) {
                            e["cover"] = p.into();
                        }
                    }
                    if let Some(src) = cached_art(root, id, false) {
                        if let Some(p) = cache_copy(&src, cache, &format!("steam-{id}-hero")) {
                            e["hero"] = p.into();
                        }
                    }
                    entries.push(e);
                    Ok(())
                })();
                if let Err(e) = result {
                    warnings.push(format!(
                        "Skipped Steam manifest {}: {e}",
                        path.file_name().unwrap_or_default().to_string_lossy()
                    ));
                }
            }
        }
    }
    let epic = std::env::var_os("PROGRAMDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| "C:\\ProgramData".into())
        .join("Epic/EpicGamesLauncher/Data/Manifests");
    if let Ok(files) = std::fs::read_dir(epic) {
        for file in files.flatten() {
            let p = file.path();
            if p.extension().and_then(|x| x.to_str()) != Some("item") {
                continue;
            }
            let result = (|| -> Result<(), String> {
                let v: Value = serde_json::from_str(&read_small(&p)?).map_err(|e| e.to_string())?;
                let id = v["AppName"].as_str().ok_or("Missing AppName")?;
                let name = v["DisplayName"].as_str().ok_or("Missing DisplayName")?;
                let install = v["InstallLocation"]
                    .as_str()
                    .ok_or("Missing installation folder")?;
                if v["bIsIncompleteInstall"].as_bool() == Some(true) || !Path::new(install).is_dir()
                {
                    return Ok(());
                }
                let launch_id = match (v["CatalogNamespace"].as_str(), v["CatalogItemId"].as_str())
                {
                    (Some(namespace), Some(item)) if !namespace.is_empty() && !item.is_empty() => {
                        format!("{namespace}:{item}:{id}")
                    }
                    _ => id.to_owned(),
                };
                let encoded: String =
                    url::form_urlencoded::byte_serialize(launch_id.as_bytes()).collect();
                if seen.insert(format!("epic:{id}")) {
                    let mut found = entry(
                        format!("epic:{id}"),
                        name.into(),
                        "epic",
                        "game",
                        format!(
                            "com.epicgames.launcher://apps/{encoded}?action=launch&silent=true"
                        ),
                    );
                    found["installDir"] = install.into();
                    entries.push(found);
                }
                Ok(())
            })();
            if let Err(e) = result {
                warnings.push(format!("Skipped Epic manifest: {e}"));
            }
        }
    }
    scan_gog(&mut entries, &mut warnings, &mut seen);
    let mut shortcut_roots = vec![];
    if let Some(p) = std::env::var_os("APPDATA") {
        shortcut_roots.push(PathBuf::from(p).join("Microsoft/Windows/Start Menu/Programs"));
    }
    if let Some(p) = std::env::var_os("PROGRAMDATA") {
        shortcut_roots.push(PathBuf::from(p).join("Microsoft/Windows/Start Menu/Programs"));
    }
    for root in shortcut_roots {
        scan_shortcuts(&root, 0, &mut entries, &mut seen);
    }
    warnings.push("Review discovered entries before adding. Game sessions follow installation folders and process handoffs. Unknown shortcuts may need a tracking executable in Manage.".into());
    json!({"entries":entries,"warnings":warnings})
}

fn scan_shortcuts(root: &Path, depth: usize, entries: &mut Vec<Value>, seen: &mut HashSet<String>) {
    if depth > 4 || entries.len() > 5000 {
        return;
    }
    let Ok(files) = std::fs::read_dir(root) else {
        return;
    };
    for file in files.flatten() {
        let p = file.path();
        if p.is_symlink() {
            continue;
        }
        if p.is_dir() {
            scan_shortcuts(&p, depth + 1, entries, seen);
            continue;
        }
        if !p
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("lnk"))
        {
            continue;
        }
        let name = p
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let lower = name.to_lowercase();
        if [
            "uninstall",
            "help",
            "readme",
            "documentation",
            "release notes",
            "windows tools",
            "administrative",
        ]
        .iter()
        .any(|s| lower.contains(s))
        {
            continue;
        }
        let target = p.to_string_lossy().into_owned();
        if !seen.insert(target.to_lowercase()) {
            continue;
        }
        let id = format!("shortcut:{:016x}", stable_hash(target.as_bytes()));
        entries.push(entry(id, name, "shortcut", "app", target));
    }
}
pub(crate) fn stable_hash(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325u64, |h, b| {
        (h ^ u64::from(*b)).wrapping_mul(0x100000001b3)
    })
}

#[cfg(windows)]
fn scan_gog(entries: &mut Vec<Value>, warnings: &mut Vec<String>, seen: &mut HashSet<String>) {
    use winreg::{enums::*, RegKey};
    for registry in [
        "SOFTWARE\\WOW6432Node\\GOG.com\\Games",
        "SOFTWARE\\GOG.com\\Games",
    ] {
        let Ok(games) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(registry) else {
            continue;
        };
        for id in games.enum_keys().flatten() {
            let Ok(k) = games.open_subkey(&id) else {
                continue;
            };
            let Ok(target) = k.get_value::<String, _>("exe") else {
                continue;
            };
            if !Path::new(&target).is_file() || !seen.insert(format!("gog:{id}")) {
                continue;
            }
            let name = k
                .get_value::<String, _>("gameName")
                .unwrap_or_else(|_| id.clone());
            let mut e = entry(format!("gog:{id}"), name, "gog", "game", target);
            if let Ok(args) = k.get_value::<String, _>("launchParam") {
                if !args.trim().is_empty() {
                    warnings.push(format!("GOG {} has launch parameters. Review and enter each argument manually before launching.",e["name"].as_str().unwrap_or(&id)));
                    continue;
                }
            }
            if let Ok(dir) = k.get_value::<String, _>("workingDir") {
                e["workingDir"] = dir.into();
            }
            entries.push(e);
        }
    }
}
#[cfg(not(windows))]
fn scan_gog(_: &mut Vec<Value>, _: &mut Vec<String>, _: &mut HashSet<String>) {}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn valve_manifest_paths_and_nesting() {
        let v=parse_vdf(r#""libraryfolders" { "0" { "path" "C:\\Program Files (x86)\\Steam" "apps" { "123" "456" } } }"#).unwrap();
        assert_eq!(
            v["libraryfolders"]["0"]["path"],
            r"C:\Program Files (x86)\Steam"
        );
        assert_eq!(v["libraryfolders"]["0"]["apps"]["123"], "456");
    }
    #[test]
    fn malformed_manifest_returns_error() {
        assert!(parse_vdf("\"AppState\" { \"name\" \"Broken").is_err());
    }
    #[test]
    fn hashes_are_stable() {
        assert_eq!(stable_hash(b"hello"), 0xa430d84680aabd0b);
    }
}

pub fn installation_dir(entry: &Value) -> Option<PathBuf> {
    if let Some(dir) = entry["installDir"].as_str().filter(|p| {
        Path::new(p).is_absolute() && Path::new(p).is_dir() && Path::new(p).components().count() > 3
    }) {
        return Some(dir.into());
    }
    if entry["source"] == "steam" {
        let target = entry["target"].as_str()?;
        let id = target.rsplit('/').next()?;
        if !id.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        for root in steam_roots() {
            let mut libs = vec![root.clone()];
            if let Ok(v) =
                read_small(&root.join("steamapps/libraryfolders.vdf")).and_then(|s| parse_vdf(&s))
            {
                if let Some(obj) = v["libraryfolders"].as_object() {
                    for val in obj.values() {
                        if let Some(path) = val["path"].as_str() {
                            libs.push(path.into());
                        }
                    }
                }
            }
            for lib in libs {
                if let Ok(v) = read_small(&lib.join(format!("steamapps/appmanifest_{id}.acf")))
                    .and_then(|s| parse_vdf(&s))
                {
                    if let Some(dir) = v["AppState"]["installdir"].as_str() {
                        let path = lib.join("steamapps/common").join(dir);
                        if path.is_dir() {
                            return Some(path);
                        }
                    }
                }
            }
        }
    }
    if entry["source"] == "epic" {
        let dir = std::env::var_os("PROGRAMDATA")
            .map(PathBuf::from)?
            .join("Epic/EpicGamesLauncher/Data/Manifests");
        for file in std::fs::read_dir(dir).ok()?.flatten() {
            if let Ok(v) = read_small(&file.path())
                .and_then(|s| serde_json::from_str::<Value>(&s).map_err(|e| e.to_string()))
            {
                if entry["id"].as_str()
                    == v["AppName"]
                        .as_str()
                        .map(|s| format!("epic:{s}"))
                        .as_deref()
                {
                    if let Some(p) = v["InstallLocation"].as_str() {
                        return Some(p.into());
                    }
                }
            }
        }
    }
    None
}
