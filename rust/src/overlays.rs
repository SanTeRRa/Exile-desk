use serde_json::Value;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const PANELS: &[&str] = &[
    "campaign-overlay",
    "campaign-text",
    "gems-overlay",
    "shortcuts-overlay",
    "price-overlay",
    "overlay-menu",
    "item-card",
];

/// Fiyat penceresi ve eşya kartı kapatılınca yok edilmez, gizlenir: tekrar açılış anlık olur.
static PRICE_HIDDEN: AtomicBool = AtomicBool::new(false);
static CARD_HIDDEN: AtomicBool = AtomicBool::new(false);

/// XP bar yazısı: konum (sol üst / XP bar üstü), boyut yüzdesi ve son uygulanan CSS zoom (×1000).
static CTEXT_TOP_LEFT: AtomicBool = AtomicBool::new(false);
static CTEXT_SIZE: AtomicU32 = AtomicU32::new(100);
static CTEXT_ZOOM: AtomicU32 = AtomicU32::new(0);
/// Serbest mod: yazı tıklanabilir, sürüklenebilir; konum campaign-text-position.txt'de saklanır.
static CTEXT_FREE: AtomicBool = AtomicBool::new(false);
static CTEXT_SAVED: Mutex<Option<(i32, i32)>> = Mutex::new(None);

#[tauri::command]
pub fn campaign_text_layout(window: tauri::WebviewWindow, position: String, size: u32) {
    let free = position == "free";
    if window.label() == "campaign-text" {
        let _ = window.set_ignore_cursor_events(!free);
        if free && !CTEXT_FREE.load(Ordering::SeqCst) {
            let saved = position_file(window.app_handle(), "campaign-text")
                .ok()
                .and_then(|path| std::fs::read_to_string(path).ok())
                .and_then(|text| {
                    let (x, y) = text.trim().split_once(',')?;
                    Some((x.parse::<i32>().ok()?, y.parse::<i32>().ok()?))
                });
            if let Some((x, y)) = saved {
                let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
            }
            *CTEXT_SAVED.lock().unwrap_or_else(|e| e.into_inner()) = saved;
        }
    }
    CTEXT_FREE.store(free, Ordering::SeqCst);
    CTEXT_TOP_LEFT.store(position == "topleft", Ordering::SeqCst);
    CTEXT_SIZE.store(size.clamp(50, 160), Ordering::SeqCst);
    CTEXT_ZOOM.store(0, Ordering::SeqCst);
}

pub(crate) fn hidden_by_user(label: &str) -> bool {
    match label {
        "price-overlay" => PRICE_HIDDEN.load(Ordering::SeqCst),
        "item-card" => CARD_HIDDEN.load(Ordering::SeqCst),
        _ => false,
    }
}

pub fn follow_game_focus(app: tauri::AppHandle) -> std::io::Result<()> {
    std::thread::Builder::new()
        .name("overlay-focus".into())
        .spawn(move || loop {
            let windows: Vec<_> = PANELS
                .iter()
                .filter_map(|label| app.get_webview_window(label))
                .collect();
            if !windows.is_empty() {
                // Typing into the price check focuses it: keep overlays up while it has focus.
                // Ön plandaki pencere overlay'lerimizden biriyse (ör. eşya kartı açılırken) gizleme:
                // aksi halde overlay'ler sürekli kaybolup geri gelir.
                let foreground =
                    unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() }
                        as isize;
                let poe = super::price_overlay::poe_active();
                let active = poe
                    || windows.iter().any(|window| {
                        window.is_focused().unwrap_or(false)
                            || window
                                .hwnd()
                                .is_ok_and(|hwnd| hwnd.0 as isize == foreground)
                    });
                for window in windows {
                    if hidden_by_user(window.label()) {
                        continue;
                    }
                    if poe && window.label() == "campaign-text" {
                        place_campaign_text(&window);
                    }
                    if window.label() == "shortcuts-overlay" {
                        snap_to_edge(&window);
                    }
                    if let Ok(visible) = window.is_visible() {
                        if active && !visible {
                            let _ = window.show();
                        }
                        if !active && visible {
                            let _ = window.hide();
                        }
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        })?;
    Ok(())
}

/// Pulls the shortcuts box to the nearest monitor edge once the mouse button is released.
fn snap_to_edge(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    const MARGIN: i32 = 24;
    if unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON)) } < 0 {
        return;
    }
    let (Ok(position), Ok(size), Ok(Some(monitor))) = (
        window.outer_position(),
        window.outer_size(),
        window.current_monitor(),
    ) else {
        return;
    };
    let snap = |start: i32, length: i32, origin: i32, span: i32| {
        if (start - origin).abs() <= MARGIN {
            origin
        } else if ((origin + span) - (start + length)).abs() <= MARGIN {
            origin + span - length
        } else {
            start
        }
    };
    let x = snap(
        position.x,
        size.width as i32,
        monitor.position().x,
        monitor.size().width as i32,
    );
    let y = snap(
        position.y,
        size.height as i32,
        monitor.position().y,
        monitor.size().height as i32,
    );
    if (x, y) != (position.x, position.y) {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
}

fn place_campaign_text(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::{
        Foundation::{POINT, RECT},
        Graphics::Gdi::ClientToScreen,
        UI::WindowsAndMessaging::{GetClientRect, GetForegroundWindow},
    };
    let game = unsafe { GetForegroundWindow() };
    let mut bounds = RECT::default();
    let mut origin = POINT::default();
    if game.is_null()
        || unsafe { GetClientRect(game, &mut bounds) } == 0
        || unsafe { ClientToScreen(game, &mut origin) } == 0
    {
        return;
    }
    let width = bounds.right - bounds.left;
    let height = bounds.bottom - bounds.top;
    if width < 360 || height < 300 {
        return;
    }
    // Boyut oyun yüksekliğine göre (1440p = 1.0): laptop ekranında yazı ve pencere orantılı küçülür.
    let factor = (f64::from(height) / 1440.0).clamp(0.5, 1.25)
        * f64::from(CTEXT_SIZE.load(Ordering::SeqCst))
        / 100.0;
    let scale = window.scale_factor().unwrap_or(1.0);
    let zoom = ((factor / scale) * 1000.0).round() as u32;
    if CTEXT_ZOOM.swap(zoom, Ordering::SeqCst) != zoom {
        let _ = window.eval(format!(
            "document.documentElement.style.setProperty('--ctext-zoom','{}')",
            f64::from(zoom) / 1000.0
        ));
    }
    if CTEXT_FREE.load(Ordering::SeqCst) {
        // Kullanıcı sürükledi: konuma dokunma, yalnızca değişince kaydet. Boyutu fit_overlay ayarlar.
        if let Ok(current) = window.outer_position() {
            let mut saved = CTEXT_SAVED.lock().unwrap_or_else(|e| e.into_inner());
            if *saved != Some((current.x, current.y)) {
                *saved = Some((current.x, current.y));
                if let Ok(path) = position_file(window.app_handle(), "campaign-text") {
                    if let Some(directory) = path.parent() {
                        let _ = std::fs::create_dir_all(directory).and_then(|_| {
                            std::fs::write(path, format!("{},{}", current.x, current.y))
                        });
                    }
                }
            }
        }
        return;
    }
    let top_left = CTEXT_TOP_LEFT.load(Ordering::SeqCst);
    let text_width = (width * if top_left { 4 } else { 7 } / 10).min((820.0 * factor) as i32);
    let text_height = (height / 2).min((350.0 * factor) as i32);
    let size = tauri::PhysicalSize::new(text_width as u32, text_height as u32);
    if window.inner_size().is_ok_and(|current| current != size) {
        let _ = window.set_size(size);
    }
    let position = if top_left {
        // Sol üstte buff satırının altı.
        tauri::PhysicalPosition::new(origin.x + width / 100, origin.y + height / 9)
    } else {
        let inset = (height / 13).clamp(48, 110);
        tauri::PhysicalPosition::new(
            origin.x + (width - text_width) / 2,
            origin.y + height - inset - text_height,
        )
    };
    if window
        .outer_position()
        .is_ok_and(|current| current != position)
    {
        let _ = window.set_position(position);
    }
}

#[tauri::command]
pub fn overlay_enabled(app: tauri::AppHandle) -> Vec<String> {
    PANELS
        .iter()
        .filter(|label| app.get_webview_window(label).is_some())
        .map(|label| label.to_string())
        .collect()
}

#[derive(Default)]
pub struct OverlayBuild(Mutex<Option<Value>>);

#[tauri::command]
pub fn set_overlay_build(
    app: tauri::AppHandle,
    state: tauri::State<'_, OverlayBuild>,
    builds: Value,
) -> Result<(), String> {
    let count = builds.as_array().ok_or("Expected build stages")?.len();
    if count > 200 || builds.to_string().len() > 2 * 1024 * 1024 {
        return Err("Build overlay data is too large".into());
    }
    *state.0.lock().map_err(|error| error.to_string())? = Some(builds);
    let _ = app.emit("build-changed", ());
    Ok(())
}

#[tauri::command]
pub fn overlay_build(state: tauri::State<'_, OverlayBuild>) -> Result<Option<Value>, String> {
    Ok(state.0.lock().map_err(|error| error.to_string())?.clone())
}

#[tauri::command]
pub async fn toggle_overlay(app: tauri::AppHandle, panel: String) -> Result<(), String> {
    let title = match panel.as_str() {
        "campaign-overlay" => "Exile Desk · Campaign",
        "gems-overlay" => "Exile Desk · Skill Gems",
        "shortcuts-overlay" => "Exile Desk · Shortcuts",
        "price-overlay" => "Exile Desk · Price Check",
        "overlay-menu" => "Exile Desk · Game Overlays",
        "item-card" => "Exile Desk · Item",
        _ => return Err("Unknown overlay".into()),
    };
    if let Some(window) = app.get_webview_window(&panel) {
        if panel == "item-card" {
            return hide_item_card(app);
        }
        if panel == "price-overlay" {
            if PRICE_HIDDEN.swap(false, Ordering::SeqCst) {
                window
                    .eval("location.reload()")
                    .map_err(|error| error.to_string())?;
                if super::price_overlay::poe_active() {
                    window.show().map_err(|error| error.to_string())?;
                }
                return Ok(());
            }
            hide_item_card(app.clone())?;
        }
        if panel == "campaign-overlay" {
            if let Some(text) = app.get_webview_window("campaign-text") {
                text.destroy().map_err(|error| error.to_string())?;
            }
        }
        if let (Ok(path), Ok(position)) = (position_file(&app, &panel), window.outer_position()) {
            if let Some(directory) = path.parent() {
                let _ = std::fs::create_dir_all(directory)
                    .and_then(|_| std::fs::write(path, format!("{},{}", position.x, position.y)));
            }
        }
        if panel == "price-overlay" {
            PRICE_HIDDEN.store(true, Ordering::SeqCst);
            return window.hide().map_err(|error| error.to_string());
        }
        return window.destroy().map_err(|error| error.to_string());
    }
    if panel == "item-card" {
        return Ok(());
    }
    let position = position_file(&app, &panel)
        .ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|text| {
            let (x, y) = text.split_once(',')?;
            Some(tauri::PhysicalPosition::new(
                x.parse::<i32>().ok()?,
                y.parse::<i32>().ok()?,
            ))
        });
    let window = WebviewWindowBuilder::new(&app, &panel, WebviewUrl::App("overlay.html".into()))
        .title(title)
        .inner_size(
            if panel == "price-overlay" {
                480.0
            } else {
                430.0
            },
            if panel == "overlay-menu" {
                330.0
            } else if panel == "campaign-overlay" {
                580.0
            } else if panel == "price-overlay" {
                680.0
            } else {
                350.0
            },
        )
        .position(if panel == "overlay-menu" { 490.0 } else { 30.0 }, 100.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false)
        .focusable(panel == "price-overlay")
        .build()
        .map_err(|error| error.to_string())?;
    if let Some(position) = position {
        let visible = window.available_monitors().is_ok_and(|monitors| {
            monitors.iter().any(|monitor| {
                let left = i64::from(monitor.position().x);
                let top = i64::from(monitor.position().y);
                let x = i64::from(position.x);
                let y = i64::from(position.y);
                x >= left
                    && x + 40 < left + i64::from(monitor.size().width)
                    && y >= top
                    && y + 40 < top + i64::from(monitor.size().height)
            })
        });
        if visible {
            let _ = window.set_position(position);
        }
    }
    if panel == "campaign-overlay" {
        if let Err(error) = open_campaign_text(&app) {
            let _ = window.destroy();
            return Err(error.to_string());
        }
    }
    if super::price_overlay::poe_active() {
        window.show().map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn open_campaign_text(app: &tauri::AppHandle) -> tauri::Result<()> {
    let window =
        WebviewWindowBuilder::new(app, "campaign-text", WebviewUrl::App("overlay.html".into()))
            .title("Exile Desk · Campaign Objectives")
            .inner_size(820.0, 350.0)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .focused(false)
            .focusable(false)
            .build()?;
    if let Err(error) = window.set_ignore_cursor_events(true) {
        let _ = window.destroy();
        return Err(error);
    }
    Ok(())
}

fn position_file(app: &tauri::AppHandle, panel: &str) -> tauri::Result<std::path::PathBuf> {
    Ok(app
        .path()
        .app_config_dir()?
        .join(format!("{panel}-position.txt")))
}

/// Overlay penceresini içeriğin yüksekliğine göre küçültür/büyütür; altta boş, tıklamayı
/// engelleyen alan kalmaz.
#[tauri::command]
pub fn fit_overlay(
    window: tauri::WebviewWindow,
    height: f64,
    width: Option<f64>,
) -> Result<(), String> {
    if !matches!(
        window.label(),
        "campaign-overlay"
            | "campaign-text"
            | "gems-overlay"
            | "shortcuts-overlay"
            | "overlay-menu"
            | "item-card"
            | "price-overlay"
    ) {
        return Err("Unknown overlay".into());
    }
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let current = window
        .inner_size()
        .map_err(|error| error.to_string())?
        .to_logical::<f64>(scale);
    let limit = window
        .current_monitor()
        .ok()
        .flatten()
        .map_or(1400.0, |monitor| {
            monitor.size().to_logical::<f64>(scale).height * 0.9
        });
    let height = height.clamp(60.0, limit.max(60.0)).ceil();
    let width = width.map_or(current.width, |width| width.clamp(200.0, 1200.0).round());
    if (current.height - height).abs() >= 1.0 || (current.width - width).abs() >= 1.0 {
        window
            .set_size(tauri::LogicalSize::new(width, height))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn drag_overlay(window: tauri::WebviewWindow) -> Result<(), String> {
    match window.label() {
        "campaign-overlay" | "campaign-text" | "gems-overlay" | "shortcuts-overlay"
        | "price-overlay" | "overlay-menu" | "item-card" => {
            window.start_dragging().map_err(|error| error.to_string())
        }
        _ => Err("Unknown overlay".into()),
    }
}

/// Fiyat penceresindeki ilanın eşya kartını pencerenin soluna (yer yoksa sağına) açar.
#[tauri::command]
pub async fn show_item_card(app: tauri::AppHandle) -> Result<(), String> {
    let price = app
        .get_webview_window("price-overlay")
        .ok_or("Fiyat penceresi kapalı")?;
    let card = match app.get_webview_window("item-card") {
        Some(window) => window,
        None => {
            WebviewWindowBuilder::new(&app, "item-card", WebviewUrl::App("overlay.html".into()))
                .title("Exile Desk · Item")
                .inner_size(430.0, 420.0)
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .focused(false)
                .focusable(false)
                .build()
                .map_err(|error| error.to_string())?
        }
    };
    let (Ok(position), Ok(size), Ok(width)) = (
        price.outer_position(),
        price.outer_size(),
        card.outer_size().map(|size| size.width as i32),
    ) else {
        return Ok(());
    };
    let mut x = position.x - width - 8;
    if let Ok(Some(monitor)) = price.current_monitor() {
        if x < monitor.position().x {
            x = position.x + size.width as i32 + 8;
        }
    }
    card.set_position(tauri::PhysicalPosition::new(x, position.y))
        .map_err(|error| error.to_string())?;
    CARD_HIDDEN.store(false, Ordering::SeqCst);
    card.show().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn hide_item_card(app: tauri::AppHandle) -> Result<(), String> {
    match app.get_webview_window("item-card") {
        Some(window) => {
            CARD_HIDDEN.store(true, Ordering::SeqCst);
            window.hide().map_err(|error| error.to_string())
        }
        None => Ok(()),
    }
}
