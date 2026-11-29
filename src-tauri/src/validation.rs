use serde_json::Value;
use std::path::Path;

pub fn validate_theme(theme: &Value) -> Result<(), String> {
    if theme.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported theme version. Expected version 1.".into());
    }
    for key in ["id", "name", "font"] {
        let s = theme
            .get(key)
            .and_then(Value::as_str)
            .ok_or(format!("Theme {key} must be text."))?;
        if s.is_empty() || s.len() > 200 {
            return Err(format!("Theme {key} must contain 1–200 characters."));
        }
    }
    for key in ["accent", "primary", "background", "surface", "text"] {
        let color = theme.get(key).and_then(Value::as_str).unwrap_or("");
        if !(color.len() == 7
            && color.starts_with('#')
            && color[1..].chars().all(|c| c.is_ascii_hexdigit()))
        {
            return Err(format!("Theme {key} must be a six-digit hex color."));
        }
    }
    for (key, min, max) in [
        ("fontSize", 12., 30.),
        ("radius", 0., 32.),
        ("opacity", 0.5, 1.),
        ("blur", 0., 40.),
        ("animationSpeed", 0.25, 3.),
        ("cardWidth", 160., 480.),
        ("columns", 2., 10.),
        ("heroHeight", 280., 800.),
        ("density", 0.65, 1.5),
    ] {
        let n = theme
            .get(key)
            .and_then(Value::as_f64)
            .ok_or(format!("Theme {key} must be numeric."))?;
        if n < min || n > max {
            return Err(format!("Theme {key} must be between {min} and {max}."));
        }
    }
    for (key, min, max) in [
        ("backgroundDim", 0., 0.9),
        ("backgroundBlur", 0., 24.),
        ("cardGap", 8., 48.),
    ] {
        if let Some(v) = theme.get(key) {
            if !v
                .as_f64()
                .is_some_and(|x| x.is_finite() && x >= min && x <= max)
            {
                return Err(format!("Invalid theme {key}"));
            }
        }
    }
    for key in ["animations", "focusEffects", "hoverEffects", "shadows"] {
        if !theme.get(key).is_some_and(Value::is_boolean) {
            return Err(format!("Theme {key} must be a boolean."));
        }
    }
    if theme.get("columns").and_then(Value::as_u64).is_none() {
        return Err("Theme columns must be a whole number.".into());
    }
    for (key, options) in [
        ("layout", vec!["big-picture", "retro-console", "compact"]),
        ("navigation", vec!["top", "left"]),
        ("cardRatio", vec!["landscape", "portrait", "square"]),
        ("artworkFit", vec!["cover", "contain"]),
    ] {
        if !options.contains(&theme.get(key).and_then(Value::as_str).unwrap_or("")) {
            return Err(format!("Invalid theme {key}."));
        }
    }
    for key in ["sections", "hiddenSections"] {
        let a = theme
            .get(key)
            .and_then(Value::as_array)
            .ok_or(format!("Theme {key} must be a list."))?;
        if a.len() > 20
            || a.iter().any(|v| {
                !v.as_str()
                    .is_some_and(|s| ["recent", "favorites", "all", "apps"].contains(&s))
            })
        {
            return Err(format!("Invalid theme {key}."));
        }
    }
    let bg = theme
        .get("backgroundImage")
        .and_then(Value::as_str)
        .ok_or("Theme backgroundImage must be text.")?;
    let inline = bg.starts_with("data:image/");
    if (if inline {
        bg.len() > 850000
            || ![
                "data:image/png;base64,",
                "data:image/jpeg;base64,",
                "data:image/webp;base64,",
            ]
            .iter()
            .any(|p| bg.starts_with(p))
            || !bg.split_once(',').is_some_and(|(_, data)| {
                !data.is_empty()
                    && data
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))
            })
    } else {
        bg.len() > 2048
    }) || bg.contains(['\n', '\r', '\0'])
    {
        return Err("Invalid background image path.".into());
    }
    Ok(())
}

pub fn validate_state(state: &Value) -> Result<(), String> {
    if state.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported library format.".into());
    }
    let entries = state
        .get("entries")
        .and_then(Value::as_array)
        .ok_or("Library entries must be a list.")?;
    if entries.len() > 20000 {
        return Err("The library exceeds 20,000 entries.".into());
    }
    let mut ids = std::collections::HashSet::new();
    for e in entries {
        if let Some(genres) = e.get("genres") {
            let list = genres.as_array().ok_or("Genres must be a list")?;
            if list.len() > 10
                || list.iter().any(|g| {
                    !g.as_str().is_some_and(|v| {
                        [
                            "Racing",
                            "FPS",
                            "Action",
                            "RPG",
                            "Adventure",
                            "Strategy",
                            "Simulation",
                            "Sports",
                            "Platformer",
                            "Puzzle",
                        ]
                        .contains(&v)
                    })
                })
            {
                return Err("Invalid game genre".into());
            }
        }

        if let Some(support) = e.get("controllerSupport") {
            if ![Some("unknown"), Some("native"), Some("keyboard")].contains(&support.as_str()) {
                return Err("Invalid controller compatibility.".into());
            }
        }
        if let Some(raw) = e.get("inputProfile") {
            let profile: crate::mapping::Profile =
                serde_json::from_value(raw.clone()).map_err(|_| "Invalid controller profile")?;
            crate::mapping::validate(&profile)?;
            if profile.enabled && e["controllerSupport"] == "native" {
                return Err(
                    "Disable mapping for games marked as native controller support.".into(),
                );
            }
        }
        if let Some(target) = e.get("trackingTarget") {
            let path = target.as_str().ok_or("Tracking executable must be text")?;
            if path.len() > 4096
                || path.contains('\0')
                || (!path.is_empty()
                    && (!std::path::Path::new(path).is_absolute()
                        || !path.to_ascii_lowercase().ends_with(".exe")))
            {
                return Err("Choose an absolute .exe path for session tracking".into());
            }
        }
        for key in ["id", "name", "target", "kind", "source"] {
            let s = e
                .get(key)
                .and_then(Value::as_str)
                .ok_or(format!("Entry {key} must be text."))?;
            if s.is_empty() || s.len() > 32768 || s.contains('\0') {
                return Err(format!("Invalid entry {key}."));
            }
        }
        if !ids.insert(e["id"].as_str().unwrap()) {
            return Err("Duplicate library entry id.".into());
        }
        if e.get("demo").and_then(Value::as_bool).unwrap_or(false) {
            return Err("Demo content cannot be saved to your native library.".into());
        }
        if !["game", "app"].contains(&e["kind"].as_str().unwrap()) {
            return Err("Invalid entry kind.".into());
        }
        for key in ["categories", "collections"] {
            let labels = e
                .get(key)
                .and_then(Value::as_array)
                .ok_or(format!("Entry {key} must be a list."))?;
            if labels.len() > 100
                || labels.iter().any(|v| {
                    !v.as_str()
                        .is_some_and(|s| s.len() <= 200 && !s.contains('\0'))
                })
            {
                return Err(format!("Invalid entry {key}."));
            }
        }
        let args = e
            .get("args")
            .and_then(Value::as_array)
            .ok_or("Arguments must be a list.")?;
        if args.len() > 128
            || args.iter().any(|v| {
                !v.as_str()
                    .is_some_and(|s| s.len() < 32768 && !s.contains('\0'))
            })
        {
            return Err("Invalid launch arguments.".into());
        }
    }
    let settings = state
        .get("settings")
        .and_then(Value::as_object)
        .ok_or("Missing settings.")?;
    if let Some(mode) = settings.get("startupMode") {
        if ![Some("dashboard"), Some("minimized"), Some("background")].contains(&mode.as_str()) {
            return Err("Invalid startup mode.".into());
        }
    }
    if let Some(value) = settings.get("startupFullscreen") {
        if !value.is_boolean() {
            return Err("Startup fullscreen must be a boolean.".into());
        }
    }
    if !settings
        .get("appName")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty() && s.len() <= 100)
    {
        return Err("Application name must contain 1–100 characters.".into());
    }
    let themes = state
        .get("themes")
        .and_then(Value::as_array)
        .ok_or("Themes must be a list.")?;
    if themes.is_empty() || themes.len() > 100 {
        return Err("Keep between 1 and 100 themes.".into());
    }
    for theme in themes {
        validate_theme(theme)?;
    }
    if serde_json::to_vec(state).map_err(|e| e.to_string())?.len() > 32 * 1024 * 1024 {
        return Err("Library data exceeds 32 MB.".into());
    }
    Ok(())
}

pub fn is_launcher_uri(target: &str) -> bool {
    if target.starts_with("steam://rungameid/") || target.starts_with("steam://run/") {
        return target
            .rsplit('/')
            .next()
            .is_some_and(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_digit()));
    }
    if let Ok(uri) = url::Url::parse(target) {
        return (uri.scheme() == "com.epicgames.launcher"
            && uri.host_str() == Some("apps")
            && !uri.path().trim_matches('/').is_empty())
            || (uri.scheme() == "goggalaxy"
                && uri
                    .host_str()
                    .is_some_and(|h| h.eq_ignore_ascii_case("openGameView"))
                && !uri.path().trim_matches('/').is_empty()
                && uri
                    .path()
                    .trim_matches('/')
                    .chars()
                    .all(|c| c.is_ascii_digit()));
    }
    false
}

pub fn target_kind(target: &str) -> Result<&'static str, String> {
    if target.contains('\0') || target.len() > 32768 {
        return Err("Invalid launch target.".into());
    }
    if is_launcher_uri(target) {
        return Ok("launcher");
    }
    let path = Path::new(target);
    if !path.is_absolute() || !path.is_file() {
        return Err(
            "Launch target no longer exists. Edit the game and select its executable or shortcut."
                .into(),
        );
    }
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "exe" => Ok("exe"),
        "lnk" => Ok("shortcut"),
        "url" => {
            if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > 1024 * 1024 {
                return Err("Internet shortcut exceeds 1 MB.".into());
            }
            let data =
                std::fs::read_to_string(path).map_err(|e| format!("Cannot read shortcut: {e}"))?;
            let uri = data
                .lines()
                .find_map(|l| l.trim().strip_prefix("URL="))
                .ok_or("The shortcut has no URL target.")?;
            if is_launcher_uri(uri) {
                Ok("shortcut")
            } else {
                Err("Internet shortcut must point to a supported Steam, Epic or GOG game launcher URL.".into())
            }
        }
        _ => Err("Choose a Windows .exe, .lnk, or supported game .url shortcut.".into()),
    }
}

#[cfg(test)]
pub(crate) fn test_theme() -> Value {
    serde_json::json!({"version":1,"id":"midnight","name":"Midnight","accent":"#c7ee87","primary":"#dce8cb","background":"#101310","surface":"#1d231e","text":"#f3f2e9","font":"Segoe UI","fontSize":18,"radius":8,"opacity":1,"blur":12,"backgroundImage":"","animationSpeed":1,"animations":true,"focusEffects":true,"hoverEffects":true,"shadows":true,"layout":"big-picture","navigation":"top","cardWidth":300,"cardRatio":"landscape","columns":5,"heroHeight":530,"density":1,"artworkFit":"cover","sections":["recent","favorites","all"],"hiddenSections":["all"]})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn launcher_validation_rejects_arbitrary_protocols() {
        assert!(is_launcher_uri("steam://rungameid/123"));
        assert!(is_launcher_uri("goggalaxy://openGameView/1207664643"));
        assert!(is_launcher_uri("goggalaxy://opengameview/1207664643"));
        assert!(is_launcher_uri(
            "com.epicgames.launcher://apps/a%3Ab?action=launch&silent=true"
        ));
        for bad in [
            "steam://rungameid/123;calc.exe",
            "https://example.com",
            "file:///C:/test.exe",
            "cmd.exe /c calc",
            "steam://install/123",
        ] {
            assert!(!is_launcher_uri(bad), "{bad}");
        }
    }
    #[test]
    fn missing_executable_returns_actionable_error() {
        assert!(target_kind("C:\\definitely-missing-console-deck.exe")
            .unwrap_err()
            .contains("no longer exists"));
    }
    #[test]
    fn rejects_incompatible_theme_version() {
        assert!(validate_theme(&serde_json::json!({"version":2}))
            .unwrap_err()
            .contains("version"));
    }
    #[test]
    fn validates_complete_theme_and_rejects_invalid_controls() {
        let theme = test_theme();
        validate_theme(&theme).unwrap();
        for (key, value) in [
            ("accent", serde_json::json!("red; background:url(example)")),
            ("columns", serde_json::json!(4.5)),
            ("opacity", serde_json::json!(0.1)),
            ("animationSpeed", serde_json::json!(0)),
            ("sections", serde_json::json!(["unexpected"])),
        ] {
            let mut invalid = theme.clone();
            invalid[key] = value;
            assert!(validate_theme(&invalid).is_err(), "{key}");
        }
    }
}
