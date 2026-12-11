// Dil seçimi (Türkçe / İngilizce).
// Kaynak dil Türkçedir: koddaki her görünür metin t('Türkçe metin') ile yazılır. İngilizce seçiliyken
// js/i18n/en.js sözlüğünden karşılığı gelir; karşılığı yoksa Türkçe metin olduğu gibi kalır.
//
//   t('Giriş Yap')                       → 'Log In'
//   t('{n} yorum', { n: 3 })             → '3 comments'   (sözlükte değer işlev olabilir: v => …)
//   tx(obj, 'title')                     → İngilizcede obj.title_en (boşsa obj.title)
//
// Dil, ?lang=en|tr adres ekiyle, ya da sağ üstteki TR/EN düğmesiyle seçilir; tarayıcıda (localStorage + çerez) saklanır.
// Sunucu da çerezi okuyup sayfanın iskeletini ve hata mesajlarını aynı dilde verir.

const pick = () => {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'tr') { saveLang(q); return q; }
    if (q === 'zh') { saveLang('en'); return 'en'; }   // Çince kaldırıldı: eski bağlantılar İngilizce açılır
    const s = localStorage.getItem('wp.lang');
    if (s === 'en' || s === 'tr') return s;
    if (s === 'zh') { saveLang('en'); return 'en'; }   // önceden Çince seçmiş olan İngilizceye geçer
  } catch {}
  const c = /(?:^|;\s*)wp_lang=(en|tr|zh)/.exec(document.cookie);
  if (c && c[1] === 'zh') { saveLang('en'); return 'en'; }
  return c ? c[1] : 'tr';
};

function saveLang(l) {
  try { localStorage.setItem('wp.lang', l); } catch {}
  document.cookie = `wp_lang=${l}; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
}

export const LANG = pick();
// Çince seçeneği 27 Kas 2026'da kaldırıldı (ZH dışa aktarımı eski kod uyumu için durur, hep false)
export const ZH = false;
export const EN = LANG === 'en' || ZH;
document.documentElement.lang = ZH ? 'zh-CN' : LANG;

// İngilizce sözlük yalnızca İngilizce seçiliyse indirilir (Türkçe ziyaretçiye ek yük yok).
// Bu modülü içe aktaran her modül, sözlük gelene kadar bekler (üst düzey await).
let DICT = {};
let PATTERNS = [];
if (EN) {
  try {
    const m = await import('./i18n/en.js');
    DICT = m.default || {};
    PATTERNS = m.PATTERNS || [];
  } catch (e) { console.warn('İngilizce sözlük yüklenemedi', e); }
}

const fill = (s, v) => (v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m)) : s);

export function t(s, v) {
  if (!EN || s == null) return fill(s, v);
  const d = DICT[s];
  if (d == null) return fill(s, v);
  return typeof d === 'function' ? d(v || {}) : fill(d, v);
}

// Aynı Türkçe kelimenin bağlama göre farklı İngilizcesi: sözlükte 'bağlam|metin' anahtarı, yoksa düz metin.
//   tc('atlas', 'Genel') → 'Main'   (t('Genel') → 'General')
export function tc(ctx, s, v) {
  if (EN && DICT[ctx + '|' + s] != null) {
    const d = DICT[ctx + '|' + s];
    return typeof d === 'function' ? d(v || {}) : fill(d, v);
  }
  return t(s, v);
}

// Sunucudan ya da veritabanından gelen hazır Türkçe cümleler (bildirim başlıkları, hata mesajları…):
// önce birebir sözlük, sonra kalıplar (PATTERNS: [[/^(.+) sana mesaj gönderdi$/, '$1 sent you a message'], …]).
export function tr2en(s) {
  if (!EN || !s) return s;
  if (DICT[s] != null && typeof DICT[s] === 'string') return DICT[s];
  for (const [re, rep] of PATTERNS) if (re.test(s)) return s.replace(re, rep);
  return s;
}

// Veritabanı kaydının dile göre alanı: İngilizcede alan_en doluysa o, değilse Türkçesi.
export const tx = (o, k) => (EN && o && o[k + '_en'] ? o[k + '_en'] : o?.[k]);

export function setLang(l) {
  if (l === LANG) return;
  saveLang(l);
  const u = new URL(location.href);
  u.searchParams.delete('lang');
  location.replace(u.pathname + u.search + u.hash);
}

// Tarih/sayı biçimi için yerel ayar
export const LOCALE = ZH ? 'zh-CN' : EN ? 'en-GB' : 'tr-TR';
