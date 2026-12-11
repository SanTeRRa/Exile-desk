//! In-memory debug console: recent application events and errors.
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const LIMIT: usize = 500;

#[derive(Clone, Serialize)]
pub struct Entry {
    time: u64,
    source: String,
    message: String,
}

static ENTRIES: Mutex<VecDeque<Entry>> = Mutex::new(VecDeque::new());

pub fn log(source: &str, message: impl Into<String>) {
    let message = message.into();
    eprintln!("[{source}] {message}");
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    let mut entries = ENTRIES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if entries.len() == LIMIT {
        entries.pop_front();
    }
    entries.push_back(Entry {
        time,
        source: source.to_owned(),
        message,
    });
}

#[tauri::command]
pub fn debug_snapshot() -> Vec<Entry> {
    ENTRIES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .iter()
        .cloned()
        .collect()
}

#[tauri::command]
pub fn debug_clear() {
    ENTRIES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_the_latest_entries() {
        debug_clear();
        for index in 0..LIMIT + 5 {
            log("test", format!("event {index}"));
        }
        let entries = debug_snapshot();
        assert_eq!(entries.len(), LIMIT);
        assert_eq!(entries[0].message, "event 5");
        debug_clear();
    }
}
