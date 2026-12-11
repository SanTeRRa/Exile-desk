// Eşya Üretme Simülasyonu (/ekonomi/zanaat, Araçlar menüsü; herkese açık): temel eşya seç, orb ve Essence bas, sonucu oyundaki gibi gör.
// Veri: data/craft-index.json + data/craft-<tür>.json (tools/build_craft.py; RePoE + poe2db ağırlıkları).
// Olasılıklar poe2db referans alınarak yaklaşıktır (modların gerçek ağırlıkları oyun dosyalarında yok).
import { DATA } from './content.js';
import { t } from './i18n.js';

// ---------------------------------------------------------------- oyun kuralları
const MAX_SIDE = { normal: 0, magic: 1, rare: 3 };
// orb: ad -> { taban, kademe (0 normal, 1 Greater, 2 Perfect), en düşük mod seviyesi }
const ORB_DEF = [
  ['trans', ['Orb of Transmutation', 'Greater Orb of Transmutation', 'Perfect Orb of Transmutation'], [0, 44, 70]],
  ['aug', ['Orb of Augmentation', 'Greater Orb of Augmentation', 'Perfect Orb of Augmentation'], [0, 44, 70]],
  ['regal', ['Regal Orb', 'Greater Regal Orb', 'Perfect Regal Orb'], [0, 35, 50]],
  ['alch', ['Orb of Alchemy'], [0]],
  ['exalt', ['Exalted Orb', 'Greater Exalted Orb', 'Perfect Exalted Orb'], [0, 35, 50]],
  ['chaos', ['Chaos Orb', 'Greater Chaos Orb', 'Perfect Chaos Orb'], [0, 35, 50]],
  ['annul', ['Orb of Annulment'], [0]],
  ['divine', ['Divine Orb'], [0]],
  ['fract', ['Fracturing Orb'], [0]],
  ['chance', ['Orb of Chance'], [0]],
  ['vaal', ['Vaal Orb'], [0]],
];
// Basit seviyede görünen orb'lar (İleri seviye: hepsi + Greater/Perfect, Omen, Essence, Abyss, hedef planı)
const BASIC_ORBS = new Set(['trans', 'aug', 'regal', 'alch', 'exalt', 'chaos', 'annul', 'divine', 'vaal', 'chance']);
// Abyss kemikleri: Gnawed = eşya seviyesi en fazla 64, Ancient = en düşük mod seviyesi 40
const BONE_TIERS = [['Gnawed', 0, 64], ['Preserved', 0, 0], ['Ancient', 40, 0]];
const LORD_CLS = { Ulaman: 'ul', Amanamu: 'am', Kurgal: 'ku' };
// Omen'ler: etkinleştirilir, ilgili orb basılınca o orb'u değiştirir ve harcanır (oyundaki gibi envanterde durur)
// etki: add = yalnız o taraf eklenir, n = kaç mod, homog = eşyadaki bir modla aynı türden, rem = yalnız o taraftan silinir,
// low = en düşük seviyeli mod silinir, max = Alchemy o taraftan en fazla mod verir
const OMENS = [
  ['Omen of Sinistral Exaltation', 'exalt', { add: 'p' }], ['Omen of Dextral Exaltation', 'exalt', { add: 's' }],
  ['Omen of Greater Exaltation', 'exalt', { n: 2 }], ['Omen of Homogenising Exaltation', 'exalt', { homog: 1 }],
  ['Omen of Sinistral Coronation', 'regal', { add: 'p' }], ['Omen of Dextral Coronation', 'regal', { add: 's' }], ['Omen of Homogenising Coronation', 'regal', { homog: 1 }],
  ['Omen of Sinistral Erasure', 'chaos', { rem: 'p' }], ['Omen of Dextral Erasure', 'chaos', { rem: 's' }], ['Omen of Whittling', 'chaos', { low: 1 }],
  ['Omen of Sinistral Annulment', 'annul', { rem: 'p' }], ['Omen of Dextral Annulment', 'annul', { rem: 's' }], ['Omen of Greater Annulment', 'annul', { n: 2 }],
  ['Omen of Sinistral Alchemy', 'alch', { max: 'p' }], ['Omen of Dextral Alchemy', 'alch', { max: 's' }],
  ['Omen of Sinistral Crystallisation', 'pess', { rem: 'p' }], ['Omen of Dextral Crystallisation', 'pess', { rem: 's' }],
  ['Omen of Light', 'annul', { light: 1 }], ['Omen of Corruption', 'vaal', { cor: 1 }],
  ['Omen of Sinistral Necromancy', 'bone', { add: 'p' }], ['Omen of Dextral Necromancy', 'bone', { add: 's' }],
  ['Omen of the Sovereign', 'bone', { lord: 'Ulaman' }], ['Omen of the Liege', 'bone', { lord: 'Amanamu' }], ['Omen of the Blackblooded', 'bone', { lord: 'Kurgal' }],
  ['Omen of Putrefaction', 'bone', { putre: 1 }], ['Omen of Abyssal Echoes', 'reveal', { echo: 1 }],
  ['Omen of Sanctification', 'divine', { sanct: 1 }], ['Omen of the Blessed', 'divine', { blessed: 1 }],
  ['Omen of Chaotic Rarity', 'chaos', { chaotic: 'r' }], ['Omen of Chaotic Quantity', 'chaos', { chaotic: 'q' }],
  ['Omen of Chaotic Monsters', 'chaos', { chaotic: 'm' }], ['Omen of Chaotic Effectiveness', 'chaos', { chaotic: 'e' }],
  ['Omen of Chance', 'chance', { safe: 1 }], ['Omen of the Ancients', 'chance', { anc: 1 }],
];
// harita Omen'leri: Chaos Orb haritanın tüm modlarını bu değeri vermeyen modlarla değiştirir
const CHAOTIC = { r: [/Rarity of Items/i, 'Item Rarity'], q: [/Pack size/i, 'Pack Size'], m: [/Magic and Rare Monsters|Rare Monsters have/i, 'Monster Rarity'], e: [/Effectiveness/i, 'Monster Effectiveness'] };
const OMEN_FOR = { exalt: 'Exalted Orb', regal: 'Regal Orb', chaos: 'Chaos Orb', annul: 'Orb of Annulment', alch: 'Orb of Alchemy', pess: 'Perfect Essence', divine: 'Divine Orb', chance: 'Orb of Chance',
  vaal: 'Vaal Orb', bone: 'Abyss (Desecration)', reveal: 'Well of Souls' };
const OMEN_ICON = { pess: 'Perfect Essence of the Body', bone: 'Preserved Jawbone', reveal: 'Omen of Abyssal Echoes' };
const ABYSS_OMENS = new Set(['bone', 'reveal']);
function omenShort(e, key) {
  if (e.sanct) return t('Rare eşyayı kutsar: her mod ×0.78–1.22, sonra kilitlenir');
  if (e.blessed) return t('Yalnız implicit modların değerini yeniden atar');
  if (e.chaotic) return t('Haritada tüm modları {x} vermeyen modlarla değiştirir', { x: CHAOTIC[e.chaotic][1] });
  if (e.safe) return t('Orb of Chance eşyayı yok etmez');
  if (e.anc) return t('Aynı türden rastgele bir Unique\'e çevirir');
  if (e.light) return t('Yalnız Abyss modunu siler');
  if (e.cor) return t('Her zaman bir değişiklik yapar');
  if (e.lord) return t('{l} modu garanti', { l: e.lord });
  if (e.putre) return t('Kırık dışındaki tüm modları siler, en fazla gizli modu ekler ve bozar');
  if (e.echo) return t('Seçenekleri bir kez yeniden çeker');
  if (e.n === 2) return key === 'annul' ? t('İki mod siler') : t('İki mod ekler');
  if (e.homog) return t('Aynı türden mod ekler');
  if (e.add) return e.add === 'p' ? t('Yalnız ön ek ekler') : t('Yalnız son ek ekler');
  if (e.rem) return e.rem === 'p' ? t('Yalnız ön ek siler') : t('Yalnız son ek siler');
  if (e.low) return t('En düşük seviyeli modu siler');
  if (e.max) return e.max === 'p' ? t('En fazla ön ek verir') : t('En fazla son ek verir');
  return '';
}
const OMEN_INFO = {
  exalt: t('Bir sonraki Exalted Orb\'u değiştirir.'), regal: t('Bir sonraki Regal Orb\'u değiştirir.'), chaos: t('Bir sonraki Chaos Orb\'u değiştirir.'),
  annul: t('Bir sonraki Orb of Annulment\'ı değiştirir.'), alch: t('Bir sonraki Orb of Alchemy\'yi değiştirir.'), pess: t('Bir sonraki Perfect Essence\'i değiştirir (sileceği modu seçer).'),
  vaal: t('Bir sonraki Vaal Orb\'u değiştirir.'), divine: t('Bir sonraki Divine Orb\'u değiştirir.'), chance: t('Bir sonraki Orb of Chance\'ı değiştirir.'), bone: t('Bir sonraki Abyss kemiğini (Desecration) değiştirir.'), reveal: t('Bir sonraki gizli modu açışını (Well of Souls) değiştirir.'),
};
const ORB_INFO = {
  trans: t('Normal (beyaz) eşyayı Magic (mavi) yapar ve 1 rastgele mod ekler.'),
  aug: t('Magic eşyaya 1 rastgele mod daha ekler (Magic eşya en fazla 1 ön ek + 1 son ek taşır).'),
  regal: t('Magic eşyayı Rare (sarı) yapar ve 1 rastgele mod ekler; mevcut modlar kalır.'),
  alch: t('Normal ya da Magic eşyayı Rare yapar ve 4 rastgele mod verir; eski modlar silinir.'),
  exalt: t('Rare eşyaya 1 rastgele mod ekler (Rare en fazla 3 ön ek + 3 son ek taşır).'),
  chaos: t('Rare eşyadan rastgele 1 modu siler ve yerine rastgele 1 mod ekler.'),
  annul: t('Eşyadan rastgele 1 modu siler.'),
  divine: t('Eşyadaki modların sayısal değerlerini yeniden atar; modlar değişmez.'),
  fract: t('En az 4 modlu Rare eşyada rastgele 1 modu kırar (fractured): o mod artık silinemez ve değişmez.'),
  chance: t('Normal (beyaz) eşyayı ya bu temel eşyanın Unique\'lerinden birine çevirir ya da yok eder (oyun şansı açıklamaz).'),
  vaal: t('Eşyayı bozar (Corrupted): sonuç rastgeledir ve bozulan eşyaya artık hiçbir orb basılamaz.'),
};
const BONE_INFO = { Jawbone: t('Rare silah ya da sadağa gizli bir Abyss modu ekler.'), Rib: t('Rare zırha gizli bir Abyss modu ekler.'), Collarbone: t('Rare muska, yüzük ya da kemere gizli bir Abyss modu ekler.') };
const TIER_LABEL = [t('Normal'), 'Greater', 'Perfect'];
const RARE_A = ['Agony', 'Apocalypse', 'Armageddon', 'Beast', 'Behemoth', 'Blight', 'Blood', 'Bramble', 'Brimstone', 'Brood', 'Carrion', 'Cataclysm', 'Chimeric',
  'Corpse', 'Corruption', 'Damnation', 'Death', 'Demon', 'Dire', 'Dragon', 'Dread', 'Doom', 'Dusk', 'Eagle', 'Empyrean', 'Fate', 'Foe', 'Gale', 'Ghoul', 'Gloom',
  'Glyph', 'Golem', 'Grim', 'Hate', 'Havoc', 'Honour', 'Horror', 'Hypnotic', 'Kraken', 'Loath', 'Maelstrom', 'Mind', 'Miracle', 'Morbid', 'Oblivion', 'Onslaught',
  'Pain', 'Pandemonium', 'Phoenix', 'Plague', 'Rage', 'Rapture', 'Rune', 'Skull', 'Sol', 'Soul', 'Sorrow', 'Spirit', 'Storm', 'Tempest', 'Torment', 'Vengeance',
  'Victory', 'Viper', 'Vortex', 'Woe', 'Wrath'];
const RARE_B = ['Bane', 'Bite', 'Grasp', 'Mark', 'Song', 'Ward', 'Veil', 'Spiral', 'Coil', 'Knot', 'Twine', 'Brand', 'Guard', 'Shell', 'Hold', 'Clasp', 'Fang',
  'Thirst', 'Call', 'Cry', 'Scream', 'Roar', 'Gaze', 'Heart', 'Horn', 'Wing', 'Shroud', 'Cloak', 'Grip', 'Spike', 'Edge', 'Needle', 'Star', 'Whorl', 'Weaver'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const RANGE_RE = /\((-?[\d.]+)-(-?[\d.]+)\)/g;

// mod değerleri: metindeki her (a-b) aralığından rastgele bir değer
function rollVals(text) {
  const out = [];
  for (const m of text.matchAll(RANGE_RE)) {
    const a = +m[1], b = +m[2], dec = /\./.test(m[1] + m[2]);
    const v = dec ? Math.round((a + Math.random() * (b - a)) * 100) / 100 : Math.floor(a + Math.random() * (b - a + 1));
    out.push(v);
  }
  return out;
}
const fillVals = (text, vals) => { let i = 0; return text.replace(RANGE_RE, () => `\u0001${vals[i++] ?? ''}\u0002`); };
const fmtRange = text => text.replace(RANGE_RE, (_, a, b) => `(${a}–${b})`);

// Simülatör sekmesi şimdilik deneme: site sahibi (GOJO, kullanıcı id 10) ve onaylı içerik üreticileri görür (28 Kas 2026).
// Diğer yöneticiler görmez. Herkese açılınca simOk'u değiştir.
const SIM_OWNER = 10;
export async function craftPage(view, x, seq) {
  const simOk = () => true;   // Exile Desk uygulamasi: Simulator herkese acik
  const esc = s => x.esc(s ?? '');
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const IC = { undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4v4.6h4.6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>', paste: '<rect x="6" y="4" width="12" height="17" rx="1"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>', play: '<path d="M7 5l12 7-12 7z"/>', check: '<path d="m5 12 5 5 9-10"/>', coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>' };
  view.innerHTML = `<section class="section"><div class="wrap">${x.loading ? x.loading() : ''}</div></section>`;
  let idx;
  try { idx = await (await fetch(DATA + 'craft-index.json')).json(); } catch { idx = null; }
  if (seq !== x.seq()) return;
  if (!idx) { view.innerHTML = `<section class="section"><div class="wrap"><div class="err-box"><b>${t('Simülasyon verisi yüklenemedi')}</b></div></div></section>`; return; }
  const CUR = idx.cur || {};
  // ek mod kaynakları (poe2db: Soul Core etkileri, Orb of Sacrifice, Breach): ad ve ikon; listede yalnız bilgi olarak gösterilir
  const SRC = idx.src || {};
  const SRC_NAME = { breach_otherworldly: 'Genesis Tree: Otherworldly', breach_minion: 'Genesis Tree: Minion', breach_caster: 'Genesis Tree: Caster' };
  const SRC_ICON = { corruption_upgrade: 'assets/gamedata/Art/2DItems/Currency/IncursionCraftingOrbs/IncursionCorruptionOrb1.webp' };
  const srcName = k => SRC_NAME[k] || SRC[k]?.t || k, srcIcon = k => SRC[k]?.i || SRC_ICON[k] || '';
  const GROUPS = [['weapon', t('Silahlar')], ['armour', t('Zırhlar')], ['offhand', t('Yan el')], ['jewellery', t('Takılar')], ['jewel', t('Mücevher')],
    ['flask', t('İksir ve Tılsım')], ['map', t('Harita')]];

  // ---- fiyatlar (Ekonomi sayfasının verisi; Exalted cinsinden)
  const price = {}; let divRate = 0, tradeLeague = '';
  (async () => {
    try {
      const ov = await x.economy();
      tradeLeague = ov.league || '';
      for (const it of ov.items) if (it.price) price[it.name] = it.price;
      divRate = ov.rates?.divine || 0;
      if (seq === x.seq()) { paintShelf(); paintSpend(); simPaint(); }
    } catch { /* fiyatsız da çalışır */ }
  })();
  const fmtEx = p => (!p ? '' : divRate && p >= divRate ? `${(p / divRate).toFixed(p / divRate < 10 ? 1 : 0)} div` : p >= 10 ? `${Math.round(p)} ex` : p >= 1 ? `${p.toFixed(1)} ex` : `${p.toFixed(2)} ex`);

  // ---- durum
  const store = { get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* kapalı */ } } };
  const saved = Object.assign(store.get('wp.craft.v1') || {}, { view: 'sim' });   // uygulamada her açılışta Simülatör
  const S = { grp: saved.grp || 'jewellery', cls: saved.cls || 'belt', base: saved.base || null, ilvl: Math.max(1, Math.min(86, +saved.ilvl || 82)), q: 0, ptier: 0, mq: '', adv: !!saved.adv, view: ['an', 'guide'].includes(saved.view) || (saved.view === 'sim' && simOk()) ? saved.view : 'craft' };
  if (!GROUPS.some(g => g[0] === S.grp)) S.grp = 'jewellery';
  const ptier = () => (S.adv ? S.ptier : 0);
  // seçili türün kuralları (rs: Rare'de taraf başına mod, mx: en yüksek nadirlik, map: harita, bone: Abyss kemiği)
  const cls = () => idx.classes.find(c => c.id === S.cls) || {};
  const isMap = () => !!cls().map, magicOnly = () => cls().mx === 'magic';
  const maxSide = (r, it) => (it?.nolimit ? 99 : r === 'rare' ? (cls().rs || 3) : MAX_SIDE[r]);
  const newItem = b => ({ base: b, ilvl: isMap() ? b.il || S.ilvl : S.ilvl, rarity: 'normal', mods: [], name: '', veil: [], enc: null, sock: 0, q: 0, cor: false });
  let D = null;           // seçili türün verisi
  let item = null;        // { base, ilvl, rarity, mods:[{i, v}], name }
  let hist = [];          // geri alma: { item, spend }
  let spend = {};         // orb adı -> adet
  let log = [];           // son işlemler
  let fresh = new Set();  // yeni gelen modlar (parlama)
  let tab = 'p';          // mod listesi sekmesi
  const cache = new Map();
  const loadCls = id => (cache.has(id) ? cache.get(id) : (cache.set(id, fetch(DATA + `craft-${id}.json`).then(r => r.json())), cache.get(id)));

  // ---- yardımcılar (seçili türün verisiyle)
  const pool = () => D.pools[item.base.pool];
  const M = i => D.mods[i];
  const sideCount = (it, g) => it.mods.filter(m => M(m.i).g === g).length + (it.veil || []).filter(v => v.g === g).length;
  const room = (it, g) => sideCount(it, g) < maxSide(it.rarity, it);
  const hasGroup = (it, gr) => it.mods.some(m => M(m.i).gr === gr);
  // aynı türdeki modlar (ör. "+# to Armour") seviyeye göre: T1 en yüksek (bu temel eşyanın havuzunda).
  // Birlikte gelemezlik ise gruba göredir (gr): aynı gruptan iki mod aynı eşyada olamaz.
  const famKey = d => (d.ty || d.gr) + '|' + d.g;
  let tierOf = new Map(), famSize = new Map();
  function buildTiers() {
    tierOf = new Map(); famSize = new Map();
    const p = pool(), fam = {};
    for (const i of [...p.p, ...p.s]) (fam[famKey(M(i))] ||= []).push(i);
    for (const list of Object.values(fam)) {
      list.sort((a, b) => M(b).l - M(a).l);
      list.forEach((i, k) => { tierOf.set(i, k + 1); famSize.set(i, list.length); });
    }
  }
  function candidates(it, minLvl, sides, homog = false) {
    const p = pool(), out = [];
    const tags = homog ? new Set(it.mods.flatMap(m => M(m.i).tg || [])) : null;
    for (const g of sides) {
      if (!room(it, g)) continue;
      for (const i of p[g]) {
        const m = M(i);
        if (m.l > it.ilvl || m.l < minLvl || !(m.w > 0) || hasGroup(it, m.gr)) continue;
        if (tags && !(m.tg || []).some(tg => tags.has(tg))) continue;
        out.push(i);
      }
    }
    return out;
  }
  function weighted(list) {
    let tot = 0; for (const i of list) tot += M(i).w;
    let r = Math.random() * tot;
    for (const i of list) { r -= M(i).w; if (r <= 0) return i; }
    return list[list.length - 1];
  }
  const newMod = i => ({ i, v: rollVals(M(i).t) });
  function addRandom(it, minLvl, sides = ['p', 's'], homog = false) {
    const c = candidates(it, minLvl, sides, homog);
    if (!c.length) return null;
    const i = weighted(c); it.mods.push(newMod(i)); return i;
  }
  // silinebilir modlar: kırık (fractured) olanlar hiçbir şeyle silinmez; side: yalnız o taraf, low: en düşük seviyeli
  function removable(it, side, low, light) {
    let c = it.mods.map((m, k) => [m, k]).filter(([m]) => !m.fr && (!side || M(m.i).g === side) && (!light || m.d));
    if (low && c.length) { const mn = Math.min(...c.map(([m]) => M(m.i).l)); c = c.filter(([m]) => M(m.i).l === mn); }
    return c;
  }
  function removeOne(it, side, low, light) {
    const c = removable(it, side, low, light); if (!c.length) return null;
    return it.mods.splice(c[Math.floor(Math.random() * c.length)][1], 1)[0];
  }
  // etkin Omen'lerin bir orb'a etkisi (birden fazlası birleşir)
  let omens = new Set();
  function eff(key) {
    const e = { names: [] };
    if (!S.adv && S.view !== 'guide' && S.view !== 'sim') return e;   // Basit seviyede Omen yok (Craft Rehberi'nde ve Simülatör'de var)
    for (const [n, k, ef] of OMENS) if (k === key && omens.has(n)) { Object.assign(e, ef); e.names.push(n); }
    return e;
  }
  const rareName = () => `${pick(RARE_A)} ${pick(RARE_B)}`;
  function itemName(it) {
    if (it.uniq) return it.uniq.n;
    if (it.rarity === 'rare') return it.name;
    if (it.rarity === 'magic') {
      const p = it.mods.find(m => M(m.i).g === 'p'), s = it.mods.find(m => M(m.i).g === 's');
      return [p && M(p.i).n, it.base.n, s && M(s.i).n].filter(Boolean).join(' ');
    }
    return it.base.n;
  }

  // ---- bir orb / Essence uygulanabilir mi? (değilse nedeni)
  // haritalarda modların seviyesi yoktur: Greater / Perfect orb'un alt sınırı uygulanmaz
  const lvlOf = (key, tier) => (isMap() ? 0 : ORB_DEF.find(o => o[0] === key)[2][tier] || 0);
  function orbCheck(key, tier) {
    const it = item, minLvl = lvlOf(key, tier);
    const n = it.mods.length, e = eff(key);
    if (pool().incomplete && ['trans', 'aug', 'regal', 'alch', 'exalt', 'chaos', 'vaal'].includes(key)) {
      return t('Mod ağırlıkları eksik. Rastgele craft bu temel eşya için kapalı.');
    }
    if (it.cor) return t('Bozulmuş (Corrupted) eşya artık değiştirilemez.');
    if (it.sanct) return t('Kutsanmış (Sanctified) eşya artık değiştirilemez.');
    if (it.uniq) return t('Unique eşyalar zanaatlanamaz.');
    if (it.gone) return t('Eşya yok oldu: "Eşyayı sıfırla" ile yeni bir temel eşya al.');
    if (minLvl && it.ilvl < minLvl) return t('Eşya seviyesi en az {n} olmalı (bu orb yalnız {n}+ seviye modlar ekler).', { n: minLvl });
    if (magicOnly() && ['regal', 'alch', 'exalt', 'chaos', 'fract'].includes(key)) return t('Bu eşya türü Rare olamaz (en fazla Magic).');
    if (isMap() && key === 'fract') return t('Haritalara basılamaz.');
    switch (key) {
      case 'trans': if (it.rarity !== 'normal') return t('Yalnız Normal (beyaz) eşyaya basılır.'); break;
      case 'aug': if (it.rarity !== 'magic') return t('Yalnız Magic (mavi) eşyaya basılır.'); if (n >= 2) return t('Magic eşya dolu (1 ön ek + 1 son ek).'); break;
      case 'regal': if (it.rarity !== 'magic') return t('Yalnız Magic (mavi) eşyaya basılır.'); break;
      case 'alch': if (it.rarity === 'rare') return t('Yalnız Normal ya da Magic eşyaya basılır.'); break;
      case 'exalt': if (it.rarity !== 'rare') return t('Yalnız Rare (sarı) eşyaya basılır.'); if (!room(it, 'p') && !room(it, 's')) return t('Rare eşya dolu ({n} ön ek + {n} son ek).', { n: maxSide('rare') }); break;
      case 'chaos': if (e.chaotic && !isMap()) return t('Bu Omen yalnız haritalarda (Waystone) çalışır.');
        if (it.rarity !== 'rare') return t('Yalnız Rare (sarı) eşyaya basılır.'); if (!n) return t('Eşyada silinecek mod yok.'); break;
      case 'annul': if (it.rarity === 'normal') return t('Normal eşyada mod yok.'); if (!n) return t('Eşyada silinecek mod yok.'); break;
      case 'divine':
        if (e.blessed) { if (!it.base.imp.some(x2 => RANGE_RE.test(x2))) return t('Bu temel eşyada değeri değişen implicit mod yok.'); RANGE_RE.lastIndex = 0; break; }
        if (e.sanct && it.rarity !== 'rare') return t('Omen of Sanctification yalnız Rare eşyada çalışır.');
        if (!n) return t('Eşyada değeri değişecek mod yok.'); if (!e.sanct && !it.mods.some(m => !m.fr)) return t('Kırık modların değeri değişmez.'); break;
      case 'chance': if (isMap()) return t('Haritalara basılamaz.'); if (it.rarity !== 'normal') return t('Yalnız Normal (beyaz) eşyaya basılır.');
        if (!(e.anc ? chanceClassUniques() : (it.base.u || [])).length) return t('Bu temel eşyanın Unique\'i yok.'); break;
      case 'fract': if (it.rarity !== 'rare') return t('Yalnız Rare (sarı) eşyaya basılır.'); if (n < 4) return t('Eşyada en az 4 mod olmalı.');
        if (it.mods.some(m => m.fr)) return t('Eşyada zaten kırık bir mod var.'); break;
      case 'vaal': break;
    }
    // silme: kırık modlar ve Omen'in seçtiği taraf
    if (key === 'annul' && e.light && !removable(it, null, false, true).length && !(it.veil || []).length) return t('Eşyada Abyss modu yok (Omen of Light yalnız onu siler).');
    if (['chaos', 'annul'].includes(key) && !e.light && !removable(it, e.rem, e.low).length)
      return e.rem ? t('Bu tarafta silinebilecek mod yok (kırık modlar silinemez).') : t('Silinebilecek mod yok (kırık modlar silinemez).');
    // ekleme: Omen'in seçtiği tarafta yer ve eklenebilecek mod kalmış mı (havuz, seviye)
    if (['trans', 'aug', 'regal', 'exalt'].includes(key)) {
      const probe = { ...it, rarity: key === 'trans' ? 'magic' : key === 'regal' ? 'rare' : it.rarity, mods: it.mods };
      const sides = e.add ? [e.add] : ['p', 's'];
      if (e.add && !room(probe, e.add)) return e.add === 'p' ? t('Ön ek yerleri dolu (Omen yalnız ön ek ekletir).') : t('Son ek yerleri dolu (Omen yalnız son ek ekletir).');
      if (!candidates(probe, minLvl, sides, !!e.homog).length) return e.homog ? t('Eşyadaki modlarla aynı türden eklenebilecek mod yok.') : t('Bu eşyaya bu seviyede eklenebilecek mod kalmadı.');
    }
    return '';
  }
  function essCheck(name) {
    const e = pool().ess[name]; if (!e) return t('Bu eşyaya basılamaz.');
    if (item.cor || item.sanct || item.uniq) return item.cor ? t('Bozulmuş (Corrupted) eşya artık değiştirilemez.') : t('Bu eşya artık değiştirilemez.');
    const [i, rem] = e, m = M(i), it = item;
    if (rem) {
      if (it.rarity !== 'rare') return t('Yalnız Rare (sarı) eşyaya basılır: rastgele 1 modu silip bu modu ekler.');
      if (essRemoveFrom(name) === null) return t('Silinebilecek uygun mod yok (kırık modlar silinemez ya da Essence\'in tarafı dolu).');
    } else {
      if (it.rarity !== 'magic') return t('Yalnız Magic (mavi) eşyaya basılır: eşyayı Rare yapıp bu modu ekler.');
      if (hasGroup(it, m.gr)) return t('Eşyada aynı türden bir mod zaten var.');
    }
    return '';
  }

  // Perfect / özel Essence'in sileceği modun adayları (null: uygulanamaz)
  function essRemoveFrom(name) {
    const [i] = pool().ess[name], m = M(i), it = item, e = eff('pess');
    const same = it.mods.find(mm => M(mm.i).gr === m.gr);
    if (same?.fr) return null;
    if (same) return [same];
    if (e.rem) {
      const c = removable(it, e.rem).map(([mm]) => mm);
      if (!c.length || (e.rem !== m.g && sideCount(it, m.g) >= maxSide('rare'))) return null;
      return c;
    }
    const c = removable(it, sideCount(it, m.g) >= maxSide('rare') ? m.g : null).map(([mm]) => mm);
    return c.length ? c : (it.mods.length ? null : []);
  }

  // ---- Abyss (Desecration): kemik gizli bir mod ekler, Well of Souls'ta 3 seçenekten biri seçilerek açılır
  const boneNames = () => (cls().bone ? BONE_TIERS.map(([tr]) => `${tr} ${cls().bone}`) : []);
  const boneDef = name => BONE_TIERS.find(([tr]) => name.startsWith(tr + ' '));
  const hasAbyss = it => (it.veil || []).length > 0 || it.mods.some(m => m.d);
  function boneCheck(name) {
    const it = item, [, , maxIl] = boneDef(name), e = eff('bone');
    if (it.cor || it.sanct || it.uniq) return it.cor ? t('Bozulmuş (Corrupted) eşya artık değiştirilemez.') : t('Bu eşya artık değiştirilemez.');
    if (it.rarity !== 'rare') return t('Yalnız Rare (sarı) eşyaya basılır.');
    if (maxIl && it.ilvl > maxIl) return t('Eşya seviyesi en fazla {n} olmalı.', { n: maxIl });
    if (e.putre) return '';
    if (hasAbyss(it)) return t('Eşyada zaten bir Abyss modu var.');
    if (e.add ? !room(it, e.add) : !room(it, 'p') && !room(it, 's')) return e.add ? t('Bu tarafta boş yer yok.') : t('Eşyada boş mod yeri yok.');
    return '';
  }
  // açılınca gelebilecek modlar: eşyanın normal modları + Abyss lordlarının modları (yalnız o taraf)
  function revealPool(it, v) {
    const p = pool(), out = [];
    for (const i of [...p[v.g], ...(p.ab?.[v.g] || [])]) {
      const m = M(i);
      if (m.l > it.ilvl || m.l < v.min || !(m.w > 0) || hasGroup(it, m.gr) || (v.putre && m.ab)) continue;
      out.push(i);
    }
    return out;
  }
  function revealOptions(it, v) {
    const c = revealPool(it, v), out = [];
    if (v.lord) { const l = c.filter(i => M(i).ab === v.lord); if (l.length) out.push(weighted(l)); }
    while (out.length < 3) {
      const rest = c.filter(i => !out.some(o => M(o).gr === M(i).gr));
      if (!rest.length) break;
      out.push(weighted(rest));
    }
    return out.sort(() => Math.random() - 0.5);
  }

  // ---- uygulama
  function snapshot() { hist.push({ item: JSON.parse(JSON.stringify(item)), spend: { ...spend }, log: [...log], omens: [...omens] }); if (hist.length > 200) hist.shift(); }
  function spent(name) { spend[name] = (spend[name] || 0) + 1; }
  function apply(key, tier) {
    const why = orbCheck(key, tier); if (why) { x.toast(why, true); return; }
    if (key === 'chance') { openChance(eff('chance')); return; }
    const def = ORB_DEF.find(o => o[0] === key), name = def[1][tier], minLvl = lvlOf(key, tier), e = eff(key);
    snapshot();
    const it = item, before = new Set(it.mods.map(m => m.i)), removed = [], sides = e.add ? [e.add] : ['p', 's'];
    let note = '';
    switch (key) {
      case 'trans': it.rarity = 'magic'; addRandom(it, minLvl); break;
      case 'aug': addRandom(it, minLvl); break;
      case 'regal': it.rarity = 'rare'; it.name = rareName(); addRandom(it, minLvl, sides, !!e.homog); break;
      case 'alch':
        removed.push(...it.mods.map(m => m.i)); it.mods = []; it.rarity = 'rare'; it.name = rareName();
        if (e.max) { for (let k = 0; k < 3; k++) addRandom(it, 0, [e.max]); addRandom(it, 0, [e.max === 'p' ? 's' : 'p']); }
        else for (let k = 0; k < 4; k++) addRandom(it, 0);
        break;
      case 'exalt': for (let k = 0; k < (e.n || 1); k++) addRandom(it, minLvl, sides, !!e.homog); break;
      case 'chaos': {
        if (e.chaotic) {   // harita: tüm (kırık olmayan) modlar, o değeri vermeyen modlarla yenilenir
          const re = CHAOTIC[e.chaotic][0], keep = it.mods.filter(m => m.fr), cnt = it.mods.length - keep.length;
          removed.push(...it.mods.filter(m => !m.fr).map(m => m.i)); it.mods = keep;
          for (let k = 0; k < cnt; k++) { const c = candidates(it, minLvl, ['p', 's']).filter(i => !re.test(M(i).t)); if (!c.length) break; it.mods.push(newMod(weighted(c))); }
          note = t('{x} vermeyen modlarla yenilendi', { x: CHAOTIC[e.chaotic][1] }); break;
        }
        const r = removeOne(it, e.rem, e.low); if (r) removed.push(r.i); addRandom(it, minLvl); break;
      }
      case 'annul':
        for (let k = 0; k < (e.n || 1); k++) {
          if (e.light && !removable(it, null, false, true).length && it.veil.length) { it.veil.pop(); note = t('gizli Abyss modu silindi'); continue; }
          const r = removeOne(it, e.rem, false, e.light); if (r) removed.push(r.i);
        }
        break;
      case 'divine':
        if (e.blessed) { it.impv = it.base.imp.map(x2 => rollVals(x2)); note = t('implicit değerleri yeniden atandı'); break; }
        if (e.sanct) {   // kutsama: her modun şu anki değeri ×0.78–1.22 (0.01 adım), yukarı yuvarlanır; eşya kilitlenir
          for (const m of it.mods) m.v = m.v.map(v => Math.ceil(v * (0.78 + Math.floor(Math.random() * 45) / 100)));
          it.sanct = true; note = t('eşya kutsandı (Sanctified)'); break;
        }
        for (const m of it.mods) if (!m.fr) m.v = rollVals(M(m.i).t); if (it.enc) it.enc.v = rollVals(M(it.enc.i).t); break;
      case 'fract': { const c = it.mods.filter(m => !m.fr), m = c[Math.floor(Math.random() * c.length)]; m.fr = true; note = M(m.i).n || M(m.i).t; break; }
      case 'vaal': note = corrupt(it, e.cor, removed); break;
    }
    spent(name);
    for (const n of e.names) { spent(n); omens.delete(n); }
    after(name, before, removed, key === 'divine', e.names, key === 'fract' ? note : '', key === 'fract' ? '' : note);
  }

  // ---- Orb of Chance: sonuç oyunda rastgele ve şansı açıklanmıyor; kullanıcı olası sonuçlardan birini seçer (simülasyon şans uydurmaz)
  const chanceClassUniques = () => { const seen = new Set(), out = []; for (const b of D.bases) for (const u of b.u || []) if (!seen.has(u[0])) { seen.add(u[0]); out.push(u); } return out; };
  function openChance(e) {
    const list = e.anc ? chanceClassUniques() : (item.base.u || []);
    const m = x.modal(`<div class="list-head"><h3>${t('Orb of Chance: sonucu seç')}</h3><button data-close>×</button></div>
      <div class="cf-rvbody"><p class="cf-hint">${svg(IC.info)}<span>${e.anc ? t('Omen of the Ancients: eşya aynı türden rastgele bir Unique\'e döner. Hangisi olduğunu seç.') : t('Oyun Orb of Chance\'ın Unique çıkarma şansını açıklamaz. Bu temel eşyadan çıkabilecek Unique\'lerden birini ya da başarısız sonucu seç.')}</span></p>
      <div class="cf-chl">${list.map(([n, ic]) => `<button type="button" class="cf-chu" data-chu="${esc(n)}">${ic ? `<img src="${esc(ic)}" alt="">` : ''}<b lang="en">${esc(n)}</b></button>`).join('')}</div>
      ${e.anc ? '' : `<div class="cf-pbtns"><button type="button" class="btn ghost sm" data-chfail>${e.safe ? t('Unique olmadı (Omen of Chance: eşya kaldı)') : t('Eşya yok oldu')}</button></div>`}</div>`, 'cf-rvmodal');
    m.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (!('chu' in b.dataset) && !('chfail' in b.dataset)) return;
      snapshot();
      const before = new Set(item.mods.map(mm => mm.i)), nm = 'Orb of Chance';
      let note = '';
      if (b.dataset.chu) { const u = list.find(z => z[0] === b.dataset.chu); item.rarity = 'unique'; item.uniq = { n: u[0], i: u[1] }; item.name = u[0]; note = t('Unique oldu: {u}', { u: u[0] }); }
      else if (!e.safe) { item.gone = true; note = t('eşya yok oldu'); }
      else note = t('Unique olmadı, eşya kaldı');
      spent(nm); for (const n of e.names) { spent(n); omens.delete(n); }
      m.close(); after(nm, before, [], false, e.names, '', note);
    });
  }

  // ---- Vaal Orb: oyundaki olası sonuçlar (poe2wiki "Corrupted"); hepsi yaklaşık eşit şanslı sayılır
  const socketable = () => ['weapon', 'armour'].includes(cls().grp) || ['shield', 'buckler', 'focus'].includes(S.cls);
  function vaalOutcomes(it, always) {
    const o = [];
    if (!always) o.push(['none', t('Değişiklik olmaz (yalnız bozulur)')]);
    if (magicOnly()) { o.push(['qup', t('Kalite +10% (en fazla 23%)')], ['qdn', t('Kalite −10%')]); return o; }
    if (isMap()) {
      o.push(['tier', t('Harita kademesi 1 artar ya da azalır, modlar yeniden atanır')], ['lock', t('Bir taraf kalır, öbür taraf silinir ve aynı sayıda mod eklenir (sınırsız)')],
        ['more', t('0–4 ek mod gelir (en fazla 8 mod)')]);
      return o;
    }
    if (it.mods.some(m => !m.fr)) o.push(['reroll', t('En fazla 3 mod yeni modlara dönüşür')]);
    if ((pool().cor || []).length) o.push(['enc', t('Özel bir Vaal büyüsü (enchant) eklenir')]);
    if (S.cls === 'jewel') o.push(['addrem', t('1 mod eklenir ya da silinir (sınırı aşabilir)')]);
    else if (socketable()) o.push(['sock', t('1 yuva (soket) eklenir, sınırı aşabilir')]);
    return o;
  }
  function corrupt(it, always, removed) {
    const outs = vaalOutcomes(it, always), [k, label] = pick(outs);
    it.cor = true;
    const swapMods = n => { for (let j = 0; j < n; j++) { const r = removeOne(it); if (!r) break; removed.push(r.i); } it.nolimit = true; for (let j = 0; j < n; j++) addRandom(it, 0); delete it.nolimit; };
    switch (k) {
      case 'reroll': swapMods(1 + Math.floor(Math.random() * Math.min(3, it.mods.filter(m => !m.fr).length))); break;
      case 'enc': { const c = pool().cor.filter(i => M(i).l <= it.ilvl); if (c.length) { const i = pick(c); it.enc = { i, v: rollVals(M(i).t) }; } break; }
      case 'sock': it.sock = (it.sock || 0) + 1; break;
      case 'addrem': if (Math.random() < 0.5 && it.mods.some(m => !m.fr)) { const r = removeOne(it); if (r) removed.push(r.i); } else { it.nolimit = true; if (it.rarity === 'normal') it.rarity = 'magic'; addRandom(it, 0); delete it.nolimit; if (it.rarity === 'magic' && it.mods.length > 2) { it.rarity = 'rare'; it.name = rareName(); } } break;
      case 'qup': it.q = Math.min(23, (it.q || 0) + 10); break;
      case 'qdn': it.q = Math.max(0, (it.q || 0) - 10); break;
      case 'tier': {
        const list = D.bases, at = list.indexOf(it.base), nb = list[Math.max(0, Math.min(list.length - 1, at + (Math.random() < 0.5 ? -1 : 1)))];
        const n = it.mods.length; removed.push(...it.mods.map(m => m.i)); it.mods = []; it.base = nb; it.ilvl = nb.il || it.ilvl; buildTiers();
        for (let j = 0; j < n; j++) addRandom(it, 0);
        break;
      }
      case 'lock': {
        const keepG = Math.random() < 0.5 ? 'p' : 's', drop = it.mods.filter(m => M(m.i).g !== keepG);
        removed.push(...drop.map(m => m.i)); it.mods = it.mods.filter(m => M(m.i).g === keepG);
        it.nolimit = true; for (let j = 0; j < drop.length; j++) addRandom(it, 0, [keepG]); delete it.nolimit;
        break;
      }
      case 'more': { it.nolimit = true; if (it.rarity === 'normal' || it.rarity === 'magic') { it.rarity = 'rare'; it.name = rareName(); } const n = Math.floor(Math.random() * 5); for (let j = 0; j < n && it.mods.length < 8; j++) addRandom(it, 0); delete it.nolimit; break; }
    }
    return label;
  }

  // ---- Abyss kemiği uygula, gizli modu aç
  function applyBone(name) {
    const why = boneCheck(name); if (why) { x.toast(why, true); return; }
    snapshot();
    const it = item, [, minLvl] = boneDef(name), e = eff('bone'), before = new Set(it.mods.map(m => m.i)), removed = [];
    let note = '';
    if (e.putre) {
      // Omen of Putrefaction (poe2wiki): kırık mod kalır, kalan tüm modlar silinir ve eşyanın alabileceği en fazla sayıda gizli mod gelir
      // (genelde 6, kırık mod varsa 5); bu gizli modlar Abyss lordu modu olamaz, kemiğin en düşük mod seviyesi de hepsine uygulanmaz
      const keepFr = it.mods.filter(m => m.fr);
      removed.push(...it.mods.filter(m => !m.fr).map(m => m.i)); it.mods = keepFr; it.veil = []; it.cor = true;
      const mx = maxSide('rare');
      for (const g of ['p', 's']) { const free = mx - keepFr.filter(m => M(m.i).g === g).length; for (let k = 0; k < free; k++) it.veil.push({ g, min: 0, lord: null, putre: true }); }
      note = t('{n} gizli mod, eşya bozuldu', { n: it.veil.length });
    } else {
      const sides = e.add ? [e.add] : ['p', 's'].filter(g => room(it, g));
      it.veil.push({ g: pick(sides), min: minLvl, lord: e.lord || null });
      note = t('gizli mod eklendi');
    }
    spent(name);
    for (const n of e.names) { spent(n); omens.delete(n); }
    after(name, before, removed, false, e.names, '', note);
  }
  function openReveal(k) {
    const v = item.veil[k]; if (!v) return;
    let opts = revealOptions(item, v);
    if (!opts.length) { x.toast(t('Bu gizli mod için uygun seçenek kalmadı (eşya seviyesi ya da aynı türden modlar).'), true); return; }
    const echo = eff('reveal');
    let canEcho = echo.names.length > 0;
    const m = x.modal(`<div class="list-head"><h3>${t('Well of Souls: gizli modu aç')}</h3><button data-close>×</button></div><div class="cf-rvbody" data-rv></div>`, 'cf-rvmodal');
    const paintRv = () => {
      m.querySelector('[data-rv]').innerHTML = `<p class="cf-hint">${svg(IC.info)}<span>${t('Oyundaki gibi 3 seçenekten birini seç; seçtiğin mod eşyaya eklenir. Abyss lordlarının (Ulaman, Amanamu, Kurgal) modları yalnız bu yolla gelir.')}</span></p>
        <div class="cf-rvopts">${opts.map(i => { const d = M(i), tier = tierOf.get(i);
          return `<button type="button" class="cf-rvo ${d.ab ? 'lord ' + LORD_CLS[d.ab] : ''}" data-rvpick="${i}"><span class="cf-aff ${d.g}">${d.g === 'p' ? t('Ö') : t('S')}</span>
            <span class="cf-rvt" lang="en">${esc(fmtRange(d.t)).replace(/\n/g, '<br>')}</span>
            <span class="cf-rvm">${d.ab ? `<span class="cf-lord ${LORD_CLS[d.ab]}">${esc(d.ab)}</span>` : `<span class="cf-tier ${TIER_CLS(tier)}">T${tier}</span>`}<small lang="en">${esc(d.n)} · ${t('seviye')} ${d.l}</small></span></button>`; }).join('')}</div>
        ${canEcho ? `<div class="cf-pbtns"><button type="button" class="btn ghost sm" data-rvecho>${CUR['Omen of Abyssal Echoes'] ? `<img src="${esc(CUR['Omen of Abyssal Echoes'])}" alt="" style="width:20px;height:20px;vertical-align:-5px;margin-right:4px">` : ''}${t('Seçenekleri yeniden çek (Omen of Abyssal Echoes)')}</button></div>` : ''}`;
    };
    paintRv();
    m.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if ('rvecho' in b.dataset && canEcho) {
        canEcho = false; for (const n of echo.names) { spent(n); omens.delete(n); }
        opts = revealOptions(item, v); paintRv(); paintShelf(); paintSpend(); return;
      }
      if (b.dataset.rvpick != null) {
        const i = +b.dataset.rvpick; snapshot();
        const before = new Set(item.mods.map(mm => mm.i));
        item.veil.splice(k, 1); item.mods.push({ ...newMod(i), d: 1 });
        m.close();
        after('Well of Souls', before, [], false, [], '', t('Abyss modu açıldı'));
      }
    });
  }
  function applyEss(name) {
    const why = essCheck(name); if (why) { x.toast(why, true); return; }
    snapshot();
    const [i, rem] = pool().ess[name], m = M(i), it = item, before = new Set(it.mods.map(mm => mm.i)), removed = [];
    let used = [];
    if (rem) {
      // aynı türden mod varsa o; Crystallisation Omen'i varsa yalnız o taraftan; yoksa (taraf doluysa o taraftan) rastgele bir mod silinir
      const c = essRemoveFrom(name) || [];
      if (c.length) { const pickM = c[Math.floor(Math.random() * c.length)]; it.mods.splice(it.mods.indexOf(pickM), 1); removed.push(pickM.i); }
      used = eff('pess').names;
    } else {
      it.rarity = 'rare'; it.name = rareName();
    }
    it.mods.push(newMod(i));
    spent(name);
    for (const n of used) { spent(n); omens.delete(n); }
    after(name, before, removed, false, used);
  }
  function after(name, before, removed, reroll, omenNames = [], frac = '', msg = '') {
    fresh = new Set(item.mods.filter(m => !before.has(m.i)).map(m => m.i));
    const added = [...fresh];
    log.unshift({ name, added: added.map(i => M(i).n || M(i).t), removed: removed.map(i => M(i).n || M(i).t), reroll, om: omenNames, frac, msg });
    log = log.slice(0, 40);
    keep(); paintCard(true); paintShelf(); paintSpend(); paintMods(); paintPlan();
    if (S.view === 'guide') paintGuide();
    simPaint();
  }
  function undo() { const h = hist.pop(); if (!h) return; item = h.item; spend = h.spend; log = h.log; omens = new Set(h.omens || []); fresh = new Set(); buildTiers(); keep(); paintCard(false); paintShelf(); paintSpend(); paintMods(); paintPlan(); G.pend = null; if (S.view === 'guide') paintGuide(); simPaint(); }
  function restart(keepSpend) { hist = []; if (!keepSpend) { spend = {}; log = []; } item = newItem(item.base); buildTiers(); fresh = new Set(); G.pend = null; keep(); paintCard(false); paintShelf(); paintSpend(); paintMods(); paintPlan(); if (S.view === 'guide') paintGuide(); simPaint(); }
  function keep() { store.set('wp.craft.v1', { grp: S.grp, cls: S.cls, base: item?.base?.n || S.base, ilvl: S.ilvl, adv: S.adv, view: S.view }); }

  // ================================================================ 3. aşama: hedef, "kaç denemede / kaça", yapıştırma
  let targets = [];          // [{ k: mod türü anahtarı, tier: en kötü kabul edilen kademe }]
  let plan = null;           // son hesap sonucu
  let baseVal = 0, baseUnit = 'ex';   // kullanıcının girdiği temel eşya fiyatı ve birimi (ex ya da div)
  const baseCost0 = () => baseVal * (baseUnit === 'div' ? (divRate || 0) : 1);   // hesapta exalted cinsinden
  // havuzdaki mod türleri: anahtar -> [mod sırası] (T1 önce)
  function famIndex() {
    const p = pool(), fam = {};
    for (const i of [...p.p, ...p.s]) (fam[famKey(M(i))] ||= []).push(i);
    for (const l of Object.values(fam)) l.sort((a, b) => M(b).l - M(a).l);
    return fam;
  }
  const famText = k => { const l = famIndex()[k]; return l ? fmtRange(M(l[l.length - 1]).t).replace(/\(([\d.]+)–[\d.]+\)/g, '#').replace(/\n/g, ' · ') : k; };
  const hit = (it, x) => it.mods.some(m => famKey(M(m.i)) === x.k && tierOf.get(m.i) <= x.tier);
  const meets = it => targets.length > 0 && targets.every(x => hit(it, x));
  // hedefin yapılabilirliği: taraf sınırları, aynı gruptan iki hedef, eşya seviyesi
  function planProblem() {
    const fam = famIndex(), cnt = { p: 0, s: 0 }, grs = {};
    for (const x of targets) {
      const l = fam[x.k]; if (!l) return t('Bir hedef bu eşyada yok.');
      const d = M(l[0]); cnt[d.g]++;
      if (grs[d.gr]) return t('İki hedef aynı gruptan: aynı eşyada birlikte olamazlar.');
      grs[d.gr] = 1;
      if (!l.some(i => tierOf.get(i) <= x.tier && M(i).l <= item.ilvl)) return t('{m}: istenen kademe için eşya seviyesi yetmiyor.', { m: famText(x.k) });
      if (!l.some(i => tierOf.get(i) <= x.tier && M(i).l <= item.ilvl && M(i).w > 0)) return t('{m}: bu mod rastgele orb\'larla gelmez.', { m: famText(x.k) });
    }
    const mx = magicOnly() ? 1 : maxSide('rare');
    if (cnt.p > mx || cnt.s > mx) return t('Bu eşyada en fazla {n} ön ek ve {n} son ek olabilir.', { n: mx });
    return '';
  }
  let routeTier = null;   // analizde yollar Normal / Greater / Perfect orb'larla ayrı ayrı denenir
  const orbName = (key, tier = routeTier ?? ptier()) => { const d = ORB_DEF.find(o => o[0] === key); return d[1][Math.min(tier, d[1].length - 1)]; };
  const orbMin = (key, tier = routeTier ?? ptier()) => { const d = ORB_DEF.find(o => o[0] === key); return isMap() ? 0 : d[2][Math.min(tier, d[2].length - 1)] || 0; };
  const fresh0 = () => ({ ...newItem(item.base), ilvl: item.ilvl });
  const bump = (u, n, c = 1) => { u[n] = (u[n] || 0) + c; };
  // bir hedefi garanti eden en ucuz Essence (Magic -> Rare olan)
  function essFor() {
    const ess = pool().ess, out = [];
    for (const x of targets) for (const [n, [i, rem]] of Object.entries(ess)) {
      if (rem || famKey(M(i)) !== x.k || tierOf.get(i) > x.tier) continue;
      out.push({ n, i, p: price[n] || 1e9 });
    }
    out.sort((a, b) => a.p - b.p);
    return out[0] || null;
  }
  // yollar: { id, ad, adımlar, çalıştır(it, kullanım) -> başarı }
  const CAP = 400;
  function fill(it, u, minLvl) {   // Exalted ile 6 moda kadar, hedef tutunca durur
    const ex = orbName('exalt');
    while (!meets(it) && it.mods.length < maxSide('rare') * 2) { if (addRandom(it, minLvl) === null) break; bump(u, ex); }
  }
  // ---- akıllı yol: eşyayı çöpe atmadan eksik hedefleri tamamla
  //  1) eksik hedefi garanti eden Perfect Essence varsa onu bas (Crystallisation Omen'iyle hedef olmayan tarafı sildirir)
  //  2) eksik tarafta yer varsa Sinistral / Dextral Exaltation Omen'iyle yalnız o tarafa Exalted
  //  3) taraf doluysa Sinistral / Dextral Annulment Omen'iyle o taraftan bir mod sil (hedef modu da silebilir: oyundaki gibi)
  const isTgt = mm => targets.some(x => famKey(M(mm.i)) === x.k && tierOf.get(mm.i) <= x.tier);
  const tgtSide = x => { const l = famIndex()[x.k]; return l ? M(l[0]).g : 'p'; };
  const OMN = { ex: { p: 'Omen of Sinistral Exaltation', s: 'Omen of Dextral Exaltation' }, an: { p: 'Omen of Sinistral Annulment', s: 'Omen of Dextral Annulment' },
    cr: { p: 'Omen of Sinistral Crystallisation', s: 'Omen of Dextral Crystallisation' } };
  function perfEss(miss) {
    const ess = pool().ess; let best = null;
    for (const x of miss) for (const [n, [i, rem]] of Object.entries(ess)) {
      if (!rem || famKey(M(i)) !== x.k || tierOf.get(i) > x.tier || !price[n]) continue;
      if (!best || price[n] < best.p) best = { n, i, p: price[n] };
    }
    return best;
  }
  function smartLoop(it, u, mn) {
    const exN = orbName('exalt');
    // silmek (Annulment + Omen) yeni eşyaya baştan başlamaktan pahalıysa silmez, yeni eşyaya geçer
    const restart = baseCost0() + (price[orbName('trans')] || 0) + (price[orbName('regal')] || 0);
    const cheapDel = g => (price['Orb of Annulment'] || 0) + (price[OMN.an[g]] || 0) <= restart;
    for (let step = 0; step < 60; step++) {
      if (meets(it)) return true;
      const miss = targets.filter(x => !hit(it, x)), need = { p: 0, s: 0 };
      for (const x of miss) need[tgtSide(x)]++;
      const pe = perfEss(miss);
      if (pe) {
        const m = M(pe.i), same = it.mods.find(mm => M(mm.i).gr === m.gr);
        let ok = true;
        if (same) { if (same.fr) ok = false; else it.mods.splice(it.mods.indexOf(same), 1); }
        else {
          const rs = !room(it, m.g) ? m.g : ['p', 's'].find(g2 => removable(it, g2).some(([mm]) => !isTgt(mm)));
          if (!rs || !removable(it, rs).length) ok = false;
          else { removeOne(it, rs); bump(u, OMN.cr[rs]); }
        }
        if (ok) { it.mods.push(newMod(pe.i)); bump(u, pe.n); continue; }
      }
      // eksik hedefin grubunu düşük kademeli bir mod tutuyorsa önce o taraftan sil (yoksa o mod hiç gelemez)
      const blk = miss.find(x => { const gr = M(famIndex()[x.k][0]).gr; return it.mods.some(mm => M(mm.i).gr === gr); });
      if (blk) {
        const gr = M(famIndex()[blk.k][0]).gr, own = it.mods.find(mm => M(mm.i).gr === gr), gb = M(own.i).g;
        if (own.fr || !cheapDel(gb)) return false;
        removeOne(it, gb); bump(u, 'Orb of Annulment'); bump(u, OMN.an[gb]); continue;
      }
      const g = need.p && room(it, 'p') ? 'p' : need.s && room(it, 's') ? 's' : null;
      if (g) { if (addRandom(it, mn, [g]) === null) return false; bump(u, exN); bump(u, OMN.ex[g]); continue; }
      const gs = ['p', 's'].find(g2 => need[g2] && !room(it, g2) && removable(it, g2).length && cheapDel(g2));
      if (!gs) return false;
      removeOne(it, gs); bump(u, 'Orb of Annulment'); bump(u, OMN.an[gs]);
    }
    return meets(it);
  }
  const ROUTES = {
    magic: { name: t('Transmutation + Augmentation'), desc: t('Beyaz eşyaya Transmutation, gerekirse Augmentation; tutmazsa yeni eşyayla baştan.'), only: 'magic',
      steps: () => [orbName('trans'), orbName('aug')],
      run(it, u) {
        for (let a = 0; a < 300; a++) {
          const w = fresh0(); bump(u, '__base');
          w.rarity = 'magic'; addRandom(w, orbMin('trans')); bump(u, orbName('trans'));
          if (!meets(w) && w.mods.length < 2) { addRandom(w, orbMin('aug')); bump(u, orbName('aug')); }
          if (meets(w)) { Object.assign(it, w); return true; }
        }
        return false;
      } },
    chaos: { name: t('Alchemy + Chaos'), desc: t('Beyaz eşyaya Orb of Alchemy, sonra hedef tutana kadar Chaos Orb.'),
      steps: () => ['Orb of Alchemy', orbName('chaos')],
      run(it, u) {
        it.rarity = 'rare'; bump(u, '__base'); bump(u, 'Orb of Alchemy'); for (let k = 0; k < 4; k++) addRandom(it, 0);
        const ch = orbName('chaos'), mn = orbMin('chaos');
        for (let k = 0; k < CAP; k++) { if (meets(it)) return true; removeOne(it); addRandom(it, mn); bump(u, ch); }
        return meets(it);
      } },
    regal: { name: t('Transmutation → Regal → Exalted'), desc: t('Beyaz eşyaya Transmutation, Augmentation, Regal, sonra Exalted ile doldur; tutmazsa yeni eşyayla baştan.'),
      steps: () => [orbName('trans'), orbName('aug'), orbName('regal'), orbName('exalt')],
      run(it, u) {
        for (let a = 0; a < 200; a++) {
          const w = fresh0(); bump(u, '__base');
          w.rarity = 'magic'; addRandom(w, orbMin('trans')); bump(u, orbName('trans'));
          if (!meets(w) && w.mods.length < 2) { addRandom(w, orbMin('aug')); bump(u, orbName('aug')); }
          w.rarity = 'rare'; addRandom(w, orbMin('regal')); bump(u, orbName('regal'));
          fill(w, u, orbMin('exalt'));
          if (meets(w)) { Object.assign(it, w); return true; }
        }
        return false;
      } },
    ess: { name: t('Essence ile başla'), desc: t('Transmutation, sonra hedef modu garanti eden Essence, sonra Exalted ile doldur; tutmazsa yeni eşyayla baştan.'),
      steps: () => { const e = essFor(); return e ? [orbName('trans'), e.n, orbName('exalt')] : []; },
      run(it, u) {
        const e = essFor(); if (!e) return false;
        for (let a = 0; a < 200; a++) {
          const w = fresh0(); bump(u, '__base');
          w.rarity = 'magic'; addRandom(w, orbMin('trans')); bump(u, orbName('trans'));
          if (hasGroup(w, M(e.i).gr)) continue;   // Transmutation aynı grubu verdiyse Essence basılamaz: yeni eşya
          w.rarity = 'rare'; w.mods.push(newMod(e.i)); bump(u, e.n);
          fill(w, u, orbMin('exalt'));
          if (meets(w)) { Object.assign(it, w); return true; }
        }
        return false;
      } },
  };
  Object.assign(ROUTES, {
    smart: { name: t('Regal + Omen\'li Exalted / Annulment'), desc: t('Transmutation, Regal; sonra Sinistral/Dextral Exaltation Omen\'iyle yalnız eksik tarafa Exalted, taraf dolarsa Omen\'li Annulment ile sil; uygun Perfect Essence varsa onunla garanti. Eşya çöpe atılmaz.'),
      steps: () => [orbName('trans'), orbName('regal'), 'Omen of Sinistral Exaltation', orbName('exalt'), 'Orb of Annulment'],
      run(it, u) {
        for (let a = 0; a < 150; a++) {
          const w = fresh0(); bump(u, '__base');
          w.rarity = 'magic'; addRandom(w, orbMin('trans')); bump(u, orbName('trans'));
          w.rarity = 'rare'; addRandom(w, orbMin('regal')); bump(u, orbName('regal'));
          if (smartLoop(w, u, orbMin('exalt'))) { Object.assign(it, w); return true; }
        }
        return false;
      } },
    smartEss: { name: t('Essence + Omen\'li Exalted / Annulment'), desc: t('Transmutation, hedef modu garanti eden Essence; sonra Omen\'li Exalted ile eksik tarafı doldur, tutmayanı Omen\'li Annulment ile sil; uygun Perfect Essence varsa onunla garanti.'),
      steps: () => { const e = essFor(); return e ? [orbName('trans'), e.n, 'Omen of Dextral Exaltation', orbName('exalt'), 'Orb of Annulment'] : []; },
      run(it, u) {
        const e = essFor(); if (!e) return false;
        for (let a = 0; a < 150; a++) {
          const w = fresh0(); bump(u, '__base');
          w.rarity = 'magic'; addRandom(w, orbMin('trans')); bump(u, orbName('trans'));
          if (hasGroup(w, M(e.i).gr)) continue;
          w.rarity = 'rare'; w.mods.push(newMod(e.i)); bump(u, e.n);
          if (smartLoop(w, u, orbMin('exalt'))) { Object.assign(it, w); return true; }
        }
        return false;
      } },
  });
  const costOf = u => Object.entries(u).reduce((s, [n, c]) => s + (n === '__base' ? baseCost0() : (price[n] || 0)) * c, 0);
  const pctl = (a, q) => a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0;
  let planRun = 0;
  // her yolu en fazla 300 kez dener; ilk 60 denemede hiç tutmazsa o yol bırakılır (çok zor hedef)
  async function runRoutes(out, onStep) {
    const my = ++planRun;
    for (const [id, R] of Object.entries(ROUTES)) {
      if ((R.only === 'magic') !== magicOnly()) continue;
      if ((id === 'ess' || id === 'smartEss') && !essFor()) { out.res.push({ id, none: t('Hedeflerinden hiçbirini garanti eden bir Essence yok.') }); continue; }
      const costs = [], use = {}; let ok = 0, att = 0, N = 300;
      for (let k = 0; k < N; k++) {
        const it = fresh0(), u = {};
        if (R.run(it, u)) ok++;
        att += u.__base || 1;
        for (const [n, c] of Object.entries(u)) bump(use, n, c);
        costs.push(costOf(u));
        if (k === 29 && !ok) { N = k + 1; break; }
        if (k % 30 === 29) { await new Promise(r => setTimeout(r, 0)); if (my !== planRun || seq !== x.seq()) return false; }
      }
      costs.sort((a, b) => a - b);
      // başarı başına: tutmayan denemelerin harcaması da sayılır (toplam harcama / başarı sayısı)
      const per = Math.max(ok, 1), total = costs.reduce((a, b) => a + b, 0), mean = ok ? total / ok : 0;
      const avg = {}; for (const [n, c] of Object.entries(use)) avg[n] = c / per;
      // çoğu deneme tuttuysa gerçek dağılım; az tuttuysa geometrik yaklaşım (%10 şanslı ≈ 0.105×, %90 şanssız ≈ 2.3× ortalama)
      const often = ok / N >= 0.9;
      out.res.push({ id, tier: routeTier ?? ptier(), ok: ok / N, perTry: id === 'chaos' ? null : ok / Math.max(1, att), avg, mean, lo: often ? pctl(costs, 0.1) : mean * 0.105, hi: often ? pctl(costs, 0.9) : mean * 2.3 });
      onStep();
    }
    return true;
  }
  async function runPlan() {
    const why = planProblem(); plan = { why, res: [], busy: !why }; paintPlan();
    if (why) return;
    if (await runRoutes(plan, paintPlan)) { plan.busy = false; paintPlan(); }
  }
  const oddsTxt = p => (p >= 0.001 ? `%${(p * 100).toFixed(p < 0.1 ? 1 : 0)}` : `1 / ${Math.round(1 / p).toLocaleString('tr-TR')}`);
  function routeCard(r, best, tryBtn = true, luckyOnly = false) {
    const keepT = routeTier; if (r.tier != null) routeTier = r.tier;
    const R = ROUTES[r.id], st = R.steps(); routeTier = keepT;
    const nm = R.name + (luckyOnly && r.tier ? ` · ${TIER_LABEL[r.tier]}` : '');
    if (r.none) return `<div class="cf-route off"><h4>${esc(nm)}</h4><p class="cf-rdesc">${esc(R.desc)}</p><p class="cf-rnone">${esc(r.none)}</p></div>`;
    const items = Object.entries(r.avg).filter(([n]) => n !== '__base').sort((a, b) => b[1] - a[1]);
    return `<div class="cf-route ${best === r ? 'best' : ''} ${r.ok > 0 ? '' : 'off'}">${best === r ? `<span class="cf-rbest">${t('En ucuz yol')}</span>` : ''}
      <h4>${esc(nm)}</h4><div class="cf-rsteps">${st.map(n => `<span title="${esc(n)}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : esc(n)}</span>`).join('<i>→</i>')}</div>
      <p class="cf-rdesc">${esc(R.desc)}</p>
      ${r.ok > 0 ? `<div class="cf-rnum"><div><small>${r.perTry == null ? t('Başarı ({n} Chaos içinde)', { n: CAP }) : t('Eşya başına şans')}</small><b>${oddsTxt(r.perTry == null ? r.ok : r.perTry)}</b></div>
        ${r.avg.__base ? `<div><small>${t('Ortalama eşya')}</small><b>${r.avg.__base >= 100 ? Math.round(r.avg.__base).toLocaleString('tr-TR') : r.avg.__base.toFixed(1)}</b></div>` : ''}</div>
      ${luckyOnly ? `<div class="cf-rcost one"><div class="mid"><small>${t('Şanslı senaryoda')}</small><b>${fmtEx(r.lo) || '—'}</b></div></div>`
        : `<div class="cf-rcost"><div><small>${t('Şanslıysan')}</small><b>${fmtEx(r.lo) || '—'}</b></div><div class="mid"><small>${t('Ortalama')}</small><b>${fmtEx(r.mean) || '—'}</b></div><div><small>${t('Şanssızsan')}</small><b>${fmtEx(r.hi) || '—'}</b></div></div>`}
      <div class="cf-ruse">${items.slice(0, 6).map(([n, c]) => `<span title="${esc(n)}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : ''}×${c < 10 ? c.toFixed(1) : Math.round(c)}</span>`).join('')}</div>
      ${tryBtn ? `<button type="button" class="btn sm" data-route="${r.id}">${svg(IC.play)} ${t('Kartta dene')}</button>` : ''}`
      : `<p class="cf-rnone">${t('Bu yol denemelerde hedefi tutturamadı.')}</p>`}</div>`;
  }
  // seçilen yolu kartta hedef tutana kadar çalıştır (harcamaya eklenir, geri alınabilir)
  function runOnCard(id) {
    const why = planProblem(); if (why) { x.toast(why, true); return; }
    snapshot();
    const it = fresh0(), u = {}, ok = ROUTES[id].run(it, u);
    item = it; fresh = new Set(it.mods.map(m => m.i));
    for (const [n, c] of Object.entries(u)) if (n !== '__base') spend[n] = (spend[n] || 0) + c;
    const tries = u.__base || 1, total = Object.entries(u).filter(([n]) => n !== '__base').reduce((a, [, c]) => a + c, 0);
    log.unshift({ name: ROUTES[id].name, added: [], removed: [], auto: ok ? t('Hedef tuttu: {n} orb / Essence, {b} eşya', { n: total, b: tries }) : t('{n} denemede tutmadı', { n: total }) });
    if (!ok) x.toast(t('Bu yol {n} denemede hedefi tutturamadı.', { n: CAP }), true);
    keep(); paintCard(true); paintShelf(); paintSpend(); paintMods(); paintPlan();
  }
  function paintPlan() {
    const box = $('[data-plan]'); if (!box || !item) return;
    const fam = famIndex();
    const rows = targets.map((x, k) => {
      const l = fam[x.k] || [], d = l.length ? M(l[0]) : null, okNow = hit(item, x);
      return `<div class="cf-tg ${okNow ? 'ok' : ''}"><span class="cf-tgs">${okNow ? svg(IC.check) : '✗'}</span>
        <span class="cf-aff ${d?.g || 'p'}">${d?.g === 's' ? t('S') : t('Ö')}</span><span class="cf-tgt" lang="en">${esc(famText(x.k))}</span>
        <label class="cf-tgl">${t('En az')}<select data-ttier="${k}">${l.map((i, j) => `<option value="${j + 1}" ${j + 1 === x.tier ? 'selected' : ''} ${M(i).l > item.ilvl ? 'disabled' : ''}>T${j + 1} · ${esc(fmtRange(M(i).t).split('\n')[0])}</option>`).join('')}</select></label>
        <button type="button" class="cf-tgx" data-tdel="${k}" title="${t('Kaldır')}">×</button></div>`;
    }).join('');
    const best = plan?.res?.filter(r => !r.none && r.ok > 0).sort((a, b) => a.mean - b.mean)[0];
    box.innerHTML = `<div class="cf-plh"><h2 class="cf-h"><b>4</b>${t('Hedefim: kaç denemede, kaça?')}</h2>
        ${targets.length ? `<span class="cf-plst ${meets(item) ? 'ok' : ''}">${meets(item) ? t('Şu anki eşya hedefi tutuyor') : t('Şu anki eşya hedefi tutmuyor')}</span>` : ''}</div>
      ${targets.length ? `<div class="cf-tgs-list">${rows}</div>
        <div class="cf-plctl"><label>${t('Temel eşya fiyatı')} <input type="number" min="0" step="any" value="${baseVal}" data-bcost><select data-bunit aria-label="${t('Birim')}"><option value="ex" ${baseUnit === 'ex' ? 'selected' : ''}>ex</option><option value="div" ${baseUnit === 'div' ? 'selected' : ''}>div</option></select></label>
          <span class="cf-hint">${svg(IC.info)}<span>${t('Hesap seçili orb gücüyle ({t}) ve borsa fiyatlarıyla yapılır; her yol 300 kez denenir.', { t: TIER_LABEL[ptier()] })}</span></span>
          <button type="button" class="btn" data-plan-run ${plan?.busy ? 'disabled' : ''}>${plan?.busy ? t('Hesaplanıyor…') : t('Hesapla')}</button></div>
        ${plan?.why ? `<p class="cf-rnone">${esc(plan.why)}</p>` : ''}
        ${plan?.res?.length ? `<div class="cf-routes">${plan.res.map(r => routeCard(r, best)).join('')}</div>` : ''}`
      : `<p class="cf-empty">${t('Yukarıdaki listeden istediğin modların yanındaki "Hedef" düğmesine bas; en az hangi kademeyi istediğini seç. Sonra "Hesapla" ile hangi yolun daha ucuz olduğunu gör.')}</p>`}`;
  }
  function toggleTarget(k) {
    const i = targets.findIndex(x => x.k === k);
    if (i >= 0) targets.splice(i, 1);
    else { const l = famIndex()[k] || []; const ok = l.filter(j => M(j).l <= item.ilvl).length; targets.push({ k, tier: Math.max(1, Math.min(l.length, Math.ceil(ok / 2) || l.length)) }); }
    plan = null; paintMods(); paintPlan();
  }

  // ---- oyundan eşya yapıştırma (Ctrl+C ya da ayrıntılı Ctrl+Alt+C)
  function openPaste() {
    const m = x.modal(`<div class="list-head"><h3>${t('Oyundan eşya yapıştır')}</h3><button data-close>×</button></div>
      <div class="cf-pbody"><p class="cf-hint">${svg(IC.info)}<span>${t('Oyunda eşyanın üzerine gel, Ctrl+C\'ye bas (ayrıntılı bilgi için Ctrl+Alt+C) ve buraya yapıştır. Eşya türü, temel eşya, eşya seviyesi ve modlar tanınır; simülasyon bu eşyadan devam eder.')}</span></p>
      <textarea class="input cf-ptext" rows="12" data-ptext placeholder="Item Class: Rings&#10;Rarity: Rare&#10;…" lang="en"></textarea>
      <p class="cf-perr" data-perr></p><div class="cf-pbtns"><button type="button" class="btn" data-pgo>${t('Eşyayı yükle')}</button></div></div>`, 'cf-pmodal');
    m.querySelector('[data-ptext]').focus();
    m.querySelector('[data-pgo]').addEventListener('click', async () => {
      const err = m.querySelector('[data-perr]');
      try { const res = await loadPasted(m.querySelector('[data-ptext]').value); m.close(); x.toast(res); }
      catch (e) { err.textContent = e.message; }
    });
  }
  const RX = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let pasted = null;   // son yapıştırılan eşyanın ham izleri (analiz)
  async function loadPasted(text) {
    const lines = String(text || '').replace(/\[(?:[A-Za-z][^\]\[|]*\|)?([A-Za-z][^\]\[|]*)\]/g, '$1').split(/\r?\n/).map(l => l.trim());
    const nums = l => (l.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    const get = re => { for (const l of lines) { const m = l.match(re); if (m) return m[1].trim(); } return null; };
    const cls = get(/^Item Class:\s*(.+)$/i), rar = (get(/^Rarity:\s*(.+)$/i) || '').toLowerCase();
    if (!cls || !rar) throw new Error(t('Eşya metni tanınmadı: başında "Item Class" ve "Rarity" satırları olmalı.'));
    const c = idx.classes.find(k => k.en.toLowerCase() === cls.toLowerCase());
    if (!c) throw new Error(t('Bu eşya türü simülasyonda yok: {c}', { c: cls }));
    const ri = lines.findIndex(l => /^Rarity:/i.test(l));
    const sep = lines.findIndex((l, k) => k > ri && /^-{4,}$/.test(l));
    const names = lines.slice(ri + 1, sep < 0 ? undefined : sep).filter(Boolean);
    S.cls = c.id; S.grp = c.grp; D = await loadCls(c.id);
    const nm = names.join(' ');
    const b = [...D.bases].sort((a, z) => z.n.length - a.n.length).find(k => names.includes(k.n) || nm.includes(k.n));
    if (!b) throw new Error(t('Temel eşya tanınmadı.'));
    const il = parseInt(get(/^Item Level:\s*(\d+)/i) || '', 10);
    S.ilvl = Math.max(1, Math.min(86, il || S.ilvl));
    item = { ...newItem(b), rarity: /unique/.test(rar) ? 'rare' : /rare/.test(rar) ? 'rare' : /magic/.test(rar) ? 'magic' : 'normal', name: /rare/.test(rar) ? (names[0] || rareName()) : '', cor: lines.some(l => /^Corrupted$/i.test(l)) };
    if (/unique/.test(rar)) throw new Error(t('Unique eşyalar zanaatlanamaz.'));
    buildTiers();
    const p = pool(), all = [...p.p, ...p.s, ...Object.values(p.ess).map(v => v[0]), ...(p.ab?.p || []), ...(p.ab?.s || [])];
    // analiz için ham izler: kalite, rün satırları, büyü (enchant)
    pasted = { quality: parseInt(get(/^Quality:\s*\+?(\d+)/i) || '0', 10) || 0, runes: lines.filter(l => /\(rune\)/i.test(l)).length, unknown: [] };
    item.q = pasted.quality;
    const encLine = lines.find(l => /\(enchant\)/i.test(l));
    if (encLine) {
      const tx = encLine.replace(/\s*\(enchant\)\s*$/i, '');
      const ei = (p.cor || []).find(i => new RegExp('^' + RX(M(i).t.split('\n')[0]).replace(/\\\((-?[\d.\\]+)-(-?[\d.\\]+)\\\)/g, '(-?[\\d.]+)') + '$', 'i').test(tx));
      if (ei !== undefined) item.enc = { i: ei, v: nums(tx) }; else pasted.enc = tx;
    }
    // ayrıntılı biçim: { Prefix Modifier "Hale" (Tier: 7) — Life } ardından mod satırları
    const adv = lines.some(l => /^\{ ?(Prefix|Suffix) Modifier/i.test(l));
    const used = new Set(), unknown = [];
    const addMod = (i, vals, fr, dz) => { if (used.has(i) || item.mods.some(m => M(m.i).gr === M(i).gr)) return; used.add(i); item.mods.push({ i, v: vals.length ? vals : rollVals(M(i).t), fr, ...(dz || M(i).ab ? { d: 1 } : {}) }); };
    if (adv) {
      for (let k = 0; k < lines.length; k++) {
        const h = lines[k].match(/^\{ ?(?:Desecrated |Fractured )?(Prefix|Suffix) Modifier "([^"]+)"(?: \(Tier: (\d+)\))?/i); if (!h) continue;
        const dz = /desecrated/i.test(lines[k]);
        const g = /prefix/i.test(h[1]) ? 'p' : 's', body = [];
        for (let j = k + 1; j < lines.length && !/^\{|^-{4,}$/.test(lines[j]); j++) if (lines[j]) body.push(lines[j]);
        const fr = body.some(l => /\(fractured\)/i.test(l));
        const cand = all.filter(i => M(i).g === g && M(i).n === h[2]);
        const i = cand.find(j => !h[3] || tierOf.get(j) === +h[3]) || cand[0];
        if (i === undefined) { unknown.push(h[2]); continue; }
        addMod(i, body.flatMap(l => nums(l.replace(/\([^)]*\)/g, ''))), fr, dz || body.some(l => /\(desecrated\)/i.test(l)));
      }
    } else {
      // kısa biçim: mod satırları metinden tanınır (çok satırlı modlar önce)
      const tmpl = all.map(i => ({ i, re: M(i).t.split('\n').map(l => new RegExp('^' + RX(l).replace(/\\\((-?[\d.\\]+)-(-?[\d.\\]+)\\\)/g, '(-?[\\d.]+)') + '$', 'i')) }))
        .sort((a, z) => z.re.length - a.re.length);
      const body = []; let blk = 0;
      for (const l of lines) { if (/^-{4,}$/.test(l)) { blk++; continue; } if (blk >= 2 && l && !/\((implicit|rune|enchant|crafted)\)/i.test(l) && !/^(Item Level|Requires|Requirements|Level|Str|Dex|Int|Quality|Sockets|Corrupted|Note|Rarity|Item Class)/i.test(l)) body.push(l); }
      for (let k = 0; k < body.length; k++) {
        const fr = /\(fractured\)/i.test(body[k]), dz = /\(desecrated\)/i.test(body[k]);
        let done = false;
        for (const tp of tmpl) {
          if (k + tp.re.length > body.length) continue;
          const seg = body.slice(k, k + tp.re.length).map(l => l.replace(/\s*\((fractured|desecrated)\)\s*$/i, ''));
          const ms = seg.map((l, j) => l.match(tp.re[j]));
          if (ms.some(v => !v)) continue;
          const vals = ms.flatMap(v => v.slice(1).map(Number));
          // aynı metinli kademelerden değerleri aralığına uyanı seç
          const same = tmpl.filter(o => o.re.length === tp.re.length && o.re.every((r2, j) => r2.source === tp.re[j].source)).map(o => o.i);
          const inRange = same.find(i => { let n = 0, okk = true; M(i).t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a, z) => { const v = vals[n++]; if (!(v >= +a && v <= +z)) okk = false; return ''; }); return okk; });
          addMod(inRange ?? same[0], vals, fr, dz); k += tp.re.length - 1; done = true; break;
        }
        if (!done) unknown.push(body[k]);
      }
    }
    if (item.rarity === 'magic' && item.mods.length > 2) item.rarity = 'rare';
    pasted.unknown = unknown;
    hist = []; spend = {}; log = []; fresh = new Set(item.mods.map(m => m.i));
    keep(); paintClasses(); paintBases(); paintCard(true); paintShelf(); paintSpend(); paintMods(); paintPlan();
    $('[data-ilvl]').value = S.ilvl; $('[data-ilvlv]').textContent = S.ilvl; paintMode();
    return unknown.length ? t('{n} mod tanındı; tanınmayan {u} satır atlandı.', { n: item.mods.length, u: unknown.length }) : t('{n} mod tanındı, eşya yüklendi.', { n: item.mods.length });
  }

  // ================================================================ Analiz: oyundan yapıştırılan eşya
  // Kesin izler (metinden kesin anlaşılan currency'ler, en az sayılarıyla) + bu modları yeniden yapmanın simülasyonla tahmini maliyeti
  let an = null;
  const QUAL_CUR = { weapon: 'Blacksmith\'s Whetstone', armour: 'Armourer\'s Scrap', offhand: 'Armourer\'s Scrap', flask: 'Glassblower\'s Bauble' };
  function evidence() {
    const it = item, ev = [], add = (n, c, why, min) => ev.push({ n, c, why, min });
    const essOf = i => Object.entries(pool().ess).filter(([, [j]]) => j === i).map(([n]) => n).sort((a, b) => (price[a] || 1e9) - (price[b] || 1e9))[0];
    const essMods = it.mods.filter(m => M(m.i).e), abMods = it.mods.filter(m => m.d), orbMods = it.mods.filter(m => !M(m.i).e && !m.d);
    if (it.rarity === 'magic') {
      add(orbName('trans', 0), 1, t('Eşya Magic (mavi): Orb of Transmutation ile mavi yapılmış.'), true);
      if (it.mods.length > 1) add(orbName('aug', 0), 1, t('Magic eşyada ikinci mod: Orb of Augmentation.'), true);
    } else if (it.rarity === 'rare') {
      if (essMods.some(m => !pool().ess[essOf(m.i)]?.[1])) add(orbName('trans', 0), 1, t('Essence, Magic eşyayı Rare yapar: önce Transmutation.'), true);
      else {
        const alch = price['Orb of Alchemy'] || 0, tr = (price[orbName('trans', 0)] || 0) + (price[orbName('regal', 0)] || 0);
        if (!alch || alch <= tr) add('Orb of Alchemy', 1, t('Eşya Rare (sarı): en ucuz yol Orb of Alchemy (ya da Transmutation + Regal).'), true);
        else { add(orbName('trans', 0), 1, t('Eşya Rare (sarı): Transmutation + Regal (ya da Orb of Alchemy).'), true); add(orbName('regal', 0), 1, '', true); }
      }
      const extra = orbMods.length - 4;
      if (extra > 0) add(orbName('exalt', 0), extra, t('{n} mod rastgele orb\'larla gelmiş: Alchemy 4 mod verir, kalanı için en az bu kadar Exalted Orb.', { n: orbMods.length }), true);
    }
    for (const m of essMods) { const n = essOf(m.i); if (n) add(n, 1, t('Bu mod yalnız Essence ile gelir: {m}', { m: fmtRange(M(m.i).t).split('\n')[0] })); }
    if (it.mods.some(m => m.fr)) add('Fracturing Orb', 1, t('Kırık (fractured) mod var.'));
    if (abMods.length && cls().bone) {
      const n = `${it.ilvl <= 64 ? 'Gnawed' : 'Preserved'} ${cls().bone}`;
      for (const m of abMods) add(n, 1, M(m.i).ab ? t('Abyss lordu modu ({l}): Abyss kemiği ve Well of Souls ile gelmiş.', { l: M(m.i).ab }) : t('Abyss (desecrated) modu: Abyss kemiği ve Well of Souls ile gelmiş.'), true);
    }
    if (it.cor) add('Vaal Orb', 1, it.enc ? t('Bozulmuş ve Vaal büyüsü var: Vaal Orb ile.') : t('Eşya bozulmuş (Corrupted): Vaal Orb ile.'));
    if (pasted?.quality && QUAL_CUR[cls().grp]) add(QUAL_CUR[cls().grp], Math.ceil(pasted.quality / 5), t('Kalite +{q}%: en az bu kadar kalite currency\'si.', { q: pasted.quality }), true);
    return ev;
  }
  // çok zor hedeflerde kaba tahmin: her hedef modun kendi tarafında gelme payından bir Chaos Orb'da tutturma şansı
  // bir denemede seçili modların hepsini tutturma şansı (yaklaşık); minLvl: Greater / Perfect orb'un alt sınırı, sure: Essence'in garanti ettiği hedef
  function roughOdds(minLvl = 0, sure = null) {
    const probe = { ...fresh0(), rarity: magicOnly() ? 'magic' : 'rare' }, slots = maxSide(probe.rarity), used = { p: 0, s: 0 };
    let P = 1;
    if (sure) { const l = famIndex()[sure.k]; if (l) used[M(l[0]).g]++; }
    for (const x of targets) {
      if (sure && x.k === sure.k) continue;
      const l = famIndex()[x.k] || []; if (!l.length) continue;
      const g = M(l[0]).g, c = candidates(probe, minLvl, [g]); let tot = 0, acc = 0;
      for (const i of c) { tot += M(i).w; if (famKey(M(i)) === x.k && tierOf.get(i) <= x.tier) acc += M(i).w; }
      P *= tot ? Math.min(1, Math.max(0, slots - used[g]) * acc / tot) : 0; used[g]++;
    }
    return P;
  }
  // en iyi yol: Normal / Greater / Perfect orb ve (varsa) hedeflerden birini garanti eden Essence denenir, en yüksek şans seçilir
  function bestOdds() {
    const lvls = isMap() ? [[0, 0]] : [[0, 0], [1, 35], [2, 50]];
    const ess = pool().ess, sures = [null];
    for (const x of targets) if (Object.values(ess).some(([i]) => famKey(M(i)) === x.k && tierOf.get(i) <= x.tier)) sures.push(x);
    let best = { P: 0, tier: 0, sure: null };
    for (const [tier, lv] of lvls) for (const su of sures) { const P = roughOdds(lv, su); if (P > best.P) best = { P, tier, sure: su }; }
    return best;
  }
  async function analyze() {
    const err = $('[data-anerr]'); err.textContent = '';
    try { await loadPasted($('[data-antext]').value); } catch (e) { err.textContent = e.message; return; }
    S.view = 'an'; keep(); paintMode();
    // eşyadaki modlar; varsayılan hedef yalnız değerli olanlar (T1–T3, en fazla 3): düşük kademeli dolgu modları da hedeflenirse
    // maliyet gerçek dışı büyür. Kullanıcı modlara tıklayıp hedefi değiştirebilir.
    const fam = famIndex(), seen = new Set(), all = [];
    // kabul edilen en kötü kademe: aralığının üstü eşyadaki değerin en az %90'ına ulaşan kademe (ticaret aramasıyla aynı ölçü)
    const avgOf = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const loose = (m, k, tr) => {
      const v = avgOf(m.v); if (!(v > 0)) return tr;
      let worst = tr;
      fam[k].forEach((i, j) => { const hi = avgOf([...M(i).t.matchAll(RANGE_RE)].map(r => +r[2])); if (hi >= v * 0.9 && j + 1 > worst) worst = j + 1; });
      return worst;
    };
    for (const m of item.mods) { const k = famKey(M(m.i)), tr = tierOf.get(m.i); if (fam[k] && tr && !seen.has(k) && M(m.i).w > 0) { seen.add(k); all.push({ k, real: tr, tier: loose(m, k, tr), on: false }); } }
    const pickN = [...all].sort((a, b) => a.real - b.real), good = pickN.filter(x => x.real <= 3);
    (good.length ? good : pickN.slice(0, 2)).slice(0, 3).forEach(x => { x.on = true; });
    plan = null;
    an = { ev: evidence(), all, plan: { res: [], busy: false, why: '' }, rough: 0, costOpen: false };
    loadTS().then(() => { if (an) paintAn(); });   // ticaret verisi gelince bağlantı hazırlanır
    $('[data-anin]').hidden = true; $('[data-anout]').hidden = false;
    paintCard(true);
    $('[data-anout]').scrollIntoView({ behavior: 'smooth', block: 'start' });
    runAn();
  }
  let anTimer = 0, gqT = 0;
  // temel eşya fiyatı değişince: iki kutu eşitlenir, analiz açıksa maliyet yeniden hesaplanır
  function baseChanged() {
    root.querySelectorAll('[data-bcost]').forEach(o => { if (document.activeElement !== o) o.value = baseVal; });
    if (S.view === 'an' && an?.costOpen) { clearTimeout(anTimer); anTimer = setTimeout(runCost, 600); }
  }
  // nadirlik hemen hesaplanır; yeniden yapma maliyeti (uzun simülasyon) yalnız "ileri seviye" bölümü açılınca
  async function runAn() {
    targets = an.all.filter(x => x.on).map(({ k, tier }) => ({ k, tier }));
    paintAn();
  }
  async function runCost() {
    if (!an) return;
    an.plan = { res: [], busy: false, why: targets.length ? planProblem() : '' };
    if (!targets.length || an.plan.why) { planRun++; paintAn(); return; }
    an.plan.busy = true; paintAn();
    const mine = an.plan;
    // her yol Normal, Greater ve Perfect orb'larla denenir (Greater/Perfect yalnız yüksek seviyeli mod ekler: güçlü modlar için çoğu zaman daha ucuz)
    for (const tier of [0, 1, 2]) {
      routeTier = tier;
      const ok = await runRoutes(mine, paintAn);
      routeTier = null;
      if (!ok || an.plan !== mine) return;
    }
    mine.busy = false; paintAn();
  }
  // ---- resmî ticaret sitesinde benzer eşyalar: seçili hedef modlar, eşyadaki değerin en az %90'ı
  let TSTATS = null, tsLoading = null;
  const loadTS = () => (tsLoading ||= fetch(DATA + 'trade_stats.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})).then(d => { TSTATS = d; return d; }));
  const tsKey = l => l.replace(RANGE_RE, '#').replace(/(?<![\w#])-?\d+(?:\.\d+)?/g, '#').replace(/^\+/, '').replace(/\+#/g, '#').trim();
  function tradeLink() {
    if (!TSTATS || !tradeLeague) return null;
    const local = ['weapon', 'armour'].includes(cls().grp) || ['shield', 'buckler', 'focus'].includes(S.cls);
    const filters = [], skipped = [];
    for (const x of targets) {
      const m = item.mods.find(mm => famKey(M(mm.i)) === x.k); if (!m) continue;
      const lines = M(m.i).t.split('\n'); let vi = 0;
      lines.forEach(l => {
        const n = (l.match(RANGE_RE) || []).length, vals = m.v.slice(vi, vi + n); vi += n;
        const e = TSTATS[tsKey(l)];
        const id = e && ((m.d && e[2]) || (local && e[1]) || e[0] || e[1]);
        if (!id) { skipped.push(l); return; }
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        const whole = vals.every(v => Number.isInteger(v)), mn = whole ? Math.floor(avg * 0.9) : Math.floor(avg * 0.9 * 10) / 10;
        filters.push(avg != null && avg > 0 ? { id, value: { min: mn } } : { id });
      });
    }
    const query = { status: { option: 'securable' }, type: item.base.n, stats: [{ type: 'and', filters }],
      filters: { type_filters: { filters: { rarity: { option: 'nonunique' } } } } };
    return { url: `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(tradeLeague)}?q=${encodeURIComponent(JSON.stringify({ query, sort: { price: 'asc' } }))}`, n: filters.length, skipped };
  }
  function rarityVerdict(n) {
    return n <= 50 ? [t('Kolay'), 'c1'] : n <= 1000 ? [t('Orta'), 'c2'] : n <= 50000 ? [t('Zor'), 'c3'] : [t('Çok zor'), 'c4'];
  }
  function toggleAnTarget(k) { const x = an?.all.find(o => o.k === k); if (!x) return; x.on = !x.on; runAn(); }
  function paintAn() {   // 27 Kas 2026: maliyet / zorluk hesapları kalktı; yalnız seçili modlarla pazarda arama
    if (!an || !item) return;
    const tl = tradeLink();
    $('[data-anest]').innerHTML = `<h3 class="cf-h">${svg(IC.search)}${t('Pazarda ara')}</h3>
      ${an.all.length ? `<p class="cf-hint">${svg(IC.info)}<span>${t('Önemli modlar seçili (başta T1–T3, en fazla 3); modlara tıklayarak değiştirebilirsin. Ticaret araması bu seçime göre, eşyadaki değerin en az %90\'ı ile yapılır.')}</span></p>
        <div class="cf-antg">${an.all.map(x => { const l = famIndex()[x.k] || [], d = l.length ? M(l[0]) : null;
          return `<button type="button" class="${x.on ? 'on' : ''}" data-antg="${esc(x.k)}" aria-pressed="${x.on}">${x.on ? svg(IC.check) : '<s></s>'}<i class="cf-aff ${d?.g || 'p'}">${d?.g === 's' ? t('S') : t('Ö')}</i><b lang="en">${esc(famText(x.k))}</b><em class="cf-tier ${TIER_CLS(x.tier)}">T${x.tier}+</em></button>`; }).join('')}</div>` : ''}
      ${!targets.length ? `<p class="cf-empty">${t('Hedef mod seçilmedi: yalnız temel eşya aranır. Daha iyi sonuç için yukarıdan mod seç.')}</p>` : ''}
      ${tl ? `<a class="btn cf-trade" href="${esc(tl.url)}" target="_blank" rel="noopener noreferrer">${svg(IC.search)} ${t('Pazarda benzerlerini ara')}</a>
        <p class="cf-hint">${svg(IC.info)}<span>${t('Resmî ticaret sitesi, bu temel eşya ve seçili {n} mod (değerin en az %90\'ı) ile açılır; gerçek satış fiyatlarını orada görürsün.', { n: tl.n })}${tl.skipped.length ? ' ' + t('{n} mod satırı ticaret sitesinde eşleşmedi, süzgece eklenmedi.', { n: tl.skipped.length }) : ''}</span></p>`
        : `<p class="cf-empty">${t('Ticaret bağlantısı hazırlanıyor…')}</p>`}`;
    $('[data-anest]').querySelectorAll('[data-antg]').forEach(b => b.addEventListener('click', () => toggleAnTarget(b.dataset.antg)));
  }

  // ================================================================ Craft Rehberi: adım adım craft (Craft of Exile benzeri)
  // Eşya oyundaki kurallarla ilerler: currency yalnız eşyanın durumu izin veriyorsa basılır; rastgele mod ekleyen orb'larda gelecek modu
  // kullanıcı seçer ve o modun bu basışta gelme şansı yola eklenir (yolun toplam şansı = adımların şanslarının çarpımı).
  const G = { mt: 'mods', q: '', tags: {}, open: new Set(), cur: 'trans', ct: 0, pend: null };
  const ROLLERS = new Set(['trans', 'aug', 'regal', 'alch', 'exalt', 'chaos']);
  const PICKMOD = new Set(['annul', 'fract']);
  const guideOk = key => (magicOnly() ? ['trans', 'aug', 'annul', 'divine', 'vaal', 'chance'].includes(key) : !(isMap() && (key === 'fract' || key === 'chance')));
  function gWhy(key, tier) {
    if (G.pend) return key === G.pend.key ? '' : t('Önce süren adımı bitir.');
    if (!guideOk(key)) return t('Bu eşya türüne basılamaz.');
    return orbCheck(key, tier);
  }
  const TAGS = [['fire', t('Ateş'), 'fi'], ['cold', t('Soğuk'), 'co'], ['lightning', t('Yıldırım'), 'li'], ['chaos', t('Kaos'), 'ch'], ['physical', t('Fiziksel'), 'ph'],
    ['elemental', t('Elemental'), 'el'], ['life', t('Can'), 'lf'], ['mana', t('Mana'), 'mn'], ['defences', t('Savunma'), 'df'], ['armour', t('Zırh'), 'df'], ['evasion', t('Kaçınma'), 'df'],
    ['energy_shield', t('Enerji Kalkanı'), 'df'], ['resistance', t('Direnç'), 'rs'], ['attribute', t('Nitelik'), 'at'], ['attack', t('Saldırı'), 'ak'], ['caster', t('Büyü'), 'cs'],
    ['speed', t('Hız'), 'sp'], ['critical', t('Kritik'), 'cr'], ['damage', t('Hasar'), 'dm'], ['ailment', t('Durum etkisi'), 'ai'], ['minion', t('Minyon'), 'mi'], ['gem', t('Gem'), 'gm'],
    ['curse', t('Lanet'), 'cu'], ['aura', t('Aura'), 'au'], ['flask', t('İksir'), 'fl'], ['charm', t('Tılsım'), 'fl']];
  const TAGMAP = Object.fromEntries(TAGS.map(([k, l, c]) => [k, [l, c]]));
  const pctG = v => pool().incomplete ? '—' : (v >= 0.0995 ? `%${(v * 100).toFixed(v < 0.1 ? 2 : 1)}` : v > 0 ? `%${(v * 100).toFixed(2)}` : '—');
  // şu anki adımda gelebilecek modlar (seçili orb, gücü, Omen'ler ve eşyanın durumu)
  function gAction() {
    const key = G.pend?.key || G.cur, tier = G.pend ? G.pend.tier : G.ct;
    if (G.pend?.key === 'annulx') return { key: 'annul', tier: 0, mode: 'pick', second: true };
    if (G.pend) return { key, tier, mode: 'add', sides: G.pend.sides, min: G.pend.min, homog: G.pend.homog };
    if (gWhy(key, tier)) return { key, tier, mode: 'no', why: gWhy(key, tier) };
    if (key === 'chaos' || PICKMOD.has(key)) return { key, tier, mode: 'pick' };
    if (!ROLLERS.has(key)) return { key, tier, mode: 'press' };
    const e = eff(key);
    return { key, tier, mode: 'add', sides: e.add ? [e.add] : (e.max ? [e.max] : ['p', 's']), min: key === 'alch' ? 0 : lvlOf(key, tier), homog: !!e.homog };
  }
  function gProbe(a) {
    if (G.pend) return item;
    if (a.key === 'trans') return { ...item, rarity: 'magic' };
    if (a.key === 'regal') return { ...item, rarity: 'rare' };
    if (a.key === 'alch') return { ...item, rarity: 'rare', mods: [], veil: [] };
    return item;
  }
  function gCands(a) {
    if (a.mode !== 'add') return [];
    const c = candidates(gProbe(a), a.min, a.sides, a.homog);
    return c.length || !G.pend ? c : candidates(gProbe(a), a.min, ['p', 's'], false);   // Omen'in tarafı dolduysa (Alchemy) öbür taraf
  }
  function guideRows(g, a, cand, ctot, cside) {
    const p = pool(), il = item.ilvl, fam = {}, act = a.mode === 'add';
    for (const i of p[g]) { const m = M(i); if (m.l > il || !(m.w > 0)) continue; (fam[famKey(m)] ||= []).push(i); }
    const q = G.q.toLocaleLowerCase('en'), inc = Object.keys(G.tags).filter(k => G.tags[k] === 1), exc = Object.keys(G.tags).filter(k => G.tags[k] === -1);
    const sideW = act ? cside[g] : p[g].reduce((s2, i) => s2 + (M(i).l <= il && M(i).w > 0 ? M(i).w : 0), 0);
    const allW = act ? ctot : ['p', 's'].reduce((s3, gg) => s3 + p[gg].reduce((s2, i) => s2 + (M(i).l <= il && M(i).w > 0 ? M(i).w : 0), 0), 0);
    const rows = Object.entries(fam).map(([k, ids]) => {
      ids.sort((x1, x2) => M(x2).l - M(x1).l);
      const tg = [...new Set(ids.flatMap(i => M(i).tg || []))];
      if (q && !ids.some(i => M(i).t.toLocaleLowerCase('en').includes(q) || (M(i).n || '').toLocaleLowerCase('en').includes(q))) return null;
      if (inc.some(x => !tg.includes(x)) || exc.some(x => tg.includes(x))) return null;
      const ok = act ? ids.filter(i => cand.has(i)) : ids, w = ok.reduce((s2, i) => s2 + M(i).w, 0);
      return { k, ids, tg, w, on: act ? ok.length > 0 : true, onItem: item.mods.some(m => famKey(M(m.i)) === k) };
    }).filter(Boolean).sort((x1, x2) => (x2.on - x1.on) || x2.w - x1.w);
    const html = rows.map(r => {
      const chips = r.tg.filter(x => TAGMAP[x]).map(x => `<i class="cf-gtc tg-${TAGMAP[x][1]}">${esc(TAGMAP[x][0])}</i>`).join('');
      return `<details class="cf-grow ${r.on ? '' : 'off'} ${r.onItem ? 'has' : ''}" data-gk="${esc(r.k)}" ${G.open.has(r.k) && r.on ? 'open' : ''}><summary>
          <span class="cf-gmt" lang="en">${esc(fmtRange(M(r.ids[0]).t)).replace(/\n/g, '<br>')}${chips ? `<span class="cf-gtcs">${chips}</span>` : ''}</span>
          <span class="cf-gn">${r.ids.length}</span><span class="cf-gn">${M(r.ids[0]).l}</span><span class="cf-gn w">${r.w.toLocaleString('tr-TR')}</span>
          <span class="cf-gn">${pctG(sideW ? r.w / sideW : 0)}</span><span class="cf-gn">${pctG(allW ? r.w / allW : 0)}</span></summary>
        <table class="cf-tt cf-gtt"><tbody>${r.ids.map(i => { const m = M(i), tr = tierOf.get(i), ok = !act || cand.has(i);
          return `<tr class="${act ? (ok ? 'pick' : 'no') : ''}" ${act && ok ? `data-gpick="${i}" title="${esc(t('Bu modu seç'))}"` : ''}><td>${tr && !isMap() ? `<span class="cf-tier ${TIER_CLS(tr)}">T${tr}</span>` : ''}</td>
            <td lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')} <small>${esc(m.n || '')}</small></td>
            <td class="n">${m.l}</td><td class="n">${m.w.toLocaleString('tr-TR')}</td><td class="n">${ok && sideW ? pctG(m.w / sideW) : '—'}</td><td class="n">${ok && allW ? pctG(m.w / allW) : '—'}</td>
            ${act ? `<td class="n">${ok ? `<span class="cf-gsel">${t('Seç')}</span>` : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></details>`;
    }).join('');
    return { html, n: rows.filter(r => r.on).length, tot: sideW };
  }
  // ---- adımlar
  function gFinish(name, before, removed, omenNames, msg, pr) {
    after(name, before, removed, false, omenNames, '', msg);
    if (log[0] && pr != null) log[0].p = pr;
    paintGuide();
  }
  function gAdd(i) {
    const a = gAction(); if (a.mode !== 'add') return;
    const c = gCands(a); if (!c.includes(i)) { x.toast(t('Bu mod şu an gelemez.'), true); return; }
    let tot = 0; for (const j of c) tot += M(j).w;
    const pr = M(i).w / tot, name = orbName(a.key, a.tier);
    snapshot();
    const before = new Set(item.mods.map(m => m.i)), removed = [];
    let om = [], msg = '';
    if (!G.pend) {
      const e = eff(a.key);
      if (a.key === 'trans') item.rarity = 'magic';
      if (a.key === 'regal') { item.rarity = 'rare'; item.name = rareName(); }
      if (a.key === 'alch') { removed.push(...item.mods.map(m => m.i)); item.mods = []; item.veil = []; item.rarity = 'rare'; item.name = rareName(); }
      const left = a.key === 'alch' ? 3 : a.key === 'exalt' && e.n === 2 ? 1 : 0;
      if (left) G.pend = { key: a.key, tier: a.tier, left, sides: a.sides, min: a.min, homog: a.homog };
      spent(name); om = e.names; for (const n of om) { spent(n); omens.delete(n); }
    } else if (--G.pend.left <= 0 || a.key === 'chaos') G.pend = null;
    item.mods.push(newMod(i));
    if (G.pend && G.pend.key !== 'chaos') msg = t('{n} mod daha seç', { n: G.pend.left });
    gFinish(G.pend?.key === a.key || !G.pend ? name : name, before, removed, om, msg, pr);
  }
  function gModClick(k) {
    const a = gAction(), m = item.mods[k]; if (!m || a.mode !== 'pick') return;
    const name = orbName(a.key, a.tier), e = eff(a.key);
    if (a.key === 'fract') {
      const c = item.mods.filter(mm => !mm.fr); if (m.fr) return;
      snapshot(); const before = new Set(item.mods.map(mm => mm.i));
      m.fr = true; spent(name);
      gFinish(name, before, [], [], t('kırıldı') + ': ' + (M(m.i).n || ''), 1 / c.length); return;
    }
    if (a.second) {   // Greater Annulment: ikinci silme (orb zaten harcandı)
      const c2 = removable(item).map(([mm]) => mm); if (!c2.includes(m)) return;
      snapshot(); const before = new Set(item.mods.map(mm => mm.i));
      item.mods.splice(k, 1); G.pend = null;
      gFinish(name, before, [m.i], [], '', 1 / c2.length); return;
    }
    const c = removable(item, e.rem, e.low, e.light).map(([mm]) => mm);
    if (!c.includes(m)) { x.toast(e.rem || e.light || e.low ? t('Seçili Omen bu modu sildirmez.') : t('Bu mod silinemez (kırık).'), true); return; }
    snapshot();
    const before = new Set(item.mods.map(mm => mm.i));
    item.mods.splice(k, 1); spent(name);
    for (const n of e.names) { spent(n); omens.delete(n); }
    if (a.key === 'chaos') G.pend = { key: 'chaos', tier: a.tier, left: 1, sides: ['p', 's'], min: lvlOf('chaos', a.tier), homog: false };
    else if (e.n === 2 && item.mods.some(mm => !mm.fr)) G.pend = { key: 'annulx', tier: 0, left: 1 };
    gFinish(name, before, [m.i], e.names, a.key === 'chaos' ? t('şimdi gelecek modu seç') : '', 1 / c.length);
  }
  function gReveal(i) {
    const v = item.veil[0]; if (!v) return;
    const c = revealPool(item, v); if (!c.includes(i)) return;
    let tot = 0; for (const j of c) tot += M(j).w;
    const pr = 1 - Math.pow(1 - M(i).w / tot, 3);
    snapshot(); const before = new Set(item.mods.map(m => m.i));
    item.veil.shift(); item.mods.push({ ...newMod(i), d: 1 });
    gFinish('Well of Souls', before, [], [], t('Abyss modu açıldı'), pr);
  }
  function pathOdds() { let p = 1, n = 0; for (const l of log) if (l.p != null) { p *= l.p; n++; } return { p, n }; }
  function paintGuide() {
    const box = $('[data-guide]'); if (!box || !item || !D) return;
    const p = pool(), il = item.ilvl, c = cls();
    if (!G.pend && !guideOk(G.cur)) { G.cur = 'trans'; G.ct = 0; }
    const a = gAction(), candL = gCands(a), cand = new Set(candL);
    let ctot = 0; const cside = { p: 0, s: 0 };
    for (const i of candL) { ctot += M(i).w; cside[M(i).g] += M(i).w; }
    const present = new Set([...p.p, ...p.s].flatMap(i => M(i).tg || []));
    const essN = Object.keys(p.ess).length, abN = (p.ab?.p.length || 0) + (p.ab?.s.length || 0), corN = (p.cor || []).length;
    const essIcon = Object.keys(p.ess)[0] || 'Essence of the Body';
    // yöntem yalnız eşyanın şu anki durumunda kullanılabiliyorsa açık (oyundaki gibi: beyaz eşyaya Essence basılmaz)
    const essUse = essN > 0 && !G.pend && Object.keys(p.ess).some(n => !essCheck(n));
    const abUse = abN > 0 && !G.pend && ((item.veil || []).length > 0 || boneNames().some(n => !boneCheck(n)));
    const essWhy = !essN ? t('Bu eşya türüne basılabilen Essence yok.') : G.pend ? t('Önce süren adımı bitir.') : item.cor ? t('Bozulmuş (Corrupted) eşya artık değiştirilemez.')
      : item.rarity === 'normal' ? t('Önce Orb of Transmutation ile eşyayı Magic (mavi) yap: Essence Magic eşyaya basılır (Perfect Essence ise Rare eşyaya).') : t('Şu an basılabilecek Essence yok.');
    const abWhy = !abN ? t('Bu eşya türünde Abyss modu yok.') : G.pend ? t('Önce süren adımı bitir.') : item.cor ? t('Bozulmuş (Corrupted) eşya artık değiştirilemez.') : t('Abyss kemiği yalnız Rare (sarı) eşyaya basılır.');
    const tabs = [['mods', t('Currency\'ler'), 'Exalted Orb', true, ''], ['ess', t('Essence\'ler'), essIcon, essUse, essWhy], ['ab', t('Abyss (Desecrate)'), `Preserved ${c.bone || 'Jawbone'}`, abUse, abWhy], ['cor', t('Vaal büyüleri'), 'Vaal Orb', corN > 0, t('Bu eşya türünde Vaal büyüsü yok.')]];
    if (!tabs.some(([k, , , ok]) => k === G.mt && ok)) G.mt = 'mods';
    const head = r => `<div class="cf-ghd ${a.mode === 'add' ? 'act' : ''}"><span>${r}</span><span>${t('Kademe')}</span><span>${t('Seviye')}</span><span>${t('Ağırlık')}</span><span>${t('Taraf %')}</span><span>${t('Toplam %')}</span></div>`;
    const omenBtns = keys => OMENS.filter(o => keys.includes(o[1]) && (!o[2].chaotic || isMap())).map(([n, k, e]) => `<button type="button" class="${omens.has(n) ? 'on' : ''}" data-omen="${esc(n)}" aria-pressed="${omens.has(n)}" title="${esc(OMEN_INFO[k] + ' ' + omenShort(e, k))}">${icn(n)}<span lang="en">${esc(n.replace(/^Omen of /, ''))}</span></button>`).join('');
    let body = '', prompt = '';
    const nm = orbName(a.key === 'annulx' ? 'annul' : a.key, a.tier);
    if (G.mt === 'mods') {
      if (a.mode === 'no') prompt = `<p class="cf-gcurinfo bad">${icn(nm)}<span><b lang="en">${esc(nm)}</b> — ${t('Şu an basılamaz')}: ${esc(a.why)}</span></p>`;
      else if (a.mode === 'add') prompt = `<p class="cf-gcurinfo go">${icn(nm)}<span><b lang="en">${esc(nm)}</b> — ${G.pend?.key === 'alch' ? t('Orb of Alchemy: {n} mod daha seç.', { n: G.pend.left + 1 }) : G.pend?.key === 'chaos' ? t('Silinen modun yerine gelecek modu seç.') : G.pend ? t('{n} mod daha seç.', { n: G.pend.left + 1 }) : t('Aşağıdan gelecek modu seç (kademeye tıkla).')}
          ${t('Yüzde, o modun bu basışta gelme şansıdır; yolun şansına eklenir.')}${a.min ? ' ' + t('Yalnız {n}+ seviye modlar gelir.', { n: a.min }) : ''}</span></p>`;
      else if (a.mode === 'pick' || a.key === 'annulx') prompt = `<p class="cf-gcurinfo go">${icn(nm)}<span><b lang="en">${esc(nm)}</b> — ${a.key === 'fract' ? t('Sağdaki eşyada kırılacak modu seç.') : t('Sağdaki eşyada silinecek modu seç.')} ${a.key === 'chaos' ? t('Sonra yerine gelecek modu seçeceksin.') : ''}</span></p>`;
      else prompt = `<p class="cf-gcurinfo go">${icn(nm)}<span><b lang="en">${esc(nm)}</b> — ${esc(ORB_INFO[a.key])} ${a.key === 'vaal' ? t('Olası sonuçlar') + ': ' + esc(vaalOutcomes(item, !!eff('vaal').cor).map(o => o[1]).join(' · ')) : ''}</span>
          <button type="button" class="btn sm" data-gpress>${t('Bas')}</button></p>`;
      const P = guideRows('p', a, cand, ctot, cside), Sx = guideRows('s', a, cand, ctot, cside);
      body = `<div class="cf-gcols">
        <div class="cf-gcol"><h3 class="cf-gh p">${t('Ön ekler')} <small>${P.n}</small></h3>${head(t('Mod'))}${P.html || `<p class="cf-empty">${t('Eşleşen mod yok.')}</p>`}
          <div class="cf-gtot"><span>${t('Toplam ağırlık')}</span><b>${P.tot.toLocaleString('tr-TR')}</b></div></div>
        <div class="cf-gcol"><h3 class="cf-gh s">${t('Son ekler')} <small>${Sx.n}</small></h3>${head(t('Mod'))}${Sx.html || `<p class="cf-empty">${t('Eşleşen mod yok.')}</p>`}
          <div class="cf-gtot"><span>${t('Toplam ağırlık')}</span><b>${Sx.tot.toLocaleString('tr-TR')}</b></div></div></div>`;
    } else if (G.mt === 'ess') {
      const rows = Object.entries(p.ess).map(([n, [i, rem]]) => ({ n, i, rem, m: M(i), why: essCheck(n) })).sort((x1, x2) => x1.n.replace(/^(Lesser|Greater|Perfect) /, '').localeCompare(x2.n.replace(/^(Lesser|Greater|Perfect) /, '')) || x1.m.l - x2.m.l);
      body = `<p class="cf-hint">${svg(IC.info)}<span>${t('Essence\'e tıklayınca eşyaya basılır. Basılamayanların üstü çizili (fareyle üzerine gelince nedeni yazar).')}</span></p>
        <div class="cf-gmeth om">${omenBtns(['pess'])}</div>
        <div class="cf-glist">${rows.map(r => { const tr = tierOf.get(r.i);
        return `<div class="cf-gess ${r.why ? 'off' : 'pick'}" ${r.why ? `title="${esc(r.why)}"` : `data-gess="${esc(r.n)}"`}><span class="cf-gico">${icn(r.n)}</span><div><b lang="en">${esc(r.n)}</b><small>${r.rem ? t('Rare eşyadan rastgele 1 modu silip bu modu garanti ekler') : t('Magic eşyayı Rare yapıp bu modu garanti ekler')}</small></div>
          <span class="cf-aff ${r.m.g}">${r.m.g === 'p' ? t('Ö') : t('S')}</span><span class="cf-gmt" lang="en">${esc(fmtRange(r.m.t)).replace(/\n/g, '<br>')}</span>
          ${tr ? `<span class="cf-tier ${TIER_CLS(tr)}">T${tr}</span>` : `<span class="cf-tier ess">${t('Essence')}</span>`}<em>${price[r.n] ? fmtEx(price[r.n]) : ''}</em></div>`; }).join('')}</div>`;
    } else if (G.mt === 'ab') {
      const v = item.veil[0];
      if (v) {
        const cl = revealPool(item, v); let tt = 0; for (const j of cl) tt += M(j).w;
        body = `<p class="cf-gcurinfo go">${icn('Omen of Abyssal Echoes')}<span><b>Well of Souls</b> — ${t('Gizli modu aç: aşağıdan çıkmasını istediğin modu seç. Yüzde, oyundaki 3 seçenek arasında o modun çıkma şansıdır.')}</span></p>
          <div class="cf-glist">${cl.map(i => ({ i, m: M(i), p3: 1 - Math.pow(1 - M(i).w / tt, 3) })).sort((x1, x2) => x2.p3 - x1.p3).map(r => `<div class="cf-gess pick" data-grev="${r.i}">${r.m.ab ? `<span class="cf-lord ${LORD_CLS[r.m.ab]}">${esc(r.m.ab)}</span>` : `<span class="cf-tier ${TIER_CLS(tierOf.get(r.i) || 4)}">T${tierOf.get(r.i) || '?'}</span>`}
            <span class="cf-aff ${r.m.g}">${r.m.g === 'p' ? t('Ö') : t('S')}</span><span class="cf-gmt" lang="en">${esc(fmtRange(r.m.t)).replace(/\n/g, '<br>')}</span><em>${pctG(r.p3)}</em></div>`).join('')}</div>`;
      } else {
        const rows = [...(p.ab?.p || []), ...(p.ab?.s || [])].map(i => M(i)).sort((x1, x2) => x1.ab.localeCompare(x2.ab) || x1.g.localeCompare(x2.g));
        body = `<p class="cf-hint">${svg(IC.info)}<span>${t('Rare eşyaya bir Abyss kemiği bas: eşyaya gizli bir mod eklenir, sonra burada Well of Souls gibi açarsın. Lord Omen\'i (Sovereign / Liege / Blackblooded) o lordun modunu garanti eder.')}</span></p>
          <div class="cf-gmeth cur">${boneNames().map(n => { const why = boneCheck(n); return `<button type="button" class="${why ? 'off' : ''}" data-bone="${esc(n)}" title="${esc(why || BONE_INFO[c.bone])}">${icn(n)}<span lang="en">${esc(n)}</span></button>`; }).join('')}</div>
          <div class="cf-gmeth om">${omenBtns(['bone', 'reveal'])}</div>
          <div class="cf-glist">${rows.map(m => `<div class="cf-gess"><span class="cf-lord ${LORD_CLS[m.ab]}">${esc(m.ab)}</span><span class="cf-aff ${m.g}">${m.g === 'p' ? t('Ö') : t('S')}</span>
            <span class="cf-gmt" lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')}</span><em>${t('seviye')} ${m.l}</em></div>`).join('')}</div>`;
      }
    } else {
      body = `<p class="cf-hint">${svg(IC.info)}<span>${t('Vaal Orb sonuçlarından biri bu büyülerden birini rastgele ekler (hepsi eşit şanslı sayılır). Vaal Orb\'u Currency\'ler sekmesinden basabilirsin.')}</span></p>
        <div class="cf-glist">${p.cor.map(i => M(i)).map(m => `<div class="cf-gess"><span class="cf-gico">${icn('Vaal Orb')}</span><span class="cf-gmt" lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')}</span><em>${pctG(1 / p.cor.length)}</em></div>`).join('')}</div>`;
    }
    const any = Object.values(G.tags).some(Boolean) || G.q;
    const od = pathOdds(), tot = Object.entries(spend).reduce((s2, [n, k]) => s2 + (price[n] || 0) * k, 0);
    const stage = $('[data-stage]')?.innerHTML || '';
    box.innerHTML = `<div class="cf-ghead">
        <div class="cf-gpick"><div class="cf-groups">${GROUPS.map(([g, n]) => `<button type="button" data-grp="${g}" class="${g === S.grp ? 'on' : ''}">${n}</button>`).join('')}</div>
          <div class="cf-gcls">${idx.classes.filter(k => k.grp === S.grp).map(k => `<button type="button" data-cls="${k.id}" class="${k.id === S.cls ? 'on' : ''}"><img src="${esc(k.icon)}" alt="" loading="lazy">${esc(t(k.tr))}</button>`).join('')}</div></div>
        <div class="cf-gbase"><img src="${esc(item.base.i)}" alt=""><div><label>${t('Temel eşya')}<select data-gbase>${D.bases.map(b => `<option value="${esc(b.n)}" ${b.n === item.base.n ? 'selected' : ''}>${esc(b.n)}${b.il ? ` (${b.il})` : ` · ${t('Düşme seviyesi {n}', { n: b.lvl })}`}</option>`).join('')}</select></label>
          ${isMap() ? `<small>${t('Bölge seviyesi')}: <b>${il}</b></small>` : `<label>${t('Eşya seviyesi')}<input type="number" min="1" max="86" value="${il}" data-gilvl></label>`}</div></div>
      </div>
      <div class="cf-gwrap"><div class="cf-gmain">
        <h3 class="cf-h3">${t('Bir yöntem seç')}</h3>
        <div class="cf-gmeth">${tabs.map(([k, l, ic, ok, why]) => `<button type="button" data-gmt="${k}" data-gwhy="${ok ? '' : esc(why)}" class="${k === G.mt ? 'on' : ''} ${ok ? '' : 'off'}" title="${ok ? '' : esc(why)}">${icn(ic)}${esc(l)}</button>`).join('')}</div>
        ${G.mt === 'mods' ? `<div class="cf-gmeth cur">${ORB_DEF.map(([k, names]) => { const why = gWhy(k, k === G.cur ? G.ct : 0);
            return `<button type="button" ${guideOk(k) ? `data-gcur="${k}"` : 'disabled'} class="${k === (G.pend ? (G.pend.key === 'annulx' ? 'annul' : G.pend.key) : G.cur) ? 'on' : ''} ${why ? 'off' : ''}" title="${esc(why || ORB_INFO[k])}">${icn(names[0])}<span lang="en">${esc(names[0])}</span></button>`; }).join('')}</div>
          ${(() => { const d = ORB_DEF.find(o => o[0] === G.cur); return d && d[1].length > 1 && !G.pend ? `<div class="cf-gmeth tier">${d[1].map((n, k) => { const why = gWhy(G.cur, k);
            return `<button type="button" data-gct="${k}" class="${k === G.ct ? 'on' : ''} ${why ? 'off' : ''}" title="${esc(why || '')}">${icn(n)}<span lang="en">${esc(n)}</span>${d[2][k] && !isMap() ? `<small>${t('{n}+ seviye', { n: d[2][k] })}</small>` : ''}</button>`; }).join('')}</div>` : ''; })()}
          ${!G.pend && OMENS.some(o => o[1] === G.cur) ? `<div class="cf-gomh">${t('Kullanılabilir Omen\'ler')}</div><div class="cf-gmeth om">${omenBtns([G.cur])}</div>` : ''}
          ${prompt}` : ''}
        <div class="cf-gfilt"><label class="cf-search sm">${svg(IC.search)}<input data-gq placeholder="${t('Modlarda ara…')}" value="${esc(G.q)}" autocomplete="off" lang="en"></label>
          <div class="cf-gtags">${TAGS.filter(([k]) => present.has(k)).map(([k, l, cc]) => `<button type="button" class="cf-gtag tg-${cc} ${G.tags[k] === 1 ? 'in' : G.tags[k] === -1 ? 'ex' : ''}" data-gtag="${k}" title="${t('Bir kez: yalnız bunlar · iki kez: bunlar hariç')}">${G.tags[k] === -1 ? '−' : G.tags[k] === 1 ? '+' : ''}${esc(l)}</button>`).join('')}
            ${any ? `<button type="button" class="cf-gtag clr" data-gclear>${t('Temizle')}</button>` : ''}</div></div>
        ${body}
        <p class="cf-hint">${svg(IC.info)}<span>${t('Ağırlık: modun rastgele gelme payı (büyük = sık). Taraf %: bir ön ek (ya da son ek) gelirken bu modun gelme şansı; Toplam %: herhangi bir rastgele modda gelme şansı. Yalnız eşya seviyesine uyan kademeler sayılır. Ağırlıklar poe2db referans alınarak yaklaşıktır.')}</span></p>
      </div>
      <aside class="cf-gside">
        <div class="cf-stage cf-gcard ${a.mode === 'pick' ? 'pickmode' : ''}">${stage}</div>
        <div class="cf-gstat"><div><small>${t('Adım')}</small><b>${od.n}</b></div><div><small>${t('Bu yolun şansı')}</small><b>${!pool().incomplete && od.n ? (od.p >= 0.001 ? pctG(od.p) : `1 / ${Math.round(1 / od.p).toLocaleString('tr-TR')}`) : '—'}</b></div><div><small>${t('Harcama')}</small><b>${tot ? fmtEx(tot) : '—'}</b></div></div>
        <div class="cf-tools"><button type="button" class="btn ghost sm" data-gundo ${hist.length ? '' : 'disabled'}>${svg(IC.undo)} ${t('Geri al')}</button><button type="button" class="btn ghost sm" data-grestart>${svg(IC.reset)} ${t('Eşyayı sıfırla')}</button></div>
        <h4 class="cf-gh2">${t('Son değişiklikler')}</h4>
        <div class="cf-glog">${log.slice(0, 8).map(l => `<div class="cf-li">${icn(l.name)}<span><b lang="en">${esc(l.name)}</b>${l.p != null ? `<em class="cf-glp">${pctG(l.p)}</em>` : ''}
          ${l.msg ? `<small class="ms">${esc(l.msg)}</small>` : ''}${(l.om || []).map(n => `<small class="om" lang="en">${esc(n.replace(/^Omen of /, ''))}</small>`).join('')}${l.removed.map(n => `<small class="rm" lang="en">− ${esc(n)}</small>`).join('')}${l.added.map(n => `<small class="ad" lang="en">+ ${esc(n)}</small>`).join('')}</span></div>`).join('') || `<p class="cf-empty">${t('Henüz bir şey basmadın. Soldan bir currency seç; beyaz eşyaya önce Orb of Transmutation ya da Orb of Alchemy basılır.')}</p>`}</div>
        <p class="cf-hint">${svg(IC.info)}<span>${t('Sağdaki eşyada bir modun üzerine gelince nereden geldiği görünür. Silme ya da kırma adımında modun üzerine tıkla.')}</span></p>
      </aside></div>`;
    box.querySelectorAll('[data-gk]').forEach(dl => dl.addEventListener('toggle', () => { if (dl.open) G.open.add(dl.dataset.gk); else G.open.delete(dl.dataset.gk); }));
  }

  // ---------------------------------------------------------------- arayüz
  view.innerHTML = `<div class="cf-root">
    <section class="tl-hero xl-hero cf-hero"><div class="pn-art" style="background-image:url(${x.IMG}promo/vaal.webp)"></div><div class="up-shade"></div><canvas class="pn-embers"></canvas>
      <div class="wrap tl-hero-in xl-in">
        <div class="crumbs"><a href="/">${t('Ana Sayfa')}</a> / ${t('Araçlar')} / ${t('Eşya Üretme Simülasyonu')}</div>
        <span class="kicker">${x.RUNE}${t('Araçlar')}</span>
        <h1 class="tl-title">${t('Eşya Üretme Simülasyonu')}</h1>
        <p class="tl-sub">${t('Bir temel eşya seç, üzerine orb ve Essence bas, eşyanın nasıl değiştiğini oyundaki gibi gör. Gerçek oyunda currency harcamadan hangi modları alabileceğini dene.')}</p>
        <div class="cf-steps"><span><b>1</b>${t('Eşyanı seç')}</span><i></i><span><b>2</b>${t('Orb ya da Essence bas')}</span><i></i><span><b>3</b>${t('Sonucu ve harcamayı gör')}</span></div>
        <div class="cf-modes"><div class="lf-modes" role="tablist"><button type="button" data-cmode="basic">${t('Basit')}</button><button type="button" data-cmode="adv">${t('İleri seviye')}</button><button type="button" data-cmode="an">${t('Pazarda Ara')}</button><button type="button" data-cmode="guide">${t('Craft Rehberi')}</button>${simOk() ? `<button type="button" data-cmode="sim">${t('Simülatör')}</button>` : ''}</div>
          <small data-cmodeh></small></div>
      </div><div class="hero-frieze" aria-hidden="true"></div></section>
    <section class="section cf-sec"><div class="wrap cf-grid">
      <aside class="cf-left">
        <h2 class="cf-h"><b>1</b>${t('Eşyanı seç')}</h2>
        <div class="cf-groups" data-groups>${GROUPS.map(([g, n]) => `<button type="button" data-grp="${g}">${n}</button>`).join('')}</div>
        <div class="cf-classes" data-classes></div>
        <button type="button" class="cf-paste" data-paste>${svg(IC.paste)}<span><b>${t('Oyundan eşya yapıştır')}</b><small>${t('Ctrl+C ile kopyaladığın eşyadan devam et')}</small></span></button>
        <label class="cf-search">${svg(IC.search)}<input data-bq placeholder="${t('Temel eşya ara…')}" autocomplete="off" lang="en"></label>
        <div class="cf-bases" data-bases></div>
        <p class="cf-hint cf-mapil" data-mapil></p>
        <div class="cf-ilvl" data-ilbox>
          <div class="cf-ilvlh"><span>${t('Eşya seviyesi')}</span><b data-ilvlv>${S.ilvl}</b></div>
          <input type="range" min="1" max="86" value="${S.ilvl}" data-ilvl>
          <div class="cf-ilvlq">${[[45, t('Hikâye')], [65, t('Erken harita')], [75, t('Harita')], [82, t('Endgame')], [86, t('En yüksek')]].map(([v, l]) => `<button type="button" data-ilq="${v}"><b>${v}</b>${l}</button>`).join('')}</div>
          <p class="cf-hint">${svg(IC.info)}<span>${t('Eşya seviyesi, hangi modların hangi kademede (tier) gelebileceğini belirler. Yüksek seviye = daha güçlü modlar.')}</span></p>
        </div>
      </aside>
      <div class="cf-center">
        <div class="cf-active" data-active></div>
        <div class="cf-stage" data-stage></div>
        <div class="cf-tools"><button type="button" class="btn ghost sm" data-undo>${svg(IC.undo)} ${t('Geri al')}</button>
          <button type="button" class="btn ghost sm" data-restart>${svg(IC.reset)} ${t('Eşyayı sıfırla')}</button></div>
        <div class="cf-what" data-what></div>
        <div class="cf-log" data-log></div>
      </div>
      <aside class="cf-right">
        <h2 class="cf-h"><b>2</b>${t('Orb ya da Essence bas')}</h2>
        <div class="cf-ptier adv-only" role="group" aria-label="${t('Orb gücü')}">${TIER_LABEL.map((l, k) => `<button type="button" data-pt="${k}">${l}</button>`).join('')}</div>
        <p class="cf-hint cf-pthint adv-only" data-pthint></p>
        <div class="cf-orbs" data-orbs></div>
        <p class="cf-hint basic-only">${svg(IC.info)}<span>${t('Omen, Essence, Abyss kemikleri, Greater / Perfect orb\'lar ve hedef planı İleri seviyede.')}</span></p>
        <div class="cf-spend" data-spend></div>
        <div class="cf-advbox adv-only"><div data-abyss></div>
        <div>
          <h3 class="cf-h3">${t('Omen\'ler')}</h3>
          <p class="cf-hint">${svg(IC.info)}<span>${t('Omen\'i etkinleştir, sonra ilgili orb\'u bas: Omen o orb\'u değiştirir ve harcanır. Aynı anda birden fazlası etkin olabilir.')}</span></p>
          <div class="cf-omens" data-omens></div>
          <div data-esswrap><h3 class="cf-h3">${t('Essence\'ler')} <small data-esscount></small></h3>
          <div class="cf-ess" data-ess></div></div>
        </div></div>
      </aside>
    </div>
    <div class="wrap cf-bottom">
      <div class="cf-modlist">
        <div class="cf-mlh"><h2 class="cf-h"><b>3</b>${t('Bu eşyaya gelebilecek modlar')}</h2>
          <div class="cf-mtabs" data-mtabs></div>
          <label class="cf-search sm">${svg(IC.search)}<input data-mq placeholder="${t('Modlarda ara…')}" autocomplete="off" lang="en"></label></div>
        <p class="cf-hint">${svg(IC.info)}<span>${t('Yüzde, bir sonraki rastgele modun bu gruptan gelme şansıdır (seçili orb gücüne ve eşyanın şimdiki hâline göre). Kilitli kademeler için eşya seviyesi yetmiyor.')}</span></p>
        <div class="cf-mods" data-mods></div>
      </div>
      <div class="cf-plan adv-only" data-plan></div>
      <p class="cf-note">${svg(IC.info)}<span>${t('Olasılıklar <b>poe2db</b> referans alınarak yaklaşık olarak yazılmıştır; modların gerçek gelme ağırlıkları oyun dosyalarında yayınlanmaz. Mod listesi ve kademeler oyunun verisinden (RePoE) alınır.')}</span></p>
    </div></section>
    <section class="section cf-guide"><div class="wrap" data-guide></div></section>
    <section class="section cf-simw"><div class="csm-wrap" data-sim></div></section>
    <section class="section cf-an"><div class="wrap">
      <div class="cf-anin" data-anin>
        <h2 class="cf-h"><b>1</b>${t('Oyundaki eşyanı yapıştır')}</h2>
        <p class="cf-hint">${svg(IC.info)}<span>${t('Oyunda eşyanın üzerine gel, Ctrl+C\'ye bas (daha ayrıntılı sonuç için Ctrl+Alt+C) ve aşağıya yapıştır. Site eşyayı oyundaki gibi gösterir ve seçtiğin modlarla resmî ticaret sitesinde benzerlerini arar.')}</span></p>
        <textarea class="input cf-ptext cf-antext" rows="12" data-antext placeholder="Item Class: Bows&#10;Rarity: Rare&#10;…" lang="en"></textarea>
        <p class="cf-perr" data-anerr></p>
        <div class="cf-pbtns"><button type="button" class="btn" data-ango>${svg(IC.search)} ${t('Eşyayı göster')}</button></div>
      </div>
      <div class="cf-anout" data-anout hidden>
        <div class="cf-anhead"><button type="button" class="btn ghost sm" data-annew>${svg(IC.paste)} ${t('Başka eşya yapıştır')}</button>
          <button type="button" class="btn ghost sm" data-anopen>${svg(IC.play)} ${t('Simülatörde aç')}</button></div>
        <div class="cf-stage cf-ancard" data-ancard></div>
        <div class="cf-angrid one"><div class="cf-anbox" data-anest></div></div>
      </div>
    </div></section></div>`;
  const root = view.querySelector('.cf-root'), $ = s => root.querySelector(s);
  const stopE = x.embers?.(root.querySelector('.pn-embers'), 24);

  // ---- 1: tür ve temel eşya seçimi
  function paintClasses() {
    align();
    root.querySelectorAll('[data-grp]').forEach(b => b.classList.toggle('on', b.dataset.grp === S.grp));
    $('[data-classes]').innerHTML = idx.classes.filter(c => c.grp === S.grp).map(c => `<button type="button" data-cls="${c.id}" class="${c.id === S.cls ? 'on' : ''}">
      <img src="${esc(c.icon)}" alt="" loading="lazy"><span>${esc(t(c.tr))}</span><small>${c.n}</small></button>`).join('');
  }
  function paintBases() {
    align();
    const q = ($('[data-bq]').value || '').trim().toLocaleLowerCase('en');
    const list = D.bases.filter(b => !q || b.n.toLocaleLowerCase('en').includes(q));
    $('[data-bases]').innerHTML = list.map(b => `<button type="button" data-base="${esc(b.n)}" class="${b.n === item?.base?.n ? 'on' : ''} ${!b.il && b.lvl > S.ilvl ? 'hi' : ''}">
      <img src="${esc(b.i)}" alt="" loading="lazy"><span><b lang="en">${esc(b.n)}</b><small>${b.il ? t('Bölge seviyesi {n}', { n: b.il }) : t('Düşme seviyesi {n}', { n: b.lvl })}</small></span></button>`).join('')
      || `<p class="cf-empty">${t('Eşleşen temel eşya yok.')}</p>`;
  }
  async function selectClass(id, baseName) {
    S.cls = id;
    const c = idx.classes.find(k => k.id === id); if (c) S.grp = c.grp;
    paintClasses();
    $('[data-bases]').innerHTML = `<div class="cf-empty">${t('Yükleniyor…')}</div>`;
    D = await loadCls(id);
    if (seq !== x.seq()) return;
    const plain = k => !/^Rune(forged|mastered) /.test(k.n);   // kendiliğinden seçimde normal eşya (Runeforged çeşitleri listede durur)
    const b = D.bases.find(k => k.n === baseName) || [...D.bases].reverse().find(k => k.lvl <= S.ilvl && plain(k)) || [...D.bases].reverse().find(k => k.lvl <= S.ilvl) || D.bases[D.bases.length - 1];
    selectBase(b);
  }
  function selectBase(b) {
    item = newItem(b);
    hist = []; spend = {}; log = []; fresh = new Set(); G.pend = null;
    buildTiers();
    const fams = famIndex(); targets = targets.filter(x => fams[x.k]).map(x => ({ ...x, tier: Math.min(x.tier, fams[x.k].length) }));
    keep(); paintMode(); paintBases(); paintCard(false); paintShelf(); paintSpend(); paintMods(); paintPlan();
    if (S.view === 'guide') paintGuide();
    simPaint();
  }

  // ---- eşya kartı (oyundaki gibi)
  const TIER_CLS = k => (k === 1 ? 't1' : k === 2 ? 't2' : k <= 4 ? 't3' : 't4');
  // "Bu mod nereden gelir?": mod satırının üzerine gelince hangi currency'lerle (ve yaklaşık şansla) gelebileceği
  const icn = n => (CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : '');
  function modChance(i, minLvl) {   // boş bir Rare'e bir basışta bu modun bu kademe ya da daha iyisiyle gelme şansı
    const d = M(i), tr = tierOf.get(i), probe = { ...fresh0(), rarity: magicOnly() ? 'magic' : 'rare' };
    const c = candidates(probe, minLvl, ['p', 's']); let tot = 0, acc = 0;
    for (const j of c) { tot += M(j).w; if (famKey(M(j)) === famKey(d) && tierOf.get(j) <= tr) acc += M(j).w; }
    return tot ? acc / tot : 0;
  }
  function modSource(m) {
    const d = M(m.i), rows = [];
    const row = (names, txt, pct) => rows.push(`<span class="cf-msr">${names.map(icn).join('')}<span>${txt}</span>${pct != null ? `<em>${pct}</em>` : ''}</span>`);
    if (d.ab) {
      const om = { Ulaman: 'Omen of the Sovereign', Amanamu: 'Omen of the Liege', Kurgal: 'Omen of the Blackblooded' }[d.ab];
      row([`Preserved ${cls().bone || 'Jawbone'}`], t('Yalnız Abyss kemiği + Well of Souls ile gelir ({l} lordu modu).', { l: d.ab }));
      if (om) row([om], t('{o} ile bu lordun modu garanti seçeneklere gelir.', { o: om }));
    } else if (d.e) {
      const es = Object.entries(pool().ess).filter(([, [j]]) => j === m.i).map(([n]) => n);
      row(es.slice(0, 2), t('Yalnız Essence ile gelir: {e}', { e: es.join(', ') || 'Essence' }));
    } else if (d.g === 'c') {
      row(['Vaal Orb'], t('Vaal büyüsü: yalnız Vaal Orb ile gelir.'));
    } else {
      const tr = tierOf.get(m.i), pct = p => (p >= 0.001 ? `~%${(p * 100).toFixed(p < 0.1 ? 1 : 0)}` : '<%0.1');
      const lv = isMap() ? [[0, 0]] : [[0, 0], [1, 35], [2, 50]];
      rows.push(`<i class="cf-msh">${isMap() ? t('Bir Exalted basışta gelme şansı:') : t('Bir Exalted basışta T{t} ya da daha iyisinin gelme şansı:', { t: tr })}</i>`);
      for (const [k, l] of lv) { const n = ORB_DEF.find(o => o[0] === 'exalt')[1][k], p = modChance(m.i, l); if (p > 0) row([n], n, pct(p)); }
      const ess = Object.entries(pool().ess).filter(([, [j]]) => famKey(M(j)) === famKey(d) && tierOf.get(j) <= tr).map(([n]) => n);
      if (ess.length) row(ess.slice(0, 2), t('Garanti: {e}', { e: ess.slice(0, 2).join(', ') }));
      else {
        // aynı mod için Essence var ama daha düşük kademe veriyorsa onu söyle; hiç yoksa açıkça yaz
        const low = Object.entries(pool().ess).filter(([, [j]]) => famKey(M(j)) === famKey(d)).map(([n, [j]]) => [n, tierOf.get(j)]).sort((a, b) => a[1] - b[1])[0];
        rows.push(low ? `<span class="cf-msr">${icn(low[0])}<span>${t('Essence bu modu en fazla T{t} kademede verir: {e}', { t: low[1], e: low[0] })}</span></span>`
          : `<span class="cf-msr no"><span>${t('Bu modu garanti eden Essence yok.')}</span></span>`);
      }
      row(['Orb of Transmutation', 'Regal Orb', 'Orb of Alchemy', 'Chaos Orb'], t('Transmutation, Augmentation, Regal, Alchemy ve Chaos da aynı havuzdan rastgele getirir.'));
      if (cls().bone) row([`Preserved ${cls().bone}`], t('Abyss kemiğiyle eklenen gizli mod açılırken seçeneklerde de çıkabilir.'));
    }
    if (m.fr) row(['Fracturing Orb'], t('Fracturing Orb ile kırılmış: artık silinmez ve değişmez.'));
    else if (m.d && !d.ab) row([`Preserved ${cls().bone || 'Jawbone'}`], t('Bu eşyada Abyss kemiğiyle (desecrated) gelmiş.'));
    return `<span class="cf-tip"><b>${t('Bu mod nereden gelir?')}</b><span class="cf-msrc">${rows.join('')}</span><i lang="en">${esc(`${d.n || ''}${d.n ? ' · ' : ''}${t('mod seviyesi')} ${d.l} · ${fmtRange(d.t).replace(/\n/g, ' / ')}`)}</i></span>`;
  }
  function modLine(m) {
    const d = M(m.i), tier = tierOf.get(m.i), size = famSize.get(m.i);
    const html = esc(fillVals(d.t, m.v)).replace(/\u0001/g, '<em>').replace(/\u0002/g, '</em>').replace(/\n/g, '<br>');
    return `<li class="cf-mod ${d.g} ${fresh.has(m.i) ? 'new' : ''} ${d.e ? 'ess' : ''} ${m.fr ? 'fr' : ''} ${m.d ? 'abm' : ''}" tabindex="0" data-mk="${item.mods.indexOf(m)}">
      <span class="cf-aff ${d.g}">${d.g === 'p' ? t('Ö') : t('S')}</span><span class="cf-mt" lang="en">${html}</span>
      ${m.fr ? `<span class="cf-frb" title="${esc(t('Kırık (fractured): silinemez ve değişmez'))}">${t('Kırık')}</span>` : ''}${m.d && !d.ab ? `<span class="cf-lord" title="${esc(t('Abyss (Desecration) ile geldi'))}">Abyss</span>` : ''}${d.ab ? `<span class="cf-lord ${LORD_CLS[d.ab]}" title="${esc(t('Abyss lordu modu: yalnız Desecration ile gelir'))}">${esc(d.ab)}</span>` : d.e ? `<span class="cf-tier ess">${t('Essence')}</span>` : tier && !isMap() ? `<span class="cf-tier ${TIER_CLS(tier)}" title="${esc(t('{n}. kademe (toplam {m}); T1 en güçlüsü', { n: tier, m: size }))}">T${tier}</span>` : ''}${modSource(m)}</li>`;
  }
  function paintCard(flash) {
    const it = item, b = it.base, max = maxSide(it.rarity);
    const pre = it.mods.filter(m => M(m.i).g === 'p'), suf = it.mods.filter(m => M(m.i).g === 's');
    const vp = (it.veil || []).map((v, k) => [v, k]), vpre = vp.filter(([v]) => v.g === 'p'), vsuf = vp.filter(([v]) => v.g === 's');
    const veilLine = ([v, k]) => `<li class="cf-mod veil ${v.g}"><span class="cf-aff ${v.g}">${v.g === 'p' ? t('Ö') : t('S')}</span><span class="cf-mt">${t('Gizli Abyss modu')}${v.lord ? ` · <b lang="en">${esc(v.lord)}</b>` : ''}</span>
      <button type="button" class="cf-rvb" data-reveal="${k}">${t('Aç')}</button></li>`;
    const encHtml = it.enc ? esc(fillVals(M(it.enc.i).t, it.enc.v)).replace(/\u0001/g, '<em>').replace(/\u0002/g, '</em>').replace(/\n/g, '<br>') : '';
    const pips = (n, mx) => Array.from({ length: 3 }, (_, k) => `<i class="${k < n ? 'on' : ''} ${k >= mx ? 'off' : ''}"></i>`).join('');
    $('[data-stage]').innerHTML = `
      <div class="cf-art r-${it.rarity} ${it.gone ? 'gone' : ''}"><img src="${esc(it.uniq?.i || b.i)}" alt="" style="--w:${b.w};--h:${b.h}"></div>
      <div class="cf-card r-${it.rarity} ${flash ? 'flash' : ''}">
        ${pool().incomplete ? '<p class="cf-warn">' + t('Bazı mod ağırlıkları doğrulanamadı. Bu eşya için rastgele craft ve şans hesapları kapalı.') + '</p>' : ''}
        <div class="cf-head"><b lang="en">${esc(itemName(it))}</b>${it.rarity === 'rare' ? `<span lang="en">${esc(b.n)}</span>` : ''}</div>
        <div class="cf-body">
          <div class="cf-prop">${t('Nadirlik')}: <b class="rt-${it.rarity}">${{ normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique' }[it.rarity]}</b> · ${isMap() ? t('Bölge seviyesi') : t('Eşya seviyesi')}: <b>${it.ilvl}</b>${it.q ? ` · ${t('Kalite')}: <b>+${it.q}%</b>` : ''}${it.sock ? ` · ${t('Ek yuva')}: <b>+${it.sock}</b>` : ''}</div>
          ${it.enc ? `<div class="cf-sep"></div><p class="cf-enc" lang="en" title="${esc(t('Vaal büyüsü (enchant)'))}">${encHtml}</p>` : ''}
          ${b.imp.length ? `<div class="cf-sep"></div><ul class="cf-imp">${b.imp.map((s2, k) => `<li lang="en">${it.impv?.[k]?.length ? esc(fillVals(s2, it.impv[k])).replace(/\u0001/g, '<em>').replace(/\u0002/g, '</em>') : esc(s2)}</li>`).join('')}</ul>` : ''}
          <div class="cf-sep"></div>
          ${it.mods.length || vp.length ? `<ul class="cf-mods-on">${[...pre.map(modLine), ...vpre.map(veilLine), ...suf.map(modLine), ...vsuf.map(veilLine)].join('')}</ul>`
            : `<p class="cf-blank">${it.uniq ? t('Unique eşyanın kendi sabit modları vardır; burada gösterilmez (Unique Eşyalar sayfasına bak).') : it.rarity === 'normal' ? t('Normal eşyada mod yok. Başlamak için sağdan bir orb bas: örneğin Orb of Transmutation (Magic) ya da Orb of Alchemy (Rare).') : t('Eşyada mod kalmadı.')}</p>`}
          ${it.cor ? `<p class="cf-cor">${t('Bozulmuş')} <span lang="en">(Corrupted)</span></p>` : ''}${it.sanct ? `<p class="cf-cor sanct">${t('Kutsanmış')} <span lang="en">(Sanctified)</span></p>` : ''}
          ${it.uniq ? `<p class="cf-cor uq">${t('Unique eşya')}: <span lang="en">${esc(it.uniq.n)}</span></p>` : ''}${it.gone ? `<p class="cf-cor">${t('Eşya yok oldu')}</p>` : ''}
        </div>
        <div class="cf-slots"><span>${t('Ön ek')} ${pips(pre.length + vpre.length, max)}</span><span>${t('Son ek')} ${pips(suf.length + vsuf.length, max)}</span></div>
      </div>`;
    if (S.view === 'an') $('[data-ancard]').innerHTML = $('[data-stage]').innerHTML.replace(/<button[^>]*data-reveal[^>]*>.*?<\/button>/g, '');
    if (flash) requestAnimationFrame(() => setTimeout(() => root.querySelectorAll('.cf-card.flash').forEach(c => c.classList.remove('flash')), 700));
    $('[data-undo]').disabled = !hist.length;
    $('[data-log]').innerHTML = log.slice(0, 6).map((l, k) => `<div class="cf-li ${k ? '' : 'last'}">${CUR[l.name] ? `<img src="${esc(CUR[l.name])}" alt="">` : ''}<span><b lang="en">${esc(l.name)}</b>
      ${l.auto ? `<small class="ad">${esc(l.auto)}</small>` : ''}${(l.om || []).map(n => `<small class="om" lang="en">${esc(n.replace(/^Omen of /, ''))}</small>`).join('')}${l.frac ? `<small class="fr" lang="en">${t('kırıldı')}: ${esc(l.frac)}</small>` : ''}${l.msg ? `<small class="ms">${esc(l.msg)}</small>` : ''}${l.reroll ? `<small>${t('değerler yeniden atandı')}</small>` : ''}${l.removed.map(n => `<small class="rm" lang="en">− ${esc(n)}</small>`).join('')}${l.added.map(n => `<small class="ad" lang="en">+ ${esc(n)}</small>`).join('')}</span></div>`).join('');
  }

  // ---- orb rafı ve Essence'ler
  function paintShelf() {
    align();
    root.querySelectorAll('[data-pt]').forEach(b => b.classList.toggle('on', +b.dataset.pt === S.ptier));
    $('[data-pthint]').innerHTML = ptier() ? `${svg(IC.info)}<span>${t('{t} orb\'lar yalnız belirli bir seviyenin üstündeki modları ekler: daha güçlü ama daha pahalı.', { t: TIER_LABEL[ptier()] })}</span>` : '';
    $('[data-orbs]').innerHTML = ORB_DEF.filter(([key]) => S.adv || BASIC_ORBS.has(key)).map(([key, names]) => {
      const tier = Math.min(ptier(), names.length - 1), name = names[tier], why = orbCheck(key, tier), p = price[name], lv = lvlOf(key, tier);
      const om = eff(key).names;
      return `<button type="button" class="cf-orb ${why ? 'no' : ''} ${om.length ? 'om' : ''} ${key === 'vaal' ? 'vaal' : ''}" data-orb="${key}" data-tier="${tier}" aria-disabled="${why ? 'true' : 'false'}">
        <span class="cf-oi">${CUR[name] ? `<img src="${esc(CUR[name])}" alt="">` : ''}${om.length ? `<i class="cf-ob" title="${esc(om.join(', '))}">${CUR[om[0]] ? `<img src="${esc(CUR[om[0]])}" alt="">` : ''}${om.length > 1 ? `<b>${om.length}</b>` : ''}</i>` : ''}</span>
        <span class="cf-on"><b lang="en">${esc(name)}</b>${p ? `<em>${fmtEx(p)}</em>` : ''}</span>
        <span class="cf-tip"><b lang="en">${esc(name)}</b>${esc(ORB_INFO[key])}${lv ? `<i>${t('En düşük mod seviyesi: {n}', { n: lv })}</i>` : ''}${om.length ? `<i>${t('Etkin Omen')}: ${esc(om.join(', '))}</i>` : ''}${why ? `<u>${esc(why)}</u>` : ''}</span></button>`;
    }).join('');
    // Omen'ler: hangi orb'u değiştirdiğine göre gruplu (Abyss Omen'leri Abyss bölümünde)
    const byOrb = {};
    for (const o of OMENS) if (!ABYSS_OMENS.has(o[1]) && (!o[2].chaotic || isMap())) (byOrb[o[1]] ||= []).push(o);
    const omenGroup = ([k, list]) => { const ic = CUR[OMEN_ICON[k] || OMEN_FOR[k]];
      return `<div class="cf-og"><span class="cf-ogh">${ic ? `<img src="${esc(ic)}" alt="">` : ''}<b lang="en">${esc(OMEN_FOR[k])}</b></span>
      <div class="cf-obtns">${list.map(([n, , e]) => { const on = omens.has(n), p = price[n];
        return `<button type="button" class="cf-omen ${on ? 'on' : ''}" data-omen="${esc(n)}" aria-pressed="${on}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : ''}<span>${esc(omenShort(e, k))}</span>
          <span class="cf-tip"><b lang="en">${esc(n)}</b>${esc(OMEN_INFO[k])} ${esc(omenShort(e, k))}.${p ? `<i>${t('Fiyat')}: ${fmtEx(p)}</i>` : ''}<i>${on ? t('Etkin: ilgili orb basılınca harcanır. Kapatmak için yeniden tıkla.') : t('Etkinleştirmek için tıkla.')}</i></span></button>`; }).join('')}</div></div>`; };
    $('[data-omens]').innerHTML = Object.entries(byOrb).map(omenGroup).join('');
    const act = S.adv ? [...omens] : [];
    $('[data-active]').innerHTML = act.length ? `<span>${t('Etkin Omen\'ler')}</span>${act.map(n => `<button type="button" class="cf-achip" data-omen="${esc(n)}" title="${t('Kaldır')}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : ''}<b lang="en">${esc(n.replace(/^Omen of /, ''))}</b>×</button>`).join('')}` : '';
    // Abyss (Desecration): yalnız silah, zırh ve takılarda
    const bones = boneNames();
    $('[data-abyss]').innerHTML = bones.length ? `<h3 class="cf-h3 ab">${t('Abyss (Desecration)')}</h3>
      <p class="cf-hint">${svg(IC.info)}<span>${t('Kemik, Rare eşyaya gizli bir Abyss modu ekler. Kartta "Aç" ile oyundaki Well of Souls gibi 3 seçenekten birini seçersin; Ulaman, Amanamu ve Kurgal modları yalnız bu yolla gelir.')}</span></p>
      <div class="cf-bones">${bones.map(n => { const why = boneCheck(n), p = price[n], [tr, mn, mx] = boneDef(n), om = eff('bone').names;
        return `<button type="button" class="cf-bone ${why ? 'no' : ''} ${om.length ? 'om' : ''}" data-bone="${esc(n)}" aria-disabled="${why ? 'true' : 'false'}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : ''}
          <span><b lang="en">${esc(tr)}</b>${p ? `<em>${fmtEx(p)}</em>` : ''}</span>
          <span class="cf-tip"><b lang="en">${esc(n)}</b>${esc(BONE_INFO[cls().bone])}${mn ? `<i>${t('En düşük mod seviyesi: {n}', { n: mn })}</i>` : ''}${mx ? `<i>${t('Eşya seviyesi en fazla {n}', { n: mx })}</i>` : ''}${why ? `<u>${esc(why)}</u>` : ''}</span></button>`; }).join('')}</div>
      ${[['bone', OMENS.filter(o => o[1] === 'bone')], ['reveal', OMENS.filter(o => o[1] === 'reveal')]].map(omenGroup).join('')}` : '';
    // Essence'ler: türüne göre satır, kademeler yan yana
    const ess = pool().ess, rows = {};
    for (const name of Object.keys(ess)) {
      const m = name.match(/^(Lesser |Greater |Perfect )?Essence of (.+)$/); if (!m) continue;
      (rows[m[2]] ||= {})[(m[1] || 'Normal ').trim()] = name;
    }
    const order = ['Lesser', 'Normal', 'Greater', 'Perfect'];
    const keys = Object.keys(rows).sort((a, b) => a.localeCompare(b));
    $('[data-esscount]').textContent = keys.length ? `(${keys.length})` : '';
    $('[data-esswrap]').hidden = !keys.length;
    $('[data-ess]').innerHTML = keys.map(k => {
      const r = rows[k], any = r.Greater || r.Normal || r.Lesser || r.Perfect, m0 = M(ess[any][0]);
      return `<div class="cf-erow"><div class="cf-eh"><b lang="en">${esc('Essence of ' + k)}</b><small class="${m0.g}">${m0.g === 'p' ? t('Ön ek') : t('Son ek')}</small></div>
        <div class="cf-ebtns">${order.map(o => {
          const name = r[o]; if (!name) return '<span class="cf-ex"></span>';
          const [i, rem] = ess[name], why = essCheck(name), p = price[name], om = rem ? eff('pess').names : [];
          return `<button type="button" class="cf-eb ${why ? 'no' : ''} ${rem ? 'rem' : ''} ${om.length ? 'om' : ''}" data-ess="${esc(name)}" aria-disabled="${why ? 'true' : 'false'}">
            ${CUR[name] ? `<img src="${esc(CUR[name])}" alt="">` : ''}<small>${o === 'Normal' ? '' : o === 'Lesser' ? t('Küçük') : o === 'Greater' ? t('Büyük') : 'Perfect'}</small>
            <span class="cf-tip"><b lang="en">${esc(name)}</b>${rem ? t('Rare eşyadan rastgele 1 modu silip bu modu garanti ekler:') : t('Magic eşyayı Rare yapıp bu modu garanti ekler:')}
              <i lang="en">${esc(fmtRange(M(i).t))}</i>${p ? `<i>${t('Fiyat')}: ${fmtEx(p)}</i>` : ''}${why ? `<u>${esc(why)}</u>` : ''}</span></button>`;
        }).join('')}</div></div>`;
    }).join('') + (() => {   // Alloy'lar: Perfect Essence gibi Rare'den 1 mod silip garanti mod ekler
      const al = Object.keys(ess).filter(n => / Alloy$/.test(n)).sort();
      if (!al.length) return '';
      return `<div class="cf-erow"><div class="cf-eh"><b>${t('Alloy\'lar')}</b><small>${t('Rare: 1 mod siler, garanti ekler')}</small></div>
        <div class="cf-ebtns al">${al.map(name => { const [i] = ess[name], why = essCheck(name), p = price[name], om = eff('pess').names;
          return `<button type="button" class="cf-eb rem ${why ? 'no' : ''} ${om.length ? 'om' : ''}" data-ess="${esc(name)}" aria-disabled="${why ? 'true' : 'false'}">
            ${CUR[name] ? `<img src="${esc(CUR[name])}" alt="">` : ''}<small lang="en">${esc(name.replace(/ Alloy$/, '').replace(/^The /, ''))}</small>
            <span class="cf-tip"><b lang="en">${esc(name)}</b>${t('Rare eşyadan rastgele 1 modu silip bu modu garanti ekler:')}<i lang="en">${esc(fmtRange(M(i).t))}</i>${p ? `<i>${t('Fiyat')}: ${fmtEx(p)}</i>` : ''}${why ? `<u>${esc(why)}</u>` : ''}</span></button>`; }).join('')}</div></div>`;
    })();
    paintWhat();
  }

  // ---- harcama
  function paintSpend() {
    align();
    const rows = Object.entries(spend).sort((a, b) => b[1] - a[1]);
    let tot = 0; for (const [n, c] of rows) tot += (price[n] || 0) * c;
    $('[data-spend]').innerHTML = `<h2 class="cf-h">${svg(IC.coin)}${t('Harcama')}</h2>
      <div class="cf-total"><span>${t('Toplam')}</span><b>${tot ? fmtEx(tot) : '—'}</b><small>${rows.reduce((n, [, c]) => n + c, 0)} ${t('kullanım')}</small></div>
      <div class="cf-used">${rows.map(([n, c]) => `<div title="${esc(n)}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="">` : ''}<b>×${c}</b>${price[n] ? `<small>${fmtEx(price[n] * c)}</small>` : ''}</div>`).join('')
        || `<p class="cf-empty">${t('Henüz bir şey basmadın.')}</p>`}</div>
      <p class="cf-hint">${t('Fiyatlar Ekonomi sayfasındaki güncel borsa fiyatlarıdır.')}</p>`;
  }

  // ---- bu eşyaya gelebilecek modlar (gruplar, kademeler, yaklaşık şans)
  function paintMods() {
    const p = pool(), abN = (p.ab?.p.length || 0) + (p.ab?.s.length || 0), corN = (p.cor || []).length;
    const essN = Object.keys(p.ess || {}).length, ex = p.ex || {}, exN = Object.values(ex).reduce((n, l) => n + l.length, 0);
    const tabs = [['p', t('Ön ekler'), p.p.length], ['s', t('Son ekler'), p.s.length], ...(abN ? [['a', t('Abyss'), abN]] : []), ...(essN ? [['e', 'Essence', essN]] : []),
      ...(corN ? [['c', t('Vaal büyüleri'), corN]] : []), ...(exN ? [['x', t('Özel kaynaklar'), exN]] : [])];
    if (!tabs.some(([k]) => k === tab)) tab = 'p';
    $('[data-mtabs]').innerHTML = tabs.map(([k, l, n]) => `<button type="button" data-mt="${k}" class="${k === tab ? 'on' : ''}">${l} <small>${n}</small></button>`).join('');
    const it = item, q = (S.mq || '').toLocaleLowerCase('en');
    if (tab === 'e' || tab === 'x') return paintSrcMods(p, tab, q);
    const minLvl = lvlOf('exalt', ptier());
    // şans: rastgele bir sonraki mod (her iki taraf da açıkmış gibi; eşya Normal ise Magic sayılır)
    const probe = { ...it, rarity: it.rarity === 'normal' ? 'magic' : it.rarity };
    const cand = candidates(probe, minLvl, ['p', 's']);
    let tot = 0; for (const i of cand) tot += M(i).w;
    const famW = {}; for (const i of cand) { const k = famKey(M(i)); famW[k] = (famW[k] || 0) + M(i).w; }
    const src = tab === 'a' ? [...p.ab.p, ...p.ab.s] : tab === 'c' ? p.cor : p[tab];
    const fam = {};
    for (const i of src) (fam[famKey(M(i))] ||= []).push(i);
    const list = Object.entries(fam).map(([k, ids]) => {
      ids.sort((a, b) => M(b).l - M(a).l);
      const set = new Set(ids);
      return { k, ids, top: M(ids[0]), on: it.mods.find(m => set.has(m.i)) || (it.enc && set.has(it.enc.i) ? it.enc : null), ch: tot ? (famW[k] || 0) / tot : 0 };
    }).filter(f => !q || f.ids.some(i => M(i).t.toLocaleLowerCase('en').includes(q)))
      .sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0) || b.ch - a.ch || (a.top.ab || '').localeCompare(b.top.ab || '') || a.top.t.localeCompare(b.top.t));
    const special = tab === 'a' || tab === 'c';
    $('[data-mods]').innerHTML = (special ? `<p class="cf-hint">${svg(IC.info)}<span>${tab === 'a' ? t('Bu modlar rastgele orb\'larla gelmez: Abyss kemiğiyle eklenen gizli mod açılırken seçeneklerde çıkabilir.') : t('Bu büyüler yalnız Vaal Orb ile gelir (sonuçlardan biri).')}</span></p>` : '') + (list.map(f => {
      const pct = (pool().incomplete ? 0 : f.ch) * 100, tg = targets.some(x => x.k === f.k);
      return `<details class="cf-fam ${f.on ? 'has' : ''} ${!special && !f.ch && !f.on ? 'dim' : ''}">
        <summary>${special && tab === 'a' ? `<span class="cf-aff ${f.top.g}">${f.top.g === 'p' ? t('Ö') : t('S')}</span>` : ''}<span class="cf-ft" lang="en">${esc(fmtRange(M(f.ids[f.ids.length - 1]).t).replace(/\(([\d.]+)–[\d.]+\)/g, '#'))}</span>
          ${f.on ? `<span class="cf-fon">${t('Eşyada var')}${tierOf.get(f.on.i) && !isMap() ? ` · T${tierOf.get(f.on.i)}` : ''}</span>` : ''}
          ${special ? (f.top.ab ? `<span class="cf-lord ${LORD_CLS[f.top.ab]}">${esc(f.top.ab)}</span>` : `<span class="cf-lord vaal">Vaal</span>`)
            : `${S.adv ? `<button type="button" class="cf-tadd ${tg ? 'on' : ''}" data-tadd="${esc(f.k)}" title="${t('Hedeflerine ekle')}">${svg(IC.target)}${tg ? t('Hedefte') : t('Hedef')}</button>` : ''}
          <span class="cf-fch">${f.on ? '' : f.ch ? `<i style="--p:${Math.min(100, pct * 4)}%"></i><b>~%${pct < 0.1 ? '<0.1' : pct.toFixed(pct < 10 ? 1 : 0)}</b>` : `<b class="z">${t('gelemez')}</b>`}</span>`}</summary>
        <table class="cf-tt"><thead><tr><th>${t('Kademe')}</th><th>${t('Ad')}</th><th>${t('Seviye')}</th><th>${t('Değer')}</th></tr></thead><tbody>
          ${f.ids.map((i, k) => { const m = M(i), lock = m.l > it.ilvl, low = !special && m.l < minLvl;
            return `<tr class="${lock ? 'lock' : ''} ${low ? 'low' : ''} ${f.on?.i === i ? 'cur' : ''}"><td><span class="cf-tier ${TIER_CLS(k + 1)}">T${k + 1}</span></td><td lang="en">${esc(m.n || '—')}</td>
              <td>${lock ? svg(IC.lock) : ''}${m.l}</td><td lang="en">${esc(fmtRange(m.t))}</td></tr>`; }).join('')}
        </tbody></table></details>`;
    }).join('') || `<p class="cf-empty">${t('Eşleşen mod yok.')}</p>`);
  }

  // Essence ve özel kaynak sekmeleri: kaynak başına başlık + o kaynağın verdiği modlar (yalnız bilgi; simülasyonda kullanılmaz)
  function paintSrcMods(p, tab, q) {
    const it = item, hit = i => !q || M(i).t.toLocaleLowerCase('en').includes(q);
    const row = (i, label) => { const m = M(i), on = it.mods.some(o => o.i === i), lock = m.l > it.ilvl;
      return `<div class="cf-xrow ${on ? 'has' : ''} ${lock ? 'lock' : ''}">${m.g === 'p' || m.g === 's' ? `<span class="cf-aff ${m.g}">${m.g === 'p' ? t('Ö') : t('S')}</span>` : '<span class="cf-aff o">•</span>'}
        <span class="cf-xt" lang="en">${esc(fmtRange(m.t))}</span>${label ? `<span class="cf-xl" lang="en">${label}</span>` : ''}<small>${lock ? svg(IC.lock) : ''}${t('seviye')} ${m.l}</small></div>`; };
    let html;
    if (tab === 'e') {
      const rows = Object.entries(p.ess).filter(([, [i]]) => hit(i)).sort((a, b) => a[0].localeCompare(b[0]));
      html = `<p class="cf-hint">${svg(IC.info)}<span>${t('Her Essence bu eşyaya aşağıdaki modu garanti olarak ekler. Perfect Essence ve Alloy\'lar Rare eşyadan rastgele bir modu silip ekler.')}</span></p>
        <div class="cf-xlist">${rows.map(([n, [i]]) => row(i, `${icn(n)}${esc(n)}`)).join('')}</div>`;
    } else {
      const groups = Object.entries(p.ex || {}).map(([k, ids]) => [k, ids.filter(hit)]).filter(([, ids]) => ids.length);
      html = `<p class="cf-hint">${svg(IC.info)}<span>${t('Bu modlar normal orb\'larla gelmez; yalnız başlıkta yazan kaynakla (Soul Core, Orb of Sacrifice, Breach Genesis Tree) eklenir. Bu kaynaklar simülasyonda henüz kullanılamıyor; liste bilgi amaçlıdır (kaynak: poe2db).')}</span></p>
        ${groups.map(([k, ids]) => `<section class="cf-xsrc"><h4>${srcIcon(k) ? `<img src="${esc(srcIcon(k))}" alt="">` : ''}<span lang="en">${esc(srcName(k))}</span><small>${ids.length}</small></h4>
          <div class="cf-xlist">${ids.slice().sort((a, b) => (M(a).g + M(a).t).localeCompare(M(b).g + M(b).t)).map(i => row(i, '')).join('')}</div></section>`).join('')}`;
    }
    $('[data-mods]').innerHTML = /cf-xrow/.test(html) ? html : `<p class="cf-empty">${t('Eşleşen mod yok.')}</p>`;
  }

  // ---- "Bu currency ne getirir?": seçili orb / Essence / kemiğin bu eşyaya şu an ne yapacağı (mod, kademe, yaklaşık şans)
  let what = null;   // { k: 'orb' | 'ess' | 'bone', id, tier }
  let pinned = false; // sabitlenince fare orb'ların üzerinden geçerken panel değişmez
  const whatName = w => (w.k === 'orb' ? ORB_DEF.find(o => o[0] === w.id)[1][w.tier] : w.id);
  function addDist(it, minLvl, sides, homog) {   // [{ i, p }]
    const c = candidates(it, minLvl, sides, homog); let tot = 0; for (const i of c) tot += M(i).w;
    return tot ? c.map(i => ({ i, p: M(i).w / tot })) : [];
  }
  function whatData(w) {
    const it = item, out = { adds: [], rems: [], lines: [], note: '' };
    if (w.k === 'ess') {
      const [i, rem] = pool().ess[w.id]; out.sure = i;
      if (rem) { const c = essRemoveFrom(w.id) || []; out.rems = c.map(m => ({ i: m.i, p: 1 / c.length })); }
      return out;
    }
    if (w.k === 'bone') {
      const [, mn] = boneDef(w.id), e = eff('bone'), sides = e.add ? [e.add] : ['p', 's'].filter(g => room(it, g));
      for (const g of sides) {
        const c = revealPool(it, { g, min: mn }); let tot = 0; for (const i of c) tot += M(i).w;
        for (const i of c) out.adds.push({ i, p: (M(i).w / tot) / sides.length });
      }
      out.note = t('Gizli mod açılırken 3 seçenek gelir: bir modun seçeneklerde çıkma şansı yaklaşık bu yüzdenin 3 katıdır.');
      return out;
    }
    const key = w.id, minLvl = lvlOf(key, w.tier), e = eff(key), sides = e.add ? [e.add] : ['p', 's'];
    switch (key) {
      case 'trans': out.adds = addDist({ ...it, rarity: 'magic' }, minLvl, sides); break;
      case 'aug': out.adds = addDist(it, minLvl, sides); break;
      case 'regal': out.adds = addDist({ ...it, rarity: 'rare' }, minLvl, sides, !!e.homog); break;
      case 'exalt': out.adds = addDist(it, minLvl, sides, !!e.homog); if (e.n === 2) out.note = t('Omen ile 2 mod eklenir; yüzde, her biri için yaklaşıktır.'); break;
      case 'alch': out.adds = addDist({ ...it, rarity: 'rare', mods: [], veil: [] }, 0, e.max ? [e.max] : ['p', 's']); out.note = t('4 mod gelir; yüzde, ilk mod için yaklaşıktır.'); break;
      case 'chaos': {
        const r = removable(it, e.rem, e.low);
        out.rems = r.map(([m]) => ({ i: m.i, p: 1 / r.length }));
        const acc = new Map();
        for (const [, k] of r) { const probe = { ...it, mods: it.mods.filter((_, j) => j !== k) }; for (const d of addDist(probe, minLvl, ['p', 's'])) acc.set(d.i, (acc.get(d.i) || 0) + d.p / r.length); }
        out.adds = [...acc].map(([i, p]) => ({ i, p }));
        break;
      }
      case 'annul': { const r = removable(it, e.rem, false, e.light); out.rems = r.map(([m]) => ({ i: m.i, p: 1 / r.length })); if (e.n === 2) out.note = t('Omen ile 2 mod silinir.'); break; }
      case 'divine': out.lines = it.mods.filter(m => !m.fr).map(m => fmtRange(M(m.i).t)); break;
      case 'fract': { const c = it.mods.filter(m => !m.fr); out.lines = c.map(m => `${(100 / c.length).toFixed(0)}% · ${fmtRange(M(m.i).t)}`); break; }
      case 'vaal': out.vaal = vaalOutcomes(it, !!e.cor); break;
      case 'chance': out.lines = (e.anc ? chanceClassUniques() : (it.base.u || [])).map(u => u[0]); out.note = t('Oyun Orb of Chance\'ın Unique çıkarma şansını açıklamaz; bu temel eşyadan çıkabilecek Unique\'ler listelendi.'); break;
    }
    return out;
  }
  function famGroups(list) {   // aynı mod türünü birleştir: [{ k, p, rows:[{i,p}] }]
    const g = new Map();
    for (const d of list) { const m = M(d.i), k = m.ab ? 'ab|' + d.i : famKey(m); if (!g.has(k)) g.set(k, { k, p: 0, rows: [] }); const x = g.get(k); x.p += d.p; x.rows.push(d); }
    for (const x of g.values()) x.rows.sort((a, b) => (tierOf.get(a.i) || 0) - (tierOf.get(b.i) || 0));
    return [...g.values()].sort((a, b) => b.p - a.p);
  }
  const pctTxt = p => pool().incomplete ? '—' : (p * 100 < 0.1 ? '<0.1' : (p * 100).toFixed(p * 100 < 10 ? 1 : 0));
  function paintWhat() {
    const box = $('[data-what]'); if (!box || !item) return;
    const avail = ORB_DEF.filter(([key]) => S.adv || BASIC_ORBS.has(key)).map(([key, names]) => ({ k: 'orb', id: key, tier: Math.min(ptier(), names.length - 1) }));
    if (!what || (what.k === 'orb' && !avail.some(a => a.id === what.id)) || (what.k !== 'orb' && !S.adv)) what = avail.find(a => !orbCheck(a.id, a.tier)) || avail[0];
    if (what.k === 'orb') what.tier = Math.min(ptier(), ORB_DEF.find(o => o[0] === what.id)[1].length - 1);
    if (what.k === 'ess' && !pool().ess[what.id]) what = avail[0];
    if (what.k === 'bone' && !boneNames().includes(what.id)) what = avail[0];
    const w = what, name = whatName(w), why = w.k === 'orb' ? orbCheck(w.id, w.tier) : w.k === 'ess' ? essCheck(w.id) : boneCheck(w.id);
    const info = w.k === 'orb' ? ORB_INFO[w.id] : w.k === 'bone' ? BONE_INFO[cls().bone] : (pool().ess[w.id][1] ? t('Rare eşyadan rastgele 1 modu silip bu modu garanti ekler:') : t('Magic eşyayı Rare yapıp bu modu garanti ekler:'));
    // currency seçici: ikonlu açılır liste (tarayıcının kendi listesi resim gösteremez)
    const opt = (v, n, on) => `<button type="button" role="option" aria-selected="${on}" class="${on ? 'on' : ''}" data-pickv="${esc(v)}">${CUR[n] ? `<img src="${esc(CUR[n])}" alt="" loading="lazy">` : '<i></i>'}<span lang="en">${esc(n)}</span>${price[n] ? `<em>${fmtEx(price[n])}</em>` : ''}</button>`;
    const groups = [[t('Orb\'lar'), avail.map(a => opt(`orb|${a.id}`, whatName(a), w.k === 'orb' && w.id === a.id))],
      ...(S.adv && boneNames().length ? [['Abyss', boneNames().map(n => opt(`bone|${n}`, n, w.id === n))]] : []),
      ...(S.adv && Object.keys(pool().ess).length ? [['Essence', Object.keys(pool().ess).sort().map(n => opt(`ess|${n}`, n, w.id === n))]] : [])];
    const sel = `<div class="cf-pick" data-pick><button type="button" class="cf-pickb" data-pickopen aria-haspopup="listbox" aria-expanded="false" aria-label="${t('Currency seç')}">
        ${CUR[name] ? `<img src="${esc(CUR[name])}" alt="">` : ''}<span lang="en">${esc(name)}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>
      <div class="cf-pickl" role="listbox" hidden>${groups.map(([g, list]) => `<div class="cf-pickg">${esc(g)}</div>${list.join('')}`).join('')}</div></div>`;
    let body = '';
    if (why) body = `<p class="cf-wwhy">${svg(IC.info)}<span>${t('Şu an basılamaz')}: ${esc(why)}</span></p>`;
    else {
      const d = whatData(w), LIM = S.adv ? 999 : 6;
      const famRow = (g, rem) => {
        const m0 = M(g.rows[0].i), tiers = isMap() ? [] : g.rows.map(r => tierOf.get(r.i)).filter(Boolean), top = isMap() ? null : g.rows.find(r => tierOf.get(r.i) === 1);
        const head = `<span class="cf-aff ${m0.g === 'c' ? 's' : m0.g}">${m0.g === 'p' ? t('Ö') : m0.g === 's' ? t('S') : 'V'}</span><span class="cf-wt" lang="en">${esc(fmtRange(M(g.rows[g.rows.length - 1].i).t).replace(/\(([\d.]+)–[\d.]+\)/g, '#').replace(/\n/g, ' · '))}</span>
          ${m0.ab ? `<span class="cf-lord ${LORD_CLS[m0.ab]}">${esc(m0.ab)}</span>` : tiers.length ? `<span class="cf-wtr">${tiers.length > 1 ? `T${Math.min(...tiers)}–T${Math.max(...tiers)}` : `T${tiers[0]}`}</span>` : ''}
          <span class="cf-fch"><i style="--p:${Math.min(100, g.p * 400)}%"></i><b>%${pctTxt(g.p)}</b></span>`;
        if (!S.adv || rem) return `<div class="cf-wrow ${rem ? 'rm' : ''}">${head}${!rem && top && g.rows.length > 1 ? `<small class="cf-wt1">${t('T1 şansı')} %${pctTxt(top.p)}</small>` : ''}</div>`;
        return `<details class="cf-wrow adv"><summary>${head}</summary><table class="cf-tt"><thead><tr><th>${t('Kademe')}</th><th>${t('Ad')}</th><th>${t('Seviye')}</th><th>${t('Değer')}</th><th>${t('Şans')}</th></tr></thead><tbody>
          ${g.rows.map(r => { const m = M(r.i), tr = tierOf.get(r.i); return `<tr><td>${tr ? `<span class="cf-tier ${TIER_CLS(tr)}">T${tr}</span>` : m.ab ? `<span class="cf-lord ${LORD_CLS[m.ab]}">${esc(m.ab)}</span>` : ''}</td><td lang="en">${esc(m.n || '—')}</td><td>${m.l}</td><td lang="en">${esc(fmtRange(m.t))}</td><td>%${pctTxt(r.p)}</td></tr>`; }).join('')}
        </tbody></table></details>`;
      };
      if (d.sure != null) { const m = M(d.sure), tr = tierOf.get(d.sure);
        body += `<div class="cf-wsure"><span>${t('Garanti mod')}</span><b lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')}</b>${tr ? `<span class="cf-tier ${TIER_CLS(tr)}">T${tr}</span>` : `<span class="cf-tier ess">${t('Essence')}</span>`}</div>`; }
      if (d.rems.length) body += `<h4 class="cf-wh rm">${t('Silinebilecek modlar')} <small>${d.rems.length}</small></h4>${famGroups(d.rems).map(g => famRow(g, true)).join('')}`;
      if (d.adds.length) {
        const gs = famGroups(d.adds), t1 = isMap() ? 0 : d.adds.filter(a => tierOf.get(a.i) === 1).reduce((s, a) => s + a.p, 0);
        body += `<h4 class="cf-wh">${t('Gelebilecek modlar')} <small>${t('{n} farklı mod', { n: gs.length })}</small>${t1 ? `<small class="cf-wt1">${t('En güçlü kademe (T1) gelme şansı')} %${pctTxt(t1)}</small>` : ''}</h4>
          <div class="cf-wlist ${S.adv ? 'adv' : ''}">${gs.slice(0, LIM).map(g => famRow(g)).join('')}</div>
          ${gs.length > LIM ? `<p class="cf-hint">${svg(IC.info)}<span>${t('En olası {n} mod gösterildi. Hepsini, her kademenin şansıyla birlikte görmek için İleri seviyeye geç.', { n: LIM })}</span></p>` : ''}`;
      }
      if (d.lines.length) body += `<ul class="cf-wlines" lang="en">${d.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`;
      if (d.vaal) {
        const enc = (pool().cor || []).filter(i => M(i).l <= item.ilvl);
        body += `<h4 class="cf-wh">${t('Olası sonuçlar')} <small>${t('her biri yaklaşık %{p}', { p: Math.round(100 / d.vaal.length) })}</small></h4>
          <ul class="cf-wvaal">${d.vaal.map(([, l]) => `<li>${esc(l)}</li>`).join('')}</ul>
          ${d.vaal.some(v => v[0] === 'enc') && enc.length ? (S.adv ? `<h4 class="cf-wh">${t('Gelebilecek Vaal büyüleri')} <small>${enc.length}</small></h4>${famGroups(enc.map(i => ({ i, p: 1 / enc.length }))).map(g => famRow(g, true)).join('')}`
            : `<p class="cf-hint">${svg(IC.info)}<span>${t('Bu eşyaya {n} farklı Vaal büyüsü gelebilir; listesi İleri seviyede.', { n: enc.length })}</span></p>`) : ''}`;
      }
      if (d.note) body += `<p class="cf-hint">${svg(IC.info)}<span>${esc(d.note)}</span></p>`;
    }
    box.innerHTML = `<div class="cf-whead"><div><h2 class="cf-h">${t('Bu ne getirir?')}</h2><small>${pinned ? t('Sabit: fare orb\'ların üzerinden geçince değişmez.') : t('Bir orb\'un üzerinde kısa süre dur ya da listeden seç.')}</small></div>
      <button type="button" class="cf-wpin ${pinned ? 'on' : ''}" data-wpin aria-pressed="${pinned}" title="${pinned ? t('Sabitlemeyi kaldır') : t('Paneli bu currency\'de sabitle')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 4 3v2H6v-2l4-3z"/><path d="M12 15v6"/></svg>${pinned ? t('Sabit') : t('Sabitle')}</button>${sel}</div>
      <div class="cf-wbody"><p class="cf-winfo"><b lang="en">${esc(name)}</b>${price[name] ? ` <em>${fmtEx(price[name])}</em>` : ''} — ${esc(info)}</p>${body}</div>`;
  }
  function setWhat(w) { if (what && what.k === w.k && what.id === w.id && what.tier === w.tier) return; what = w; paintWhat(); }

  // ---- Basit / İleri seviye
  function paintMode() {
    align();
    root.classList.toggle('is-adv', S.adv);
    root.classList.toggle('is-an', S.view === 'an');
    root.classList.toggle('is-guide', S.view === 'guide');
    root.classList.toggle('is-sim', S.view === 'sim');
    root.querySelectorAll('[data-cmode]').forEach(b => b.classList.toggle('on', S.view !== 'craft' ? b.dataset.cmode === S.view : !['an', 'guide'].includes(b.dataset.cmode) && (b.dataset.cmode === 'adv') === S.adv));
    $('[data-cmodeh]').textContent = S.view === 'sim' ? t('Üç sütunlu simülatör: currency\'yi depodan al, eşyaya tıkla; sağda her modun gelme şansı, hedefler ve Monte Carlo hesapları.') : S.view === 'guide' ? t('Seçtiğin eşyaya gelebilecek tüm modlar: kademeleri, seviyeleri, gelme ağırlıkları ve yüzdeleri; Essence, Abyss ve Vaal modlarıyla.') : S.view === 'an' ? t('Oyundaki eşyanı yapıştır: önemli modlarıyla resmî ticaret sitesinde benzerlerini ara.') : S.adv ? t('Tüm araçlar açık: Omen, Essence, Abyss, Greater / Perfect orb\'lar, kademe şansları ve hedef planı.') : t('Yalnız temel orb\'lar. Her orb\'un ne getirdiğini sade bir özetle görürsün.');
    const mp = isMap();
    $('[data-ilbox]').hidden = mp;
    $('[data-mapil]').innerHTML = mp ? `${svg(IC.info)}<span>${t('Haritada eşya seviyesi yerine bölge seviyesi vardır (Tier 1 = 65, Tier 16 = 80). Harita modları seviyeden bağımsızdır; kademe yükseldikçe modlar güçlenir.')}</span>`
      : magicOnly() ? `${svg(IC.info)}<span>${t('İksir ve tılsımlar en fazla Magic olur: 1 ön ek + 1 son ek. Regal, Exalted, Chaos ve Alchemy basılamaz.')}</span>` : '';
  }

  // ---- Simülatör sekmesi (js/craftsim.js; şimdilik yalnız yönetici): motor bu nesneyle paylaşılır
  let SIM = null, simLoading = null;
  function simPaint() { if (S.view === 'sim' && SIM) SIM.paint(); }
  const E = {
    x, esc, CUR, price, fmtEx, idx, GROUPS, ORB_DEF, OMENS, OMEN_FOR, OMEN_ICON, ABYSS_OMENS, OMEN_INFO, ORB_INFO, BONE_INFO, LORD_CLS, fmtRange, fillVals, rollVals, RANGE_RE, omenShort,
    get S() { return S; }, get item() { return item; }, get D() { return D; }, get spend() { return spend; }, get log() { return log; }, get hist() { return hist; },
    get omens() { return omens; }, get targets() { return targets; }, get fresh() { return fresh; }, get box() { return $('[data-sim]'); },
    M, pool, cls, isMap, magicOnly, maxSide, room, sideCount, hasGroup, famKey, famIndex, hit, tierOf: () => tierOf, famSize: () => famSize,
    candidates, addRandom, removeOne, rareName, itemName, lvlOf, eff, orbCheck, essCheck, boneCheck, boneNames, whatData, srcName,
    apply, applyEss, applyBone, openReveal, snapshot, after, undo, restart, selectClass, selectBase, setIlvl, toggleOmen, toggleTarget, fresh0,
    resetSpend() { spend = {}; paintSpend(); simPaint(); },
  };

  /* Exile Desk uygulaması: window.craftSim */
  const craftText = () => {
    const it = item; if (!it || !it.base) return '';
    const R = { normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique' }[it.rarity] || 'Normal';
    const cl = (idx.classes.find(c => c.id === S.cls) || {}).en || '';
    const out = ['Item Class: ' + cl, 'Rarity: ' + R];
    if (it.rarity === 'rare' && it.name) out.push(it.name);
    out.push(it.base.n, '--------');
    if (it.q) out.push('Quality: +' + it.q + '%', '--------');
    out.push('Item Level: ' + it.ilvl, '--------');
    for (const m of it.mods) out.push(...fillVals(M(m.i).t, m.v).replace(/[\u0001\u0002]/g, '').split('\n').map(l => l + (m.fr ? ' (fractured)' : '')));
    if (it.cor) out.push('--------', 'Corrupted');
    return out.join('\n');
  };
  window.craftSim = {
    E,
    text: craftText,
    base: () => item && item.base ? { name: item.base.n, img: item.base.i, rarity: item.rarity, ilvl: item.ilvl, mods: item.mods.length } : null,
    async load(txt) {
      try {
        const msg = await loadPasted(txt);
        targets = []; S.view = 'sim'; keep(); paintMode(); await openSim(); simPaint();
        return { ok: true, msg: String(msg || '') };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }
  };
  async function openSim() {
    if (!SIM) {
      simLoading ||= import('./craftsim.js').then(m => { if (seq === x.seq()) SIM = m.craftSim(E); }).catch(() => { simLoading = null; x.toast(t('Simülatör yüklenemedi'), true); });
      await simLoading;
    }
    simPaint();
  }

  // ---- olaylar
  root.addEventListener('click', e => {
    if (S.view === 'guide' && !e.target.closest('button')) {
      const r = e.target.closest('[data-gpick]'); if (r) { gAdd(+r.dataset.gpick); return; }
      const mk = e.target.closest('.cf-gcard [data-mk]'); if (mk) { gModClick(+mk.dataset.mk); return; }
      const es = e.target.closest('[data-gess]'); if (es) { hideTip(); applyEss(es.dataset.gess); return; }
      const rv = e.target.closest('[data-grev]'); if (rv) { gReveal(+rv.dataset.grev); return; }
    }
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.grp) { S.grp = d.grp; const c = idx.classes.find(k => k.grp === d.grp); paintClasses(); if (c) selectClass(c.id); }
    else if (d.cls) selectClass(d.cls);
    else if (d.base) { const bb = D.bases.find(k => k.n === d.base); if (bb) selectBase(bb); }
    else if (d.ilq) setIlvl(+d.ilq);
    else if (d.pt != null) { S.ptier = +d.pt; paintShelf(); paintMods(); }
    else if (d.cmode === 'an') { S.view = 'an'; keep(); paintMode(); }
    else if (d.cmode === 'guide') { S.view = 'guide'; keep(); paintMode(); paintGuide(); }
    else if (d.cmode === 'sim') { if (!simOk()) return; S.view = 'sim'; keep(); paintMode(); openSim(); }
    else if (d.gmt) { if (d.gwhy) { x.toast(d.gwhy, true); return; } G.mt = d.gmt; paintGuide(); }
    else if (d.gcur) { if (G.pend) { x.toast(t('Önce süren adımı bitir.'), true); return; } G.cur = d.gcur; G.ct = 0; paintGuide(); }
    else if (d.gct != null) { G.ct = +d.gct; paintGuide(); }
    else if ('gpress' in d) { const a = gAction(); if (a.mode === 'press') { hideTip(); apply(a.key, a.tier); } }
    else if ('gundo' in d) undo();
    else if ('grestart' in d) restart(false);
    else if (d.gtag) { const v = G.tags[d.gtag] || 0; G.tags[d.gtag] = v === 0 ? 1 : v === 1 ? -1 : 0; paintGuide(); }
    else if ('gclear' in d) { G.tags = {}; G.q = ''; paintGuide(); }
    else if (d.cmode) { S.view = 'craft'; S.adv = d.cmode === 'adv'; if (!S.adv) S.ptier = 0; keep(); paintMode(); paintShelf(); paintMods(); paintPlan(); }
    else if ('ango' in d) analyze();
    else if ('annew' in d) { $('[data-anin]').hidden = false; $('[data-anout]').hidden = true; $('[data-antext]').value = ''; $('[data-antext]').focus(); }
    else if ('anopen' in d) { S.view = 'craft'; S.adv = true; keep(); paintMode(); paintShelf(); paintMods(); paintPlan(); $('.cf-sec').scrollIntoView({ behavior: 'smooth' }); }
    else if (d.omen) toggleOmen(d.omen);
    else if (d.orb) { hideTip(); if (!pinned) setWhat({ k: 'orb', id: d.orb, tier: +d.tier }); apply(d.orb, +d.tier); }
    else if (d.ess) { hideTip(); if (!pinned) setWhat({ k: 'ess', id: d.ess }); applyEss(d.ess); }
    else if (d.bone) { hideTip(); if (!pinned) setWhat({ k: 'bone', id: d.bone }); applyBone(d.bone); }
    else if ('wpin' in d) { pinned = !pinned; paintWhat(); }
    else if (d.reveal != null) openReveal(+d.reveal);
    else if ('pickopen' in d) { const l = b.nextElementSibling, open = l.hidden; l.hidden = !open; b.setAttribute('aria-expanded', open); if (open) l.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
    else if (d.pickv) { const l = b.closest('.cf-pickl'); if (l) l.hidden = true; pinned = true; what = null; const [k, id] = d.pickv.split(/\|(.*)/s); setWhat(k === 'orb' ? { k, id, tier: Math.min(ptier(), ORB_DEF.find(o => o[0] === id)[1].length - 1) } : { k, id }); }
    else if ('undo' in d) undo();
    else if ('restart' in d) restart(false);
    else if (d.mt) { tab = d.mt; paintMods(); }
    else if (d.tadd) { e.preventDefault(); toggleTarget(d.tadd); }
    else if (d.tdel != null) { targets.splice(+d.tdel, 1); plan = null; paintMods(); paintPlan(); }
    else if ('planRun' in d) runPlan();
    else if (d.route) runOnCard(d.route);
    else if ('paste' in d) openPaste();
  });
  function toggleOmen(n) {
    const o = OMENS.find(k => k[0] === n); if (!o) return;
    if (omens.has(n)) omens.delete(n);
    else {
      omens.add(n);
      // aynı orb'da karşıt taraf (Sinistral / Dextral) birlikte olamaz
      const side = o[2].add || o[2].rem || o[2].max;
      if (side) for (const [m, k, e] of OMENS) if (k === o[1] && m !== n && (e.add || e.rem || e.max) && (e.add || e.rem || e.max) !== side) omens.delete(m);
      // tek seçilebilen gruplar: Chaotic Omen'leri; Sanctification / Blessed
      const grp = o[2].chaotic ? 'ch' : (o[2].sanct || o[2].blessed) ? 'dv' : null;
      if (grp) for (const [m, , e] of OMENS) if (m !== n && (grp === 'ch' ? e.chaotic : (e.sanct || e.blessed))) omens.delete(m);
    }
    paintShelf();
    if (S.view === 'guide') paintGuide();
    simPaint();
  }
  function setIlvl(v) {
    S.ilvl = Math.max(1, Math.min(86, v | 0));
    $('[data-ilvl]').value = S.ilvl; $('[data-ilvlv]').textContent = S.ilvl;
    if (item && !isMap()) { item.ilvl = S.ilvl; keep(); paintBases(); paintCard(false); paintShelf(); paintMods(); simPaint(); }
  }
  root.addEventListener('input', e => {
    const el = e.target;
    if (el.matches('[data-ilvl]')) setIlvl(+el.value);
    else if (el.matches('[data-bq]')) paintBases();
    else if (el.matches('[data-mq]')) { S.mq = el.value; paintMods(); }
    else if (el.matches('[data-bcost]')) { baseVal = Math.max(0, +el.value || 0); baseChanged(); }
    else if (el.matches('[data-gq]')) { G.q = el.value; clearTimeout(gqT); gqT = setTimeout(() => { paintGuide(); const n = $('[data-gq]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 200); }
  });
  root.addEventListener('change', e => {
    const el = e.target;
    if (el.matches('[data-ttier]')) { targets[+el.dataset.ttier].tier = +el.value; plan = null; paintPlan(); }
    else if (el.matches('[data-gbase]')) { const bb = D.bases.find(k => k.n === el.value); if (bb) selectBase(bb); }
    else if (el.matches('[data-gilvl]')) { setIlvl(+el.value); paintGuide(); }
    else if (el.matches('[data-bunit]')) { baseUnit = el.value === 'div' ? 'div' : 'ex'; root.querySelectorAll('[data-bunit]').forEach(o => { o.value = baseUnit; }); baseChanged(); }
    else if (el.matches('[data-whatsel]')) { const [k, id] = el.value.split(/\|(.*)/s); setWhat(k === 'orb' ? { k, id, tier: Math.min(ptier(), ORB_DEF.find(o => o[0] === id)[1].length - 1) } : { k, id }); }
  });
  // ipuçları: sayfanın üstünde yüzen tek kutu (kaydırılan sütunun kenarında kesilmesin); orb'un üzerine gelince "Bu ne getirir?" de güncellenir
  const ftip = document.createElement('div'); ftip.className = 'cf-ftip'; ftip.hidden = true; root.appendChild(ftip);
  let tipFor = null;
  function hideTip() { ftip.hidden = true; tipFor = null; }
  function showTip(b) {
    const tip = b.querySelector('.cf-tip'); if (!tip) return;
    tipFor = b; ftip.innerHTML = tip.innerHTML; ftip.classList.toggle('wide', b.matches('.cf-mod')); ftip.hidden = false;
    const r = b.getBoundingClientRect(), w = ftip.offsetWidth, h = ftip.offsetHeight, W = innerWidth, H = innerHeight;
    let left = r.left - w - 10, top = r.top + r.height / 2 - h / 2;
    if (left < 8) { left = r.right + 10; if (left + w > W - 8) { left = Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w / 2)); top = r.bottom + 8 > H - h - 8 ? r.top - h - 8 : r.bottom + 8; } }
    ftip.style.left = `${Math.round(left)}px`; ftip.style.top = `${Math.round(Math.max(8, Math.min(H - h - 8, top)))}px`;
  }
  const TIPS = '.cf-orb, .cf-eb, .cf-omen, .cf-bone, .cf-mods-on .cf-mod';
  // panel, fare bir orb'un üzerinde kısa süre durunca değişir (üzerinden geçip gitmek değiştirmez); sabitliyse hiç değişmez
  let dwell = 0;
  root.addEventListener('mouseover', e => {
    const b = e.target.closest(TIPS); if (!b || b === tipFor) return;
    showTip(b);
    const d = b.dataset; clearTimeout(dwell);
    if (pinned) return;
    const w = d.orb ? { k: 'orb', id: d.orb, tier: +d.tier } : d.ess ? { k: 'ess', id: d.ess } : d.bone ? { k: 'bone', id: d.bone } : null;
    if (w) dwell = setTimeout(() => setWhat(w), 350);
  });
  root.addEventListener('mouseout', e => { const b = e.target.closest(TIPS); if (b && !b.contains(e.relatedTarget)) { hideTip(); clearTimeout(dwell); } });
  root.addEventListener('focusin', e => { const b = e.target.closest(TIPS); if (b) showTip(b); });
  root.addEventListener('focusout', hideTip);
  // ikonlu listeyi dışarı tıklayınca ya da Esc ile kapat
  const closePick = e => { const l = root.querySelector('.cf-pickl:not([hidden])'); if (!l || (e.type === 'click' && l.parentElement.contains(e.target)) || (e.type === 'keydown' && e.key !== 'Escape')) return; l.hidden = true; l.previousElementSibling.setAttribute('aria-expanded', 'false'); };
  document.addEventListener('click', closePick); document.addEventListener('keydown', closePick);
  // sol ve sağ sütun aynı hizada bitsin: kısa kalan sütunda esnek alan uzar (sol: temel eşya listesi; sağ: Basit'te harcama, İleri'de Omen/Essence kutusu)
  let alRaf = 0;
  function alignCols() {
    const L = root.querySelector('.cf-left'), R = root.querySelector('.cf-right'); if (!L || !R) return;
    const lb = L.querySelector('.cf-bases'), rb = S.adv ? R.querySelector('.cf-advbox') : R.querySelector('.cf-spend');
    for (const el of [lb, R.querySelector('.cf-advbox'), R.querySelector('.cf-spend')]) { el.style.height = ''; el.style.maxHeight = ''; el.style.minHeight = ''; }
    if (innerWidth <= 1240 || S.view !== 'craft') return;
    const d = Math.round(L.getBoundingClientRect().height - R.getBoundingClientRect().height);
    const rh = rb.offsetHeight, lh = lb.offsetHeight;   // yükseklikler, sınır kaldırılmadan önce okunur
    if (d > 0) { if (S.adv) { rb.style.maxHeight = 'none'; rb.style.height = `${rh + d}px`; } else rb.style.minHeight = `${rh + d}px`; }
    else if (d < 0) {
      let need = -d;
      if (S.adv) { const cut = Math.min(need, Math.max(0, rh - 220)); if (cut) { rb.style.height = `${rh - cut}px`; need -= cut; } }
      if (need) { lb.style.maxHeight = 'none'; lb.style.height = `${lh + need}px`; }
    }
  }
  const align = () => { cancelAnimationFrame(alRaf); alRaf = requestAnimationFrame(alignCols); };
  addEventListener('resize', align);
  root.addEventListener('load', e => { if (e.target.tagName === 'IMG') align(); }, true);
  const onScroll = () => hideTip();
  addEventListener('scroll', onScroll, { passive: true, capture: true });

  paintClasses();
  const startCls = idx.classes.some(c => c.id === S.cls) ? S.cls : idx.classes[0].id;
  await selectClass(startCls, saved.base);
  if (S.view === 'sim') await openSim();
  window.craftReady = true; window.dispatchEvent(new Event('craft:ready'));
  return () => { stopE?.(); SIM?.destroy(); removeEventListener('resize', align); removeEventListener('scroll', onScroll, { capture: true }); document.removeEventListener('click', closePick); document.removeEventListener('keydown', closePick); };
}
