//! Notification sounds: bundled WAV files played with PlaySoundW, per-event choice and volume.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

#[path = "sound_table.rs"]
mod table;

const LIST: &str = include_str!("sounds/sounds.json");
const EVENTS: [(&str, &str); 3] = [("trade", "zil"), ("joined", "ikili"), ("stashSale", "altin")];
const STYLES: [(&str, &str, &str, [&str; 3]); 4] = [
    ("klasik", "Klasik", "Classic", ["zil", "ikili", "altin"]),
    ("relax", "Rahatlatıcı", "Relaxing", ["r_kalimba", "r_harp", "r_su"]),
    ("gotik", "Gotik", "Gothic", ["g_kilise", "g_gong", "g_koro"]),
    ("rave", "Rave", "Rave", ["v_stab", "v_alarm", "v_drop"]),
];
const BUYER_TTL: Duration = Duration::from_secs(20 * 60);

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    enabled: bool,
    volume: u8,
    events: BTreeMap<String, String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            enabled: true,
            volume: 60,
            events: EVENTS
                .iter()
                .map(|(event, sound)| ((*event).to_owned(), (*sound).to_owned()))
                .collect(),
        }
    }
}

static PLAYING: Mutex<Vec<u8>> = Mutex::new(Vec::new());
static BUYERS: Mutex<Vec<(String, Instant)>> = Mutex::new(Vec::new());

fn settings_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("sound.json"))
}

fn load(app: &AppHandle) -> Settings {
    settings_path(app)
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// Copies a 16-bit PCM WAV and scales its samples by `volume` percent.
pub fn scaled(wav: &[u8], volume: u8) -> Option<Vec<u8>> {
    if wav.len() < 12 || &wav[..4] != b"RIFF" || &wav[8..12] != b"WAVE" {
        return None;
    }
    let mut out = wav.to_vec();
    let mut at = 12;
    let mut bits = 0;
    while at + 8 <= out.len() {
        let size = u32::from_le_bytes(out[at + 4..at + 8].try_into().ok()?) as usize;
        let body = at + 8;
        let end = body.checked_add(size)?.min(out.len());
        match &out[at..at + 4] {
            b"fmt " if size >= 16 => bits = u16::from_le_bytes([out[body + 14], out[body + 15]]),
            b"data" => {
                if bits != 16 {
                    return Some(out);
                }
                let factor = f32::from(volume.min(100)) / 100.0;
                for sample in out[body..end].as_chunks_mut::<2>().0 {
                    let value = i16::from_le_bytes(*sample);
                    let value = (f32::from(value) * factor) as i16;
                    sample.copy_from_slice(&value.to_le_bytes());
                }
                return Some(out);
            }
            _ => {}
        }
        at = body + size + (size & 1);
    }
    None
}

fn play_bytes(wav: Vec<u8>) {
    use windows_sys::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT};
    let mut playing = PLAYING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    // Stop the previous sound before its buffer is replaced.
    unsafe { PlaySoundW(std::ptr::null(), std::ptr::null_mut(), 0) };
    *playing = wav;
    unsafe {
        PlaySoundW(
            playing.as_ptr().cast(),
            std::ptr::null_mut(),
            SND_MEMORY | SND_ASYNC | SND_NODEFAULT,
        )
    };
}

fn play_id(id: &str, volume: u8) -> Result<(), String> {
    let (_, wav) = table::SOUNDS
        .iter()
        .find(|(name, _)| *name == id)
        .ok_or("Unknown sound")?;
    play_bytes(scaled(wav, volume).ok_or("Unsupported sound file")?);
    Ok(())
}

/// Plays the sound chosen for `event`, if sounds are enabled.
pub fn event(app: &AppHandle, event: &str) {
    let settings = load(app);
    if !settings.enabled {
        return;
    }
    let id = settings
        .events
        .get(event)
        .cloned()
        .or_else(|| EVENTS.iter().find(|(name, _)| *name == event).map(|(_, id)| (*id).to_owned()));
    if let Some(id) = id.filter(|id| id != "none") {
        if let Err(error) = play_id(&id, settings.volume) {
            crate::debug::log("sound", format!("{event}: {error}"));
        }
    }
}

/// Trade whisper sender, e.g. `@From <GLD> Name: Hi, I would like to buy your ...`.
pub fn trade_whisper(line: &str) -> Option<&str> {
    let (_, rest) = line.split_once("@From ")?;
    let (head, message) = rest.split_once(": ")?;
    let lower = message.to_ascii_lowercase();
    if !(lower.contains("would like to buy") || lower.contains("wtb") || lower.contains("satın almak")) {
        return None;
    }
    let name = head.rsplit(' ').next()?.trim();
    (!name.is_empty()).then_some(name)
}

pub fn joined(line: &str) -> Option<&str> {
    let message = line.split_once("] : ")?.1.trim_end();
    let name = message.strip_suffix(" has joined the area.")?;
    (!name.is_empty() && !name.contains(' ')).then_some(name)
}

/// Checks one live Client.txt line for trade events.
pub fn watch_line(app: &AppHandle, line: &str) {
    let mut buyers = BUYERS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    buyers.retain(|(_, at)| at.elapsed() < BUYER_TTL);
    if let Some(name) = trade_whisper(line) {
        buyers.retain(|(known, _)| known != name);
        buyers.push((name.to_owned(), Instant::now()));
        drop(buyers);
        event(app, "trade");
    } else if let Some(name) = joined(line) {
        if let Some(index) = buyers.iter().position(|(known, _)| known == name) {
            buyers.remove(index);
            drop(buyers);
            event(app, "joined");
        }
    }
}

/// Plays the stash-sale sound when a poe2db stash sale countdown passes.
pub fn start_stash_watch(app: AppHandle) -> std::io::Result<()> {
    std::thread::Builder::new().name("stash-sale".into()).spawn(move || {
        let mut announced: Option<i64> = None;
        loop {
            let events = tauri::async_runtime::block_on(crate::poe2db::poe2db_events(
                app.clone(),
                app.state::<crate::poe2db::Poe2Db>(),
            ))
            .unwrap_or_default();
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs() as i64)
                .unwrap_or_default();
            if let Some(at) = crate::poe2db::stash_sale_start(&events) {
                if at <= now && now - at < 600 && announced != Some(at) {
                    announced = Some(at);
                    event(&app, "stashSale");
                }
            }
            std::thread::sleep(Duration::from_secs(60));
        }
    })?;
    Ok(())
}

#[tauri::command]
pub fn sound_state(app: AppHandle) -> serde_json::Value {
    let styles: Vec<_> = STYLES
        .iter()
        .map(|(id, tr, en, sounds)| {
            serde_json::json!({ "id": id, "tr": tr, "en": en,
                "events": EVENTS.iter().zip(sounds).map(|((event, _), sound)| ((*event).to_owned(), *sound)).collect::<BTreeMap<_, _>>() })
        })
        .collect();
    serde_json::json!({
        "settings": load(&app),
        "sounds": serde_json::from_str::<serde_json::Value>(LIST).unwrap_or_default(),
        "styles": styles,
    })
}

#[tauri::command]
pub fn save_sound_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    let path = settings_path(&app).ok_or("Config directory unavailable")?;
    if let Some(directory) = path.parent() {
        std::fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    }
    std::fs::write(path, serde_json::to_vec(&settings).map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn play_sound(app: AppHandle, id: String) -> Result<(), String> {
    play_id(&id, load(&app).volume)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_trade_whispers_and_joins() {
        let whisper = "2026/12/05 20:00:00 1 2 [INFO Client 9] @From <ABC> Seller_1: Hi, I would like to buy your Divine Orb";
        assert_eq!(trade_whisper(whisper), Some("Seller_1"));
        assert_eq!(trade_whisper("[INFO Client 9] @From Bob: hello"), None);
        assert_eq!(joined("2026/12/05 20:00:01 1 2 [INFO Client 9] : Seller_1 has joined the area."), Some("Seller_1"));
    }

    #[test]
    fn every_listed_sound_is_bundled_and_scalable() {
        let list: Vec<serde_json::Value> = serde_json::from_str(LIST).unwrap();
        assert_eq!(list.len(), table::SOUNDS.len());
        for (id, wav) in table::SOUNDS {
            assert!(scaled(wav, 50).is_some(), "{id}");
        }
    }
}
