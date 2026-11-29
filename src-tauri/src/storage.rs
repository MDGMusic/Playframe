use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::{collections::HashMap, path::Path, sync::Mutex};

pub struct Database {
    pub connection: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        let c = Connection::open(path).map_err(|e| e.to_string())?;
        c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS play_stats (id TEXT PRIMARY KEY, playtime INTEGER NOT NULL DEFAULT 0, last_played INTEGER); CREATE TABLE IF NOT EXISTS window_state (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);").map_err(|e| e.to_string())?;
        Ok(Self {
            connection: Mutex::new(c),
        })
    }
    pub fn load(&self) -> Result<Option<Value>, String> {
        let c = self
            .connection
            .lock()
            .map_err(|_| "Storage is unavailable.")?;
        let raw: Option<String> = c
            .query_row("SELECT value FROM app_state WHERE id=1", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(raw) = raw else { return Ok(None) };
        let mut state: Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Library data could not be read: {e}"))?;
        let mut statement = c
            .prepare("SELECT id, playtime, last_played FROM play_stats")
            .map_err(|e| e.to_string())?;
        let stats: HashMap<String, (i64, Option<i64>)> = statement
            .query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))
            .map_err(|e| e.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|e| e.to_string())?;
        if let Some(entries) = state["entries"].as_array_mut() {
            for e in entries {
                let id = e["id"].as_str().unwrap_or("");
                if let Some((time, last)) = stats.get(id) {
                    e["playtime"] = (*time).max(0).into();
                    if let Some(last) = last {
                        e["lastPlayed"] = (*last).max(0).into();
                    }
                }
            }
        }
        Ok(Some(state))
    }
    pub fn save(&self, state: &Value) -> Result<(), String> {
        super::validation::validate_state(state)?;
        let mut c = self
            .connection
            .lock()
            .map_err(|_| "Storage is unavailable.")?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        {
            let mut upsert=tx.prepare("INSERT INTO play_stats(id,playtime,last_played) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET playtime=MAX(playtime, excluded.playtime), last_played=MAX(COALESCE(last_played,0),COALESCE(excluded.last_played,0))").map_err(|e|e.to_string())?;
            for e in state["entries"].as_array().unwrap() {
                let playtime = i64::try_from(e["playtime"].as_u64().unwrap_or(0))
                    .map_err(|_| "Playtime is too large.")?;
                let last = e["lastPlayed"]
                    .as_u64()
                    .map(i64::try_from)
                    .transpose()
                    .map_err(|_| "Last played date is too large.")?;
                upsert
                    .execute(params![e["id"].as_str().unwrap(), playtime, last])
                    .map_err(|e| e.to_string())?;
            }
        }
        tx.execute("INSERT INTO app_state(id,value) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET value=excluded.value", [state.to_string()]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }
    pub fn record_launch(&self, id: &str, now: u64) -> Result<(), String> {
        let now = i64::try_from(now).map_err(|_| "Timestamp is too large.")?;
        self.connection.lock().map_err(|_|"Storage is unavailable.")?.execute("INSERT INTO play_stats(id,playtime,last_played) VALUES(?1,0,?2) ON CONFLICT(id) DO UPDATE SET last_played=excluded.last_played", params![id,now]).map_err(|e|e.to_string())?;
        Ok(())
    }
    // Absolute checkpoints are idempotent across a poll, graceful quit and final exit.
    pub fn record_session(&self, id: &str, total: u64) -> Result<(u64, u64), String> {
        let c = self
            .connection
            .lock()
            .map_err(|_| "Storage is unavailable")?;
        c.execute(
            "UPDATE play_stats SET playtime=MAX(playtime,?1) WHERE id=?2",
            params![
                i64::try_from(total).map_err(|_| "Playtime is too large")?,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        c.query_row(
            "SELECT playtime,last_played FROM play_stats WHERE id=?1",
            [id],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?.max(0) as u64,
                    row.get::<_, i64>(1)?.max(0) as u64,
                ))
            },
        )
        .map_err(|e| e.to_string())
    }
    pub fn record_exit(&self, id: &str, seconds: u64) -> Result<(u64, u64), String> {
        let c = self
            .connection
            .lock()
            .map_err(|_| "Storage is unavailable.")?;
        c.execute(
            "UPDATE play_stats SET playtime=playtime+?1 WHERE id=?2",
            params![
                i64::try_from(seconds).map_err(|_| "Playtime is too large.")?,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        let (time, last): (i64, i64) = c
            .query_row(
                "SELECT playtime,last_played FROM play_stats WHERE id=?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|e| e.to_string())?;
        Ok((time.max(0) as u64, last.max(0) as u64))
    }
    pub fn geometry(&self) -> Option<Value> {
        let raw: String = self
            .connection
            .lock()
            .ok()?
            .query_row("SELECT value FROM window_state WHERE id=1", [], |r| {
                r.get(0)
            })
            .ok()?;
        serde_json::from_str(&raw).ok()
    }
    pub fn save_geometry(&self, value: Value) {
        if let Ok(c) = self.connection.lock() {
            let _ = c.execute("INSERT INTO window_state(id,value) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET value=excluded.value", [value.to_string()]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stats_remain_monotonic() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        db.record_launch("game", 100).unwrap();
        assert_eq!(db.record_exit("game", 4).unwrap(), (4, 100));
        db.record_launch("game", 200).unwrap();
        assert_eq!(db.record_exit("game", 8).unwrap(), (12, 200));
    }
    #[test]
    fn checkpoints_do_not_double_count_on_quit_or_stale_finalization() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        db.record_launch("x", 100).unwrap();
        assert_eq!(db.record_session("x", 15).unwrap(), (15, 100));
        assert_eq!(db.record_session("x", 15).unwrap(), (15, 100));
        assert_eq!(db.record_session("x", 17).unwrap(), (17, 100));
        assert_eq!(db.record_session("x", 15).unwrap(), (17, 100));
    }
    #[test]
    fn first_run_has_no_fake_library() {
        assert!(Database::open(Path::new(":memory:"))
            .unwrap()
            .load()
            .unwrap()
            .is_none());
    }
    #[test]
    fn disk_round_trip_preserves_native_stats_over_stale_ui_save() {
        let path = std::env::temp_dir().join(format!(
            "console-deck-native-test-{}-{}.sqlite3",
            std::process::id(),
            crate::discovery::now()
        ));
        let state = serde_json::json!({"version":1,"entries":[{"id":"fixture","name":"Fixture game","kind":"game","source":"manual","target":"C:\\fixture.exe","args":[],"categories":[],"collections":[],"playtime":5}],"settings":{"appName":"Playframe"},"themes":[crate::validation::test_theme()],"collections":[]});
        {
            let db = Database::open(&path).unwrap();
            db.save(&state).unwrap();
            db.record_launch("fixture", 1000).unwrap();
            db.record_exit("fixture", 4).unwrap();
            db.save(&state).unwrap();
        }
        {
            let db = Database::open(&path).unwrap();
            let saved = db.load().unwrap().unwrap();
            assert_eq!(saved["entries"][0]["name"], "Fixture game");
            assert_eq!(saved["entries"][0]["playtime"], 9);
            assert_eq!(saved["entries"][0]["lastPlayed"], 1000);
        }
        std::fs::remove_file(path).unwrap();
    }
}
