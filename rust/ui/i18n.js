'use strict';
// Turkish is the source language. English is applied by exact text match and prefix rules.
(() => {
  const english = {
    'GENEL': 'GENERAL', 'OYUN İÇİ': 'IN GAME', 'Ana Sayfa': 'Home', 'Ekonomi': 'Economy',
    'Craft Simülatörü': 'Craft Simulator', 'Ayarlar': 'Settings', 'Lig': 'League',
    'Fiyatlar yükleniyor…': 'Loading prices…', 'Exalted Orb karşılığı': 'In Exalted Orbs',
    'Eşya fiyatı kontrolü': 'Item price check', 'Oyunda imleci eşyanın üstüne getir ve kısayola bas.': 'Hover the item in game and press the shortcut.',
    'Favori Eşyalar': 'Favorite items', 'Ekonomiye git': 'Open Economy',
    'Ekonomide yıldız verdiğin eşyalar burada görünür.': 'Items you star in Economy show up here.',
    'Oturum': 'Session', 'Client.txt okunuyor…': 'Reading Client.txt…', 'Favoriler': 'Favorites',
    'Para birimi': 'Currency', 'Otomatik · Ex/Div': 'Automatic · Ex/Div', 'Fiyatları yenile': 'Refresh prices',
    'Kategoriler': 'Categories', 'Favori': 'Favorite', 'Eşya': 'Item', 'Değer': 'Value', 'Son 7 gün': 'Last 7 days',
    'Hacim': 'Volume', 'Önceki': 'Previous', 'Sonraki': 'Next', 'Kısayollar overlay': 'Shortcuts overlay',
    'Overlay arka planı': 'Overlay background', 'Oyun içi overlay menüsü Ctrl + Alt +': 'In-game overlay menu Ctrl + Alt +',
    'Rota sayacı Ctrl + Alt +': 'Route timer Ctrl + Alt +', 'Rota sayacı': 'Route timer',
    'Rota sayacını başlat': 'Start route timer', 'Kısayollar': 'Shortcuts', 'Fiyat kontrolü': 'Price check',
    'Oyun içi kısayol Ctrl + Alt +': 'In-game shortcut Ctrl + Alt +',
    'İmleç eşyanın üstündeyken fiyat kısayoluna bas; eşya otomatik kopyalanır.': 'Press the price shortcut while hovering the item; it is copied automatically.',
    'Eşya metni': 'Item text', 'Fiyata bak': 'Check price', 'Trade’de kullanacağın özellikler': 'Properties to use in Trade',
    'Kopyala': 'Copy', 'Resmî Trade’de ara': 'Search on the official Trade site', 'Debug konsolu': 'Debug console',
    'Yenile': 'Refresh', 'Temizle': 'Clear', 'Campaign bölge kaynağı': 'Campaign zone source',
    'Bölgeyi oku': 'Read zone', 'Göster': 'Show', 'Mobalytics bağlantısı': 'Mobalytics link',
    'Dışa aktarımı aç': 'Open export', 'İçe aktar': 'Import', 'Mobalytics dışa aktarımı (.build / .zip)': 'Mobalytics export (.build / .zip)',
    'Modları göster': 'Show mods', 'Depo': 'Stash', 'Craft işlemleri': 'Craft actions', 'Nadirlik': 'Rarity',
    'Mevcut modlar': 'Current mods', 'Yok': 'None', 'Essence uygula': 'Apply Essence', 'Kademe': 'Tier',
    'Orb Omen': 'Orb Omen', 'Uygula': 'Apply', 'Chance sonucu': 'Chance result', 'Geri al': 'Undo',
    'Gizli mod': 'Hidden mod', 'Vazgeç': 'Cancel', 'Mod havuzu': 'Mod pool', 'Mod türü': 'Mod type',
    'Mod': 'Mod', 'Seviye': 'Level', 'Ağırlık': 'Weight',
    'Uygulama bölümleri': 'App sections', 'Tüm borsada eşya ara… (ör. Divine, rune, Tabula)': 'Search the whole market… (e.g. Divine, rune, Tabula)',
    'Eşya ara': 'Search items', 'Ekonomi kategorileri': 'Economy categories', 'Client.txt dosya yolu': 'Client.txt file path',
    'Karakter adı': 'Character name', 'Eşya sınıfı': 'Item class', 'Eşya tabanı': 'Item base', 'Eşya seviyesi': 'Item level',
    'Modlarda ara…': 'Search mods…', 'Modlarda ara': 'Search mods',
    'İşaretler': 'Markers', 'Aşama': 'Stage', 'Native rota sayacını göster / gizle': 'Show / hide the native route timer',
    'Eşya fiyatını göster / gizle': 'Show / hide the item price', 'Rota sayacı · Aç / kapat': 'Route timer · Toggle',
    'Karakter seçimi (/exit)': 'Character select (/exit)', 'Kapat': 'Close', 'Önceki rota': 'Previous route',
    'Sonraki rota': 'Next route', 'Döndür': 'Rotate', 'Campaign hedefleri': 'Campaign objectives', 'Bölge ödülleri': 'Zone rewards',
    'Client.txt bulunamadı. Ayarlar → Campaign bölümünden dosya yolunu seç.': 'Client.txt not found. Pick the file in Settings → Campaign.',
    'Yeni eşya': 'New item', 'Geri al (Ctrl+Z)': 'Undo (Ctrl+Z)', 'Eşyayı kopyala': 'Copy item', 'Geçmiş': 'History',
    'Gelişmiş form': 'Advanced form', 'Önek / sonek': 'Prefix / suffix', 'Hepsi': 'All', 'Depo sekmeleri': 'Stash tabs',
    'Bu eşya için Essence yok.': 'No Essence for this item.',
    'Görünüm': 'Appearance', 'Renk paleti': 'Colour palette', 'Gece mavisi': 'Night blue', 'Kadim (koyu altın)': 'Ancient (dark gold)', 'Campaign yazısı (XP bar)': 'Campaign text (XP bar)', 'Campaign yazısı hızlı seçim': 'Campaign text presets', 'Serbest (sürükle, daralt)': 'Free (drag, collapse)', 'Daraltılmış (yalnız bölge adı)': 'Collapsed (zone name only)', 'Serbest modda başlıktan tutup sürükle; çift tık daraltır, Ctrl + tekerlek boyutu değiştirir.': 'In free mode drag by the title; double-click collapses, Ctrl + wheel changes the size.', 'Daralt': 'Collapse', 'Genişlet': 'Expand', 'Kömür (sıcak, gece için)': 'Ember (warm, for night)',
    'Yosun (yumuşak yeşil)': 'Moss (soft green)', 'Yüksek kontrast': 'High contrast', 'Yazı tipi': 'Font', 'Verdana (en okunaklı)': 'Verdana (most legible)',
    'Uygulama yazı boyutu': 'App text size', 'Overlay yazı boyutu': 'Overlay text size', 'Uygulama saydamlığı': 'App transparency',
    'Görünümü sıfırla': 'Reset appearance', 'Menüyü daralt': 'Collapse menu', 'Lig, kurlar, favoriler ve oturum özetin': 'League, rates, favourites and your session',
    'Overlay, kısayol, görünüm ve bildirimler': 'Overlays, shortcuts, appearance and notifications',
    'Campaign zemini': 'Campaign background', 'Campaign hızlı seçim': 'Campaign quick presets', 'Campaign haritası · Göster / gizle': 'Campaign map · Show / hide',
    'Harita': 'Map', 'Zemin saydamlığı': 'Background opacity', 'Haritayı göster / gizle': 'Show / hide map',
    'Kayıt yok.': 'No entries.', 'Dil': 'Language', 'Arayüz ölçeği': 'Interface scale', 'Overlay ölçeği': 'Overlay scale',
    'Regex Oluşturucu': 'Regex Builder', 'Bölge': 'Zone', 'ölüm': 'deaths', 'fiyat yok': 'no price', 'kuru yok': 'no rate',
    'Tarifi yok.': 'No recipe.', 'Daha fazla göster': 'Show more', 'boş': 'empty', 'Tüm eşyalar': 'All items',
    'Dosya çok büyük.': 'File is too large.', 'Kalıcı ödül': 'Permanent reward', 'Ödül': 'Reward', 'Rota işaretleri': 'Route markers',
    'Sürüm takvimi ve Stash indirimi': 'Release calendar and Stash sale', 'Canlı ilanları getir': 'Fetch live listings',
    'Bu aramayı Trade’de aç': 'Open this search in Trade', 'Dil ve ölçek': 'Language and scale', 'Türkçe': 'Turkish',
    'Güncelleme': 'Update', 'Güncellemeyi denetle': 'Check for updates', 'Sürüm sayfasını aç': 'Open release page',
    'Rune-Ninja · Ekranı tara (Ctrl+Alt+R)': 'Rune-Ninja · Scan screen (Ctrl+Alt+R)', 'Bildirim sesleri': 'Notification sounds',
    'Sesleri aç': 'Enable sounds', 'Ses seviyesi': 'Volume', 'Dinle': 'Listen', 'Sessiz': 'Silent',
    'Klasik': 'Classic', 'Rahatlatıcı': 'Relaxing', 'Gotik': 'Gothic',
    'Ticaret fısıltısı geldi': 'Trade whisper received', 'Biri eşyanı satın almak istediğini yazınca.': 'When someone whispers to buy your item.',
    'Alıcı bölgene girdi': 'Buyer joined your area', 'Fısıltı atan alıcı saklanağına ya da bulunduğun bölgeye girince.': 'When the buyer who whispered enters your hideout or area.',
    'Stash indirimi başladı': 'Stash sale started', 'poe2db sayacındaki stash sekmesi indirimi başlayınca.': 'When the stash tab sale on the poe2db countdown begins.',
    'en düşük değer': 'minimum value', 'en yüksek değer': 'maximum value', 'Resmî Trade sorgulanıyor…': 'Querying official Trade…',
    'en düşük': 'lowest', 'Notable ara': 'Search notables', 'Duygulardan bul': 'Find by emotions',
    'favorilerden çıkar': 'remove from favorites', 'favorilere ekle': 'add to favorites',
    'Yıldızla işaretlediğin eşyalar burada görünür.': 'Items you star show up here.', 'Aramana uyan eşya bulunamadı.': 'No items match your search.',
    'Bölge bulunamadı.': 'Zone not found.', 'Maxroll yükleniyor…': 'Loading Maxroll…', 'Silah seti': 'Weapon set',
    'Fiyat bulunamadı': 'Price not found', 'Metni seçip Ctrl+C ile kopyala.': 'Select the text and copy it with Ctrl+C.',
    'Trade özellikleri kopyalandı.': 'Trade properties copied.', 'Metin seçildi, Ctrl+C ile kopyala.': 'Text selected, copy it with Ctrl+C.',
    'Kısayol kaydedildi. Exile Desk yeniden açılınca etkinleşir.': 'Shortcut saved. It takes effect when Exile Desk restarts.',
    'Mobalytics build dosyası otomatik indiriliyor…': 'Downloading the Mobalytics build file automatically…',
    'Dışa aktarım bekleme süresi doldu. İndirdiğin dosyayı seçerek içe aktarabilirsin.': 'Export timed out. You can import the downloaded file instead.',
    'Kısayol sonraki rota sayacı açılışında etkinleşir.': 'The shortcut takes effect the next time the route timer opens.',
    'Şeffaflık sonraki rota sayacı açılışında etkinleşir.': 'Opacity takes effect the next time the route timer opens.',
    'Rota sayacı hazır. Görmek için kısayola bas.': 'Route timer is ready. Press the shortcut to show it.',
    'Kısayol Exile Desk yeniden açılınca etkinleşir.': 'The shortcut takes effect when Exile Desk restarts.',
    'Bölge rehberi yüklenemedi.': 'Could not load the zone guide.', 'Eşya bilgisi yükleniyor…': 'Loading item info…',
    'Canlı ilanları resmî Trade’de ara.': 'Search live listings on official Trade.', 'Oyun içi overlay’ler': 'In-game overlays',
    'Kısayollar overlay’i': 'Shortcuts overlay', 'Fiyatı bilinen eşya okunamadı': 'No priced item was read',
  };
  const patterns = [
    [/^Fiyat alınamadı(.*)$/, 'Could not load prices$1'],
    [/^Önbellekteki fiyatlar$/, 'Cached prices'],
    [/^Veri (\d+) saat eski$/, 'Data is $1 hours old'],
    [/^(\d+) saat eski$/, '$1 hours old'],
    [/^(.*) sonra biter$/, 'ends in $1'],
    [/^Takvim alınamadı: (.*)$/, 'Calendar unavailable: $1'],
    [/^Yeni sürüm var: (.*)$/, 'New version available: $1'],
    [/^Instilling verisi yüklenemedi: (.*)$/, 'Could not load Instilling data: $1'],
    [/^(\d+) özellik Trade listesinde bulunamadı$/, '$1 properties not found in the Trade list'],
    [/^(.*) filtresini kullan$/, 'use $1 filter'],
  ];
  const attributes = ['placeholder', 'aria-label', 'title'];
  let observer;

  // In-game overlay windows (price check, campaign, menu).
  Object.assign(english, {
    'Build Planner’a aktar': 'Import to Build Planner', 'Build Planner’a aktarıldı.': 'Imported to Build Planner.',
    'Aktarılacak skill içeren aşama yok.': 'No stage with skills to import.',
    'Lig mekaniği': 'League mechanic', 'ortanca': 'median', 'ilan': 'listings', 'Küçült': 'Smaller', 'Büyüt': 'Larger',
    'Campaign haritası boyutu': 'Campaign map size', 'Skill Gems boyutu': 'Skill Gems size', 'Kısayollar boyutu': 'Shortcuts size',
    'Fiyat kontrolü boyutu': 'Price check size', 'Eşya kartı boyutu': 'Item card size', 'Overlay menüsü boyutu': 'Overlay menu size', 'Bölge başına yalnızca bir kez verilir.': 'Given only once per zone.',
    'Anında satın al': 'Instant buy', 'Anında + şahsen': 'Instant + in person', 'Çevrimiçi (şahsen)': 'Online (in person)',
    'İlan durumu': 'Listing status', 'Ara': 'Search', 'Trade’de aç': 'Open in Trade', 'Fiyat kontrolü ayarları': 'Price check settings',
    'Campaign rotası': 'Campaign route', 'Rota bilgisi yok': 'No route info', 'Bozulmuş': 'Corrupted',
    'Client.txt’den bölge bekleniyor…': 'Waiting for the zone from Client.txt…',
    'Opsiyonel': 'Optional', 'Opsiyonel pasif': 'Optional passive',
    'Build Planner’da skill içeren bir build içe aktar.': 'Import a build with skills in Build Planner.',
    'İlvl ≥': 'iLvl ≥', 'Kalite ≥': 'Quality ≥', 'Soket ≥': 'Sockets ≥', 'Gem sv. ≥': 'Gem lvl ≥',
    'Bozulmuş: fark etmez': 'Corrupted: any', 'Bozulmuş: evet': 'Corrupted: yes', 'Bozulmuş: hayır': 'Corrupted: no',
    'Alt sınır: eşyadaki değerin yüzdesi (0 = sınırsız, 100 = aynı değer)': 'Minimum: percent of the item’s value (0 = no limit, 100 = same value)',
    'Trade listesinde yok': 'Not in the Trade list', 'Her rün ayrı seçilir': 'Each rune is chosen separately',
    'Tüm modların alt sınırı': 'Minimum for all mods',
    'Seçili tüm modların alt sınırını eşyadaki değerin yüzdesi olarak ayarlar': 'Sets the minimum of all selected mods as a percent of the item’s value',
    'Seçili modların hepsi': 'All selected mods', 'Seçili modlardan en az': 'At least this many selected mods',
    'Hepsini seç': 'Select all', 'Aranabilir mod yok.': 'No searchable mods.',
    'Varsayılanlar (yeni eşyada geçerli)': 'Defaults (apply to new items)', 'En düşük değer = eşyadaki değerin': 'Minimum value = item value ×',
    'En yüksek değer (0 = boş)': 'Maximum value (0 = none)', 'Hesap başına tek ilan': 'One listing per account',
    'Taban türüyle ara (kapalıysa kategori)': 'Search by base type (category when off)', 'İlvl filtresi açık': 'iLvl filter on',
    'Seviye gereksinimi filtresi açık': 'Level requirement filter on', 'Kalite filtresi açık': 'Quality filter on',
    'Soket filtresi açık': 'Socket filter on', 'Bozulmuşluk eşyaya göre': 'Corruption follows the item', 'Listelenme': 'Listed',
    'Her zaman': 'Any time', 'Son 1 gün': 'Last 1 day', 'Son 3 gün': 'Last 3 days', 'Son 1 hafta': 'Last 1 week', 'Son 2 hafta': 'Last 2 weeks',
    'Otomatik seçilen mod türleri': 'Auto-selected mod types', 'Bu eşyaya uygula': 'Apply to this item', 'Ayarları sıfırla': 'Reset settings',
    '7 gün': '7 days', 'Veri yok': 'No data', 'Aranıyor…': 'Searching…', 'Fiyat': 'Price', 'İlvl': 'iLvl', 'Süre': 'Age', 'Satıcı': 'Seller',
    'Eşyayı oyundaki gibi göster': 'Show the item as it appears in game', 'Trade’de aç ↗': 'Open in Trade ↗',
    'Bu satıcının ilanını resmî Trade sitesinde aç': 'Open this seller’s listing on the official Trade site',
    'bilinmeyen hata': 'unknown error', 'Eşya çözümlenemedi.': 'Could not parse the item.', 'Fiyat penceresi kapalı': 'Price window is closed',
    'Eşya okunamadı: oyunda imleç bir eşyanın üstündeyken Ctrl+Alt+D’ye bas.': 'Could not read the item: press Ctrl+Alt+D while hovering an item in game.',
    'Eşya okunamadı: imleç bir eşyanın üstündeyken kısayola bas.': 'Could not read the item: press the shortcut while hovering an item.',
    'Önce Path of Exile 2 penceresine geç.': 'Switch to the Path of Exile 2 window first.',
  });
  Object.assign(english, window.i18nExtra);
  Object.assign(english, {
    'Canlı ilanlar için resmî Trade’i aç.': 'Open the official Trade site for live listings.',
    'Build indirilemedi. Mobalytics sayfasındaki Download Build File ile indirip dosyayı seçerek içe aktarabilirsin.': 'Could not download the build. Use Download Build File on the Mobalytics page and import the file instead.',
    'Lig seçilmedi ya da çok fazla mod seçildi': 'No league selected or too many modifiers selected',
    'Mobalytics PoE2 build bağlantısı yapıştır (…/poe-2/builds/… ya da …/poe-2/profile/…/builds/…)': 'Paste a Mobalytics PoE2 build link (…/poe-2/builds/… or …/poe-2/profile/…/builds/…)',
    'Rün': 'Rune', 'bilinmeyen hata': 'unknown error', 'Bilinmeyen hata': 'Unknown error', 'Güncelle ve yeniden başlat': 'Update and restart', '⬇ Güncelleme var': '⬇ Update available',
    "10'un katına yuvarla (kodu kısaltır)": 'Round to multiples of 10 (shorter code)',
  });
  // Rust komutlarından gelen İngilizce hatalar: Türkçe arayüzde Türkçe gösterilir.
  const turkish = {
    'Path of Exile 2 must be the active window': 'Path of Exile 2 aktif pencere olmalı',
    'Not an item: copy it in game with Ctrl+C': 'Eşya değil: oyunda Ctrl+C ile kopyala',
    'Empty item text': 'Eşya metni boş', 'Item text is too large': 'Eşya metni çok uzun',
    'Missing item name': 'Eşya adı eksik', 'Missing item rarity': 'Eşya nadirliği eksik', 'Missing item base': 'Temel eşya eksik',
    'Missing league or item base': 'Lig ya da temel eşya eksik', 'Invalid league': 'Geçersiz lig', 'League is not available': 'Bu lig kullanılamıyor',
    'Invalid trade URL': 'Geçersiz Trade bağlantısı', 'Screen capture failed': 'Ekran görüntüsü alınamadı', 'Monitor not found': 'Monitör bulunamadı',
    'Enter a character name': 'Karakter adı yaz', "Load the current league's prices first": 'Önce güncel ligin fiyatlarını yükle',
    "Select the absolute path to the game's Client.txt": 'Oyunun Client.txt dosyasının tam yolunu seç',
    'Economy snapshot is missing': 'Ekonomi verisi yok', 'Economy snapshot is incomplete or invalid': 'Ekonomi verisi eksik ya da bozuk',
    'Snapshot belongs to another league': 'Veri başka bir lige ait', 'Cache directory unavailable': 'Önbellek klasörü kullanılamıyor',
    'Config directory unavailable': 'Ayar klasörü kullanılamıyor', 'Missing shortcut settings directory': 'Kısayol ayar klasörü yok',
    'Choose a letter different from the price shortcut': 'Fiyat kısayolundan farklı bir harf seç',
    'Choose a letter different from the route timer shortcut': 'Rota zamanlayıcı kısayolundan farklı bir harf seç',
    'Choose an A–Z key that is not used by price check or the route timer': 'Fiyat kontrolü ya da rota zamanlayıcının kullanmadığı bir A–Z tuşu seç',
    'Opacity must be between 0 and 100': 'Saydamlık 0 ile 100 arasında olmalı',
    'Invalid Maxroll URL': 'Geçersiz Maxroll bağlantısı', 'Invalid Mobalytics URL': 'Geçersiz Mobalytics bağlantısı',
    'Paste a Maxroll PoE2 planner link containing a build ID': 'Build kimliği içeren bir Maxroll PoE2 planner bağlantısı yapıştır',
    'Maxroll planner data unavailable': 'Maxroll planner verisi alınamadı', 'Maxroll page is too large': 'Maxroll sayfası çok büyük',
    'Invalid Maxroll build data': 'Maxroll build verisi geçersiz', 'Maxroll planner has no readable skills or equipment': 'Maxroll planner’da okunabilir skill ya da ekipman yok',
    'Build has no readable skills or equipment': 'Build’de okunabilir skill ya da ekipman yok', 'Archive has no readable build stages': 'Arşivde okunabilir build aşaması yok',
    'Expected build stages': 'Build aşamaları bekleniyordu', 'Invalid text export': 'Geçersiz metin dışa aktarımı',
    'Build export is too large': 'Build dosyası çok büyük', 'Build overlay data is too large': 'Build overlay verisi çok büyük',
    'Mobalytics download did not finish': 'Mobalytics indirmesi tamamlanmadı', 'Mobalytics import closed': 'Mobalytics içe aktarma penceresi kapatıldı',
    'Release has no page': 'Sürümün sayfası yok', 'Release has no tag': 'Sürümün etiketi yok',
    'Unknown overlay': 'Bilinmeyen overlay', 'Already up to date': 'Zaten güncelsin', 'Release has no update package': 'Sürümde güncelleme paketi yok',
    'Release has no checksum file': 'Sürümde doğrulama (SHA-256) dosyası yok', 'Update package checksum does not match': 'Güncelleme paketi doğrulanamadı (SHA-256 uyuşmuyor)',
    'Update package is too large': 'Güncelleme paketi çok büyük', 'Invalid update package': 'Güncelleme paketi bozuk', 'Update package has no ExileDesk-Rust.exe': 'Güncelleme paketinde ExileDesk-Rust.exe yok', 'Unknown error': 'Bilinmeyen hata',
  };
  patterns.push(
    [/^(\d+) ilan · örnek (\d+)(.*)$/, '$1 listings · sample $2$3'], [/^örnek (\d+)$/, 'sample $1'],
    [/^ExileDesk-RouteTimer\.exe bulunamadı: (.+) klasörüne koy$/, 'ExileDesk-RouteTimer.exe not found: put it in $1'],
    [/^Otomatik · (.+)$/, 'Automatic · $1'],
    [/^Rünler \((\d+)\)$/, 'Runes ($1)'], [/^Rün (\d+)$/, 'Rune $1'], [/^Aşama (\d+)$/, 'Stage $1'],
    [/^Ad: (.*)$/, 'Name: $1'], [/^Taban: (.*)$/, 'Base: $1'], [/^Kategori: (.*)$/, 'Category: $1'],
    [/^Bu seviye için veri yok \(no data\)\.$/, 'No data for this level.'], [/^Bu tier için veri yok \(no data\)\.$/, 'No data for this tier.'],
    [/^(\d+) adet: (.*)$/, '$1 pcs: $2'], [/^Birim fiyat: (.*)$/, 'Unit price: $1'], [/^hacim (.*)$/, 'volume $1'],
    [/^(\d+) ilan$/, '$1 listings'], [/^en düşük (.*)$/, 'lowest $1'], [/^ortanca (.*)$/, 'median $1'],
    [/^Trade araması başarısız: (.*)$/, 'Trade search failed: $1'], [/^Eşya çözümlenemedi: (.*)$/, 'Could not parse the item: $1'],
    [/^Fiyat kontrolü hatası: (.*)$/, 'Price check error: $1'], [/^(\d+) eşya$/, '$1 items'],
    [/^(\d+) dk$/, '$1 min'], [/^(\d+) sa$/, '$1 h'], [/^(\d+) g$/, '$1 d'],
    [/^tamamlandı$/, 'complete'],
    [/^(\d+)\/(\d+) adım$/, '$1/$2 steps'],
    [/^(\d+\/\d+) pasif \+ ascendancy puanı$/, '$1 passive + ascendancy points'],
    [/^(\d+\/\d+) ödül$/, '$1 rewards'],
    [/^(\d+) adım işaretlendi\.$/, '$1 steps marked.'],
    [/^(.*) checklist’te yok\.$/, '$1 is not in the checklist.'],
    [/^(.*) bölgesinden önceki (\d+) adım tamamlandı olarak işaretlensin mi\?$/, 'Mark the $2 steps before $1 as complete?'],
    [/^(\d+) tarif oyunun kendi dosyalarından\. Fiyatlar Ekonomi sayfasındaki borsa verisinden\.$/, "$1 recipes from the game's own files. Prices from the Economy page."],
    [/^Regex Oluşturucu açılamadı: (.*)$/, 'Could not open Regex Builder: $1'],
  );

  const language = () => localStorage.getItem('language') === 'en' ? 'en' : 'tr';
  const translateSegment = segment => {
    const trimmed = segment.trim();
    if (!trimmed) return segment;
    if (language() !== 'en') {
      const tr = turkish[trimmed] ?? (trimmed.includes(': ') && turkish[trimmed.slice(trimmed.lastIndexOf(': ') + 2)]
        ? trimmed.slice(0, trimmed.lastIndexOf(': ') + 2) + turkish[trimmed.slice(trimmed.lastIndexOf(': ') + 2)] : null);
      return tr ? segment.replace(trimmed, tr) : segment;
    }
    const exact = english[trimmed];
    if (exact) return segment.replace(trimmed, exact);
    for (const [pattern, replacement] of patterns) {
      if (pattern.test(trimmed)) {
        const out = trimmed.replace(pattern, replacement);
        const cut = out.lastIndexOf(': ');
        const tail = cut >= 0 && english[out.slice(cut + 2)];
        return segment.replace(trimmed, tail ? out.slice(0, cut + 2) + tail : out);
      }
    }
    const cut = trimmed.lastIndexOf(': ');
    if (cut > 0 && english[trimmed.slice(0, cut + 1)] && english[trimmed.slice(cut + 2)]) {
      return segment.replace(trimmed, english[trimmed.slice(0, cut + 1)] + ' ' + english[trimmed.slice(cut + 2)]);
    }
    return segment;
  };
  const translate = text => (text.includes(' · ') && !english[text.trim()]
    ? text.split(' · ').map(translateSegment).join(' · ')
    : translateSegment(text));

  // Sonradan özellik olarak atanan metinler (placeholder, confirm) için.
  window.t = text => (language() === 'en' ? translate(text) : text);
  // Türkçe modda yalnız Rust hatalarını çevirir; ağır DOM güncellemesi yapan iframe'lerde (Craft, Regex) kapalı.
  const active = () => language() === 'en' || window.top === window;

  function apply(root) {
    if (!active()) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (['SCRIPT', 'STYLE', 'TEXTAREA'].includes(node.parentElement?.tagName)) continue;
      const translated = translate(node.nodeValue);
      if (translated !== node.nodeValue) node.nodeValue = translated;
    }
    if (language() !== 'en') return;
    for (const element of root.querySelectorAll?.('*') ?? []) {
      for (const name of attributes) {
        const value = element.getAttribute(name);
        const translated = value && english[value.trim()];
        if (translated) element.setAttribute(name, translated);
      }
    }
  }

  // Overlay zoom: kullanıcı ölçeği × çözünürlük (1440p = 1; laptop ekranında orantılı küçülür).
  function overlayZoom() {
    const scale = Number(localStorage.getItem('overlay-scale'));
    const user = scale >= 70 && scale <= 160 ? scale / 100 : 1;
    const auto = localStorage.getItem('overlay-auto-scale') === '0' ? 1 : Math.min(1, Math.max(0.6, screen.height / 1440));
    // Overlay başına boyut (size-<pencere>, %50–200): başlıktaki A−/A+ ya da Ayarlar.
    const label = window.__TAURI__?.webviewWindow?.getCurrentWebviewWindow?.().label;
    const own = Number(localStorage.getItem('size-' + label));
    const panel = own >= 50 && own <= 200 ? own / 100 : 1;
    return Math.round(user * auto * panel * 100) / 100;
  }
  window.overlayZoom = overlayZoom;

  function start() {
    document.documentElement.lang = language();
    const overlay = document.querySelector('#drag');
    // XP bar yazısının boyutunu Rust ayarlar (--ctext-zoom); ona body zoom uygulanmaz.
    const zoomable = overlay && window.__TAURI__?.webviewWindow?.getCurrentWebviewWindow?.().label !== 'campaign-text';
    const scale = Number(localStorage.getItem('ui-scale'));
    if (window.top === window && zoomable) document.body.style.zoom = String(overlayZoom());
    else if (window.top === window && !overlay && scale >= 70 && scale <= 160) document.body.style.zoom = String(scale / 100);
    apply(document.body);
    observer = new MutationObserver(records => {
      if (!active()) return;
      observer.disconnect();
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE) node.nodeValue = translate(node.nodeValue);
          else if (node.nodeType === Node.ELEMENT_NODE) apply(node);
        }
        if (record.type === 'characterData') record.target.nodeValue = translate(record.target.nodeValue);
      }
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    const select = document.querySelector('#language');
    if (select) {
      select.value = language();
      select.addEventListener('change', () => {
        localStorage.setItem('language', select.value);
        location.reload();
      });
    }
    for (const [id, key] of [['ui-scale', 'ui-scale'], ['overlay-scale', 'overlay-scale']]) {
      const slider = document.getElementById(id);
      if (!slider) continue;
      slider.value = localStorage.getItem(key) ?? slider.value;
      const output = slider.parentElement.querySelector('output');
      const show = () => { if (output) output.value = slider.value + '%'; };
      show();
      slider.addEventListener('input', show);
      slider.addEventListener('change', () => {
        localStorage.setItem(key, slider.value);
        if (key === 'ui-scale') document.body.style.zoom = String(slider.value / 100);
      });
    }
    for (const input of document.querySelectorAll('[data-store]')) {
      const key = input.dataset.store;
      const saved = localStorage.getItem(key);
      if (input.type === 'checkbox') input.checked = saved === null ? input.defaultChecked : saved === '1';
      else if (saved !== null) input.value = saved;
      const output = input.parentElement.querySelector('output');
      const show = () => { if (output && input.type === 'range') output.value = input.value + '%'; };
      show();
      input.addEventListener('input', show);
      input.addEventListener('change', () => localStorage.setItem(key, input.type === 'checkbox' ? (input.checked ? '1' : '0') : input.value));
    }
    window.addEventListener('storage', event => {
      if (event.key === 'language') location.reload();
      if ((event.key === 'overlay-scale' || event.key === 'overlay-auto-scale' || event.key?.startsWith('size-')) && zoomable) {
        document.body.style.zoom = String(overlayZoom());
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
