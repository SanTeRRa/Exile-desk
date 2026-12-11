'use strict';
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
const isEN = () => localStorage.getItem('language') === 'en';
const L = (tr) => tr;
function head(eyebrow, title, lede) {
  return h('div', { class: 'page-head' }, h('div', { class: 'ph-tx' }, h('span', { class: 'eyebrow' }, eyebrow), h('h1', null, title), lede ? h('p', { class: 'lede' }, lede) : ''));
}
function selectBox(value, options, onchange) {
  return h('label', { class: 'select' }, h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l))));
}
const tr2 = { rx: {
  data: async (n) => { try { const u = /^craft-/.test(n) ? '../craftsim/data/' + n : n; return { ok: true, data: await (await fetch(u)).json() }; } catch (e) { return { ok: false, error: String(e) }; } },
  tr: async (list) => list.map(() => null) },
  copy: async (t) => { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } } };
const root = document.getElementById('root');
async function render() { try { const p = await pageRegex(); root.replaceChildren(p); } catch (e) { root.textContent = 'Regex Oluşturucu açılamadı: ' + e.message; } }
// Regex Oluşturucu: oyundaki arama kutusuna (sandık, satıcı, harita cihazı) yapıştırılacak kısa arama kodu.
// Veri: data/craft-waystone.json, tablet_mods.json, relic_mods.json, craft-<tür>.json.
// Oyundaki arama: büyük/küçük harf ayırmaz, tırnak içi bir terimdir, terimler arasındaki boşluk "ve", | "ya da", başa ! "olmasın";
// en fazla 250 karakter. Her mod için başka hiçbir modda geçmeyen en kısa parça bulunur.

const RX_MAX = 250;
const RX_ART = 'https://cdn.poe2db.tw/image/Art/2DItems/'; // ortak sınır ve kalıcı önbellek (sitenet.js)
const RX_TB = RX_ART + 'Currency/PrecursorTablets/PrecursorTablet';
const RX_TABLETS = { 'Breach Tablet': 'Breach', 'Expedition Tablet': 'Expedition', 'Delirium Tablet': 'Delirium', 'Ritual Tablet': 'Ritual',
  'Irradiated Tablet': 'Generic', 'Overseer Tablet': 'Boss', 'Abyss Tablet': 'Abyss', 'Temple Tablet': 'Incursion' };
const RX_TABS = [['waystone', 'Harita Taşı', RX_ART + 'Maps/EndgameMaps/EndgameMap15.webp'], ['tablet', 'Tablet', RX_TB + 'Breach.webp'],
  ['relic', 'Relic', RX_ART + 'Relics/RelicBase2x2.webp'], ['item', 'Eşya', RX_ART + 'Rings/BreachlordRing_Tul.webp'],
  ['vendor', 'Satıcı', RX_ART + 'Armours/Boots/Basetypes/BootsStrDex04.webp']];
const RX_TAB_IDS = RX_TABS.map((x) => x[0]);
const RX_RELIC_SIZE = [['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']];

// ---------- arama kodu yardımcıları (sitedekiyle aynı) ----------
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rxMark = (s) => String(s).replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');
const rxNorm = (s) => rxMark(s).toLowerCase().replace(/[+-]?\(-?[\d.]+--?[\d.]+\)|[+-]?\d+(?:\.\d+)?/g, '#');
const rxCls = (a, b) => (a === b ? String(a) : a === 0 && b === 9 ? '\\d' : `[${a}-${b}]`);
function atLeast(n) {
  n = Math.floor(+n);
  if (!(n > 0)) return '';
  const s = String(n), d = s.length, alts = [];
  for (let i = 0; i < d; i++) {
    const pre = s.slice(0, i), rest = '\\d'.repeat(d - 1 - i);
    if (/^0*$/.test(s.slice(i + 1))) { alts.push(pre + rxCls(+s[i], 9) + rest); break; }
    const lo = +s[i] + (i === d - 1 ? 0 : 1);
    if (lo <= 9) alts.push(pre + rxCls(lo, 9) + rest);
  }
  if (d < 3) alts.push('\\d'.repeat(d + 1));
  return alts.length === 1 ? alts[0] : `(${alts.join('|')})`;
}
function between(lo, hi) {
  lo = Math.max(0, Math.floor(+lo || 0)); hi = Math.floor(+hi);
  if (!(hi >= lo)) return '';
  const g = new Map();
  for (let v = lo; v <= hi; v++) { const k = v < 10 ? '' : String(Math.floor(v / 10)); (g.get(k) || g.set(k, []).get(k)).push(v % 10); }
  const alts = [];
  for (const [k, ds] of g) {
    let a = ds[0], p = ds[0];
    const flush = () => alts.push(k + rxCls(a, p));
    for (const x of ds.slice(1)) { if (x === p + 1) p = x; else { flush(); a = p = x; } }
    flush();
  }
  return alts.length === 1 ? alts[0] : `(${alts.join('|')})`;
}
// items: [{lines:[norm]}], others: seçilmeyen satırlar. Hepsini kapsayan en kısa parça listesi (açgözlü küme örtüsü).
function cover(items, others, minLen = 3, maxLen = 26, minLetters = 4) {
  const other = '\n' + others.join('\n') + '\n', seen = new Map(), bad = (sub) => (seen.has(sub) ? seen.get(sub) : seen.set(sub, other.includes(sub)).get(sub));
  const cand = new Map();
  items.forEach((it, k) => {
    for (const l of it.lines) for (let i = 0; i < l.length; i++) for (let n = minLen; n <= maxLen && i + n <= l.length; n++) {
      const s = l.substr(i, n);
      if (s.includes('#')) break;
      if (/^ | $/.test(s) || (s.match(/[a-z]/g) || []).length < minLetters || bad(s)) continue;
      (cand.get(s) || cand.set(s, new Set()).get(s)).add(k);
    }
  });
  const left = new Set(items.map((_, k) => k)), parts = [];
  while (left.size) {
    let best = null, bs = -1;
    for (const [s, set] of cand) {
      let c = 0;
      for (const k of set) if (left.has(k)) c++;
      if (!c) continue;
      const sc = c / (escRe(s).length + 1) - (/[^a-z ]/.test(s) ? 5e-5 : 0);
      if (sc > bs) { bs = sc; best = s; }
    }
    if (!best) break;
    parts.push(escRe(best));
    for (const k of cand.get(best)) left.delete(k);
  }
  for (const k of left) parts.push('^' + escRe(items[k].lines[0]).replace(/#/g, '[+-]?[\\d.]+') + '$');
  return parts;
}
const rxQ = (s) => `"${s}"`;

// satıcı koşulları (kalıplar sitedekiyle aynı)
const RX_VENDOR = [
  ['Hız', [['as', 'Saldırı hızı', 'sed attack speed$'], ['cs', 'Büyü hızı', 'sed cast speed$']]],
  ['Dirençler', [['fr', 'Ateş direnci', 'fire.*res'], ['cr', 'Soğuk direnci', 'cold.*res'], ['lr', 'Yıldırım direnci', 'ning.*res'], ['chr', 'Kaos direnci', 'chaos res'], ['er', 'Tüm element dirençleri', 'all ele.*res']]],
  ['Hasar', [['pd', 'Fiziksel hasar', 'physical damage$'], ['sd', 'Büyü hasarı', 'spell damage$'], ['ed', 'Element hasarı', 'elemental damage$'], ['fd', 'Ateş hasarı', 'fire damage$'], ['cd', 'Soğuk hasarı', 'cold damage$'], ['ld', 'Yıldırım hasarı', 'ning damage$'], ['chd', 'Kaos hasarı', 'chaos damage$']]],
  ['Saldırılara eklenen hasar', [['ap', 'Eklenen fiziksel hasar', 'physical damage to att'], ['af', 'Eklenen ateş hasarı', 'fire damage to att'], ['ac', 'Eklenen soğuk hasarı', 'cold damage to att'], ['al', 'Eklenen yıldırım hasarı', 'ning damage to att']]],
  ['Genel', [['sp', '+# Spirit (Ruh)', 'to spirit'], ['rar', 'Eşya nadirliği', 'rarity of items'], ['life', 'En yüksek Can', 'maximum life$'], ['mana', 'En yüksek Mana', 'maximum mana$'], ['q', 'Kalite', 'y: \\+'], ['sock', 'Soket', 'ts: s']]],
  ['Yetenek seviyesi', [['gl', 'Herhangi bir yetenek seviyesi', 'level of all'], ['gmin', 'Yardakçı yetenekleri', 'all minion skills'], ['gmel', 'Yakın dövüş yetenekleri', 'all melee skills'], ['gsp', 'Tüm büyü yetenekleri', 'all spell skills'], ['gfi', 'Ateş büyüleri', 'all fire spell'], ['gco', 'Soğuk büyüleri', 'all cold spell'], ['gli', 'Yıldırım büyüleri', 'all lightning spell'], ['gch', 'Kaos büyüleri', 'all chaos spell'], ['gph', 'Fiziksel büyüler', 'all physical spell'], ['gpr', 'Mermi yetenekleri', 'all projectile skills']]],
  ['Nitelikler', [['str', 'Güç (Strength)', 'to str|all attr'], ['dex', 'Çeviklik (Dexterity)', 'to dex|nd dex|all attr'], ['int', 'Zekâ (Intelligence)', 'to int|nd int|all attr']]]
];
const RX_MS = [10, 15, 20, 25, 30, 35];
const RX_ICLASS = [['am', 'Kolye'], ['ri', 'Yüzük'], ['be', 'Kemer'], ['he', 'Miğfer'], ['bod', 'Gövde zırhı'], ['gl', 'Eldiven'], ['boo', 'Çizme'], ['sh', 'Kalkan'], ['bu', 'Buckler'], ['fo', 'Odak'], ['qui', 'Sadak'],
  ['bow', 'Yay'], ['cr', 'Arbalet'], ['qua', 'Quarterstaff'], ['spe', 'Mızrak'], ['on', 'Tek el topuzu'], ['tw', 'Çift el topuzu'], ['wa', 'Değnek'], ['st', 'Asa'], ['sc', 'Sceptre'], ['ta', 'Talisman']];
const RX_RARITY = [['n', 'Normal'], ['m', 'Sihirli'], ['r', 'Nadir']];
const RX_HIDDEN = /more waystones found|more pack size|more rarity of items found|more magic and rare monsters|more chance of monster modifiers|more effectiveness$/i;
const RX_W_PROPS = ['Item Class: Waystones', 'Rarity: Rare', 'Waystone (Tier 15)', 'Revives Available: 3', 'Monster Pack Size: +30%', 'Item Rarity: +50%',
  'Monster Rarity: +20%', 'Waystone Drop Chance: +100%', 'Monster Effectiveness: +40%', 'Corrupted', 'Players in Area are 20% Delirious', 'Area Level: 79'];
const RX_I_PROPS = ['Item Class: Body Armours', 'Rarity: Rare', 'Quality: +20%', 'Armour: 500', 'Evasion Rating: 500', 'Energy Shield: 100', 'Physical Damage: 10-20',
  'Elemental Damage: 10-20', 'Critical Hit Chance: 5.00%', 'Attacks per Second: 1.20', 'Reload Time: 0.80', 'Spirit: 100', 'Block chance: 25%',
  'Requires: Level 65, 100 Str', 'Item Level: 82', 'Sockets: S S', 'Corrupted', 'Charm Slots: 1', 'Limited to: 1', 'Recovers 100 Life over 3 Seconds',
  'Consumes 10 of 60 Charges on use', 'Currently has 60 Charges', 'Lasts 4 Seconds'];
const RX_R_PROPS = ['Item Class: Relics', 'Rarity: Magic', 'Corrupted', 'Requires: Level 65', 'Place this item on the Relic Altar at the start of the Trial'];
const RX_W_NUM = [['rar', 'Eşya nadirliği', 'm rar'], ['pack', 'Grup boyutu', 'k s'], ['mrar', 'Canavar nadirliği', 'r rar'], ['drop', 'Yol taşı düşme şansı', 'p c'], ['eff', 'Canavar etkinliği', 'r ef']];

const rxFresh = () => ({
  tab: 'waystone',
  waystone: { num: {}, tmin: '', tmax: '', rmin: '', rmax: '', rarity: [], corr: '', delir: '', bad: [], good: [], mode: 'any', round: true },
  tablet: { type: '', bad: [], good: [], mode: 'any' },
  relic: { size: '', bad: [], good: [], mode: 'any' },
  item: { cls: 'ring', rarity: [], bad: [], good: [], mode: 'any' },
  vendor: { stats: [], ms: [], rarity: [], cls: [], ilmin: '', ilmax: '', mode: 'any' },
  custom: { waystone: '', tablet: '', relic: '', item: '', vendor: '' }
});
const RX = { st: null, D: null, IDATA: {}, TR: new Map(), memo: new Map() };
function rxSave() { try { localStorage.setItem('rx:state', JSON.stringify(RX.st)); } catch {} }
function rxLoadState() {
  if (RX.st) return;
  let saved = null; try { saved = JSON.parse(localStorage.getItem('rx:state') || 'null'); } catch {}
  const st = Object.assign(rxFresh(), saved || {});
  for (const k of [...RX_TAB_IDS, 'custom']) st[k] = Object.assign(rxFresh()[k], st[k] || {});
  if (!RX_TAB_IDS.includes(st.tab)) st.tab = 'waystone';
  RX.st = st;
}
async function rxGet(n) { const r = await tr2.rx.data(n); if (!r.ok) throw new Error(r.error); return r.data; }
async function rxTranslate(list) {
  if (isEN()) return; // İngilizce arayüzde özellikler oyundaki İngilizce halleriyle
  const need = [...new Set(list.map((m) => m.text).filter((t) => !RX.TR.has(t)))];
  if (!need.length) return;
  const out = await tr2.rx.tr(need);
  need.forEach((t, i) => RX.TR.set(t, out[i] || null));
}

async function rxLoad() {
  if (RX.D) return RX.D;
  const [W, T, R, IDX] = await Promise.all(['craft-waystone.json', 'tablet_mods.json', 'relic_mods.json', 'craft-index.json'].map(rxGet));
  const wFam = new Map();
  for (const m of W.mods) {
    const key = m.ty || m.gr, lines = m.t.split('\n').filter((l) => !RX_HIDDEN.test(l));
    if (!lines.length) continue;
    const f = wFam.get(key) || wFam.set(key, { id: key, g: m.g, text: lines.join('\n'), lines: new Set() }).get(key);
    lines.forEach((l) => f.lines.add(rxNorm(l)));
  }
  const WMODS = [...wFam.values()].map((f) => ({ ...f, lines: [...f.lines] })).sort((a, b) => a.g.localeCompare(b.g) || a.text.localeCompare(b.text));
  const tFam = new Map(), owner = new Map();
  for (const [tb, d] of Object.entries(T)) for (const g of ['prefix', 'suffix']) for (const m of d[g] || []) {
    const n = rxNorm(m.text), key = owner.get(n) || m.id.replace(/\d+$/, '');
    const f = tFam.get(key) || tFam.set(key, { id: key, g: g[0], text: m.text, lines: new Set(), tabs: new Set() }).get(key);
    f.lines.add(n); f.tabs.add(tb); owner.set(n, key);
  }
  const TMODS = [...tFam.values()].map((f) => ({ ...f, lines: [...f.lines], tabs: [...f.tabs] })).sort((a, b) => a.text.localeCompare(b.text));
  const rFam = new Map(), rOwn = new Map();
  for (const m of R.mods) {
    const ns = m.t.map(rxNorm), key = ns.map((n) => rOwn.get(n)).find(Boolean) || m.id;
    const f = rFam.get(key) || rFam.set(key, { id: key, g: m.g, text: m.t[0], lines: new Set(), z: new Set() }).get(key);
    ns.forEach((n) => { f.lines.add(n); rOwn.set(n, key); }); m.z.forEach((z) => f.z.add(z));
  }
  const RMODS = [...rFam.values()].map((f) => ({ ...f, lines: [...f.lines], z: [...f.z] })).sort((a, b) => a.g.localeCompare(b.g) || a.text.localeCompare(b.text));
  RX.D = {
    WMODS, TMODS, RMODS, R,
    W_POOL: [...WMODS.flatMap((m) => m.lines), ...RX_W_PROPS.map(rxNorm)],
    T_POOL: TMODS.flatMap((m) => m.lines),
    R_POOL: [...RMODS.flatMap((m) => m.lines), ...RX_R_PROPS.map(rxNorm)],
    ICLS: IDX.classes.filter((c) => c.id !== 'waystone')
  };
  await rxTranslate([...WMODS, ...TMODS, ...RMODS]);
  return RX.D;
}
async function rxLoadItem(c) {
  if (RX.IDATA[c]) return RX.IDATA[c];
  const d = await rxGet(`craft-${c}.json`);
  const pick = new Set();
  for (const p of Object.values(d.pools)) for (const g of ['p', 's']) { (p[g] || []).forEach((i) => pick.add(i)); ((p.ab || {})[g] || []).forEach((i) => pick.add(i)); }
  const fam = new Map(), own = new Map();
  for (const i of [...pick].sort((a, b) => d.mods[b].l - d.mods[a].l)) {
    const m = d.mods[i], ns = m.t.split('\n').map(rxNorm), sig = ns.join('\n'), key = own.get(sig) || (m.ty || m.gr) + '|' + m.g;
    const f = fam.get(key) || fam.set(key, { id: key, g: m.g, text: rxMark(m.t).replace(/\(-?[\d.]+--?[\d.]+\)|\d+(?:\.\d+)?/g, '#'), lines: new Set() }).get(key);
    ns.forEach((n) => f.lines.add(n)); own.set(sig, key);
  }
  const list = [...fam.values()].map((f) => ({ ...f, lines: [...f.lines] })).sort((a, b) => a.g.localeCompare(b.g) || a.text.localeCompare(b.text));
  const pool = new Set([...d.mods.flatMap((m) => m.t.split('\n').map(rxNorm)), ...d.bases.flatMap((b) => (b.imp || []).flatMap((x) => String(x).split('\n')).map(rxNorm)), ...RX_I_PROPS.map(rxNorm)]);
  RX.IDATA[c] = { list, pool: [...pool] };
  await rxTranslate(list);
  return RX.IDATA[c];
}

// ---------- kod üretimi ----------
function rxModTerms(list, pool, sel, mode, negate) {
  const st = RX.st, mk = [st.tab, st.item.cls, negate, mode, ...sel].join('\u0001');
  if (RX.memo.has(mk)) return RX.memo.get(mk);
  const items = list.filter((m) => sel.includes(m.id));
  let r = [];
  if (items.length) {
    const others = pool.filter((l) => !items.some((m) => m.lines.includes(l)));
    r = mode === 'all' && !negate ? items.map((m) => rxQ(cover([m], pool.filter((l) => !m.lines.includes(l))).join('|'))) : [rxQ((negate ? '!' : '') + cover(items, others).join('|'))];
  }
  if (RX.memo.size > 200) RX.memo.clear();
  RX.memo.set(mk, r);
  return r;
}
function rxBuild() {
  const st = RX.st, D = RX.D, out = [], tab = st.tab, s = st[tab];
  const rar = () => { if (s.rarity.length && s.rarity.length < 3) out.push(rxQ(`y: ${s.rarity.length === 1 ? s.rarity[0] : `(${s.rarity.join('|')})`}`)); };
  if (tab === 'waystone') {
    const tmin = +s.tmin || 0, tmax = +s.tmax || 0;
    if (tmin || tmax) out.push(rxQ(`tier ${between(Math.max(1, tmin || 1), Math.min(16, tmax || 16))}\\)`));
    if (s.rmin !== '' || s.rmax !== '') out.push(rxQ(`le: ${rxCls(Math.max(0, +s.rmin || 0), Math.min(9, s.rmax === '' ? 9 : +s.rmax))}`));
    rar();
    if (s.corr) out.push(rxQ((s.corr === 'no' ? '!' : '') + 'corru'));
    if (s.delir) out.push(rxQ((s.delir === 'no' ? '!' : '') + 'deliri'));
    out.push(...rxModTerms(D.WMODS, D.W_POOL, s.bad, 'any', true), ...rxModTerms(D.WMODS, D.W_POOL, s.good, s.mode, false));
    for (const [k, , pre] of RX_W_NUM) {
      let v = +s.num[k] || 0;
      if (s.round && v >= 10) v = Math.floor(v / 10) * 10;
      if (v > 0) out.push(rxQ(`${pre}.*${atLeast(v)}%`));
    }
  } else if (tab === 'tablet') {
    out.push(...rxModTerms(D.TMODS, D.T_POOL, s.bad, 'any', true), ...rxModTerms(D.TMODS, D.T_POOL, s.good, s.mode, false));
  } else if (tab === 'relic') {
    out.push(...rxModTerms(D.RMODS, D.R_POOL, s.bad, 'any', true), ...rxModTerms(D.RMODS, D.R_POOL, s.good, s.mode, false));
  } else if (tab === 'item') {
    const I = RX.IDATA[s.cls];
    rar();
    if (I) out.push(...rxModTerms(I.list, I.pool, s.bad, 'any', true), ...rxModTerms(I.list, I.pool, s.good, s.mode, false));
  } else {
    const frags = RX_VENDOR.flatMap(([, l]) => l).filter(([id]) => s.stats.includes(id)).map((v) => v[2]);
    if (s.ms.length) frags.push(`(${[...s.ms].sort((a, b) => b - a).join('|')})% i.*movement speed$`.replace(/^\((\d+)\)/, '$1'));
    if (frags.length) out.push(...(s.mode === 'all' ? frags.map(rxQ) : [rxQ(frags.join('|'))]));
    rar();
    if (s.cls.length) { const c = RX_ICLASS.filter(([k]) => s.cls.includes(k)).map((v) => v[0]); out.push(rxQ(`s: ${c.length === 1 ? c[0] : `(${c.join('|')})`}`)); }
    const lo = +s.ilmin || 0, hi = +s.ilmax || 0;
    if (lo || hi) out.push(rxQ(`m level: ${hi ? between(Math.max(1, lo || 1), Math.min(100, hi)) : atLeast(lo)}$`));
  }
  const cu = (st.custom[tab] || '').trim();
  if (cu) out.push(/^".*"$/.test(cu) ? cu : rxQ(cu.replace(/"/g, '')));
  return out.join(' ');
}

// ---------- sayfa ----------
async function pageRegex() {
  rxLoadState();
  const D = await rxLoad();
  const st = RX.st;
  if (st.tab === 'item') await rxLoadItem(st.item.cls);
  const wrap = h('div', { class: 'rx' });
  wrap.append(head(L('Araçlar', 'Tools'), 'Regex Oluşturucu',
    'Harita taşı, tablet, relic, eşya ve satıcı için oyunun arama kutusuna yapıştıracağın kodu oluştur. İstediğin ve istemediğin özellikleri seç, kodu kopyala; oyunda depo ya da satıcı açıkken Ctrl+F ile arama kutusuna yapıştır, eşleşen eşyalar parlar.'));

  // kod çubuğu
  const code = h('input', { type: 'text', class: 'rx-code', readonly: true, spellcheck: 'false', 'aria-label': 'Arama kodu' });
  const count = h('span', { class: 'rx-count' });
  const copyBtn = h('button', { type: 'button', class: 'btn', onclick: async () => { if (!code.value) return; await tr2.copy(code.value); copyBtn.textContent = 'Kopyalandı'; setTimeout(() => { copyBtn.textContent = 'Kopyala'; }, 1500); } }, 'Kopyala');
  const resetBtn = h('button', { type: 'button', class: 'btn ghost', onclick: () => { const f = rxFresh(); st[st.tab] = f[st.tab]; st.custom[st.tab] = ''; rxSave(); render(); } }, 'Sıfırla');
  const custom = h('input', { type: 'text', class: 'txt rx-custom', placeholder: 'Ek arama (ör. "rare" ya da kendi kodun)', value: st.custom[st.tab] || '' });
  custom.addEventListener('input', () => { st.custom[st.tab] = custom.value; rxSave(); update(); });
  function update() {
    const v = rxBuild();
    code.value = v;
    code.placeholder = window.t('Seçim yap, kod burada oluşsun');
    count.textContent = `${v.length} / ${RX_MAX}`;
    count.classList.toggle('over', v.length > RX_MAX);
    copyBtn.disabled = !v;
  }
  wrap.append(h('section', { class: 'panel rx-bar' }, h('div', { class: 'rx-bar-top' }, code, count, copyBtn, resetBtn), custom,
    h('div', { class: 'rx-warn' }, 'Oyun en fazla 250 karakter kabul eder; kod uzunsa birkaç özelliğin seçimini kaldır.')));

  // sekmeler
  wrap.append(h('div', { class: 'rx-tabs' }, RX_TABS.map(([k, n, img]) => h('button', { type: 'button', class: 'panel rx-tab' + (st.tab === k ? ' on' : ''), onclick: async () => { st.tab = k; rxSave(); render(); } },
    h('img', { src: img, alt: '' }), h('span', null, n)))));

  const s = st[st.tab];
  const set = (fn, full) => { fn(); rxSave(); if (full) render(); else update(); };
  const chip = (on, label, onclick, extra) => { const b = h('button', { type: 'button', class: 'rx-chip' + (on ? ' on' : '') }, extra || '', h('span', null, label)); b.addEventListener('click', () => { b.classList.toggle('on'); onclick(); }); return b; };
  const toggleIn = (arr, v) => { const i = arr.indexOf(v); if (i > -1) arr.splice(i, 1); else arr.push(v); };
  const numIn = (label, val, ph, max, onset) => { const i = h('input', { type: 'number', min: 0, max, value: val, placeholder: ph }); i.addEventListener('input', () => onset(i.value)); return h('label', { class: 'rx-num' }, h('span', null, label), i); };
  const triple = (val, a, b, onset) => h('div', { class: 'rx-seg' }, [['', 'Fark etmez'], ['yes', a], ['no', b]].map(([v, l]) => h('button', { type: 'button', class: val === v ? 'on' : '', onclick: (e) => { onset(v); [...e.target.parentNode.children].forEach((x) => x.classList.toggle('on', x === e.target)); } }, l)));
  const box = (title, sub, ...body) => h('section', { class: 'panel rx-panel' }, h('header', null, h('h2', null, title), sub ? h('small', null, sub) : ''), ...body);

  function modPanels(list) {
    const mk = (kind) => {
      const sel = s[kind];
      const lst = h('div', { class: 'rx-list' });
      const fill = (f) => {
        lst.replaceChildren();
        const needle = (f || '').toLocaleLowerCase('tr');
        const rows = list.filter((m) => !needle || (m.text + ' ' + (RX.TR.get(m.text) || '')).toLocaleLowerCase('tr').includes(needle));
        for (const m of rows) {
          const trTxt = RX.TR.get(m.text);
          const b = h('button', { type: 'button', class: 'rx-mod ' + kind + (sel.includes(m.id) ? ' on' : '') },
            h('i', null, kind === 'bad' ? '✕' : '✓'),
            h('span', { class: 'rx-mt' }, trTxt ? [h('b', null, trTxt), h('small', { lang: 'en' }, m.text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '($1–$2)'))] : h('b', { lang: 'en' }, m.text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '($1–$2)'))));
          b.addEventListener('click', () => { toggleIn(sel, m.id); b.classList.toggle('on'); rxSave(); update(); });
          lst.append(b);
        }
        if (!rows.length) lst.append(h('p', { class: 'empty' }, 'Eşleşen özellik yok.'));
      };
      fill('');
      const search = h('input', { type: 'search', class: 'txt', placeholder: 'Özellik ara (Türkçe ya da İngilizce)' });
      search.addEventListener('input', () => fill(search.value));
      const sub = kind === 'bad' ? h('small', null, 'Bu özelliklerden biri olan eşya vurgulanmaz.')
        : h('div', { class: 'rx-seg sm' }, [['any', 'Herhangi biri'], ['all', 'Hepsi']].map(([v, l]) => h('button', { type: 'button', class: s.mode === v ? 'on' : '', onclick: (e) => { s.mode = v; rxSave(); update(); [...e.target.parentNode.children].forEach((x) => x.classList.toggle('on', x === e.target)); } }, l)));
      return h('section', { class: 'panel rx-panel' }, h('header', null, h('h2', null, h('span', { class: 'rx-dot ' + kind }), kind === 'bad' ? 'İstemediğim özellikler' : 'İstediğim özellikler'), sub), search, lst);
    };
    return h('div', { class: 'rx-mods' }, mk('bad'), mk('good'));
  }

  const body = h('div');
  if (st.tab === 'waystone') {
    body.append(h('div', { class: 'rx-grid' },
      box('Ödüller', 'En az değer; boş bırakılan aranmaz.', h('div', { class: 'rx-nums' }, RX_W_NUM.map(([k, l]) => numIn(l + ' %', s.num[k] || '', '%', 999, (v) => set(() => { s.num[k] = v; })))),
        h('label', { class: 'rx-check' }, (() => { const c = h('input', { type: 'checkbox', checked: s.round }); c.addEventListener('change', () => set(() => { s.round = c.checked; })); return c; })(), h('span', null, '10\'un katına yuvarla (kodu kısaltır)'))),
      box('Kademe ve canlanma', '', h('div', { class: 'rx-nums' },
        numIn('En düşük kademe', s.tmin, '1', 16, (v) => set(() => { s.tmin = v; })), numIn('En yüksek kademe', s.tmax, '16', 16, (v) => set(() => { s.tmax = v; })),
        numIn('En az canlanma', s.rmin, '0', 9, (v) => set(() => { s.rmin = v; })), numIn('En fazla canlanma', s.rmax, '6', 9, (v) => set(() => { s.rmax = v; })))),
      box('Nadirlik ve durum', '', h('div', { class: 'rx-chips' }, RX_RARITY.map(([k, l]) => chip(s.rarity.includes(k), l, () => set(() => toggleIn(s.rarity, k))))),
        h('div', { class: 'rx-row' }, h('b', null, 'Bozulmuş (Corrupted)'), triple(s.corr, 'Olsun', 'Olmasın', (v) => set(() => { s.corr = v; }))),
        h('div', { class: 'rx-row' }, h('b', null, 'Deliryum'), triple(s.delir, 'Olsun', 'Olmasın', (v) => set(() => { s.delir = v; }))))),
      modPanels(D.WMODS));
  } else if (st.tab === 'tablet') {
    const list = s.type ? D.TMODS.filter((m) => m.tabs.includes(s.type)) : D.TMODS;
    body.append(h('div', { class: 'rx-chips rx-types' },
      chip(!s.type, 'Tüm tabletler', () => set(() => { s.type = ''; }, true)),
      ...Object.entries(RX_TABLETS).map(([n, i]) => chip(s.type === n, n.replace(' Tablet', ''), () => set(() => { s.type = n; }, true), h('img', { src: `${RX_TB}${i}.webp`, alt: '' })))),
    h('p', { class: 'dim', style: 'font-size:13px;margin:4px 0 12px' }, 'Tablet türü yalnızca listeyi daraltır; kod bütün tabletlerin özelliklerine göre hesaplanır, sandıktaki her tablette doğru çalışır.'),
    modPanels(list));
  } else if (st.tab === 'relic') {
    const list = s.size ? D.RMODS.filter((m) => m.z.includes(s.size)) : D.RMODS;
    body.append(h('div', { class: 'rx-chips rx-types' }, chip(!s.size, 'Tüm relicler', () => set(() => { s.size = ''; }, true)),
      ...RX_RELIC_SIZE.map(([k, l]) => chip(s.size === k, l, () => set(() => { s.size = k; }, true), h('span', { class: 'rx-icons' }, D.R.bases.filter((b) => b.z === k).slice(0, 3).map((b) => h('img', { src: 'https://cdn.poe2db.tw/image/' + b.i.replace('assets/gamedata/', ''), alt: '', title: b.n })))))),
    modPanels(list));
  } else if (st.tab === 'item') {
    const I = RX.IDATA[s.cls];
    body.append(h('div', { class: 'rx-grid two' },
      box('Eşya türü', 'Özellik listesi seçtiğin türe göre gelir.', selectBox(s.cls, D.ICLS.map((c) => [c.id, (isEN() ? c.en : c.tr) || c.en]), async (v) => { s.cls = v; s.bad = []; s.good = []; rxSave(); await rxLoadItem(v); render(); })),
      box('Nadirlik', '', h('div', { class: 'rx-chips' }, RX_RARITY.map(([k, l]) => chip(s.rarity.includes(k), l, () => set(() => toggleIn(s.rarity, k))))))),
    I ? modPanels(I.list) : h('div', { class: 'empty' }, 'Yükleniyor…'));
  } else {
    body.append(h('div', { class: 'rx-vendor' },
      ...RX_VENDOR.map(([g, l]) => box(g, '', h('div', { class: 'rx-chips' }, l.map(([id, n]) => chip(s.stats.includes(id), n, () => set(() => toggleIn(s.stats, id))))))),
      box('Hareket hızı', 'Çizmelerde en az bu kadar artırılmış hareket hızı.', h('div', { class: 'rx-chips' }, RX_MS.map((v) => chip(s.ms.includes(v), v + '%', () => set(() => toggleIn(s.ms, v)))))),
      box('Nadirlik', '', h('div', { class: 'rx-chips' }, RX_RARITY.map(([k, l]) => chip(s.rarity.includes(k), l, () => set(() => toggleIn(s.rarity, k)))))),
      box('Eşya türü', '', h('div', { class: 'rx-chips' }, RX_ICLASS.map(([k, l]) => chip(s.cls.includes(k), l, () => set(() => toggleIn(s.cls, k)))))),
      box('Eşya seviyesi', '', h('div', { class: 'rx-nums' }, numIn('En düşük', s.ilmin, '1', 100, (v) => set(() => { s.ilmin = v; })), numIn('En yüksek', s.ilmax, '100', 100, (v) => set(() => { s.ilmax = v; })))),
      box('Eşleşme', 'Seçili koşullardan', h('div', { class: 'rx-seg' }, [['any', 'Herhangi biri'], ['all', 'Hepsi']].map(([v, l]) => h('button', { type: 'button', class: s.mode === v ? 'on' : '', onclick: (e) => { s.mode = v; rxSave(); update(); [...e.target.parentNode.children].forEach((x) => x.classList.toggle('on', x === e.target)); } }, l))))));
  }
  wrap.append(body);
  update();
  return wrap;
}

render();
