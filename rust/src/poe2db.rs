//! Release calendar and stash-tab sale timer, read from the public poe2db.tw home page.
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Manager;

const PAGE: &str = "https://poe2db.tw/us/";
const REFRESH: Duration = Duration::from_secs(3 * 3600);

#[derive(Clone, Deserialize, Serialize, PartialEq, Debug)]
pub struct Event {
    title: String,
    version: Option<String>,
    label: String,
    at: i64,
}

#[derive(Default)]
pub struct Poe2Db(Mutex<Option<(Instant, Vec<Event>)>>);

fn plain(fragment: &str, tags: &Regex) -> String {
    tags.replace_all(fragment, " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn parse(html: &str) -> Vec<Event> {
    let (Ok(header), Ok(tags), Ok(small), Ok(timer)) = (
        Regex::new(r#"<h5 class="card-header">"#),
        Regex::new(r"<[^>]*>"),
        Regex::new(r"(?s)<small[^>]*>(.*?)</small>"),
        Regex::new(
            r#"(?s)<a[^>]*>([^<]+)</a>\s*</div>\s*<(?:div|span)[^>]*data-countdown=['"](\d+)['"]"#,
        ),
    ) else {
        return Vec::new();
    };
    let starts: Vec<usize> = header.find_iter(html).map(|found| found.start()).collect();
    let mut events = Vec::new();
    for (index, start) in starts.iter().enumerate() {
        let end = starts.get(index + 1).copied().unwrap_or(html.len());
        let card = &html[*start..end];
        let Some(close) = card.find("</h5>") else {
            continue;
        };
        let heading = &card[..close];
        let version = small
            .captures(heading)
            .map(|found| plain(&found[1], &tags))
            .filter(|value| !value.is_empty());
        let title = plain(&small.replace_all(heading, " "), &tags);
        if title.is_empty() {
            continue;
        }
        for found in timer.captures_iter(&card[close..]) {
            if let Ok(at) = found[2].parse::<i64>() {
                events.push(Event {
                    title: title.clone(),
                    version: version.clone(),
                    label: plain(&found[1], &tags),
                    at,
                });
            }
        }
    }
    events
}

/// Start time of the next or current stash tab sale.
pub fn stash_sale_start(events: &[Event]) -> Option<i64> {
    events
        .iter()
        .filter(|event| event.title.contains("Stash") && event.label.to_ascii_lowercase().contains("start"))
        .map(|event| event.at)
        .min()
}

async fn download() -> Result<Vec<Event>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("ExileDesk")
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;
    let html = client
        .get(PAGE)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| error.to_string())?
        .text()
        .await
        .map_err(|error| error.to_string())?;
    let events = parse(&html);
    if events.is_empty() {
        return Err("poe2db.tw page layout changed: no countdowns found".into());
    }
    Ok(events)
}

#[tauri::command]
pub async fn poe2db_events(
    app: tauri::AppHandle,
    state: tauri::State<'_, Poe2Db>,
) -> Result<Vec<Event>, String> {
    let cached = state.0.lock().map_err(|error| error.to_string())?.clone();
    if let Some((at, events)) = &cached {
        if at.elapsed() < REFRESH {
            return Ok(events.clone());
        }
    }
    let disk = app
        .path()
        .app_cache_dir()
        .ok()
        .map(|directory| directory.join("poe2db.json"));
    match download().await {
        Ok(events) => {
            if let Some(path) = &disk {
                if let Some(directory) = path.parent() {
                    let _ = std::fs::create_dir_all(directory);
                }
                let _ = std::fs::write(path, serde_json::to_vec(&events).unwrap_or_default());
            }
            *state.0.lock().map_err(|error| error.to_string())? =
                Some((Instant::now(), events.clone()));
            Ok(events)
        }
        Err(error) => {
            crate::debug::log("poe2db", &error);
            cached
                .map(|(_, events)| events)
                .or_else(|| {
                    serde_json::from_slice(&std::fs::read(disk?).ok()?).ok()
                })
                .ok_or(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_release_and_stash_sale_countdowns() {
        let html = r#"<div class="card mb-2 "> <h5 class="card-header">Return of the Ancients <small class="float-end">0.5</small></h5> <div style="x"><div class="row g-2"><div class='col text-center'><div data-displaytime='1780084800'></div><div><a target="_blank" href="Runes_of_Aldur_league">Running for</a></div><div class='text-info' data-countdown='1780084800' data-format='day'></div></div></div></div> </div>
<div class="card mb-2 "> <h5 class="card-header">Stash Tab <span data-i18n-tw="x">Sales</span></h5> <div class="card-body"><div class="text-center"><div data-displaytime="1797552001"></div><div><a href="shop">Starts in</a></div><span class='d-block text-center' data-countdown='1797552001' data-format='day'></span></div></div> </div>"#;
        let events = parse(html);
        assert_eq!(
            events,
            vec![
                Event {
                    title: "Return of the Ancients".into(),
                    version: Some("0.5".into()),
                    label: "Running for".into(),
                    at: 1_780_084_800
                },
                Event {
                    title: "Stash Tab Sales".into(),
                    version: None,
                    label: "Starts in".into(),
                    at: 1_797_552_001
                },
            ]
        );
        assert!(parse("<html>nothing</html>").is_empty());
    }
}
