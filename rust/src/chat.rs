//! One whitelisted chat command per click, sent only while Path of Exile 2 is the active window.
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
    VK_RETURN,
};

static LAST_SENT: AtomicU64 = AtomicU64::new(0);

pub fn command_text(name: &str) -> Option<&'static str> {
    match name {
        "hideout" => Some("/hideout"),
        "character-select" => Some("/exit"),
        _ => None,
    }
}

fn key(virtual_key: u16, scan: u16, flags: u32) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: virtual_key,
                wScan: scan,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

fn send(inputs: &[INPUT]) -> Result<(), String> {
    let sent = unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        )
    };
    if sent as usize == inputs.len() {
        Ok(())
    } else {
        Err("Windows rejected the keyboard input".into())
    }
}

fn type_command(text: &str) -> Result<(), String> {
    send(&[key(VK_RETURN, 0, 0), key(VK_RETURN, 0, KEYEVENTF_KEYUP)])?;
    std::thread::sleep(Duration::from_millis(60));
    let mut inputs = Vec::new();
    for unit in text.encode_utf16() {
        inputs.push(key(0, unit, KEYEVENTF_UNICODE));
        inputs.push(key(0, unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
    }
    send(&inputs)?;
    std::thread::sleep(Duration::from_millis(60));
    send(&[key(VK_RETURN, 0, 0), key(VK_RETURN, 0, KEYEVENTF_KEYUP)])
}

#[tauri::command]
pub async fn send_chat(name: String) -> Result<(), String> {
    let text = command_text(&name).ok_or("Unknown chat command")?;
    if !crate::price_overlay::poe_active() {
        return Err("Path of Exile 2 must be the active window".into());
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as u64);
    let previous = LAST_SENT.swap(now, Ordering::SeqCst);
    if now.saturating_sub(previous) < 1500 {
        return Err("Wait a moment before sending another command".into());
    }
    crate::debug::log("chat", format!("Sending {text}"));
    tauri::async_runtime::spawn_blocking(move || type_command(text))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_whitelisted_commands_exist() {
        assert_eq!(command_text("hideout"), Some("/hideout"));
        assert_eq!(command_text("character-select"), Some("/exit"));
        assert_eq!(command_text("/kick"), None);
    }
}
