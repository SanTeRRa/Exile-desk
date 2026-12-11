//! Rune-Ninja: on request, reads the game screen with the built-in Windows OCR engine,
//! finds item names that have an economy price and labels them on a click-through overlay.
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "rune-overlay";
const SHOW_FOR: std::time::Duration = std::time::Duration::from_secs(15);

#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct Label {
    name: String,
    price: String,
    tone: &'static str,
    x: f64,
    y: f64,
}

#[derive(Clone, Serialize)]
struct Labels {
    labels: Vec<Label>,
    head: String,
}

pub struct Word {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
}

pub fn normalize(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            '0' => 'o',
            '|' | '1' => 'l',
            c if c.is_alphanumeric() => c.to_ascii_lowercase(),
            '\'' => '\'',
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn similar(a: &str, b: &str) -> bool {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    if a.len().abs_diff(b.len()) > 2 {
        return false;
    }
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut previous = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let current = row[j + 1];
            row[j + 1] = (previous + usize::from(ca != cb)).min(row[j] + 1).min(row[j + 1] + 1);
            previous = current;
        }
    }
    let distance = row[b.len()];
    distance * 100 <= b.len().max(1) * 12
}

pub fn price_text(price: f64, divine: f64) -> String {
    if divine > 0.0 && price >= divine {
        format!("{:.1} div", price / divine)
    } else if price >= 10.0 {
        format!("{price:.0} ex")
    } else {
        format!("{price:.1} ex")
    }
}

/// Matches OCR lines (word groups on one row) to priced item names.
pub fn match_lines(lines: &[Vec<Word>], prices: &[(String, f64)], divine: f64) -> Vec<Label> {
    let names: Vec<(String, &str, f64)> = prices
        .iter()
        .filter(|(name, _)| name.split_whitespace().count() >= 2 || name.len() >= 6)
        .map(|(name, price)| (normalize(name), name.as_str(), *price))
        .collect();
    let mut labels: Vec<Label> = Vec::new();
    for line in lines {
        let words: Vec<String> = line.iter().map(|word| normalize(&word.text)).collect();
        let mut best: Option<(usize, usize, &str, f64)> = None;
        for (key, name, price) in &names {
            let count = key.split(' ').count();
            for start in 0..words.len() {
                let end = start + count;
                if end > words.len() {
                    break;
                }
                let window = words[start..end].join(" ");
                if (window == *key || similar(&window, key))
                    && best.is_none_or(|(s, e, _, _)| e - s < count)
                {
                    best = Some((start, end, name, *price));
                }
            }
        }
        if let Some((start, end, name, price)) = best {
            let span = &line[start..end];
            let left = span.iter().map(|w| w.x).fold(f64::MAX, f64::min);
            let right = span.iter().map(|w| w.x + w.w).fold(f64::MIN, f64::max);
            let top = span.iter().map(|w| w.y).fold(f64::MAX, f64::min);
            if labels.iter().any(|l| l.name == name && (l.y - top).abs() < 8.0) {
                continue;
            }
            labels.push(Label {
                name: name.to_owned(),
                price: price_text(price, divine),
                tone: if divine > 0.0 && price >= divine { "high" } else if price < 1.0 { "low" } else { "" },
                x: (left + right) / 2.0,
                y: top,
            });
        }
    }
    labels
}

struct Shot {
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    scale: f64,
    pixels: Vec<u8>,
}

/// Captures the monitor under the game window as top-down BGRA, scaled to fit `max`.
fn capture(max: u32) -> Result<Shot, String> {
    use windows_sys::Win32::Graphics::Gdi::*;
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe {
        let monitor = MonitorFromWindow(GetForegroundWindow(), MONITOR_DEFAULTTONEAREST);
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return Err("Monitor not found".into());
        }
        let r = info.rcMonitor;
        let (sw, sh) = (r.right - r.left, r.bottom - r.top);
        let scale = (f64::from(max) / f64::from(sw.max(sh))).min(1.0);
        let (width, height) = (((f64::from(sw)) * scale) as i32, ((f64::from(sh)) * scale) as i32);
        let screen = GetDC(std::ptr::null_mut());
        let memory = CreateCompatibleDC(screen);
        let bitmap = CreateCompatibleBitmap(screen, width, height);
        let old = SelectObject(memory, bitmap as HGDIOBJ);
        SetStretchBltMode(memory, HALFTONE);
        let copied = StretchBlt(memory, 0, 0, width, height, screen, r.left, r.top, sw, sh, SRCCOPY);
        let mut header: BITMAPINFO = std::mem::zeroed();
        header.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        header.bmiHeader.biWidth = width;
        header.bmiHeader.biHeight = -height;
        header.bmiHeader.biPlanes = 1;
        header.bmiHeader.biBitCount = 32;
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(memory, bitmap, 0, height as u32, pixels.as_mut_ptr().cast(), &mut header, DIB_RGB_COLORS);
        SelectObject(memory, old);
        DeleteObject(bitmap as HGDIOBJ);
        DeleteDC(memory);
        ReleaseDC(std::ptr::null_mut(), screen);
        if copied == 0 || lines == 0 {
            return Err("Screen capture failed".into());
        }
        for alpha in pixels.iter_mut().skip(3).step_by(4) {
            *alpha = 255;
        }
        Ok(Shot { left: r.left, top: r.top, width, height, scale, pixels })
    }
}

fn ocr() -> Result<(Shot, Vec<Vec<Word>>), String> {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    let text = |error: windows::core::Error| error.message().to_string();
    let english = Language::CreateLanguage(&HSTRING::from("en-US")).map_err(text)?;
    let engine = if OcrEngine::IsLanguageSupported(&english).unwrap_or(false) {
        OcrEngine::TryCreateFromLanguage(&english)
    } else {
        OcrEngine::TryCreateFromUserProfileLanguages()
    }
    .map_err(|_| "Windows OCR is not available (install an OCR language in Windows Settings)".to_owned())?;
    let max = OcrEngine::MaxImageDimension().map_err(text)?;
    let shot = capture(max)?;
    let writer = DataWriter::new().map_err(text)?;
    writer.WriteBytes(&shot.pixels).map_err(text)?;
    let buffer = writer.DetachBuffer().map_err(text)?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&buffer, BitmapPixelFormat::Bgra8, shot.width, shot.height)
        .map_err(text)?;
    let result = engine.RecognizeAsync(&bitmap).map_err(text)?.join().map_err(text)?;
    let mut lines = Vec::new();
    for line in result.Lines().map_err(text)? {
        let mut words = Vec::new();
        for word in line.Words().map_err(text)? {
            let rect = word.BoundingRect().map_err(text)?;
            words.push(Word {
                text: word.Text().map_err(text)?.to_string(),
                x: f64::from(rect.X),
                y: f64::from(rect.Y),
                w: f64::from(rect.Width),
            });
        }
        lines.push(words);
    }
    Ok((shot, lines))
}

fn overlay(app: &AppHandle, shot: &Shot) -> Result<tauri::WebviewWindow, String> {
    let window = match app.get_webview_window(LABEL) {
        Some(window) => window,
        None => {
            let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("runes.html".into()))
                .title("Exile Desk · Rune-Ninja")
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .shadow(false)
                .visible(false)
                .focused(false)
                .focusable(false)
                .build()
                .map_err(|error| error.to_string())?;
            window.set_ignore_cursor_events(true).map_err(|error| error.to_string())?;
            window
        }
    };
    let (width, height) = (f64::from(shot.width) / shot.scale, f64::from(shot.height) / shot.scale);
    let _ = window.set_position(tauri::PhysicalPosition::new(shot.left, shot.top));
    let _ = window.set_size(tauri::PhysicalSize::new(width as u32, height as u32));
    Ok(window)
}

/// Overlay menu button and Ctrl+Alt+R: scan the screen and label priced items for a few seconds.
#[tauri::command]
pub async fn scan_runes(app: AppHandle) -> Result<usize, String> {
    if !crate::price_overlay::poe_active() {
        return Err("Önce Path of Exile 2 penceresine geç.".into());
    }
    let view = crate::economy::load_economy(app.clone(), app.state::<crate::economy::Economy>(), None, false).await?;
    let (prices, divine) = view.snapshot.prices();
    let (shot, lines) = tauri::async_runtime::spawn_blocking(ocr).await.map_err(|error| error.to_string())??;
    let mut labels = match_lines(&lines, &prices, divine);
    for label in &mut labels {
        label.x /= shot.scale;
        label.y /= shot.scale;
    }
    crate::debug::log("rune-ninja", format!("{} OCR lines, {} priced", lines.len(), labels.len()));
    let window = overlay(&app, &shot)?;
    let count = labels.len();
    let head = if count == 0 { "Fiyatı bilinen eşya okunamadı".to_owned() } else { format!("Rune-Ninja · {count} eşya") };
    let payload = Labels { labels, head };
    let _ = window.show();
    // The page may still be loading: send now and once more after it had time to start.
    let _ = window.emit_to(LABEL, "rune-labels", payload.clone());
    let (app2, payload2) = (app.clone(), payload);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(700));
        let _ = app2.emit_to(LABEL, "rune-labels", payload2);
        std::thread::sleep(SHOW_FOR);
        if let Some(window) = app2.get_webview_window(LABEL) {
            let _ = window.hide();
        }
    });
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(text: &str) -> Vec<Word> {
        text.split(' ')
            .enumerate()
            .map(|(i, t)| Word { text: t.into(), x: i as f64 * 50.0, y: 100.0, w: 40.0 })
            .collect()
    }

    #[test]
    fn matches_priced_items_with_ocr_noise() {
        let prices = vec![
            ("Greater Rune of Leadership".to_owned(), 250.0),
            ("Soul Core of Tacati".to_owned(), 0.4),
            ("Divine Orb".to_owned(), 200.0),
        ];
        let lines = vec![line("Greater Rune of Leadersh1p"), line("2x Soul Core of Tacati"), line("Tribute 120")];
        let labels = match_lines(&lines, &prices, 200.0);
        assert_eq!(labels.len(), 2);
        assert_eq!(labels[0].name, "Greater Rune of Leadership");
        assert_eq!(labels[0].price, "1.2 div");
        assert_eq!(labels[1].tone, "low");
    }

    #[test]
    #[ignore = "reads the local screen with Windows OCR"]
    fn windows_ocr_reads_the_screen() {
        let (shot, lines) = ocr().unwrap();
        assert!(shot.width > 0);
        println!("{} OCR lines", lines.len());
    }
}
