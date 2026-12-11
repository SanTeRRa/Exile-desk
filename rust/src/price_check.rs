//! Exiled Exchange style price check: parses the copied item, resolves each mod line to a
//! trade2 stat, and runs a fully configurable official trade search.
use crate::trade::{self, StatTable, Trade};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use tauri::Manager;

const FETCH_PAGE: usize = 10;
const FETCH_MAX: usize = 20;

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct StatLine {
    pub text: String,
    pub tag: String,
    pub values: Vec<f64>,
    pub id: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct ParsedItem {
    pub class: String,
    pub category: Option<String>,
    pub rarity: String,
    pub name: String,
    pub base: String,
    pub ilvl: Option<u32>,
    pub quality: Option<u32>,
    pub sockets: Option<u32>,
    pub req_level: Option<u32>,
    pub map_tier: Option<u32>,
    pub gem_level: Option<u32>,
    pub corrupted: bool,
    pub identified: bool,
    pub stats: Vec<StatLine>,
}

fn category(class: &str) -> Option<&'static str> {
    Some(match class {
        "Rings" => "accessory.ring",
        "Amulets" => "accessory.amulet",
        "Belts" => "accessory.belt",
        "Body Armours" => "armour.chest",
        "Helmets" => "armour.helmet",
        "Gloves" => "armour.gloves",
        "Boots" => "armour.boots",
        "Shields" => "armour.shield",
        "Bucklers" => "armour.buckler",
        "Foci" => "armour.focus",
        "Quivers" => "armour.quiver",
        "Bows" => "weapon.bow",
        "Crossbows" => "weapon.crossbow",
        "Quarterstaves" => "weapon.warstaff",
        "Spears" => "weapon.spear",
        "Flails" => "weapon.flail",
        "Claws" => "weapon.claw",
        "Daggers" => "weapon.dagger",
        "One Hand Swords" => "weapon.onesword",
        "Two Hand Swords" => "weapon.twosword",
        "One Hand Axes" => "weapon.oneaxe",
        "Two Hand Axes" => "weapon.twoaxe",
        "One Hand Maces" => "weapon.onemace",
        "Two Hand Maces" => "weapon.twomace",
        "Wands" => "weapon.wand",
        "Staves" => "weapon.staff",
        "Sceptres" => "weapon.sceptre",
        "Talismans" => "weapon.talisman",
        "Jewels" => "jewel",
        "Life Flasks" => "flask.life",
        "Mana Flasks" => "flask.mana",
        "Charms" => "flask.charm",
        "Waystones" => "map.waystone",
        "Tablet" | "Tablets" | "Precursor Tablets" => "map.tablet",
        "Relics" => "sanctum.relic",
        "Skill Gems" => "gem.activegem",
        "Support Gems" => "gem.supportgem",
        "Omen" | "Omens" => "currency.omen",
        _ => return None,
    })
}

fn number(text: &str) -> Option<u32> {
    let digits: String = text
        .trim_start_matches('+')
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse().ok()
}

/// Base type of a magic item: the longest known base name inside its full name.
fn magic_base(class: &str, name: &str) -> Option<String> {
    static BASES: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    let bases = BASES.get_or_init(|| {
        serde_json::from_str(include_str!("craft-data/item-bases.json")).unwrap_or_default()
    });
    bases[class]
        .as_array()?
        .iter()
        .filter_map(|base| base.as_str())
        .filter(|base| name.contains(base))
        .max_by_key(|base| base.len())
        .map(str::to_owned)
}

/// Parses PoE2 Ctrl+C (or Ctrl+Alt+C) item text.
pub fn parse_item(text: &str) -> Result<ParsedItem, String> {
    let mut item = ParsedItem { identified: true, ..ParsedItem::default() };
    let text = text.replace('\r', "");
    let sections: Vec<Vec<&str>> = text
        .split("--------")
        .map(|section| {
            section
                .lines()
                .map(str::trim)
                .filter(|line| !line.is_empty())
                .collect::<Vec<_>>()
        })
        .filter(|section| !section.is_empty())
        .collect();
    let head = sections.first().ok_or("Empty item text")?;
    let mut names = Vec::new();
    for line in head {
        if let Some(value) = line.strip_prefix("Item Class: ") {
            item.class = value.to_owned();
        } else if let Some(value) = line.strip_prefix("Rarity: ") {
            item.rarity = value.to_owned();
        } else {
            names.push(*line);
        }
    }
    if item.rarity.is_empty() {
        return Err("Not an item: copy it in game with Ctrl+C".into());
    }
    item.category = category(&item.class).map(str::to_owned);
    item.name = names.first().copied().unwrap_or_default().to_owned();
    item.base = match (item.rarity.as_str(), names.as_slice()) {
        ("Rare" | "Unique", [_, base, ..]) => (*base).to_owned(),
        ("Magic", [name, ..]) => magic_base(&item.class, name).unwrap_or_else(|| (*name).to_owned()),
        (_, [name, ..]) => (*name).to_owned(),
        _ => String::new(),
    };
    for section in sections.iter().skip(1) {
        let mut stats = Vec::new();
        let mut is_stats = true;
        for line in section {
            if let Some(value) = line.strip_prefix("Item Level: ") {
                item.ilvl = number(value);
                is_stats = false;
            } else if let Some(value) = line.strip_prefix("Quality: ") {
                item.quality = number(value);
                is_stats = false;
            } else if let Some(value) = line.strip_prefix("Sockets: ") {
                item.sockets = Some(value.split_whitespace().count() as u32);
                is_stats = false;
            } else if line.starts_with("Requires") {
                // "Requires: Level 45, 80 Dex" — yalnızca seviye gereksinimini al.
                if let Some(at) = line.find("Level ") {
                    item.req_level = number(&line[at + 6..]);
                }
                is_stats = false;
            } else if let Some(value) = line.strip_prefix("Waystone Tier: ") {
                item.map_tier = number(value);
                is_stats = false;
            } else if item.class.contains("Gem") && line.starts_with("Level: ") {
                item.gem_level = number(&line[7..]);
                is_stats = false;
            } else if *line == "Corrupted" {
                item.corrupted = true;
                is_stats = false;
            } else if *line == "Unidentified" {
                item.identified = false;
                is_stats = false;
            } else if line.starts_with('{') || line.starts_with("Note:") {
                continue;
            } else if line.contains(": ") || line.starts_with("Requires") || line.ends_with(':') {
                is_stats = false;
            } else {
                let (_, values, tag) = trade::normalize(line);
                stats.push(StatLine {
                    text: (*line).to_owned(),
                    tag: tag.unwrap_or_else(|| "explicit".into()),
                    values,
                    id: None,
                });
            }
        }
        if is_stats {
            item.stats.extend(stats);
        }
    }
    Ok(item)
}

fn resolve(item: &mut ParsedItem, table: &StatTable) {
    for stat in &mut item.stats {
        let (normalized, _, hint) = trade::normalize(&stat.text);
        stat.id = table.find(&normalized, hint.as_deref()).map(str::to_owned);
    }
    // Unique flavour text and other prose never resolve; keep only real stats.
    item.stats.retain(|stat| stat.id.is_some() || stat.values.iter().any(|v| *v != 0.0));
}

#[tauri::command]
pub async fn price_item(app: tauri::AppHandle, text: String) -> Result<ParsedItem, String> {
    if text.len() > 32 * 1024 {
        return Err("Item text is too large".into());
    }
    let mut item = parse_item(&text)?;
    let state = app.state::<Trade>();
    match trade::stat_table(&state, &trade::client()?).await {
        Ok(table) => resolve(&mut item, &table),
        Err(error) => crate::debug::log("price-check", error),
    }
    Ok(item)
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StatFilter {
    pub id: String,
    pub min: Option<f64>,
    pub max: Option<f64>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Search {
    pub league: String,
    pub status: String,
    pub name: Option<String>,
    pub base: Option<String>,
    pub category: Option<String>,
    pub rarity: Option<String>,
    pub ilvl_min: Option<f64>,
    pub ilvl_max: Option<f64>,
    pub quality_min: Option<f64>,
    pub sockets_min: Option<f64>,
    pub req_level_min: Option<f64>,
    pub req_level_max: Option<f64>,
    pub map_tier_min: Option<f64>,
    pub gem_level_min: Option<f64>,
    pub corrupted: Option<bool>,
    pub identified: Option<bool>,
    pub collapse: bool,
    pub listed: Option<String>,
    pub stats: Vec<StatFilter>,
    pub stat_mode: String,
    pub count_min: Option<f64>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Row {
    amount: f64,
    currency: String,
    exalted: Option<f64>,
    ilvl: Option<u64>,
    indexed: String,
    account: String,
    corrupted: bool,
    url: String,
    item: Value,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Found {
    total: u64,
    rows: Vec<Row>,
    lowest: Option<f64>,
    median: Option<f64>,
    divine: f64,
    url: String,
}

fn range(min: Option<f64>, max: Option<f64>) -> Option<Value> {
    let mut value = Map::new();
    if let Some(min) = min {
        value.insert("min".into(), json!(min));
    }
    if let Some(max) = max {
        value.insert("max".into(), json!(max));
    }
    (!value.is_empty()).then_some(Value::Object(value))
}

pub fn build_search(search: &Search) -> Value {
    let mut query = Map::new();
    let status = match search.status.as_str() {
        "securable" | "available" | "onlineleague" | "any" => search.status.as_str(),
        _ => "online",
    };
    query.insert("status".into(), json!({ "option": status }));
    if let Some(name) = search.name.as_ref().filter(|v| !v.is_empty()) {
        query.insert("name".into(), json!(name));
    }
    if let Some(base) = search.base.as_ref().filter(|v| !v.is_empty()) {
        query.insert("type".into(), json!(base));
    }
    let mut type_filters = Map::new();
    if let Some(category) = search.category.as_ref().filter(|v| !v.is_empty()) {
        type_filters.insert("category".into(), json!({ "option": category }));
    }
    if let Some(rarity) = search.rarity.as_ref().filter(|v| !v.is_empty()) {
        type_filters.insert("rarity".into(), json!({ "option": rarity }));
    }
    if let Some(value) = range(search.ilvl_min, search.ilvl_max) {
        type_filters.insert("ilvl".into(), value);
    }
    if let Some(value) = range(search.quality_min, None) {
        type_filters.insert("quality".into(), value);
    }
    let mut filters = Map::new();
    if !type_filters.is_empty() {
        filters.insert("type_filters".into(), json!({ "filters": type_filters }));
    }
    if let Some(value) = range(search.sockets_min, None) {
        filters.insert("equipment_filters".into(), json!({ "filters": { "rune_sockets": value } }));
    }
    if let Some(value) = range(search.map_tier_min, None) {
        filters.insert("map_filters".into(), json!({ "filters": { "map_tier": value } }));
    }
    if let Some(value) = range(search.req_level_min, search.req_level_max) {
        filters.insert("req_filters".into(), json!({ "filters": { "lvl": value } }));
    }
    let mut misc = Map::new();
    if let Some(value) = range(search.gem_level_min, None) {
        misc.insert("gem_level".into(), value);
    }
    if let Some(corrupted) = search.corrupted {
        misc.insert("corrupted".into(), json!({ "option": corrupted.to_string() }));
    }
    if let Some(identified) = search.identified {
        misc.insert("identified".into(), json!({ "option": identified.to_string() }));
    }
    if !misc.is_empty() {
        filters.insert("misc_filters".into(), json!({ "filters": misc }));
    }
    let mut trade_filters = Map::new();
    if search.collapse {
        trade_filters.insert("collapse".into(), json!({ "option": "true" }));
    }
    if let Some(listed) = search.listed.as_ref().filter(|v| !v.is_empty()) {
        trade_filters.insert("indexed".into(), json!({ "option": listed }));
    }
    if !trade_filters.is_empty() {
        filters.insert("trade_filters".into(), json!({ "filters": trade_filters }));
    }
    if !filters.is_empty() {
        query.insert("filters".into(), Value::Object(filters));
    }
    let stats: Vec<Value> = search
        .stats
        .iter()
        .filter(|stat| !stat.id.is_empty())
        .map(|stat| {
            let mut row = json!({ "id": stat.id, "disabled": false });
            if let Some(value) = range(stat.min, stat.max) {
                row["value"] = value;
            }
            row
        })
        .collect();
    let mut group = json!({ "type": "and", "filters": stats });
    if search.stat_mode == "count" {
        group["type"] = json!("count");
        group["value"] = json!({ "min": search.count_min.unwrap_or(1.0) });
    }
    query.insert("stats".into(), json!([group]));
    json!({ "query": query, "sort": { "price": "asc" } })
}

/// Aynı aramayı yalnızca bu satıcının ilanlarıyla resmî Trade sitesinde açar (`?q=` sorgusu).
fn seller_url(search: &Search, account: &str) -> String {
    let mut query = build_search(search);
    if let Some(root) = query["query"].as_object_mut() {
        let filters = root.entry("filters").or_insert_with(|| json!({}));
        let trade = &mut filters["trade_filters"];
        if !trade.is_object() {
            *trade = json!({ "filters": {} });
        }
        trade["filters"]["account"] = json!({ "input": account });
        trade["filters"].as_object_mut().map(|map| map.remove("collapse"));
    }
    trade::site_search_url(&search.league, &query)
}

/// Eşya kartı için gereken alanlar (extended gibi büyük alanlar atılır).
fn card_of(item: &Value) -> Value {
    const KEYS: [&str; 17] = [
        "icon", "name", "typeLine", "baseType", "rarity", "ilvl", "corrupted", "properties", "requirements", "enchantMods",
        "implicitMods", "runeMods", "fracturedMods", "desecratedMods", "explicitMods", "craftedMods", "note",
    ];
    let mut card = Map::new();
    for key in KEYS {
        if !item[key].is_null() {
            card.insert(key.into(), item[key].clone());
        }
    }
    Value::Object(card)
}

fn exalted(amount: f64, currency: &str, rates: &BTreeMap<String, f64>) -> Option<f64> {
    if currency == "exalted" {
        return Some(amount);
    }
    rates.get(currency).filter(|rate| **rate > 0.0).map(|rate| amount * rate)
}

#[tauri::command]
pub async fn trade_search(app: tauri::AppHandle, search: Search) -> Result<Found, String> {
    if search.league.trim().is_empty() || search.stats.len() > 60 {
        return Err("Lig seçilmedi ya da çok fazla mod seçildi".into());
    }
    let rates = match crate::economy::load_economy(
        app.clone(),
        app.state::<crate::economy::Economy>(),
        None,
        false,
    )
    .await
    {
        Ok(view) => view.snapshot.rates(),
        Err(_) => BTreeMap::new(),
    };
    let state = app.state::<Trade>();
    let client = trade::client()?;
    let mut url = reqwest::Url::parse(&format!("{}/api/trade2/search/poe2", trade::SITE))
        .map_err(|error| error.to_string())?;
    url.path_segments_mut().map_err(|_| "Invalid trade URL")?.push(&search.league);
    trade::pace(&state).await;
    let found = trade::json_of(
        client.post(url).json(&build_search(&search)).send().await.map_err(|error| error.to_string())?,
    )
    .await?;
    let id = found["id"].as_str().ok_or("Trade search returned no id")?.to_owned();
    if !trade::valid_search_id(&id) {
        return Err("Trade search returned an unexpected id".into());
    }
    let hashes: Vec<String> = found["result"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|hash| hash.chars().all(|c| c.is_ascii_alphanumeric()))
        .take(FETCH_MAX)
        .map(str::to_owned)
        .collect();
    let mut rows = Vec::new();
    for page in hashes.chunks(FETCH_PAGE) {
        trade::pace(&state).await;
        let fetched = trade::json_of(
            client
                .get(format!(
                    "{}/api/trade2/fetch/{}?query={id}&realm=poe2",
                    trade::SITE,
                    page.join(",")
                ))
                .send()
                .await
                .map_err(|error| error.to_string())?,
        )
        .await?;
        for row in fetched["result"].as_array().into_iter().flatten() {
            let listing = &row["listing"];
            let (Some(amount), Some(currency)) =
                (listing["price"]["amount"].as_f64(), listing["price"]["currency"].as_str())
            else {
                continue;
            };
            rows.push(Row {
                amount,
                currency: currency.to_owned(),
                exalted: exalted(amount, currency, &rates),
                ilvl: row["item"]["ilvl"].as_u64(),
                indexed: listing["indexed"].as_str().unwrap_or_default().to_owned(),
                account: listing["account"]["lastCharacterName"]
                    .as_str()
                    .or(listing["account"]["name"].as_str())
                    .unwrap_or_default()
                    .to_owned(),
                corrupted: row["item"]["corrupted"].as_bool().unwrap_or(false),
                url: seller_url(&search, listing["account"]["name"].as_str().unwrap_or_default()),
                item: card_of(&row["item"]),
            });
        }
    }
    let mut prices: Vec<f64> = rows.iter().filter_map(|row| row.exalted).collect();
    prices.sort_by(f64::total_cmp);
    let web = trade::site_search_url(&search.league, &build_search(&search));
    Ok(Found {
        total: found["total"].as_u64().unwrap_or(0),
        rows,
        lowest: prices.first().copied(),
        median: trade::median(&prices),
        divine: rates.get("divine").copied().unwrap_or(0.0),
        url: web,
    })
}

static LEAGUES: std::sync::Mutex<Option<(std::time::Instant, Vec<String>)>> = std::sync::Mutex::new(None);

#[tauri::command]
pub async fn trade_leagues() -> Result<Vec<String>, String> {
    if let Ok(cached) = LEAGUES.lock() {
        if let Some((at, list)) = cached.as_ref() {
            if at.elapsed() < std::time::Duration::from_secs(30 * 60) {
                return Ok(list.clone());
            }
        }
    }
    let value = trade::json_of(
        trade::client()?
            .get(format!("{}/api/trade2/data/leagues", trade::SITE))
            .send()
            .await
            .map_err(|error| error.to_string())?,
    )
    .await?;
    let list: Vec<String> = value["result"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| row["realm"].as_str() == Some("poe2"))
        .filter_map(|row| row["id"].as_str().map(str::to_owned))
        .collect();
    if let (false, Ok(mut cached)) = (list.is_empty(), LEAGUES.lock()) {
        *cached = Some((std::time::Instant::now(), list.clone()));
    }
    Ok(list)
}

/// İlk fiyat kontrolü beklemesin: trade mod listesi, ligler ve poe.ninja verisi açılışta önceden yüklenir.
pub async fn prewarm(app: tauri::AppHandle) {
    if let Ok(client) = trade::client() {
        let _ = trade::stat_table(&app.state::<Trade>(), &client).await;
    }
    let _ = trade_leagues().await;
    let _ = crate::economy::load_economy(app.clone(), app.state::<crate::economy::Economy>(), None, false).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    const RARE: &str = "Item Class: Rings\nRarity: Rare\nDoom Loop\nSapphire Ring\n--------\nRequires: Level 40\n--------\nItem Level: 75\n--------\n+20% to Cold Resistance (implicit)\n--------\n+80 to maximum Life\n+15% to Fire Resistance\n{ Prefix Modifier }\n--------\nCorrupted\n";

    #[test]
    fn parses_rare_item() {
        let item = parse_item(RARE).unwrap();
        assert_eq!(item.category.as_deref(), Some("accessory.ring"));
        assert_eq!((item.name.as_str(), item.base.as_str()), ("Doom Loop", "Sapphire Ring"));
        assert_eq!(item.ilvl, Some(75));
        assert_eq!(item.req_level, Some(40));
        assert!(item.corrupted);
        let tags: Vec<_> = item.stats.iter().map(|s| (s.tag.as_str(), s.values.clone())).collect();
        assert_eq!(tags, vec![("implicit", vec![20.0]), ("explicit", vec![80.0]), ("explicit", vec![15.0])]);
    }

    #[test]
    fn finds_magic_base_and_builds_query() {
        let item = parse_item("Item Class: Rings\nRarity: Magic\nHale Sapphire Ring of the Polar Bear\n--------\nItem Level: 80\n").unwrap();
        assert_eq!(item.base, "Sapphire Ring");
        let search = Search {
            league: "Standard".into(),
            status: "securable".into(),
            base: Some("Sapphire Ring".into()),
            ilvl_min: Some(80.0),
            corrupted: Some(false),
            stats: vec![StatFilter { id: "explicit.stat_1".into(), min: Some(70.0), max: None }],
            ..Search::default()
        };
        let query = build_search(&search);
        assert_eq!(query["query"]["status"]["option"], "securable");
        assert_eq!(query["query"]["type"], "Sapphire Ring");
        assert_eq!(query["query"]["filters"]["type_filters"]["filters"]["ilvl"]["min"], 80.0);
        assert_eq!(query["query"]["filters"]["misc_filters"]["filters"]["corrupted"]["option"], "false");
        assert_eq!(query["query"]["stats"][0]["filters"][0]["value"]["min"], 70.0);
    }

    #[test]
    fn seller_link_filters_by_account_and_keeps_the_search() {
        let search = Search { league: "Forbidden Rites".into(), base: Some("Artillery Bow".into()), collapse: true, ..Search::default() };
        let url = seller_url(&search, "GardaMM#0105");
        assert!(url.starts_with("https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites?q="));
        let query = reqwest::Url::parse(&url).unwrap().query_pairs().find(|(k, _)| k == "q").unwrap().1.into_owned();
        let value: serde_json::Value = serde_json::from_str(&query).unwrap();
        assert_eq!(value["query"]["filters"]["trade_filters"]["filters"]["account"]["input"], "GardaMM#0105");
        assert!(value["query"]["filters"]["trade_filters"]["filters"]["collapse"].is_null());
        assert_eq!(value["query"]["type"], "Artillery Bow");
    }

    #[test]
    fn keeps_each_rune_line_and_filters_by_required_level() {
        let text = "Item Class: Bows
Rarity: Rare
Empyrean Wind
Artillery Bow
--------
Requires: Level 45, 80 Dex
--------
Item Level: 51
--------
+10% to Fire Resistance (rune)
+10% to Fire Resistance (rune)
--------
+10% to Critical Damage Bonus
";
        let item = parse_item(text).unwrap();
        assert_eq!(item.req_level, Some(45));
        assert_eq!(item.stats.iter().filter(|s| s.tag == "rune").count(), 2);
        let search = Search { league: "Standard".into(), req_level_min: Some(40.0), ..Search::default() };
        assert_eq!(build_search(&search)["query"]["filters"]["req_filters"]["filters"]["lvl"]["min"], 40.0);
    }
}
