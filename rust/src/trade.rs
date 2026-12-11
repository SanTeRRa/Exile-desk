//! Live listings for Rare items from the official PoE2 trade site: lowest price and median.
//! Calls are user-triggered, paced to one per 1.5 s, and stop on HTTP 429.
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::Manager;

pub const SITE: &str = "https://www.pathofexile.com";
const PACE: Duration = Duration::from_millis(1500);
const STATS_AGE: Duration = Duration::from_secs(24 * 3600);
const SAMPLE: usize = 10;

#[derive(Default)]
pub struct Trade {
    pace: tauri::async_runtime::Mutex<Option<Instant>>,
    stats: Mutex<Option<(Instant, Arc<StatTable>)>>,
}

#[derive(Default)]
pub struct StatTable(HashMap<String, Vec<(String, String)>>);

#[derive(Deserialize)]
pub struct Filter {
    text: String,
    min: Option<f64>,
    max: Option<f64>,
    enabled: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Listings {
    total: u64,
    sampled: usize,
    lowest: Option<f64>,
    median: Option<f64>,
    prices: Vec<String>,
    unmatched: Vec<String>,
    url: String,
}

/// `+45 to maximum Life (rune)` -> (`# to maximum Life`, [45.0], Some("rune")).
pub fn normalize(line: &str) -> (String, Vec<f64>, Option<String>) {
    // Ctrl+Alt+C (gelişmiş kopya) değerin yanına roll aralığını yazar: "+80(70-89) to maximum Life".
    let mut text = Regex::new(r"\(-?\d+(?:\.\d+)?[-–—]-?\d+(?:\.\d+)?\)")
        .map(|range| range.replace_all(line.trim(), "").into_owned())
        .unwrap_or_else(|_| line.trim().to_owned())
        .replace(" — Unscalable Value", "");
    let mut hint = None;
    if let Some(open) = text.rfind(" (") {
        if text.ends_with(')') {
            let tag = text[open + 2..text.len() - 1].to_ascii_lowercase();
            if matches!(tag.as_str(), "rune" | "implicit" | "enchant" | "fractured" | "crafted" | "desecrated") {
                hint = Some(tag);
                text.truncate(open);
            }
        }
    }
    let Ok(number) = Regex::new(r"\+?\d+(?:\.\d+)?") else {
        return (text, Vec::new(), hint);
    };
    let values = number
        .find_iter(&text)
        .filter_map(|found| found.as_str().trim_start_matches('+').parse::<f64>().ok())
        .collect();
    // trade2 writes most stats as `# to ...`; drop the sign on both sides so `+45` and `+#` meet.
    (number.replace_all(&text, "#").replace("+#", "#"), values, hint)
}

impl StatTable {
    pub fn from_response(value: &Value) -> Self {
        let mut table: HashMap<String, Vec<(String, String)>> = HashMap::new();
        for group in value["result"].as_array().into_iter().flatten() {
            for entry in group["entries"].as_array().into_iter().flatten() {
                let (Some(id), Some(text)) = (entry["id"].as_str(), entry["text"].as_str()) else {
                    continue;
                };
                let kind = entry["type"].as_str().unwrap_or("explicit").to_ascii_lowercase();
                table
                    .entry(normalize(text).0)
                    .or_default()
                    .push((kind, id.to_owned()));
            }
        }
        Self(table)
    }

    pub fn find(&self, normalized: &str, hint: Option<&str>) -> Option<&str> {
        let options = self.0.get(normalized)?;
        let wanted = hint.unwrap_or("explicit");
        options
            .iter()
            .find(|(kind, _)| kind == wanted)
            .or_else(|| options.first())
            .map(|(_, id)| id.as_str())
    }
}

pub fn build_query(base: &str, stats: &[(String, Option<f64>, Option<f64>)]) -> Value {
    let filters: Vec<Value> = stats
        .iter()
        .map(|(id, min, max)| {
            let mut value = serde_json::Map::new();
            if let Some(min) = min {
                value.insert("min".into(), json!(min));
            }
            if let Some(max) = max {
                value.insert("max".into(), json!(max));
            }
            json!({"id": id, "value": value, "disabled": false})
        })
        .collect();
    json!({
        "query": {
            "status": {"option": "online"},
            "type": base,
            "stats": [{"type": "and", "filters": filters}],
        },
        "sort": {"price": "asc"},
    })
}

fn exalted(amount: f64, currency: &str, rates: &BTreeMap<String, f64>) -> Option<f64> {
    if currency == "exalted" {
        return Some(amount);
    }
    rates.get(currency).filter(|rate| **rate > 0.0).map(|rate| amount * rate)
}

pub fn median(sorted: &[f64]) -> Option<f64> {
    let middle = sorted.len() / 2;
    match sorted.len() {
        0 => None,
        length if length % 2 == 1 => Some(sorted[middle]),
        _ => Some((sorted[middle - 1] + sorted[middle]) / 2.0),
    }
}

pub async fn pace(state: &Trade) {
    let wait = {
        let mut last = state.pace.lock().await;
        let wait = last.map_or(Duration::ZERO, |at| PACE.saturating_sub(at.elapsed()));
        *last = Some(Instant::now() + wait);
        wait
    };
    if !wait.is_zero() {
        let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(wait)).await;
    }
}

pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("ExileDesk price check")
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())
}

/// Arama kimliği: bazı aramalarda (ör. sıkıştırılmış sorgu) kısa alfanümerik değil, URL-güvenli
/// base64 ("H4sIAAAA…-_") gelir. Yalnızca URL'de güvenle taşınabilecek karakterlere izin verilir.
pub fn valid_search_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 1024 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Resmî Trade sitesinde aramayı açan adres. Kısa arama kimliği yerine sorgunun kendisi `?q=` ile
/// taşınır: yeni (sıkıştırılmış) kimlikleri site "search is no longer valid" diye reddedebiliyor.
pub fn site_search_url(league: &str, query: &Value) -> String {
    let Ok(mut url) = reqwest::Url::parse(&format!("{SITE}/trade2/search/poe2")) else {
        return String::new();
    };
    if let Ok(mut path) = url.path_segments_mut() {
        path.push(league);
    }
    url.query_pairs_mut().append_pair("q", &query.to_string());
    url.to_string()
}

pub async fn json_of(response: reqwest::Response) -> Result<Value, String> {
    if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
        let seconds = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("60")
            .to_owned();
        return Err(format!("Trade site rate limit: wait {seconds} s and try again"));
    }
    response
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

pub async fn stat_table(state: &Trade, client: &reqwest::Client) -> Result<Arc<StatTable>, String> {
    if let Some((at, table)) = state.stats.lock().map_err(|error| error.to_string())?.as_ref() {
        if at.elapsed() < STATS_AGE {
            return Ok(table.clone());
        }
    }
    pace(state).await;
    let value = json_of(
        client
            .get(format!("{SITE}/api/trade2/data/stats"))
            .send()
            .await
            .map_err(|error| error.to_string())?,
    )
    .await?;
    let table = Arc::new(StatTable::from_response(&value));
    if table.0.is_empty() {
        return Err("Trade stat list was empty".into());
    }
    *state.stats.lock().map_err(|error| error.to_string())? = Some((Instant::now(), table.clone()));
    Ok(table)
}

#[tauri::command]
pub async fn trade_listings(
    app: tauri::AppHandle,
    league: String,
    base: String,
    filters: Vec<Filter>,
    rates: BTreeMap<String, f64>,
) -> Result<Listings, String> {
    if league.trim().is_empty() || base.trim().is_empty() || filters.len() > 40 {
        return Err("Missing league or item base".into());
    }
    let state = app.state::<Trade>();
    let client = client()?;
    let table = stat_table(&state, &client).await?;
    let mut stats = Vec::new();
    let mut unmatched = Vec::new();
    for filter in filters.iter().filter(|filter| filter.enabled) {
        let (normalized, _, hint) = normalize(&filter.text);
        match table.find(&normalized, hint.as_deref()) {
            Some(id) => {
                stats.push((id.to_owned(), filter.min, filter.max));
            }
            None => unmatched.push(filter.text.clone()),
        }
    }
    let mut search_url = reqwest::Url::parse(&format!("{SITE}/api/trade2/search/poe2"))
        .map_err(|error| error.to_string())?;
    search_url
        .path_segments_mut()
        .map_err(|_| "Invalid trade URL")?
        .push(&league);
    let query = build_query(&base, &stats);
    pace(&state).await;
    let search = json_of(
        client
            .post(search_url)
            .json(&query)
            .send()
            .await
            .map_err(|error| error.to_string())?,
    )
    .await?;
    let id = search["id"].as_str().ok_or("Trade search returned no id")?.to_owned();
    if !valid_search_id(&id) {
        return Err("Trade search returned an unexpected id".into());
    }
    let total = search["total"].as_u64().unwrap_or(0);
    let hashes: Vec<&str> = search["result"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|hash| hash.chars().all(|c| c.is_ascii_alphanumeric()))
        .take(SAMPLE)
        .collect();
    let mut prices = Vec::new();
    let mut labels = Vec::new();
    if !hashes.is_empty() {
        pace(&state).await;
        let fetched = json_of(
            client
                .get(format!(
                    "{SITE}/api/trade2/fetch/{}?query={id}&realm=poe2",
                    hashes.join(",")
                ))
                .send()
                .await
                .map_err(|error| error.to_string())?,
        )
        .await?;
        for row in fetched["result"].as_array().into_iter().flatten() {
            let price = &row["listing"]["price"];
            if let (Some(amount), Some(currency)) = (price["amount"].as_f64(), price["currency"].as_str()) {
                labels.push(format!("{amount} {currency}"));
                if let Some(value) = exalted(amount, currency, &rates) {
                    prices.push(value);
                }
            }
        }
    }
    prices.sort_by(f64::total_cmp);
    let web = site_search_url(&league, &query);
    Ok(Listings {
        total,
        sampled: labels.len(),
        lowest: prices.first().copied(),
        median: median(&prices),
        prices: labels,
        unmatched,
        url: web,
    })
}

#[tauri::command]
pub fn open_trade_search(url: String) -> Result<(), String> {
    if !url.starts_with("https://www.pathofexile.com/trade2/search/poe2/") {
        return Err("Unexpected trade address".into());
    }
    let windows = std::env::var_os("SystemRoot").ok_or("Windows directory unavailable")?;
    std::process::Command::new(std::path::PathBuf::from(windows).join("System32").join("rundll32.exe"))
        .args(["url.dll,FileProtocolHandler", url.as_str()])
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_compressed_search_ids() {
        assert!(valid_search_id("H4sIAAAAAAAAA1VOWwqAIBC8Ssx3J-ivrhERZhsIlrKuREh3T4PA5mueMAlBlMSALsF5Me5Ah0A6slos4W4hl6fs9SzGWuKrGdyJ9p3l1Zi-gjrWbG_GCnEJpnuqZMJugp4rXVHtmKMXWn8vhGM-UPAASD72y6UAAAA"));
        assert!(valid_search_id("kzr0aP2f5"));
        assert!(!valid_search_id("") && !valid_search_id("a/b") && !valid_search_id("a?b=1") && !valid_search_id("a b"));
    }

    #[test]
    fn normalizes_stat_lines_and_tags() {
        assert_eq!(normalize("+45 to maximum Life"), ("# to maximum Life".into(), vec![45.0], None));
        assert_eq!(
            normalize("+10% to Fire Resistance (rune)"),
            ("#% to Fire Resistance".into(), vec![10.0], Some("rune".into()))
        );
        assert_eq!(normalize("Adds 5 to 10 Fire Damage").1, vec![5.0, 10.0]);
        // Ctrl+Alt+C roll aralıkları değer sayılmaz.
        assert_eq!(normalize("+80(70-89) to maximum Life"), ("# to maximum Life".into(), vec![80.0], None));
        assert_eq!(normalize("Adds 5(4-6) to 10(9-12) Fire Damage").1, vec![5.0, 10.0]);
    }

    #[test]
    fn matches_stat_ids_by_type() {
        let table = StatTable::from_response(&json!({"result": [
            {"id": "explicit", "entries": [{"id": "explicit.stat_1", "text": "+# to maximum Life", "type": "explicit"}]},
            {"id": "rune", "entries": [{"id": "rune.stat_2", "text": "+#% to Fire Resistance", "type": "rune"},
                                       {"id": "explicit.stat_3", "text": "+#% to Fire Resistance", "type": "explicit"}]},
        ]}));
        assert_eq!(table.find("# to maximum Life", None), Some("explicit.stat_1"));
        assert_eq!(table.find("#% to Fire Resistance", Some("rune")), Some("rune.stat_2"));
        assert_eq!(table.find("#% to Fire Resistance", None), Some("explicit.stat_3"));
        assert_eq!(table.find("unknown", None), None);
    }

    #[test]
    fn builds_query_and_summarizes_prices() {
        let query = build_query("Iron Ring", &[("explicit.stat_1".into(), Some(40.0), None)]);
        assert_eq!(query["query"]["type"], "Iron Ring");
        assert_eq!(query["query"]["stats"][0]["filters"][0]["value"], json!({"min": 40.0}));
        assert_eq!(query["sort"]["price"], "asc");
        let rates = BTreeMap::from([("divine".to_owned(), 400.0)]);
        assert_eq!(exalted(2.0, "divine", &rates), Some(800.0));
        assert_eq!(exalted(3.0, "exalted", &rates), Some(3.0));
        assert_eq!(exalted(3.0, "mirror", &rates), None);
        assert_eq!(median(&[1.0, 2.0, 9.0]), Some(2.0));
        assert_eq!(median(&[1.0, 3.0]), Some(2.0));
        assert_eq!(median(&[]), None);
    }

    #[test]
    #[ignore = "calls the official trade2 API"]
    fn live_trade2_search_and_fetch() {
        tauri::async_runtime::block_on(async {
            let league = crate::economy::live_league().await.expect("league");
            let client = client().unwrap();
            let stats = json_of(client.get(format!("{SITE}/api/trade2/data/stats")).send().await.unwrap()).await.unwrap();
            let table = StatTable::from_response(&stats);
            let (life, _, hint) = normalize("+80 to maximum Life");
            let id = table.find(&life, hint.as_deref()).expect("life stat").to_owned();
            tokio_sleep().await;
            let mut url = reqwest::Url::parse(&format!("{SITE}/api/trade2/search/poe2")).unwrap();
            url.path_segments_mut().unwrap().push(&league);
            let search = json_of(client.post(url).json(&build_query("Sapphire Ring", &[(id, Some(40.0), None)])).send().await.unwrap()).await.unwrap();
            let query = search["id"].as_str().expect("search id");
            let hashes: Vec<&str> = search["result"].as_array().unwrap().iter().filter_map(Value::as_str).take(3).collect();
            println!("league {league}: {} results", search["total"]);
            if !hashes.is_empty() {
                tokio_sleep().await;
                let fetched = json_of(client.get(format!("{SITE}/api/trade2/fetch/{}?query={query}&realm=poe2", hashes.join(","))).send().await.unwrap()).await.unwrap();
                let first = &fetched["result"][0]["listing"]["price"];
                println!("first price: {} {}", first["amount"], first["currency"]);
                assert!(first["amount"].as_f64().is_some());
            }
        });
    }

    async fn tokio_sleep() {
        tauri::async_runtime::spawn_blocking(|| std::thread::sleep(PACE)).await.unwrap();
    }
}
