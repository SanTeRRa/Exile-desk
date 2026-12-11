use serde::Serialize;
use std::{
    path::PathBuf,
    ptr::null_mut,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::{
        DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
        Memory::{GlobalLock, GlobalSize, GlobalUnlock},
        Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION},
    },
    UI::{
        Input::KeyboardAndMouse::{
            RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
        },
        WindowsAndMessaging::{
            GetForegroundWindow, GetMessageW, GetWindowThreadProcessId, MSG, WM_HOTKEY,
        },
    },
};

#[derive(Default)]
pub struct PriceOverlay {
    result: Mutex<Option<Result<super::economy::ItemQuote, String>>>,
    text: Mutex<Option<String>>,
    done: std::sync::atomic::AtomicBool,
    operation: tauri::async_runtime::Mutex<()>,
    generation: AtomicU64,
}

#[derive(Serialize)]
pub struct PriceOverlayState {
    quote: Option<super::economy::ItemQuote>,
    error: Option<String>,
    text: Option<String>,
    done: bool,
}

fn key_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("price-shortcut.txt"))
}

#[tauri::command]
pub fn price_shortcut(app: AppHandle) -> String {
    key_file(&app)
        .ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .filter(|value| valid_key(value))
        .unwrap_or_else(|| "D".into())
}

fn valid_key(key: &str) -> bool {
    key.len() == 1 && key.as_bytes()[0].is_ascii_uppercase()
}

#[tauri::command]
pub fn save_price_shortcut(app: AppHandle, key: String) -> Result<(), String> {
    if !valid_key(&key) || key == route_shortcut(app.clone()) || key == menu_shortcut(app.clone()) {
        return Err("Choose a letter different from the route timer shortcut".into());
    }
    let path = key_file(&app)?;
    let directory = path.parent().ok_or("Missing shortcut settings directory")?;
    std::fs::create_dir_all(directory)
        .and_then(|_| std::fs::write(path, key))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn price_overlay_state(
    state: tauri::State<'_, PriceOverlay>,
) -> Result<PriceOverlayState, String> {
    let current = state.result.lock().map_err(|error| error.to_string())?;
    let text = state
        .text
        .lock()
        .map_err(|error| error.to_string())?
        .clone();
    let done = state.done.load(Ordering::SeqCst);
    Ok(match current.as_ref() {
        Some(Ok(quote)) => PriceOverlayState {
            quote: Some(quote.clone()),
            error: None,
            text,
            done,
        },
        Some(Err(error)) => PriceOverlayState {
            quote: None,
            error: Some(error.clone()),
            text,
            done,
        },
        None => PriceOverlayState {
            quote: None,
            error: None,
            text,
            done,
        },
    })
}

pub fn start(app: AppHandle) -> std::io::Result<()> {
    std::thread::Builder::new()
        .name("price-shortcut".into())
        .spawn(move || {
            tauri::async_runtime::spawn(super::price_check::prewarm(app.clone()));
            let key = price_shortcut(app.clone());
            let id = 1;
            let price_registered = unsafe {
                RegisterHotKey(
                    null_mut(),
                    id,
                    MOD_ALT | MOD_CONTROL | MOD_NOREPEAT,
                    u32::from(key.as_bytes()[0]),
                )
            } != 0;
            let menu_id = 2;
            let menu_registered = unsafe {
                RegisterHotKey(
                    null_mut(),
                    menu_id,
                    MOD_ALT | MOD_CONTROL | MOD_NOREPEAT,
                    u32::from(menu_shortcut(app.clone()).as_bytes()[0]),
                )
            } != 0;
            if !price_registered {
                eprintln!("Price shortcut: {}", std::io::Error::last_os_error());
                trace("registration failed");
            } else {
                trace("registered");
            }
            let rune_id = 3;
            // Rune-Ninja: Ctrl+Alt+R scans the screen for priced items.
            unsafe {
                RegisterHotKey(
                    null_mut(),
                    rune_id,
                    MOD_ALT | MOD_CONTROL | MOD_NOREPEAT,
                    u32::from(b'R'),
                )
            };
            let mut message = MSG::default();
            while unsafe { GetMessageW(&mut message, null_mut(), 0, 0) } > 0 {
                if message.message == WM_HOTKEY && message.wParam == rune_id as usize {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(error) = super::rune::scan_runes(app).await {
                            crate::debug::log("rune-ninja", error);
                        }
                    });
                    continue;
                }
                if message.message == WM_HOTKEY && message.wParam == menu_id as usize {
                    if poe_active() {
                        tauri::async_runtime::spawn(super::overlays::toggle_overlay(
                            app.clone(),
                            "overlay-menu".into(),
                        ));
                    }
                    continue;
                }
                if message.message != WM_HOTKEY || message.wParam != id as usize {
                    continue;
                }
                trace("hotkey");
                if !poe_active() {
                    trace("game inactive");
                    continue;
                }
                // SendInput engellendiyse (ör. oyun yönetici olarak çalışıyor) panodaki son kopyaya düş.
                let item = copy_hovered_item().unwrap_or_else(clipboard_item);
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = app.state::<PriceOverlay>();
                    let operation = state.operation.lock().await;
                    let generation = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
                    // Pencere açıksa kapatıp yeni eşyayla yeniden aç (EE2 gibi her basış yeni kontrol).
                    if app.get_webview_window("price-overlay").is_some()
                        && !super::overlays::hidden_by_user("price-overlay")
                    {
                        let _ =
                            super::overlays::toggle_overlay(app.clone(), "price-overlay".into())
                                .await;
                        if item.is_none() {
                            return;
                        }
                    }
                    if let Ok(mut current) = state.result.lock() {
                        *current = None;
                    }
                    state.done.store(false, Ordering::SeqCst);
                    if let Ok(mut text) = state.text.lock() {
                        *text = item.clone();
                    }
                    if let Err(error) =
                        super::overlays::toggle_overlay(app.clone(), "price-overlay".into()).await
                    {
                        trace(&format!("overlay: {error}"));
                        return;
                    }
                    trace("opened");
                    drop(operation);
                    let quote = match item {
                        Some(contents) => {
                            match super::economy::quote_item(
                                app.clone(),
                                app.state(),
                                contents.clone(),
                            ) {
                                Ok(quote) => Ok(quote),
                                Err(_) => {
                                    let economy = app.state::<super::economy::Economy>();
                                    let _ = super::economy::load_economy(
                                        app.clone(),
                                        economy,
                                        None,
                                        false,
                                    )
                                    .await;
                                    super::economy::quote_item(app.clone(), app.state(), contents)
                                }
                            }
                        }
                        None => Err(
                            "Eşya okunamadı: imleç bir eşyanın üstündeyken kısayola bas.".into(),
                        ),
                    };
                    if let Ok(mut current) = state.result.lock() {
                        if state.generation.load(Ordering::SeqCst) == generation {
                            *current = Some(quote);
                            state.done.store(true, Ordering::SeqCst);
                        }
                    };
                });
            }
            unsafe { UnregisterHotKey(null_mut(), id) };
            if menu_registered {
                unsafe { UnregisterHotKey(null_mut(), menu_id) };
            }
        })?;
    Ok(())
}

fn trace(message: &str) {
    use std::io::Write;
    if let Some(path) = std::env::var_os("EXILE_DESK_HOTKEY_TRACE") {
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .append(true)
            .create(true)
            .open(path)
        {
            let _ = writeln!(file, "{message}");
        }
    }
}

pub(crate) fn poe_active() -> bool {
    let mut pid = 0;
    use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowTextW;
    let window = unsafe { GetForegroundWindow() };
    let mut title = [0; 128];
    let length = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
    if !String::from_utf16_lossy(&title[..length as usize]).starts_with("Path of Exile 2") {
        return false;
    }
    // Overlay döngüsü bunu sık çağırır: aynı ön plan penceresi için süreç yolu yeniden sorgulanmaz.
    static LAST: std::sync::Mutex<(isize, bool)> = std::sync::Mutex::new((0, false));
    let handle = window as isize;
    if let Ok(last) = LAST.lock() {
        if last.0 == handle && handle != 0 {
            return last.1;
        }
    }
    let result = poe_process(window, &mut pid);
    if let Ok(mut last) = LAST.lock() {
        *last = (handle, result);
    }
    result
}

fn poe_process(window: windows_sys::Win32::Foundation::HWND, pid: &mut u32) -> bool {
    unsafe { GetWindowThreadProcessId(window, pid) };
    let pid = *pid;
    let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if process.is_null() {
        return false;
    }
    let mut buffer = [0; 1024];
    let mut len = buffer.len() as u32;
    let read = unsafe { QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut len) };
    unsafe { CloseHandle(process) };
    if read == 0 {
        return false;
    }
    let path = String::from_utf16_lossy(&buffer[..len as usize]).to_ascii_lowercase();
    matches!(
        path.rsplit('\\').next(),
        Some(
            "pathofexile.exe"
                | "pathofexile_x64.exe"
                | "pathofexilesteam.exe"
                | "pathofexile_x64steam.exe"
                | "pathofexileeggs.exe"
                | "pathofexile_x64eggs.exe"
        )
    )
}

/// İmlecin altındaki eşyayı oyuna Ctrl+C göndererek panoya kopyalatır ve okur.
/// Kullanıcı Ctrl+Alt'ı hâlâ basılı tutuyor olabilir: Alt bırakılmış gibi gönderilir ki oyun
/// gelişmiş (Ctrl+Alt+C) değil normal kopya üretsin; Ctrl zaten basılıysa yeniden basılmaz.
fn copy_hovered_item() -> Option<Option<String>> {
    use windows_sys::Win32::{
        System::DataExchange::GetClipboardSequenceNumber,
        UI::Input::KeyboardAndMouse::{
            GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
            KEYEVENTF_KEYUP, VK_CONTROL, VK_MENU,
        },
    };
    let key = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let pressed = |vk: u16| unsafe { GetAsyncKeyState(i32::from(vk)) } < 0;
    let before = unsafe { GetClipboardSequenceNumber() };
    let mut inputs = Vec::new();
    if pressed(VK_MENU) {
        inputs.push(key(VK_MENU, true));
    }
    let ctrl = pressed(VK_CONTROL);
    if !ctrl {
        inputs.push(key(VK_CONTROL, false));
    }
    inputs.push(key(u16::from(b'C'), false));
    inputs.push(key(u16::from(b'C'), true));
    if !ctrl {
        inputs.push(key(VK_CONTROL, true));
    }
    let sent = unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        )
    };
    if sent as usize != inputs.len() {
        trace("copy: SendInput blocked");
        return None;
    }
    for _ in 0..30 {
        std::thread::sleep(std::time::Duration::from_millis(20));
        if unsafe { GetClipboardSequenceNumber() } != before {
            // Oyun panoyu bazen iki adımda yazar; kısa bir bekleme okumayı güvenli kılar.
            std::thread::sleep(std::time::Duration::from_millis(30));
            return Some(clipboard_item());
        }
    }
    trace("copy: clipboard unchanged");
    Some(None)
}

fn clipboard_item() -> Option<String> {
    if unsafe { OpenClipboard(null_mut()) } == 0 {
        return None;
    }
    let read = (|| {
        const CF_UNICODETEXT: u32 = 13;
        let handle = unsafe { GetClipboardData(CF_UNICODETEXT) };
        if handle.is_null() {
            return None;
        }
        let units = unsafe { GlobalSize(handle) } / std::mem::size_of::<u16>();
        let pointer = unsafe { GlobalLock(handle) }.cast::<u16>();
        if pointer.is_null() {
            return None;
        }
        let slice = unsafe { std::slice::from_raw_parts(pointer, units.min(16 * 1024)) };
        let text = slice
            .iter()
            .position(|&unit| unit == 0)
            .and_then(|end| String::from_utf16(&slice[..end]).ok());
        unsafe { GlobalUnlock(handle) };
        text.filter(|contents| contents.lines().any(|line| line.starts_with("Rarity: ")))
    })();
    unsafe { CloseClipboard() };
    read
}

#[tauri::command]
pub fn route_shortcut(app: AppHandle) -> String {
    app.path()
        .app_config_dir()
        .ok()
        .and_then(|directory| std::fs::read_to_string(directory.join("route-shortcut.txt")).ok())
        .filter(|key| valid_key(key))
        .unwrap_or_else(|| "T".into())
}

#[tauri::command]
pub fn save_route_settings(
    app: AppHandle,
    key: Option<String>,
    opacity: Option<u8>,
) -> Result<(), String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    if let Some(key) = key {
        if !valid_key(&key)
            || key == price_shortcut(app.clone())
            || key == menu_shortcut(app.clone())
        {
            return Err("Choose a letter different from the price shortcut".into());
        }
        std::fs::write(directory.join("route-shortcut.txt"), key)
            .map_err(|error| error.to_string())?;
    }
    if let Some(opacity) = opacity {
        if opacity > 100 {
            return Err("Opacity must be between 0 and 100".into());
        }
        std::fs::write(directory.join("route-opacity.txt"), opacity.to_string())
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn menu_shortcut(app: AppHandle) -> String {
    app.path()
        .app_config_dir()
        .ok()
        .and_then(|directory| std::fs::read_to_string(directory.join("menu-shortcut.txt")).ok())
        .filter(|key| valid_key(key))
        .unwrap_or_else(|| "O".into())
}

#[tauri::command]
pub fn save_menu_shortcut(app: AppHandle, key: String) -> Result<(), String> {
    if !valid_key(&key) || key == price_shortcut(app.clone()) || key == route_shortcut(app.clone())
    {
        return Err("Choose an A–Z key that is not used by price check or the route timer".into());
    }
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory)
        .and_then(|_| std::fs::write(directory.join("menu-shortcut.txt"), key))
        .map_err(|error| error.to_string())
}
