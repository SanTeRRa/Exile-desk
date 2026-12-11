use std::{collections::BTreeMap, fs, sync::Mutex};
use tauri::Manager;

type Marks = BTreeMap<String, BTreeMap<String, bool>>;

#[derive(Default)]
pub struct Campaign(Mutex<()>);

#[tauri::command]
pub fn campaign_tasks() -> Result<serde_json::Value, String> {
    // Interlude'lar oyundan kalkıyor: checklist yalnızca Act 1–4 ve kalıcı ödüllerden oluşur.
    let parse = |text: &str| {
        serde_json::from_str::<Vec<serde_json::Value>>(text).map_err(|error| error.to_string())
    };
    let mut rows: Vec<_> = parse(include_str!("campaign-tasks.json"))?
        .into_iter()
        .filter(|row| row["act"].as_str().is_some_and(|act| act.starts_with("act")))
        .collect();
    for mut reward in parse(include_str!("campaign-rewards.json"))? {
        reward["kind"] = "reward".into();
        reward["label"] = format!(
            "{} · {} — {}",
            reward["zone"].as_str().unwrap_or_default(),
            reward["source"].as_str().unwrap_or_default(),
            reward["reward"].as_str().unwrap_or_default()
        )
        .into();
        rows.push(reward);
    }
    Ok(rows.into())
}

#[tauri::command]
pub fn campaign_marks(
    app: tauri::AppHandle,
    state: tauri::State<'_, Campaign>,
    character: String,
    id: Option<String>,
    checked: Option<bool>,
) -> Result<BTreeMap<String, bool>, String> {
    let name = character.trim();
    if name.is_empty() || name.len() > 128 {
        return Err("Enter a character name".into());
    }
    let _guard = state.0.lock().map_err(|error| error.to_string())?;
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let path = directory.join("campaign-checklist.json");
    let mut marks = load_marks(&path)?;
    if let (Some(id), Some(checked)) = (id, checked) {
        if !campaign_tasks()?
            .as_array()
            .is_some_and(|rows| rows.iter().any(|row| row["id"].as_str() == Some(&id)))
        {
            return Err("Unknown campaign task".into());
        }
        marks.entry(name.into()).or_default().insert(id, checked);
        save_marks(&directory, &path, &marks)?;
    }
    let mut combined = BTreeMap::new();
    if let Some(saved) = marks.remove(name) {
        for row in campaign_tasks()?.as_array().into_iter().flatten() {
            if let Some(id) = row["id"].as_str() {
                if let Some((_, rest)) = id.split_once(':') {
                    if let Some((area, "main" | "area")) = rest.split_once(':') {
                        if let Some(checked) = saved.get(area) {
                            combined.insert(id.to_owned(), *checked);
                        }
                    }
                }
            }
        }
        combined.extend(saved);
    }
    Ok(combined)
}

fn load_marks(path: &std::path::Path) -> Result<Marks, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Marks::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn save_marks(
    directory: &std::path::Path,
    path: &std::path::Path,
    marks: &Marks,
) -> Result<(), String> {
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    let temp = directory.join("campaign-checklist.tmp");
    let bytes = serde_json::to_vec(marks).map_err(|error| error.to_string())?;
    fs::write(&temp, bytes)
        .and_then(|_| fs::rename(&temp, path))
        .map_err(|error| error.to_string())
}

/// Marks "zone reached" for a character when Client.txt reports the area.
/// Never overrides a choice the user already made.
pub fn auto_visit(app: &tauri::AppHandle, character: &str, area: &str) -> Result<bool, String> {
    let suffix = format!(":{area}:visited");
    let tasks = campaign_tasks()?;
    let Some(id) = tasks
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| row["id"].as_str())
        .find(|id| id.ends_with(&suffix))
        .map(str::to_owned)
    else {
        return Ok(false);
    };
    let state = app.state::<Campaign>();
    let _guard = state.0.lock().map_err(|error| error.to_string())?;
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let path = directory.join("campaign-checklist.json");
    let mut marks = load_marks(&path)?;
    let saved = marks.entry(character.to_owned()).or_default();
    if saved.contains_key(&id) {
        return Ok(false);
    }
    saved.insert(id, true);
    save_marks(&directory, &path, &marks)?;
    Ok(true)
}

#[tauri::command]
pub fn campaign_characters(
    session: tauri::State<'_, crate::session::Session>,
) -> serde_json::Value {
    if let Ok(state) = session.0.lock() {
        if !state.characters.is_empty() {
            let mut names: Vec<_> = state.characters.values().collect();
            names.sort_by(|a, b| b.seen.cmp(&a.seen));
            return serde_json::json!({
                "names": names.iter().map(|c| c.name.clone()).collect::<Vec<_>>(),
                "active": state.last_character,
            });
        }
    }
    serde_json::Value::Null
}
