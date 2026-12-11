//! Client.txt watcher and session tracker: zones, characters, levels, deaths and map time.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const POLL: Duration = Duration::from_millis(1000);
const SAVE_EVERY: Duration = Duration::from_secs(15);
const FIRST_READ: u64 = 8 * 1024 * 1024;
const MAX_CHUNK: u64 = 4 * 1024 * 1024;
const MAX_GAP: u64 = 64 * 1024 * 1024;
const MAX_AREA_SECONDS: i64 = 6 * 3600;
const KEEP_DAYS: usize = 60;

#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Character {
    pub name: String,
    pub class: String,
    pub level: u32,
    pub seen: String,
    pub deaths: u32,
}

#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Day {
    pub maps: u32,
    pub map_seconds: u64,
    pub deaths: u32,
}

#[derive(Clone, Serialize, Deserialize)]
struct Area {
    id: String,
    since: i64,
    date: String,
}

#[derive(Clone, Default, Serialize, Deserialize)]
pub struct SessionState {
    pub path: String,
    pub offset: u64,
    pub characters: BTreeMap<String, Character>,
    pub last_character: Option<String>,
    pub days: BTreeMap<String, Day>,
    pub zone: Option<String>,
    pub last_date: Option<String>,
    area: Option<Area>,
    #[serde(skip)]
    pub active: bool,
}

#[derive(Default)]
pub struct Session(pub Mutex<SessionState>);

#[derive(Debug, PartialEq)]
pub enum Event<'a> {
    Generating(&'a str),
    Scene(&'a str),
    Level {
        name: &'a str,
        class: &'a str,
        level: u32,
    },
    Death(&'a str),
}

#[derive(Debug, PartialEq)]
pub enum Change {
    Area(String),
    Zone(String),
    Character(String),
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let yoe = year - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `2025/01/31 12:34:56 ...` -> (`2025-01-31`, seconds since 1970 in the log's local clock).
pub fn stamp(line: &str) -> Option<(String, i64)> {
    let head = line.get(..19)?;
    let b = head.as_bytes();
    if b[4] != b'/' || b[7] != b'/' || b[10] != b' ' || b[13] != b':' || b[16] != b':' {
        return None;
    }
    let number = |range: std::ops::Range<usize>| head.get(range)?.parse::<i64>().ok();
    let (year, month, day) = (number(0..4)?, number(5..7)?, number(8..10)?);
    let (hour, minute, second) = (number(11..13)?, number(14..16)?, number(17..19)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 {
        return None;
    }
    let seconds = days_from_civil(year, month, day) * 86_400 + hour * 3600 + minute * 60 + second;
    Some((format!("{year:04}-{month:02}-{day:02}"), seconds))
}

pub fn parse(line: &str) -> Option<Event<'_>> {
    if let Some(zone) = crate::client_log::scene(line) {
        return Some(Event::Scene(zone));
    }
    if let Some((_, rest)) = line.split_once("Generating level ") {
        let id = rest.split_once(" area \"")?.1.split_once('"')?.0;
        return (!id.is_empty()).then_some(Event::Generating(id));
    }
    let message = line.split_once("] : ")?.1.trim_end();
    if let Some((head, level)) = message.rsplit_once(" is now level ") {
        let level = level.trim().parse::<u32>().ok()?;
        let (name, class) = head.rsplit_once(" (")?;
        let class = class.strip_suffix(')')?;
        if name.is_empty()
            || name.contains(|c: char| c.is_whitespace() || c == ':')
            || !(1..=100).contains(&level)
        {
            return None;
        }
        return Some(Event::Level { name, class, level });
    }
    let name = message.strip_suffix(" has been slain.")?;
    (!name.is_empty() && !name.contains(|c: char| c.is_whitespace() || c == ':'))
        .then_some(Event::Death(name))
}

impl SessionState {
    fn close_area(&mut self, now: i64) {
        if let Some(area) = self.area.take() {
            let seconds = now - area.since;
            if area.id.starts_with("Map") && (0..=MAX_AREA_SECONDS).contains(&seconds) {
                self.days.entry(area.date).or_default().map_seconds += seconds as u64;
            }
        }
    }

    pub fn apply(&mut self, line: &str) -> Vec<Change> {
        let mut changes = Vec::new();
        let stamped = stamp(line);
        if let Some((date, _)) = &stamped {
            self.last_date = Some(date.clone());
        }
        let Some(event) = parse(line) else {
            return changes;
        };
        let date = stamped
            .as_ref()
            .map(|(date, _)| date.clone())
            .or_else(|| self.last_date.clone())
            .unwrap_or_default();
        match event {
            Event::Scene(zone) => {
                if self.zone.as_deref() != Some(zone) {
                    self.zone = Some(zone.to_owned());
                    changes.push(Change::Zone(zone.to_owned()));
                }
            }
            Event::Generating(id) => {
                if let Some((_, now)) = &stamped {
                    self.close_area(*now);
                    self.area = Some(Area {
                        id: id.to_owned(),
                        since: *now,
                        date: date.clone(),
                    });
                }
                if id.starts_with("Map") {
                    self.days.entry(date).or_default().maps += 1;
                }
                changes.push(Change::Area(id.to_owned()));
            }
            Event::Level { name, class, level } => {
                let entry = self.characters.entry(name.to_owned()).or_default();
                entry.name = name.to_owned();
                entry.class = class.to_owned();
                entry.level = level;
                entry.seen = stamped.map(|(date, _)| date).unwrap_or(date);
                if self.last_character.as_deref() != Some(name) {
                    self.last_character = Some(name.to_owned());
                    changes.push(Change::Character(name.to_owned()));
                }
            }
            Event::Death(name) => {
                // Other players' deaths are logged too: only count characters we already know.
                if let Some(known) = self.characters.get_mut(name) {
                    known.deaths += 1;
                }
                if self.last_character.as_deref() == Some(name) {
                    self.days.entry(date).or_default().deaths += 1;
                }
            }
        }
        changes
    }

    fn trim_days(&mut self) {
        while self.days.len() > KEEP_DAYS {
            let Some(oldest) = self.days.keys().next().cloned() else {
                break;
            };
            self.days.remove(&oldest);
        }
    }
}

/// Splits freshly read bytes into complete lines. `carry` keeps the unfinished tail
/// and `skip` drops one leading partial line when reading starts mid-file.
pub fn split_lines(carry: &mut Vec<u8>, chunk: &[u8], skip: &mut bool) -> Vec<String> {
    carry.extend_from_slice(chunk);
    let mut lines = Vec::new();
    let mut start = 0;
    while let Some(position) = carry[start..].iter().position(|byte| *byte == b'\n') {
        let end = start + position;
        if *skip {
            *skip = false;
        } else {
            let text = String::from_utf8_lossy(&carry[start..end]);
            lines.push(text.trim_start_matches('\u{feff}').trim_end_matches('\r').to_owned());
        }
        start = end + 1;
    }
    carry.drain(..start);
    if *skip {
        carry.clear();
    }
    lines
}

fn data_file(app: &AppHandle, name: &str) -> Option<std::path::PathBuf> {
    Some(app.path().app_data_dir().ok()?.join(name))
}

fn load(app: &AppHandle) -> SessionState {
    data_file(app, "session.json")
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, state: &SessionState) {
    let Some(path) = data_file(app, "session.json") else {
        return;
    };
    let Some(directory) = path.parent() else {
        return;
    };
    let temp = directory.join("session.tmp");
    let result = std::fs::create_dir_all(directory)
        .and_then(|_| std::fs::write(&temp, serde_json::to_vec(state).unwrap_or_default()))
        .and_then(|_| std::fs::rename(&temp, &path));
    if let Err(error) = result {
        crate::debug::log("session", format!("Could not save session: {error}"));
    }
}

pub fn saved_log_path(app: &AppHandle) -> Option<String> {
    let text = std::fs::read_to_string(data_file(app, "client-log-path.txt")?).ok()?;
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

pub fn remember_log_path(app: &AppHandle, path: &str) {
    if let Some(file) = data_file(app, "client-log-path.txt") {
        if let Some(directory) = file.parent() {
            let _ = std::fs::create_dir_all(directory);
        }
        let _ = std::fs::write(file, path);
    }
}

fn resolve_path(app: &AppHandle) -> Option<String> {
    app.state::<crate::client_log::CampaignLog>()
        .selected()
        .or_else(|| saved_log_path(app))
        .or_else(crate::client_log::detect_path)
}

pub fn start(app: AppHandle) -> std::io::Result<()> {
    std::thread::Builder::new()
        .name("client-log".into())
        .spawn(move || run(app))
        .map(|_| ())
}

fn run(app: AppHandle) {
    let session = app.state::<Session>();
    let lock = || {
        session
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    };
    *lock() = load(&app);
    let mut attached: Option<String> = None;
    // Auto-marking the checklist only trusts lines written after this process attached:
    // replayed history can belong to other characters.
    let mut live_from = u64::MAX;
    let mut carry = Vec::new();
    let mut skip = false;
    let mut dirty = false;
    let mut saved_at = Instant::now();
    loop {
        std::thread::sleep(POLL);
        let Some(path) = resolve_path(&app) else {
            lock().active = false;
            continue;
        };
        let Ok(length) = std::fs::metadata(&path).map(|meta| meta.len()) else {
            lock().active = false;
            continue;
        };
        let mut changes = Vec::new();
        {
            let mut state = lock();
            state.active = true;
            if attached.as_deref() != Some(path.as_str()) {
                attached = Some(path.clone());
                carry.clear();
                let resume =
                    state.path == path && state.offset <= length && length - state.offset <= MAX_GAP;
                if !resume {
                    state.offset = length.saturating_sub(FIRST_READ);
                }
                skip = !resume && state.offset > 0;
                state.path = path.clone();
                live_from = length;
                dirty = true;
            }
            if length < state.offset {
                state.offset = 0;
                carry.clear();
                skip = false;
                dirty = true;
            }
            if length > state.offset {
                let chunk_start = state.offset;
                let wanted = (length - state.offset).min(MAX_CHUNK) as usize;
                let mut chunk = vec![0; wanted];
                let read = File::open(&path)
                    .and_then(|mut file| {
                        file.seek(SeekFrom::Start(state.offset))?;
                        file.read(&mut chunk)
                    })
                    .unwrap_or(0);
                chunk.truncate(read);
                state.offset += read as u64;
                for line in split_lines(&mut carry, &chunk, &mut skip) {
                    changes.extend(state.apply(&line));
                    if chunk_start >= live_from {
                        crate::sound::watch_line(&app, &line);
                    }
                }
                if chunk_start < live_from {
                    changes.retain(|change| !matches!(change, Change::Area(_)));
                }
                state.trim_days();
                dirty = true;
            }
            if dirty && (!changes.is_empty() || saved_at.elapsed() >= SAVE_EVERY) {
                save(&app, &state);
                saved_at = Instant::now();
                dirty = false;
            }
        }
        let character = lock().last_character.clone();
        publish(&app, character, changes);
    }
}

fn publish(app: &AppHandle, character: Option<String>, changes: Vec<Change>) {
    if changes.is_empty() {
        return;
    }
    for change in changes {
        match change {
            Change::Zone(zone) => {
                let _ = app.emit("zone-changed", zone);
            }
            Change::Area(id) => {
                if let Some(name) = &character {
                    match crate::campaign::auto_visit(app, name, &id) {
                        Ok(true) => {
                            let _ = app.emit("campaign-marks-changed", name.clone());
                        }
                        Ok(false) => {}
                        Err(error) => crate::debug::log("campaign", error),
                    }
                }
            }
            Change::Character(name) => {
                let _ = app.emit("character-changed", name);
            }
        }
    }
    let _ = app.emit("session-changed", ());
}

#[derive(Serialize)]
pub struct SessionView {
    active: bool,
    path: String,
    zone: Option<String>,
    last_character: Option<String>,
    characters: Vec<Character>,
    date: Option<String>,
    today: Day,
    week: Vec<(String, Day)>,
}

#[tauri::command]
pub fn session_summary(state: tauri::State<'_, Session>) -> SessionView {
    let state = state
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut characters: Vec<Character> = state.characters.values().cloned().collect();
    characters.sort_by(|a, b| b.seen.cmp(&a.seen).then(b.level.cmp(&a.level)));
    let date = state.last_date.clone();
    let today = date
        .as_ref()
        .and_then(|date| state.days.get(date))
        .cloned()
        .unwrap_or_default();
    let week = state
        .days
        .iter()
        .rev()
        .take(7)
        .map(|(date, day)| (date.clone(), day.clone()))
        .collect();
    SessionView {
        active: state.active,
        path: state.path.clone(),
        zone: state.zone.clone(),
        last_character: state.last_character.clone(),
        characters,
        date,
        today,
        week,
    }
}

#[tauri::command]
pub fn select_character(state: tauri::State<'_, Session>, name: String) -> Result<(), String> {
    let mut state = state.0.lock().map_err(|error| error.to_string())?;
    if !state.characters.contains_key(&name) {
        return Err("Unknown character".into());
    }
    state.last_character = Some(name);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const GENERATING: &str =
        "2025/01/31 12:00:00 1 ab [INFO Client 1] Generating level 80 area \"MapAugury\" with seed 5";

    #[test]
    fn parses_stamp_and_events() {
        let (date, seconds) = stamp(GENERATING).unwrap();
        assert_eq!(date, "2025-01-31");
        assert_eq!(seconds, 1_738_324_800);
        assert_eq!(parse(GENERATING), Some(Event::Generating("MapAugury")));
        assert_eq!(
            parse("2025/01/31 12:00:01 1 ab [INFO Client 1] : Aga (Witch) is now level 12"),
            Some(Event::Level { name: "Aga", class: "Witch", level: 12 })
        );
        assert_eq!(
            parse("2025/01/31 12:00:02 1 ab [INFO Client 1] : Aga has been slain."),
            Some(Event::Death("Aga"))
        );
        assert_eq!(parse("2025/01/31 12:00:03 1 ab [INFO Client 1] : AFK mode is now ON."), None);
        assert_eq!(parse("2025/01/31 12:00:03 1 ab [INFO Client 1] : a b (c) is now level 5"), None);
    }

    #[test]
    fn counts_map_time_and_marks_character() {
        let mut state = SessionState::default();
        state.apply("2025/01/31 12:00:01 1 ab [INFO Client 1] : Aga (Witch) is now level 12");
        let changes = state.apply(GENERATING);
        assert_eq!(changes, vec![Change::Area("MapAugury".into())]);
        state.apply("2025/01/31 12:10:00 1 ab [INFO Client 1] Generating level 1 area \"HideoutShrine\" with seed 5");
        let day = &state.days["2025-01-31"];
        assert_eq!((day.maps, day.map_seconds), (1, 600));
        assert_eq!(state.last_character.as_deref(), Some("Aga"));
        assert_eq!(state.characters["Aga"].level, 12);
    }

    #[test]
    fn ignores_deaths_of_unknown_players() {
        let mut state = SessionState::default();
        state.apply("2025/01/31 12:00:01 1 ab [INFO Client 1] : Aga (Witch) is now level 12");
        state.apply("2025/01/31 12:00:02 1 ab [INFO Client 1] : Stranger has been slain.");
        state.apply("2025/01/31 12:00:03 1 ab [INFO Client 1] : Aga has been slain.");
        assert!(!state.characters.contains_key("Stranger"));
        assert_eq!(state.characters["Aga"].deaths, 1);
        assert_eq!(state.days["2025-01-31"].deaths, 1);
    }

    #[test]
    fn splits_partial_lines_bom_and_crlf() {
        let (mut carry, mut skip) = (Vec::new(), false);
        assert!(split_lines(&mut carry, "\u{feff}one\r\ntw".as_bytes(), &mut skip) == ["one"]);
        assert!(split_lines(&mut carry, b"o\nthree", &mut skip) == ["two"]);
        assert_eq!(carry, b"three");
        let (mut carry, mut skip) = (Vec::new(), true);
        assert!(split_lines(&mut carry, b"cut off\nwhole\n", &mut skip) == ["whole"]);
    }

    #[test]
    fn utf8_split_across_chunks_is_not_lost() {
        let (mut carry, mut skip) = (Vec::new(), false);
        let bytes = "Çağ\n".as_bytes();
        assert!(split_lines(&mut carry, &bytes[..1], &mut skip).is_empty());
        assert!(split_lines(&mut carry, &bytes[1..], &mut skip) == ["Çağ"]);
    }
}
