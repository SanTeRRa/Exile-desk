# Exile Desk

## Windows x64

1. [Tek ZIP dosyasını indir](https://github.com/SanTeRRa/Exile-desk/releases/latest/download/ExileDesk-Rust-win-x64.zip).
2. ZIP dosyasının tamamını bir klasöre çıkar.
3. Klasördeki ExileDesk-Rust.exe dosyasını çalıştır. Sonraki sürümler Ayarlar > Güncelle ve yeniden başlat ile uygulama içinden kurulur.

## Güncel özellikler

- Exile Desk logosu, Windows ürün adı ve uygulama simgeleri.

- Karakterlerim ve karaktere özel Campaign Checklist.
- Oyun içi rehberde günlükten algılanan bölge girişlerini işaretleme.
- Ekonomi favorileri, fiyat yenileme, İngilizce kategoriler ve Exalted / Chaos / Divine fiyat gösterimi.
- Ana pencere ve oyun içi kutular için ölçek. Kısayollar kutusunda kayıtlı konum.
- Oyun günlüğünün bellekte gereksiz yere tutulmasını önleyen iyileştirme.

## Ekonomi verisi

Exile Desk aktif ligin Currency ve Unique fiyatlarını [Exile Desk Economy](https://santerra.github.io/exile-desk-economy/economy.json) adresindeki ortak fiyat dosyasından alır. Kullanıcı için VPS, ek servis veya ayar kurulumu gerekmez. [Fiyat deposu](https://github.com/SanTeRRa/exile-desk-economy) veriyi poe.ninja’dan saatlik yeniler. Başarısız yenilemede son yayın kalır.

Rare eşya filtreleri uygulamada hazırlanır. Canlı ilanlar resmî Trade sitesinde görülür.

## Geliştirme

Uygulama `rust/` klasöründedir (Rust, Tauri 2). Windows ZIP paketi:

    powershell -ExecutionPolicy Bypass -File rust\scripts\package.ps1

Craft veri kaynakları RePoE ve PoE2DB; lisans `rust/src/craft-data/POE-CRAFT-LICENSE.txt` içindedir.

Rust günlük okuyucusu `experiments` klasöründe ölçüm prototipi olarak bulunur.
