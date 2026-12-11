use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Manager;

const BASE: &str = "https://santerra.github.io/exile-desk-economy/";
/// Default feed: the current challenge (mechanic) league, picked by the feed job.
const FEED: &str = "https://santerra.github.io/exile-desk-economy/economy.json";

#[derive(Clone, Deserialize, Serialize)]
pub struct LeagueEntry {
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default, skip_serializing)]
    file: String,
}

#[derive(Deserialize)]
struct LeagueList {
    default: String,
    leagues: Vec<LeagueEntry>,
}

#[derive(Serialize)]
pub struct LeagueView {
    leagues: Vec<LeagueEntry>,
    default: String,
    selected: Option<String>,
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())
}

async fn fetch_leagues(client: &reqwest::Client) -> Result<LeagueList, String> {
    client
        .get(format!("{BASE}leagues.json"))
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|error| error.to_string())?
        .json::<LeagueList>()
        .await
        .map_err(|error| error.to_string())
}

fn safe_file(name: &str) -> bool {
    name.starts_with("economy-")
        && name.ends_with(".json")
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'-' | b'.'))
}

fn selected_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_cache_dir().ok()?.join("economy-league.txt"))
}

fn read_selected(app: &tauri::AppHandle) -> Option<String> {
    let text = std::fs::read_to_string(selected_path(app)?).ok()?;
    let name = text.trim();
    (!name.is_empty() && name.len() <= 128 && !name.chars().any(char::is_control)).then(|| name.to_owned())
}

/// League list for the picker; empty when the feed has no list (picker then stays on automatic).
#[tauri::command]
pub async fn economy_leagues(app: tauri::AppHandle) -> Result<LeagueView, String> {
    let selected = read_selected(&app);
    let view = match fetch_leagues(&http_client()?).await {
        Ok(list) => LeagueView {
            leagues: list.leagues,
            default: list.default,
            selected,
        },
        Err(_) => LeagueView {
            leagues: Vec::new(),
            default: String::new(),
            selected,
        },
    };
    Ok(view)
}

/// `None` = automatic (the feed's current challenge league).
#[tauri::command]
pub fn set_economy_league(
    app: tauri::AppHandle,
    state: tauri::State<'_, Economy>,
    league: Option<String>,
) -> Result<(), String> {
    let path = selected_path(&app).ok_or("Cache directory unavailable")?;
    match league.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
        Some(name) => {
            if name.len() > 128 || name.chars().any(char::is_control) {
                return Err("Invalid league".into());
            }
            std::fs::create_dir_all(path.parent().ok_or("Cache directory unavailable")?)
                .and_then(|_| std::fs::write(&path, name))
                .map_err(|error| error.to_string())?;
        }
        None => {
            let _ = std::fs::remove_file(&path);
        }
    }
    *state.0.lock().map_err(|error| error.to_string())? = None;
    Ok(())
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Item {
    name: String,
    cat: String,
    price: f64,
    change: Option<f64>,
    base: Option<String>,
    icon: Option<String>,
    spark: Option<Vec<Option<f64>>>,
    vol: Option<f64>,
    #[serde(default)]
    corrupted: bool,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Snapshot {
    league: String,
    source: String,
    updated: String,
    items: Vec<Item>,
    rates: std::collections::BTreeMap<String, f64>,
}

impl Snapshot {
    pub fn rates(&self) -> std::collections::BTreeMap<String, f64> {
        self.rates.clone()
    }

    /// Base item names (no uniques/variants) with Exalted prices, and the Divine rate.
    pub fn prices(&self) -> (Vec<(String, f64)>, f64) {
        let items = self
            .items
            .iter()
            .filter(|item| item.price > 0.0 && item.base.is_none() && !item.corrupted)
            .map(|item| (item.name.clone(), item.price))
            .collect();
        (items, self.rates.get("divine").copied().unwrap_or(0.0))
    }

    fn validate(self, league: Option<&str>) -> Result<Self, String> {
        if league.is_some_and(|expected| self.league != expected) {
            return Err("Snapshot belongs to another league".into());
        }
        if self.league.trim().is_empty()
            || self.updated.trim().is_empty()
            || self.items.is_empty()
            || self
                .items
                .iter()
                .any(|row| !row.price.is_finite() || row.price <= 0.0)
        {
            return Err("Economy snapshot is incomplete or invalid".into());
        }
        Ok(self)
    }
}

#[derive(Default)]
pub struct Economy(Mutex<Option<(Instant, Snapshot)>>);

#[derive(Serialize)]
pub struct EconomyView {
    pub snapshot: Snapshot,
    warning: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct ItemQuote {
    name: String,
    base: String,
    rarity: String,
    league: String,
    source: String,
    updated: String,
    price: Option<f64>,
    filters: Vec<String>,
}

#[tauri::command]
pub fn quote_item(
    app: tauri::AppHandle,
    state: tauri::State<'_, Economy>,
    contents: String,
) -> Result<ItemQuote, String> {
    if contents.len() > 32 * 1024 {
        return Err("Item text is too large".into());
    }
    let active = state.0.lock().map_err(|error| error.to_string())?;
    if let Some((_, snapshot)) = active.as_ref() {
        return parse_quote(snapshot, &contents);
    }
    let path = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?
        .join("economy.json");
    let snapshot = read_snapshot(&path, None).ok_or("Load the current league's prices first")?;
    parse_quote(&snapshot, &contents)
}

#[tauri::command]
pub fn open_official_trade(league: String) -> Result<(), String> {
    if league.is_empty() || league.len() > 128 || league.chars().any(char::is_control) {
        return Err("Invalid league".into());
    }
    let mut url = reqwest::Url::parse("https://www.pathofexile.com/trade2/search/poe2/")
        .map_err(|error| error.to_string())?;
    url.path_segments_mut()
        .map_err(|_| "Invalid trade URL")?
        .pop_if_empty()
        .push(&league);
    let windows = std::env::var_os("SystemRoot").ok_or("Windows directory unavailable")?;
    std::process::Command::new(std::path::PathBuf::from(windows).join("explorer.exe"))
        .arg(url.as_str())
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn parse_quote(snapshot: &Snapshot, contents: &str) -> Result<ItemQuote, String> {
    let mut lines = contents
        .lines()
        .map(str::trim)
        .skip_while(|line| !line.starts_with("Rarity: "));
    let rarity = lines
        .next()
        .and_then(|line| line.strip_prefix("Rarity: "))
        .ok_or("Missing item rarity")?;
    let header: Vec<_> = lines
        .by_ref()
        .take_while(|line| !line.starts_with("--------"))
        .filter(|line| !line.is_empty())
        .take(3)
        .collect();
    let name = *header.first().ok_or("Missing item name")?;
    let base = if matches!(rarity, "Unique" | "Rare") {
        *header.get(1).ok_or("Missing item base")?
    } else {
        name
    };
    let corrupted = contents.lines().any(|line| line.trim() == "Corrupted");
    let mut prices = snapshot
        .items
        .iter()
        .filter(|row| row.name.eq_ignore_ascii_case(name))
        .filter(|row| match rarity {
            "Unique" => {
                row.cat.starts_with("u_")
                    && row.corrupted == corrupted
                    && row
                        .base
                        .as_deref()
                        .is_some_and(|value| value.eq_ignore_ascii_case(base))
            }
            "Currency" => row.cat == "currency" && row.base.is_none(),
            _ => false,
        });
    let price = prices
        .next()
        .map(|row| row.price)
        .filter(|_| prices.next().is_none());
    let filters = if rarity == "Rare" {
        lines
            .filter(|line| !line.is_empty() && !line.starts_with("--------"))
            .take(100)
            .map(str::to_owned)
            .collect()
    } else {
        Vec::new()
    };
    Ok(ItemQuote {
        name: name.into(),
        base: base.into(),
        rarity: rarity.into(),
        league: snapshot.league.clone(),
        source: snapshot.source.clone(),
        updated: snapshot.updated.clone(),
        price,
        filters,
    })
}

/// `league: None` follows the user's saved choice, or the feed's current challenge league (automatic).
#[tauri::command]
pub async fn load_economy(
    app: tauri::AppHandle,
    state: tauri::State<'_, Economy>,
    league: Option<String>,
    force: bool,
) -> Result<EconomyView, String> {
    let stored = if league.is_none() { read_selected(&app) } else { None };
    let result = load_inner(
        app.clone(),
        state.clone(),
        league.or_else(|| stored.clone()),
        force,
    )
    .await;
    if result.is_err() && stored.is_some() {
        // The saved league is gone (ended): fall back to automatic.
        if let Some(path) = selected_path(&app) {
            let _ = std::fs::remove_file(path);
        }
        *state.0.lock().map_err(|error| error.to_string())? = None;
        return load_inner(app, state, None, true).await;
    }
    result
}

async fn load_inner(
    app: tauri::AppHandle,
    state: tauri::State<'_, Economy>,
    league: Option<String>,
    force: bool,
) -> Result<EconomyView, String> {
    let cached = state.0.lock().map_err(|error| error.to_string())?.clone();
    let cached = cached.filter(|(_, snapshot)| {
        league
            .as_ref()
            .is_none_or(|value| &snapshot.league == value)
    });
    if let Some((at, snapshot)) = &cached {
        if !force && at.elapsed() < Duration::from_secs(600) {
            return Ok(EconomyView {
                snapshot: snapshot.clone(),
                warning: None,
            });
        }
    }

    let disk_path = app
        .path()
        .app_cache_dir()
        .ok()
        .map(|directory| directory.join("economy.json"));
    let known = cached
        .as_ref()
        .map(|(_, snapshot)| snapshot.clone())
        .or_else(|| read_snapshot(disk_path.as_deref()?, league.as_deref()));
    let etag = known
        .as_ref()
        .and_then(|_| std::fs::read_to_string(etag_path(disk_path.as_deref()?)).ok());
    match download(league.as_deref(), etag.as_deref()).await {
        Ok((fresh, new_etag)) => {
            let Some(snapshot) = fresh.or(known) else {
                return Err("Economy snapshot is missing".into());
            };
            let mut active = state.0.lock().map_err(|error| error.to_string())?;
            if let Some(path) = &disk_path {
                if let Err(error) = save_snapshot(path, &snapshot) {
                    crate::debug::log("economy", format!("Economy cache: {error}"));
                }
                match new_etag {
                    Some(value) => {
                        let _ = std::fs::write(etag_path(path), value);
                    }
                    None => {
                        let _ = std::fs::remove_file(etag_path(path));
                    }
                }
            }
            *active = Some((Instant::now(), snapshot.clone()));
            Ok(EconomyView {
                snapshot,
                warning: None,
            })
        }
        Err(error) => {
            crate::debug::log("economy", format!("Price download failed: {error}"));
            known
                .map(|snapshot| EconomyView {
                    snapshot,
                    warning: Some(error.clone()),
                })
                .ok_or(error)
        }
    }
}

fn etag_path(snapshot: &std::path::Path) -> std::path::PathBuf {
    snapshot.with_file_name("economy.etag")
}

fn read_snapshot(path: &std::path::Path, league: Option<&str>) -> Option<Snapshot> {
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice::<Snapshot>(&bytes)
        .ok()?
        .validate(league)
        .ok()
}

fn save_snapshot(path: &std::path::Path, snapshot: &Snapshot) -> std::io::Result<()> {
    let directory = path
        .parent()
        .ok_or_else(|| std::io::Error::other("Missing cache directory"))?;
    std::fs::create_dir_all(directory)?;
    let temp = directory.join("economy.tmp");
    std::fs::write(&temp, serde_json::to_vec(snapshot)?)?;
    std::fs::rename(temp, path)
}

/// Returns `(None, etag)` when the server answers 304 Not Modified.
/// League of the shared economy snapshot (used by live tests).
#[cfg(test)]
pub async fn live_league() -> Result<String, String> {
    Ok(download(None, None).await?.0.ok_or("no snapshot")?.league)
}

async fn download(
    league: Option<&str>,
    etag: Option<&str>,
) -> Result<(Option<Snapshot>, Option<String>), String> {
    let client = http_client()?;
    let url = match league {
        None => FEED.to_string(),
        Some(name) => match fetch_leagues(&client).await {
            Ok(list) => list
                .leagues
                .iter()
                .find(|entry| entry.id == name && safe_file(&entry.file))
                .map(|entry| format!("{BASE}{}", entry.file))
                .ok_or("League is not available")?,
            // Feed without a league list yet: only the default file exists.
            Err(_) => FEED.to_string(),
        },
    };
    let mut request = client.get(url);
    if let Some(etag) = etag.map(str::trim).filter(|value| !value.is_empty()) {
        request = request.header(reqwest::header::IF_NONE_MATCH, etag);
    }
    let response = request.send().await.map_err(|error| error.to_string())?;
    let new_etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
        .or_else(|| etag.map(str::to_owned));
    if response.status() == reqwest::StatusCode::NOT_MODIFIED {
        return Ok((None, new_etag));
    }
    let snapshot = response
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json::<Snapshot>()
        .await
        .map_err(|error| error.to_string())?
        .validate(league)?;
    Ok((Some(snapshot), new_etag))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "needs live access to the shared Pages snapshot"]
    fn downloads_live_snapshot() {
        let snapshot = tauri::async_runtime::block_on(download(None, None))
            .expect("live snapshot")
            .0
            .expect("snapshot body");
        assert!(snapshot.items.iter().any(|item| item.cat == "currency"));
        println!("{}: {} prices", snapshot.league, snapshot.items.len());
    }

    #[test]
    fn rejects_empty_prices_and_wrong_league() {
        let value = r#"{"league":"Current","source":"poe.ninja","updated":"2026-12-05T00:00:00Z","items":[{"name":"Divine Orb","cat":"currency","price":400}],"rates":{"divine":400}}"#;
        let snapshot: Snapshot = serde_json::from_str(value).expect("fixture");
        assert!(snapshot.clone().validate(Some("Current")).is_ok());
        assert!(snapshot.clone().validate(Some("Previous")).is_err());
        let mut empty = snapshot;
        empty.items.clear();
        assert!(empty.validate(Some("Current")).is_err());
    }

    #[test]
    fn quotes_only_exact_currency_and_unique_matches() {
        let snapshot: Snapshot = serde_json::from_str(
            r#"{
            "league":"Current","source":"poe.ninja","updated":"now","rates":{},
            "items":[
                {"name":"Divine Orb","cat":"currency","price":400},
                {"name":"Same Name","base":"Iron Ring","cat":"u_accessory","price":65}
            ]
        }"#,
        )
        .expect("fixture");
        let currency = parse_quote(
            &snapshot,
            "Item Class: Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 1/10",
        )
        .unwrap();
        assert_eq!(currency.price, Some(400.0));
        let unique = parse_quote(
            &snapshot,
            "Rarity: Unique\nSame Name\nIron Ring\n--------\nCorrupted",
        )
        .unwrap();
        assert_eq!(unique.price, None);
        let rare = parse_quote(
            &snapshot,
            "Rarity: Rare\nSame Name\nIron Ring\n--------\n+45 to maximum Life",
        )
        .unwrap();
        assert_eq!(rare.price, None);
        assert_eq!(rare.filters, ["+45 to maximum Life"]);
    }
}
