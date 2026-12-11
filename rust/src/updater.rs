//! GitHub sürümlerine karşı güncelleme denetimi ve uygulama içi kurulum: sürümdeki ZIP indirilir,
//! .sha256 dosyasıyla doğrulanır, exe'nin yanındaki dosyalar değiştirilir ve uygulama yeniden başlar.
//! Çalışan dosyalar silinmez, <ad>.old olarak yeniden adlandırılır; bir sonraki açılışta temizlenir.
use serde::Serialize;
use std::time::Duration;

const LATEST: &str = "https://api.github.com/repos/SanTeRRa/Exile-desk/releases/latest";
const ASSET: &str = "ExileDesk-Rust-win-x64.zip";
const DOWNLOADS: &str = "https://github.com/SanTeRRa/Exile-desk/releases/download/";
const MAX_ZIP: usize = 200 * 1024 * 1024;

#[derive(Serialize)]
pub struct UpdateInfo {
    current: String,
    latest: String,
    url: String,
    newer: bool,
}

fn parts(version: &str) -> Vec<u64> {
    version
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['.', '-', '+'])
        .map_while(|part| part.parse::<u64>().ok())
        .collect()
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    let (mut latest, mut current) = (parts(latest), parts(current));
    let length = latest.len().max(current.len());
    latest.resize(length, 0);
    current.resize(length, 0);
    latest > current
}

async fn latest_release() -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("ExileDesk")
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;
    client
        .get(LATEST)
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| {
            crate::debug::log("updater", error.to_string());
            error.to_string()
        })?
        .json()
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn check_update(app: tauri::AppHandle) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let release = latest_release().await?;
    let latest = release["tag_name"].as_str().ok_or("Release has no tag")?;
    let url = release["html_url"]
        .as_str()
        .filter(|url| url.starts_with("https://github.com/SanTeRRa/Exile-desk/"))
        .ok_or("Release has no page")?;
    Ok(UpdateInfo {
        newer: is_newer(latest, &current),
        latest: latest.to_owned(),
        url: url.to_owned(),
        current,
    })
}

/// İndirmede yalnız GitHub adreslerine yönlendirmeye izin verilir.
fn download_client() -> Result<reqwest::Client, String> {
    let policy = reqwest::redirect::Policy::custom(|attempt| {
        let host = attempt.url().host_str().unwrap_or_default().to_owned();
        if attempt.previous().len() > 5 || attempt.url().scheme() != "https" {
            attempt.stop()
        } else if host == "github.com" || host.ends_with(".githubusercontent.com") {
            attempt.follow()
        } else {
            attempt.stop()
        }
    });
    reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .user_agent("ExileDesk")
        .redirect(policy)
        .build()
        .map_err(|error| error.to_string())
}

async fn fetch(client: &reqwest::Client, url: &str) -> Result<Vec<u8>, String> {
    let response = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/octet-stream")
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| error.to_string())?;
    if response.content_length().is_some_and(|size| size as usize > MAX_ZIP) {
        return Err("Update package is too large".into());
    }
    let bytes = response.bytes().await.map_err(|error| error.to_string())?;
    if bytes.len() > MAX_ZIP {
        return Err("Update package is too large".into());
    }
    Ok(bytes.to_vec())
}

fn asset_url(release: &serde_json::Value, name: &str) -> Option<String> {
    release["assets"]
        .as_array()?
        .iter()
        .find(|asset| asset["name"].as_str() == Some(name))?["browser_download_url"]
        .as_str()
        .filter(|url| url.starts_with(DOWNLOADS))
        .map(str::to_owned)
}

/// ZIP içindeki düz dosyaları (klasörsüz) çıkarır: (ad, içerik).
fn unzip(bytes: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    use std::io::Read as _;
    const INVALID: &str = "Invalid update package";
    let short = |at: usize| -> Option<usize> { Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize) };
    let long = |at: usize| -> Option<usize> { Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize) };
    if bytes.len() < 22 {
        return Err(INVALID.into());
    }
    let end = (bytes.len().saturating_sub(65557)..=bytes.len() - 22)
        .rev()
        .find(|&at| long(at) == Some(0x06054b50))
        .ok_or(INVALID)?;
    let count = short(end + 10).ok_or(INVALID)?;
    let mut at = long(end + 16).ok_or(INVALID)?;
    let mut files = Vec::new();
    for _ in 0..count.min(64) {
        if long(at) != Some(0x02014b50) {
            return Err(INVALID.into());
        }
        let name_size = short(at + 28).ok_or(INVALID)?;
        let name = String::from_utf8(bytes.get(at + 46..at + 46 + name_size).ok_or(INVALID)?.to_vec()).map_err(|_| INVALID)?;
        let flags = short(at + 8).ok_or(INVALID)?;
        let method = short(at + 10).ok_or(INVALID)?;
        let stored = long(at + 20).ok_or(INVALID)?;
        let size = long(at + 24).ok_or(INVALID)?;
        let local = long(at + 42).ok_or(INVALID)?;
        at += 46 + name_size + short(at + 30).ok_or(INVALID)? + short(at + 32).ok_or(INVALID)?;
        if name.ends_with('/') {
            continue;
        }
        if name.contains(['/', '\\', ':']) || name.starts_with('.') || flags & 1 != 0 || size > MAX_ZIP || long(local) != Some(0x04034b50) {
            return Err(INVALID.into());
        }
        let start = local + 30 + short(local + 26).ok_or(INVALID)? + short(local + 28).ok_or(INVALID)?;
        let raw = bytes.get(start..start + stored).ok_or(INVALID)?;
        let data = match method {
            0 => raw.to_vec(),
            8 => {
                let mut data = Vec::with_capacity(size);
                flate2::read::DeflateDecoder::new(raw).take(size as u64 + 1).read_to_end(&mut data).map_err(|_| INVALID)?;
                data
            }
            _ => return Err(INVALID.into()),
        };
        if data.len() != size {
            return Err(INVALID.into());
        }
        files.push((name, data));
    }
    Ok(files)
}

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::Digest as _;
    sha2::Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Eski sürümden kalan *.old dosyalarını siler (açılışta çağrılır).
pub fn clean_old() {
    let Some(dir) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(std::path::Path::to_path_buf)) else { return };
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if entry.path().extension().is_some_and(|ext| ext == "old") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}

#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> Result<String, String> {
    let current = app.package_info().version.to_string();
    let release = latest_release().await?;
    let latest = release["tag_name"].as_str().ok_or("Release has no tag")?.to_owned();
    if !is_newer(&latest, &current) {
        return Err("Already up to date".into());
    }
    let zip_url = asset_url(&release, ASSET).ok_or("Release has no update package")?;
    let sum_url = asset_url(&release, &format!("{ASSET}.sha256")).ok_or("Release has no checksum file")?;
    let client = download_client()?;
    let expected = String::from_utf8_lossy(&fetch(&client, &sum_url).await?)
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let package = fetch(&client, &zip_url).await?;
    if expected.len() != 64 || sha256_hex(&package) != expected {
        return Err("Update package checksum does not match".into());
    }
    let files = unzip(&package)?;
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    let dir = exe.parent().ok_or("Install folder not found")?.to_path_buf();
    if !files.iter().any(|(name, _)| name == "ExileDesk-Rust.exe") {
        return Err("Update package has no ExileDesk-Rust.exe".into());
    }
    // Ana exe adı kurulumda farklı olabilir (ör. yeniden adlandırılmış): her zaman çalışan exe'nin yerine yazılır.
    let mut done: Vec<(std::path::PathBuf, std::path::PathBuf)> = Vec::new();
    let result = (|| -> Result<(), String> {
        for (name, data) in &files {
            let target = if name == "ExileDesk-Rust.exe" { exe.clone() } else { dir.join(name) };
            let old = target.with_extension(format!("{}.old", target.extension().and_then(|e| e.to_str()).unwrap_or("")));
            if target.exists() {
                let _ = std::fs::remove_file(&old);
                std::fs::rename(&target, &old).map_err(|error| format!("{}: {error}", target.display()))?;
                done.push((target.clone(), old));
            }
            std::fs::write(&target, data).map_err(|error| format!("{}: {error}", target.display()))?;
        }
        Ok(())
    })();
    if let Err(error) = result {
        for (target, old) in done.iter().rev() {
            let _ = std::fs::remove_file(target);
            let _ = std::fs::rename(old, target);
        }
        return Err(error);
    }
    std::process::Command::new(&exe).current_dir(&dir).spawn().map_err(|error| error.to_string())?;
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(400));
        handle.exit(0);
    });
    Ok(latest)
}

#[tauri::command]
pub fn open_release(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/SanTeRRa/Exile-desk/") {
        return Err("Unexpected release address".into());
    }
    std::process::Command::new("explorer")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions_numerically() {
        assert!(is_newer("v0.10.0", "0.9.5"));
        assert!(is_newer("1.0", "0.9.9"));
        assert!(!is_newer("0.1.0", "0.1.0"));
        assert!(!is_newer("v0.1", "0.1.0"));
        assert!(!is_newer("garbage", "0.1.0"));
    }

    #[cfg(windows)]
    #[test]
    fn unzips_a_powershell_archive_and_hashes() {
        let dir = std::env::temp_dir().join("exiledesk-update-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("in")).unwrap();
        std::fs::write(dir.join("in").join("ExileDesk-Rust.exe"), vec![7u8; 50_000]).unwrap();
        std::fs::write(dir.join("in").join("README.md"), "hello").unwrap();
        let zip = dir.join("p.zip");
        let status = std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", &format!("Compress-Archive -Path '{}\\*' -DestinationPath '{}'", dir.join("in").display(), zip.display())])
            .status()
            .unwrap();
        assert!(status.success());
        let files = unzip(&std::fs::read(&zip).unwrap()).unwrap();
        assert!(files.iter().any(|(n, d)| n == "ExileDesk-Rust.exe" && d.len() == 50_000));
        assert!(files.iter().any(|(n, d)| n == "README.md" && d == b"hello"));
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
