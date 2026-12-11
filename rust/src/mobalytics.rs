use std::{
    io::Read,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
    sync::{Arc, Mutex},
};
use tauri::{
    webview::{DownloadEvent, NewWindowResponse},
    Manager, WebviewUrl, WebviewWindowBuilder,
};

use super::build_import::{import_build_archive, import_build_json, Build};
const LABEL: &str = "mobalytics-export";
const LIMIT: u64 = 8 * 1024 * 1024;

#[derive(Default)]
pub struct Mobalytics(Mutex<Option<Result<Vec<Build>, String>>>);

/// Mobalytics sayfasında "Download Build File" düğmesine, ardından açılan penceredeki asıl indirme
/// düğmesine basar. Dosya sayfada blob olarak üretilir; `on_download` yakalayıp içe aktarır.
const AUTO_EXPORT: &str = r#"
(() => {
  if (window.top !== window) return;
  const label = 'Download Build File';
  const find = root => [...root.querySelectorAll('button')].find(b => b.textContent.trim() === label);
  let opened = 0, done = false;
  const timer = setInterval(() => {
    if (done) return clearInterval(timer);
    const dialog = [...document.querySelectorAll('[role=dialog]')].find(d => find(d));
    if (dialog) { done = true; find(dialog).click(); return; }
    const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label && !b.closest('[role=dialog]'));
    if (button && Date.now() - opened > 3000) { opened = Date.now(); button.scrollIntoView({ block: 'center' }); button.click(); }
  }, 500);
  setTimeout(() => clearInterval(timer), 120000);
})();
"#;

fn is_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 180
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn guide_url(value: &str) -> Result<reqwest::Url, String> {
    let source = reqwest::Url::parse(value.trim()).map_err(|_| "Invalid Mobalytics URL")?;
    // Desteklenen biçimler: /poe-2/builds/<slug>, /poe-2/profile/<kullanıcı>/builds/<slug>,
    // /poe-2/planner/builds/<id>.
    let path = source.path().trim_end_matches('/');
    let parts: Vec<&str> = path.split('/').skip(1).collect();
    let slug = match parts.as_slice() {
        ["poe-2", "builds", slug] if is_slug(slug) => format!("builds/{slug}"),
        ["poe-2", "profile", user, "builds", slug] if is_slug(user) && is_slug(slug) => {
            format!("profile/{user}/builds/{slug}")
        }
        ["poe-2", "planner", "builds", slug] if is_slug(slug) => format!("planner/builds/{slug}"),
        _ => return Err("Mobalytics PoE2 build bağlantısı yapıştır (…/poe-2/builds/… ya da …/poe-2/profile/…/builds/…)".into()),
    };
    if source.scheme() != "https"
        || !matches!(
            source.host_str(),
            Some("mobalytics.gg" | "www.mobalytics.gg")
        )
        || !source.username().is_empty()
        || source.password().is_some()
        || source.port().is_some()
    {
        return Err("Invalid Mobalytics URL".into());
    }
    reqwest::Url::parse(&format!("https://mobalytics.gg/poe-2/{slug}"))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn open_mobalytics(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let source = guide_url(&url)?;
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.show();
        window.set_focus().map_err(|error| error.to_string())?;
        return Ok(());
    }
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?
        .join("mobalytics-import");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let unique = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let target = directory.join(format!("{}-{unique}.build", std::process::id()));
    *app.state::<Mobalytics>()
        .0
        .lock()
        .map_err(|error| error.to_string())? = None;
    let downloading = Arc::new(AtomicBool::new(false));
    let finished = Arc::new(AtomicBool::new(false));
    let on_finish = Arc::clone(&finished);
    let status_app = app.clone();
    let window = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::External(source))
        .title("Mobalytics · Build içe aktarılıyor…")
        .inner_size(1020.0, 760.0)
        .visible(false)
        .initialization_script(AUTO_EXPORT)
        .data_directory(directory.join("browser"))
        .on_navigation(|url| {
            url.scheme() == "https"
                && url.host_str() == Some("mobalytics.gg")
                && url.port().is_none()
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(move |_, event| match event {
            DownloadEvent::Requested { url, destination } => {
                let allowed = (url.scheme() == "https" && url.host_str() == Some("mobalytics.gg"))
                    || (url.scheme() == "blob"
                        && url.as_str().starts_with("blob:https://mobalytics.gg/"));
                let supported = destination
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| {
                        ext.eq_ignore_ascii_case("build") || ext.eq_ignore_ascii_case("zip")
                    });
                if !allowed || !supported || downloading.swap(true, Ordering::SeqCst) {
                    return false;
                }
                *destination = target.clone();
                true
            }
            DownloadEvent::Finished { path, success, .. } => {
                if !downloading.load(Ordering::SeqCst) {
                    return false;
                }
                let result = if success && path.as_deref() == Some(target.as_path()) {
                    import_download(&target)
                } else {
                    Err("Mobalytics download did not finish".into())
                };
                let _ = std::fs::remove_file(&target);
                on_finish.store(true, Ordering::SeqCst);
                if let Ok(mut state) = status_app.state::<Mobalytics>().0.lock() {
                    *state = Some(result);
                }
                // İş bitti: pencereyi indirme geri çağrısının dışında kapat.
                let closing = status_app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(window) = closing.get_webview_window(LABEL) {
                        let _ = window.close();
                    }
                });
                true
            }
            _ => false,
        })
        .build()
        .map_err(|error| error.to_string())?;
    // Cloudflare doğrulaması gibi elle müdahale gerekirse 20 sn sonra pencereyi göster.
    let reveal = window.clone();
    let revealed = Arc::clone(&finished);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(20));
        if !revealed.load(Ordering::SeqCst) {
            let _ = reveal.show();
            let _ = reveal.set_title("Mobalytics · Doğrulama gerekiyorsa tamamla, indirme otomatik sürer");
        }
    });
    let closed_app = app.clone();
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) && !finished.load(Ordering::SeqCst) {
            if let Ok(mut state) = closed_app.state::<Mobalytics>().0.lock() {
                *state = Some(Err("Mobalytics import closed".into()));
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub fn take_mobalytics_import(
    state: tauri::State<'_, Mobalytics>,
) -> Result<Option<Vec<Build>>, String> {
    state
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .take()
        .transpose()
}

fn import_download(path: &PathBuf) -> Result<Vec<Build>, String> {
    let file = std::fs::File::open(path).map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    file.take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.len() as u64 > LIMIT {
        return Err("Build export is too large".into());
    }
    if bytes.starts_with(b"PK") {
        return import_build_archive(bytes);
    }
    let input = String::from_utf8(bytes).map_err(|_| "Invalid text export")?;
    import_build_json(input).map(|build| vec![build])
}

#[cfg(test)]
mod tests {
    use super::guide_url;

    #[test]
    fn accepts_verified_profile_and_planner_links() {
        for (input, expected) in [
            ("https://mobalytics.gg/poe-2/builds/ice-shot-deadeye#comments", "https://mobalytics.gg/poe-2/builds/ice-shot-deadeye"),
            ("https://www.mobalytics.gg/poe-2/profile/ulfhednar/builds/1-0-ulf-s-duelist-league-starter?x=1", "https://mobalytics.gg/poe-2/profile/ulfhednar/builds/1-0-ulf-s-duelist-league-starter"),
            ("https://mobalytics.gg/poe-2/planner/builds/98362787-8937-4276-a8aa-9c1dbd98a245/", "https://mobalytics.gg/poe-2/planner/builds/98362787-8937-4276-a8aa-9c1dbd98a245"),
        ] {
            assert_eq!(guide_url(input).unwrap().as_str(), expected);
        }
        for bad in ["https://evil.gg/poe-2/builds/x", "http://mobalytics.gg/poe-2/builds/x", "https://mobalytics.gg/poe-2/profile/a/b/c", "https://mobalytics.gg/poe-2/builds/a%2Fb"] {
            assert!(guide_url(bad).is_err(), "{bad}");
        }
    }
}
