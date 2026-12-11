use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
pub struct Build {
    title: String,
    skills: Vec<Skill>,
    gear: Vec<Gear>,
}

#[derive(Serialize)]
struct Skill {
    name: String,
    supports: Vec<String>,
    note: String,
}

#[derive(Serialize)]
struct Gear {
    slot: String,
    name: String,
    note: String,
    base: String,
    rarity: String,
    x: Option<u64>,
}

fn text(value: &Value, limit: usize) -> String {
    value
        .as_str()
        .unwrap_or_default()
        .trim()
        .chars()
        .take(limit)
        .collect()
}

fn rows(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten().take(100)
}

fn gem(value: &Value, names: &Value) -> Option<String> {
    let id = value["id"].as_str()?.rsplit('/').next()?.trim();
    if id.is_empty() {
        return None;
    }
    Some(names[id].as_str().unwrap_or(id).chars().take(180).collect())
}

#[tauri::command]
pub fn import_build_json(contents: String) -> Result<Build, String> {
    if contents.len() > 8 * 1024 * 1024 {
        return Err("Build export is too large".into());
    }
    let doc: Value = serde_json::from_str(contents.trim_start_matches('\u{feff}'))
        .map_err(|error| error.to_string())?;
    let names: Value =
        serde_json::from_str(include_str!("gem-names.json")).map_err(|error| error.to_string())?;
    let skills: Vec<_> = rows(&doc["skills"])
        .filter_map(|row| {
            Some(Skill {
                name: gem(row, &names)?,
                supports: rows(&row["support_skills"])
                    .filter_map(|item| gem(item, &names))
                    .collect(),
                note: text(&row["additional_text"], 400),
            })
        })
        .collect();
    let gear: Vec<_> = rows(&doc["inventory_slots"])
        .map(|row| Gear {
            slot: text(&row["inventory_id"], 180),
            name: text(&row["unique_name"], 180),
            note: text(&row["additional_text"], 1400),
            base: text(&row["base"], 180),
            rarity: text(&row["rarity"], 40),
            x: row["slot_x"].as_u64(),
        })
        .filter(|item| !item.name.is_empty() || !item.note.is_empty())
        .collect();
    if skills.is_empty() && gear.is_empty() {
        return Err("Build has no readable skills or equipment".into());
    }
    Ok(Build {
        title: text(&doc["name"], 180),
        skills,
        gear,
    })
}

#[tauri::command]
pub async fn import_maxroll(url: String) -> Result<Vec<Build>, String> {
    let source = reqwest::Url::parse(url.trim()).map_err(|_| "Invalid Maxroll URL")?;
    let slug = source
        .path()
        .trim_end_matches('/')
        .strip_prefix("/poe2/planner/")
        .filter(|slug| {
            (6..=20).contains(&slug.len()) && slug.bytes().all(|byte| byte.is_ascii_alphanumeric())
        })
        .ok_or("Paste a Maxroll PoE2 planner link containing a build ID")?;
    if source.scheme() != "https"
        || !matches!(source.host_str(), Some("maxroll.gg" | "www.maxroll.gg"))
        || !source.username().is_empty()
        || source.password().is_some()
        || source.port().is_some()
    {
        return Err("Invalid Maxroll URL".into());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(format!("https://maxroll.gg/poe2/planner/{slug}"))
        .send()
        .await
        .map_err(|e| format!("Maxroll: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Maxroll: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Maxroll returned {}", response.status()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > 8 * 1024 * 1024 {
            return Err("Maxroll page is too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    maxroll_builds(&String::from_utf8_lossy(&bytes))
}

fn maxroll_builds(html: &str) -> Result<Vec<Build>, String> {
    let assignment = html
        .split_once("window.__remixContext")
        .map(|(_, rest)| rest.trim_start())
        .and_then(|rest| rest.strip_prefix('='))
        .ok_or("Maxroll planner data unavailable")?;
    use serde::Deserialize as _;
    let state = Value::deserialize(&mut serde_json::Deserializer::from_str(assignment))
        .map_err(|_| "Unsupported Maxroll planner response")?;
    let profile = &state["state"]["loaderData"]["poe2-planner-by-id"]["profile"];
    let parsed;
    let data = match profile["data"].as_str() {
        Some(content) => {
            parsed = serde_json::from_str(content).map_err(|_| "Invalid Maxroll build data")?;
            &parsed
        }
        None => &profile["data"],
    };
    let names: Value =
        serde_json::from_str(include_str!("gem-names.json")).map_err(|e| e.to_string())?;
    let mut builds = Vec::new();
    for planner in std::iter::once(&data["planner"]).chain(rows(&data["profiles"])) {
        for step in rows(&planner["skills"]["steps"]) {
            let skills: Vec<_> = rows(&step["skills"])
                .filter_map(|group| {
                    let active = rows(&group["gems"]).find(|entry| {
                        entry["id"].as_str().is_some_and(|id| {
                            !id.rsplit('/')
                                .next()
                                .unwrap_or("")
                                .starts_with("SupportGem")
                        })
                    })?;
                    Some(Skill {
                        name: gem(active, &names)?,
                        supports: rows(&group["gems"])
                            .filter(|entry| !std::ptr::eq(*entry, active))
                            .filter_map(|entry| gem(entry, &names))
                            .collect(),
                        note: text(group.get("text").unwrap_or(&group["note"]), 400),
                    })
                })
                .collect();
            if !skills.is_empty() {
                builds.push(Build {
                    title: format!(
                        "{} · {}",
                        text(&profile["name"], 180),
                        text(&step["name"], 180)
                    ),
                    skills,
                    gear: vec![],
                });
            }
        }
        for variant in rows(&planner["equipment"]["variants"]) {
            let mut gear = Vec::new();
            for (slot, id) in variant["items"].as_object().into_iter().flatten().take(100) {
                let numeric;
                let id = match (id.as_str(), id.as_u64()) {
                    (Some(id), _) => id,
                    (_, Some(id)) => {
                        numeric = id.to_string();
                        &numeric
                    }
                    _ => continue,
                };
                let item = &data["items"][id];
                let name = item["name"]
                    .as_str()
                    .filter(|name| !name.is_empty())
                    .or_else(|| item["base"].as_str());
                let Some(name) = name else { continue };
                let note = item["stats"]
                    .as_object()
                    .into_iter()
                    .flatten()
                    .flat_map(|(_, stats)| stats.as_object().into_iter().flatten())
                    .filter(|(_, value)| value.is_number())
                    .take(60)
                    .map(|(key, value)| format!("{key}: {value}"))
                    .collect::<Vec<_>>()
                    .join("\n");
                gear.push(Gear {
                    slot: slot.clone(),
                    name: name.chars().take(180).collect(),
                    note,
                    base: text(&item["base"], 180),
                    rarity: text(&item["rarity"], 40),
                    x: None,
                });
            }
            if !gear.is_empty() {
                builds.push(Build {
                    title: format!(
                        "{} · {}",
                        text(&profile["name"], 180),
                        text(&variant["name"], 180)
                    ),
                    skills: vec![],
                    gear,
                });
            }
        }
    }
    if builds.is_empty() {
        return Err("Maxroll planner has no readable skills or equipment".into());
    }
    Ok(builds)
}

#[tauri::command]
pub fn import_build_archive(bytes: Vec<u8>) -> Result<Vec<Build>, String> {
    use std::io::Read as _;
    const LIMIT: usize = 8 * 1024 * 1024;
    const INVALID: &str = "Invalid Mobalytics build archive";
    if bytes.len() < 22 || bytes.len() > LIMIT {
        return Err(INVALID.into());
    }
    let short = |at: usize| -> Option<usize> {
        Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize)
    };
    let long = |at: usize| -> Option<usize> {
        Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize)
    };
    let end = (bytes.len().saturating_sub(65557)..=bytes.len() - 22)
        .rev()
        .find(|&at| long(at) == Some(0x06054b50) && short(at + 20) == Some(bytes.len() - at - 22))
        .ok_or(INVALID)?;
    let count = short(end + 10).ok_or(INVALID)?;
    if count > 60 || short(end + 4) != Some(0) || short(end + 6) != Some(0) {
        return Err(INVALID.into());
    }
    let mut at = long(end + 16).ok_or(INVALID)?;
    let mut expanded = 0;
    let mut builds = Vec::new();
    for _ in 0..count {
        if at + 46 > end || long(at) != Some(0x02014b50) {
            return Err(INVALID.into());
        }
        let name_size = short(at + 28).ok_or(INVALID)?;
        let name = bytes.get(at + 46..at + 46 + name_size).ok_or(INVALID)?;
        let local = long(at + 42).ok_or(INVALID)?;
        let flags = short(at + 8).ok_or(INVALID)?;
        let method = short(at + 10).ok_or(INVALID)?;
        let stored = long(at + 20).ok_or(INVALID)?;
        let size = long(at + 24).ok_or(INVALID)?;
        at += 46 + name_size + short(at + 30).ok_or(INVALID)? + short(at + 32).ok_or(INVALID)?;
        if at > end {
            return Err(INVALID.into());
        }
        if !name.to_ascii_lowercase().ends_with(b".build") {
            continue;
        }
        if flags & 1 != 0
            || size == 0
            || size > LIMIT - expanded
            || local + 30 > end
            || long(local) != Some(0x04034b50)
        {
            return Err(INVALID.into());
        }
        expanded += size;
        let start =
            local + 30 + short(local + 26).ok_or(INVALID)? + short(local + 28).ok_or(INVALID)?;
        let raw = bytes
            .get(start..start + stored)
            .filter(|_| start + stored <= end)
            .ok_or(INVALID)?;
        let data = match method {
            0 => raw.to_vec(),
            8 => {
                let mut data = Vec::new();
                flate2::read::DeflateDecoder::new(raw)
                    .take(size as u64 + 1)
                    .read_to_end(&mut data)
                    .map_err(|_| INVALID)?;
                data
            }
            _ => return Err(INVALID.into()),
        };
        if data.len() != size {
            return Err(INVALID.into());
        }
        let contents = String::from_utf8(data).map_err(|_| INVALID)?;
        match import_build_json(contents) {
            Ok(build) => builds.push(build),
            Err(error) if error == "Build has no readable skills or equipment" => {}
            Err(error) => return Err(error),
        }
    }
    if builds.is_empty() {
        return Err("Archive has no readable build stages".into());
    }
    Ok(builds)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resolves_numeric_maxroll_item_ids_and_stats() {
        let html = r#"<script>window.__remixContext = {"state":{"loaderData":{"poe2-planner-by-id":{"profile":{"name":"Sample","data":{"profiles":[{"equipment":{"variants":[{"name":"Act 1","items":{"Weapon":194}}]}}],"items":{"194":{"base":"Test Spear","stats":{"explicit":{"damage":22}}}}}}}}}};</script>"#;
        let builds = maxroll_builds(html).unwrap();
        assert_eq!(builds[0].gear[0].name, "Test Spear");
        assert_eq!(builds[0].gear[0].note, "damage: 22");
    }
}
