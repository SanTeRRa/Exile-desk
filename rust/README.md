# Exile Desk · Rust

Windows x64. Arayüz Tauri ve WebView2, Craft simülatörü Rust, rota sayacı Win32 ve Direct2D kullanır.

Rust, Windows derleyici araçları ve WebView2 Runtime gerekir. Bu dizinden derle:

```powershell
cargo test --release --locked
cargo build --release --locked
cargo build --release --locked --manifest-path route-timer/Cargo.toml
```

`target/release/spike-tauri.exe` dosyasını `ExileDesk-Rust.exe` adıyla çalıştırabilirsin. Aynı dizine `target/release/WebView2Loader.dll` ile `route-timer/target/release/spike-win32-d2d.exe` dosyasını `ExileDesk-RouteTimer.exe` adıyla koy.

- Craft verisi RePoE ve PoE2DB’den gelir. Vaal sonucu türleri simülasyonda eşit seçilir. Chance için olasılık üretmek yerine mümkün sonuçlardan birini seçersin. Ağırlığı eksik havuzlarda ağırlıklı işlemler devre dışı kalır. Her işlem için bir Omen seçilir.
- Mobalytics build bağlantısını (…/poe-2/builds/… ya da …/poe-2/profile/…/builds/…) Build Planner’a yapıştırıp **İçe aktar**’a bas; build dosyası arka planda otomatik indirilir. Uygulama indirilen dosyanın skill, support gem ve gear aşamalarını içe aktarır.
- Kaynak atıfları `src/craft-data/POE-CRAFT-LICENSE.txt` ve `ui/campaign-maps/LICENSE.md` dosyalarında.
