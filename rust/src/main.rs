// Tauri 2 + WebView2 tray + destroy-on-close main window + click-through overlay spike.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod build_import;
mod campaign;
mod chat;
mod client_log;
mod debug;
mod economy;
mod mobalytics;
mod overlays;
mod poe2db;
mod price_check;
mod price_overlay;
mod rune;
mod session;
mod sound;
mod tools;
mod trade;
mod updater;
use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    process::{Child, Command},
    sync::Mutex,
};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

static SHOULD_EXIT: AtomicBool = AtomicBool::new(false);
static ROUTE_TIMER: Mutex<Option<Child>> = Mutex::new(None);

#[tauri::command]
fn enable_route_timer(app: AppHandle) -> Result<(), String> {
    start_route_timer(&app, false).map_err(|error| error.to_string())
}

fn start_route_timer(app: &AppHandle, toggle: bool) -> std::io::Result<()> {
    let mut timer = ROUTE_TIMER
        .lock()
        .map_err(|error| std::io::Error::other(error.to_string()))?;
    if let Some(child) = timer.as_mut() {
        if child.try_wait()?.is_none() {
            if toggle {
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    FindWindowExW, GetWindowThreadProcessId, PostMessageW,
                };
                let class: Vec<_> = "ExileDeskSpikeTrayClass"
                    .encode_utf16()
                    .chain([0])
                    .collect();
                let mut window = std::ptr::null_mut();
                loop {
                    window = unsafe {
                        FindWindowExW(
                            std::ptr::null_mut(),
                            window,
                            class.as_ptr(),
                            std::ptr::null(),
                        )
                    };
                    if window.is_null() {
                        break;
                    }
                    let mut owner = 0;
                    unsafe {
                        GetWindowThreadProcessId(window, &mut owner);
                    }
                    if owner == child.id() {
                        break;
                    }
                }
                if window.is_null() || unsafe { PostMessageW(window, 0x8000 + 51, 0, 0) } == 0 {
                    return Err(std::io::Error::other("Route timer is not ready"));
                }
            }
            return Ok(());
        }
    }
    let exe = std::env::current_exe()?;
    let path = [
        exe.with_file_name("ExileDesk-RouteTimer.exe"),
        exe.with_file_name("spike-win32-d2d.exe"),
    ]
    .into_iter()
    .chain(
        exe.ancestors()
            .nth(3)
            .map(|root| root.join("route-timer/target/release/spike-win32-d2d.exe")),
    )
    .find(|path| path.is_file())
    .ok_or_else(|| {
        std::io::Error::other(format!(
            "ExileDesk-RouteTimer.exe bulunamadı: {} klasörüne koy",
            exe.parent().map(|p| p.display().to_string()).unwrap_or_default()
        ))
    })?;
    let mut command = Command::new(path);
    if toggle {
        command.arg("--overlay");
    }
    command.args(["--key", &price_overlay::route_shortcut(app.clone())]);
    if let Ok(directory) = app.path().app_config_dir() {
        std::fs::create_dir_all(&directory)?;
        command
            .arg("--position-file")
            .arg(directory.join("route-position.txt"));
        if let Ok(value) = std::fs::read_to_string(directory.join("route-opacity.txt")) {
            command.args(["--opacity", &value]);
        }
    }
    *timer = Some(command.spawn()?);
    Ok(())
}

#[tauri::command]
fn toggle_game_route(app: AppHandle) -> Result<(), String> {
    start_route_timer(&app, true).map_err(|error| error.to_string())
}

fn open_main_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_focus();
        return Ok(());
    }
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Exile Desk · Rust")
        .inner_size(1120.0, 760.0)
        .min_inner_size(600.0, 440.0)
        .transparent(true)
        .resizable(true)
        .build()?;
    Ok(())
}

fn main() {
    let start_tray_only = std::env::args().any(|a| a == "--tray");
    let start_overlay = std::env::args().any(|a| a == "--overlay");

    let builder = tauri::Builder::default()
        .manage(economy::Economy::default())
        .manage(client_log::CampaignLog::default())
        .manage(campaign::Campaign::default())
        .manage(session::Session::default())
        .manage(poe2db::Poe2Db::default())
        .manage(trade::Trade::default())
        .manage(overlays::OverlayBuild::default())
        .manage(price_overlay::PriceOverlay::default())
        .manage(mobalytics::Mobalytics::default())
        .invoke_handler(tauri::generate_handler![
            economy::load_economy,
            economy::economy_leagues,
            economy::set_economy_league,
            economy::quote_item,
            economy::open_official_trade,
            client_log::latest_zone,
            campaign::campaign_tasks,
            campaign::campaign_characters,
            campaign::campaign_marks,
            build_import::import_build_json,
            build_import::import_maxroll,
            mobalytics::open_mobalytics,
            mobalytics::take_mobalytics_import,
            build_import::import_build_archive,
            overlays::toggle_overlay,
            overlays::overlay_enabled,
            price_overlay::price_shortcut,
            price_overlay::route_shortcut,
            price_overlay::menu_shortcut,
            price_overlay::save_menu_shortcut,
            price_overlay::save_route_settings,
            enable_route_timer,
            toggle_game_route,
            price_overlay::save_price_shortcut,
            price_overlay::price_overlay_state,
            overlays::set_overlay_build,
            overlays::overlay_build,
            overlays::drag_overlay,
            overlays::fit_overlay,
            overlays::campaign_text_layout,
            overlays::show_item_card,
            overlays::hide_item_card,
            client_log::current_zone,
            client_log::zone_activity,
            client_log::set_campaign_log,
            chat::send_chat,
            tools::instill_data,
            poe2db::poe2db_events,
            trade::trade_listings,
            trade::open_trade_search,
            updater::check_update,
            updater::open_release,
            updater::install_update,
            session::session_summary,
            session::select_character,
            debug::debug_snapshot,
            debug::debug_clear,
            sound::sound_state,
            sound::save_sound_settings,
            sound::play_sound,
            rune::scan_runes,
            price_check::price_item,
            price_check::trade_search,
            price_check::trade_leagues
        ])
        .setup(move |app| {
            updater::clean_old();
            let handle = app.handle();
            let show_main =
                MenuItem::with_id(handle, "show_main", "Show Main Window", true, None::<&str>)?;
            let toggle_ov = MenuItem::with_id(
                handle,
                "toggle_overlay",
                "Start Native Route Timer",
                true,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(handle, "quit", "Exit", true, None::<&str>)?;
            let campaign =
                MenuItem::with_id(handle, "campaign-overlay", "Campaign", true, None::<&str>)?;
            let gems = MenuItem::with_id(handle, "gems-overlay", "Skill Gems", true, None::<&str>)?;
            let shortcuts =
                MenuItem::with_id(handle, "shortcuts-overlay", "Shortcuts", true, None::<&str>)?;
            let menu = Menu::with_items(
                handle,
                &[&show_main, &toggle_ov, &campaign, &gems, &shortcuts, &quit],
            )?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Exile Desk · Rust")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show_main" => {
                        let _ = open_main_window(app);
                    }
                    "toggle_overlay" => {
                        if let Err(error) = start_route_timer(app, false) {
                            eprintln!("Route timer failed: {error}");
                        }
                    }
                    id @ ("campaign-overlay" | "gems-overlay" | "shortcuts-overlay") => {
                        let (app, panel) = (app.clone(), id.to_owned());
                        tauri::async_runtime::spawn(async move {
                            let _ = overlays::toggle_overlay(app, panel).await;
                        });
                    }
                    "quit" => {
                        SHOULD_EXIT.store(true, Ordering::SeqCst);
                        if let Ok(mut timer) = ROUTE_TIMER.lock() {
                            if let Some(mut child) = timer.take() {
                                let _ = child.kill();
                                let _ = child.wait();
                            }
                        }
                        app.exit(0);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(handle)?;

            session::start(handle.clone())?;
            sound::start_stash_watch(handle.clone())?;
            price_overlay::start(handle.clone())?;
            overlays::follow_game_focus(handle.clone())?;
            if !start_tray_only {
                open_main_window(handle)?;
            }
            if start_overlay {
                start_route_timer(handle, false)?;
            }
            Ok(())
        });

    match builder.build(tauri::generate_context!()) {
        Ok(app) => app.run(|_app_handle, event| {
            if let RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() && !SHOULD_EXIT.load(Ordering::SeqCst) {
                    // Keep Rust process alive in tray after all WebView2 windows are destroyed.
                    api.prevent_exit();
                }
            }
        }),
        Err(err) => {
            eprintln!("spike-tauri failed: {err}");
            std::process::exit(1);
        }
    }
}
