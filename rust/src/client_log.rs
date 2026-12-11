use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::Path;

pub(crate) fn scene(line: &str) -> Option<&str> {
    let (_, value) = line.split_once("[SCENE] Set Source [")?;
    let value = value.strip_suffix(']')?;
    if value.is_empty() || matches!(value, "(null)" | "(unknown)") {
        return None;
    }
    if value
        .strip_prefix("Act ")
        .is_some_and(|act| act.parse::<u8>().is_ok())
    {
        return None;
    }
    Some(value)
}

/// Boss/NPC konuşma satırı: "[INFO Client 123] Beira of the Rotten Pack: ..." → konuşan adı.
/// Sohbet kanalları (#, $, %, @, &) ve köşeli parantezli sistem satırları elenir.
pub(crate) fn speaker(line: &str) -> Option<&str> {
    let (_, rest) = line.split_once("[INFO Client ")?;
    let (_, rest) = rest.split_once("] ")?;
    let (name, text) = rest.split_once(": ")?;
    let first = name.chars().next()?;
    if !first.is_ascii_uppercase()
        || text.is_empty()
        || name.len() > 48
        || !name
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | ',' | '\'' | '-'))
    {
        return None;
    }
    Some(name)
}

#[derive(serde::Serialize)]
pub struct ZoneActivity {
    zone: Option<String>,
    speakers: Vec<String>,
}

/// Son bölge ve o bölgeye girildikten sonra konuşan boss/NPC'ler (sırayla, tekrarsız).
fn scan(path: &str) -> Result<ZoneActivity, String> {
    let mut activity = ZoneActivity { zone: None, speakers: Vec::new() };
    read_tail(path, |line| {
        if let Some(value) = scene(line) {
            activity.zone = Some(value.to_owned());
            activity.speakers.clear();
        } else if let Some(name) = speaker(line) {
            if !activity.speakers.iter().any(|seen| seen == name) {
                activity.speakers.push(name.to_owned());
            }
        }
    })?;
    Ok(activity)
}

#[tauri::command]
pub fn zone_activity(state: tauri::State<'_, CampaignLog>) -> Result<ZoneActivity, String> {
    match state.selected().or_else(detect_path) {
        Some(path) => scan(&path),
        None => Ok(ZoneActivity { zone: None, speakers: Vec::new() }),
    }
}

#[tauri::command]
pub fn latest_zone(path: String) -> Result<Option<String>, String> {
    let mut zone = None;
    read_tail(&path, |line| {
        if let Some(value) = scene(line) {
            zone = Some(value.to_owned());
        }
    })?;
    Ok(zone)
}

fn read_tail(path: &str, mut each: impl FnMut(&str)) -> Result<(), String> {
    let path = Path::new(path);
    validate_log(path)?;
    let file = File::open(path).map_err(|error| error.to_string())?;
    let offset = file
        .metadata()
        .map_err(|error| error.to_string())?
        .len()
        .saturating_sub(256 * 1024);
    let mut buffer = BufReader::new(file);
    buffer
        .seek(SeekFrom::Start(offset))
        .map_err(|error| error.to_string())?;
    let mut line = Vec::new();
    if offset > 0 {
        buffer
            .read_until(b'\n', &mut line)
            .map_err(|error| error.to_string())?;
    }
    loop {
        line.clear();
        buffer
            .read_until(b'\n', &mut line)
            .map_err(|error| error.to_string())?;
        if !line.ends_with(b"\n") {
            break;
        }
        each(String::from_utf8_lossy(&line).trim_end());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_named_scenes_and_ignores_transitions() {
        assert_eq!(
            scene("[INFO Client] [SCENE] Set Source [Kingsmarch]"),
            Some("Kingsmarch")
        );
        for value in ["(null)", "Act 4", ""] {
            assert_eq!(scene(&format!("[SCENE] Set Source [{value}]")), None);
        }
    }
    #[test]
    fn reads_npc_speakers_and_ignores_chat() {
        assert_eq!(
            speaker("2026/12/10 20:01:02 1 2 [INFO Client 99] Beira of the Rotten Pack: Sleep in ice"),
            Some("Beira of the Rotten Pack")
        );
        assert_eq!(speaker("[INFO Client 99] #Global: hi"), None);
        assert_eq!(speaker("[INFO Client 99] [SCENE] Set Source [Clearfell]"), None);
    }
}

#[derive(Default)]
pub struct CampaignLog(std::sync::Mutex<Option<String>>);

impl CampaignLog {
    pub fn selected(&self) -> Option<String> {
        self.0.lock().ok().and_then(|path| path.clone())
    }
    pub fn select(&self, path: String) {
        if let Ok(mut current) = self.0.lock() {
            *current = Some(path);
        }
    }
}

pub fn detect_path() -> Option<String> {
    const SUFFIXES: [&str; 2] = [
        "Steam/steamapps/common/Path of Exile 2/logs/Client.txt",
        "Grinding Gear Games/Path of Exile 2/logs/Client.txt",
    ];
    ["ProgramFiles(x86)", "ProgramFiles", "ProgramW6432"]
        .into_iter()
        .filter_map(std::env::var_os)
        .flat_map(|root| {
            SUFFIXES
                .iter()
                .map(move |suffix| std::path::PathBuf::from(&root).join(suffix))
        })
        .find(|path| path.is_file())
        .and_then(|path| path.into_os_string().into_string().ok())
}

#[tauri::command]
pub fn set_campaign_log(
    app: tauri::AppHandle,
    state: tauri::State<'_, CampaignLog>,
    path: String,
) -> Result<Option<String>, String> {
    let area = latest_zone(path.clone())?;
    crate::session::remember_log_path(&app, &path);
    state.select(path);
    Ok(area)
}

#[tauri::command]
pub fn current_zone(state: tauri::State<'_, CampaignLog>) -> Result<Option<String>, String> {
    let path = state.selected().or_else(detect_path);
    path.map_or(Ok(None), latest_zone)
}
fn validate_log(path: &Path) -> Result<(), String> {
    if !path.is_absolute()
        || !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
    {
        return Err("Select the absolute path to the game's Client.txt".into());
    }
    Ok(())
}
