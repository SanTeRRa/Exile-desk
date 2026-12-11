'use strict';
// Exiled Exchange tarzı fiyat kontrolü (Ctrl+Alt+D): her filtre tiklenir, değerler düzenlenir,
// arama resmî trade2 üzerinden Rust'ta yapılır. Ayarlar localStorage'da kalır.
(() => {
  if (panel !== 'price-overlay') return;
  const KEY = 'pc.settings';
  const DEFAULTS = {
    minPct: 90, maxPct: 0, auto: true, status: 'securable', collapse: true, listed: '',
    useBase: true, ilvl: false, reqLevel: false, quality: false, sockets: false, corrupted: 'match',
    tags: { explicit: true, implicit: false, rune: false, enchant: true, fractured: true, desecrated: true, crafted: true },
  };
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...DEFAULTS, ...v, tags: { ...DEFAULTS.tags, ...(v.tags || {}) } }; } catch { return structuredClone(DEFAULTS); } };
  let S = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k != null)); return e; };
  const check = (checked, onchange) => el('input', { type: 'checkbox', checked, onchange: e => onchange(e.target.checked) });
  const num = (value, onchange, ph = '') => {
    const i = el('input', { type: 'number', value: value ?? '', placeholder: ph, className: 'pc-num' });
    i.addEventListener('input', () => onchange(i.value === '' ? null : Number(i.value)));
    i.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
    return i;
  };
  const fmt = new Intl.NumberFormat('tr', { maximumFractionDigits: 1 });
  let bulkPct = null, item = null, quote = null, filters = null, divine = 0, lastUrl = '';

  const CUR = { exalted: 'ex', divine: 'div', chaos: 'c', 'exalted-orb': 'ex', 'divine-orb': 'div' };
  const price = ex => (ex == null ? '—' : divine && ex >= divine ? fmt.format(ex / divine) + ' div' : fmt.format(ex) + ' ex');
  const ago = iso => {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return m < 60 ? m + ' dk' : m < 1440 ? Math.round(m / 60) + ' sa' : Math.round(m / 1440) + ' g';
  };
  const round = (v, pct) => (pct ? (Math.abs(v) >= 10 ? Math.floor(v * pct / 100) : Math.floor(v * pct / 10) / 10) : null);

  function defaults() {
    bulkPct = null;
    const unique = item.rarity === 'Unique';
    filters = {
      name: unique, base: S.useBase || !item.category, category: !S.useBase && !!item.category,
      ilvl: S.ilvl && item.ilvl != null, ilvlMin: item.ilvl,
      reqLevel: S.reqLevel && item.req_level != null, reqLevelMin: item.req_level, reqLevelMax: null,
      quality: S.quality && !!item.quality, qualityMin: item.quality,
      sockets: S.sockets && !!item.sockets, socketsMin: item.sockets,
      mapTier: item.map_tier != null, mapTierMin: item.map_tier,
      gemLevel: item.gem_level != null, gemLevelMin: item.gem_level,
      corrupted: S.corrupted === 'match' ? (item.corrupted ? 'true' : 'false') : '',
      mode: 'and', count: 1,
      stats: item.stats.map(stat => {
        const value = stat.values.length ? stat.values.reduce((a, b) => a + b, 0) / stat.values.length : null;
        return { ...stat, on: !!stat.id && !unique && (S.tags[stat.tag] ?? true), min: value == null ? null : round(value, S.minPct), max: value == null ? null : round(value, S.maxPct) };
      }),
    };
    if (unique) for (const stat of filters.stats) stat.on = false;
  }

  function paintItem() {
    const box = $('pc-item');
    const cls = { Unique: 'u', Rare: 'r', Magic: 'm' }[item.rarity] || 'n';
    box.replaceChildren(...[el('div', { className: 'pc-name ' + cls, textContent: item.name || item.base }),
      el('div', { className: 'pc-sub', textContent: [item.name !== item.base ? item.base : '', item.class, item.ilvl ? 'ilvl ' + item.ilvl : '', item.corrupted ? 'Bozulmuş' : ''].filter(Boolean).join(' · ') }),
      quote?.price != null ? el('div', { className: 'pc-ninja', textContent: 'poe.ninja: ' + price(quote.price) + (quote.updated ? ' · ' + quote.updated.slice(0, 10) : '') }) : null].filter(Boolean));
  }

  function paintFilters() {
    const f = filters, rows = [];
    const row = (...kids) => el('label', { className: 'pc-row' }, ...kids);
    if (item.rarity === 'Unique') rows.push(row(check(f.name, v => { f.name = v; }), el('span', { textContent: 'Ad: ' + item.name })));
    rows.push(row(check(f.base, v => { f.base = v; }), el('span', { textContent: 'Taban: ' + item.base })));
    if (item.category) rows.push(row(check(f.category, v => { f.category = v; }), el('span', { textContent: 'Kategori: ' + item.class })));
    const minRow = (key, label, value) => row(check(f[key], v => { f[key] = v; }), el('span', { textContent: label }), num(f[value], v => { f[value] = v; f[key] = true; paintFilters(); }));
    const line = el('div', { className: 'pc-line' });
    if (item.ilvl != null) line.append(minRow('ilvl', 'İlvl ≥', 'ilvlMin'));
    if (item.req_level != null) line.append(row(check(f.reqLevel, v => { f.reqLevel = v; }), el('span', { textContent: 'Seviye gereksinimi' }),
      num(f.reqLevelMin, v => { f.reqLevelMin = v; f.reqLevel = true; }, 'min'), el('span', { textContent: '–' }), num(f.reqLevelMax, v => { f.reqLevelMax = v; f.reqLevel = true; }, 'max')));
    if (item.quality) line.append(minRow('quality', 'Kalite ≥', 'qualityMin'));
    if (item.sockets) line.append(minRow('sockets', 'Soket ≥', 'socketsMin'));
    if (item.map_tier != null) line.append(minRow('mapTier', 'Tier ≥', 'mapTierMin'));
    if (item.gem_level != null) line.append(minRow('gemLevel', 'Gem sv. ≥', 'gemLevelMin'));
    const corrupt = el('select', { onchange: e => { f.corrupted = e.target.value; } },
      ...[['', 'Bozulmuş: fark etmez'], ['true', 'Bozulmuş: evet'], ['false', 'Bozulmuş: hayır']].map(([v, t]) => el('option', { value: v, textContent: t, selected: f.corrupted === v })));
    line.append(corrupt);
    $('pc-filters').replaceChildren(...rows, line);
    paintStats();
  }

  const valueOf = stat => (stat.values.length ? stat.values.reduce((x, y) => x + y, 0) / stat.values.length : null);
  const percentOf = stat => { const v = valueOf(stat); return v ? Math.max(0, Math.min(100, Math.round((stat.min ?? 0) * 100 / Math.abs(v)))) : 0; };

  function paintStats() {
    const f = filters;
    const statRow = (stat, label) => {
      const hasValue = stat.values.length > 0;
      const minInput = hasValue ? num(stat.min, v => { stat.min = v; if (slider) slider.value = percentOf(stat); }, 'min') : null;
      const slider = hasValue ? el('input', { type: 'range', min: 0, max: 100, step: 5, value: percentOf(stat), className: 'pc-slider',
        title: 'Alt sınır: eşyadaki değerin yüzdesi (0 = sınırsız, 100 = aynı değer)',
        oninput: e => { const v = Math.abs(valueOf(stat)); stat.min = Number(e.target.value) === 0 ? null : round(v, Number(e.target.value)); if (minInput) minInput.value = stat.min ?? ''; pct.textContent = e.target.value + '%'; } }) : null;
      const pct = el('small', { className: 'pc-pct', textContent: hasValue ? percentOf(stat) + '%' : '' });
      return el('div', { className: 'pc-stat' + (stat.id ? '' : ' off') + (stat.on ? ' on' : '') },
        (() => { const c = check(stat.on, v => { stat.on = v; paintStats(); }); c.disabled = !stat.id; return c; })(),
        label ? el('b', { className: 'pc-tag', lang: 'en', textContent: label }) : null,
        el('span', { className: 'pc-text', textContent: stat.text, title: stat.id ? stat.id : 'Trade listesinde yok' }),
        minInput, hasValue ? num(stat.max, v => { stat.max = v; }, 'max') : null,
        hasValue ? el('div', { className: 'pc-slide' }, slider, pct) : null);
    };
    const runes = f.stats.filter(s => s.tag === 'rune');
    const others = f.stats.filter(s => s.tag !== 'rune');
    const rows = others.map(stat => statRow(stat, stat.tag !== 'explicit' ? stat.tag : ''));
    if (runes.length) {
      rows.push(el('div', { className: 'pc-group' }, el('b', { textContent: 'Rünler (' + runes.length + ')' }),
        el('small', { textContent: 'Her rün ayrı seçilir' })));
      runes.forEach((stat, index) => rows.push(statRow(stat, 'Rün ' + (index + 1))));
    }
    const all = el('div', { className: 'pc-slide pc-global' },
      el('span', { textContent: 'Tüm modların alt sınırı' }),
      el('input', { type: 'range', min: 0, max: 110, step: 5, value: bulkPct ?? S.minPct, className: 'pc-slider',
        title: 'Seçili tüm modların alt sınırını eşyadaki değerin yüzdesi olarak ayarlar',
        oninput: e => {
          const p = Number(e.target.value);
          bulkPct = p;
          for (const stat of f.stats) if (stat.on && stat.values.length) stat.min = p === 0 ? null : round(Math.abs(valueOf(stat)), p);
          out.textContent = p + '%';
        },
        onchange: () => paintStats() }),
      el('small', { className: 'pc-pct', textContent: (bulkPct ?? S.minPct) + '%' }));
    const out = all.querySelector('.pc-pct');
    const mode = el('div', { className: 'pc-line' },
      el('select', { onchange: e => { f.mode = e.target.value; paintStats(); } },
        el('option', { value: 'and', textContent: 'Seçili modların hepsi', selected: f.mode === 'and' }),
        el('option', { value: 'count', textContent: 'Seçili modlardan en az', selected: f.mode === 'count' })),
      f.mode === 'count' ? num(f.count, v => { f.count = v; }) : null,
      el('button', { type: 'button', textContent: 'Hepsini seç', onclick: () => { f.stats.forEach(s => { s.on = !!s.id; }); paintStats(); } }),
      el('button', { type: 'button', textContent: 'Temizle', onclick: () => { f.stats.forEach(s => { s.on = false; }); paintStats(); } }));
    $('pc-stats').replaceChildren(...(f.stats.length ? [all] : []), ...rows, f.stats.length ? mode : el('p', { className: 'pc-dim', textContent: 'Aranabilir mod yok.' }));
  }

  function paintSettings() {
    const box = $('pc-settings');
    const row = (label, input) => el('label', { className: 'pc-row' }, input, el('span', { textContent: label }));
    const set = (key, value) => { S[key] = value; save(); };
    const pct = (key, label) => el('label', { className: 'pc-row' }, el('span', { textContent: label }),
      (() => { const i = num(S[key], v => set(key, v || 0)); i.min = 0; i.max = 200; return i; })(), el('span', { textContent: '%' }));
    box.replaceChildren(
      el('b', { textContent: 'Varsayılanlar (yeni eşyada geçerli)' }),
      pct('minPct', 'En düşük değer = eşyadaki değerin'), pct('maxPct', 'En yüksek değer (0 = boş)'),
      row('Hesap başına tek ilan', check(S.collapse, v => set('collapse', v))),
      row('Taban türüyle ara (kapalıysa kategori)', check(S.useBase, v => set('useBase', v))),
      row('İlvl filtresi açık', check(S.ilvl, v => set('ilvl', v))),
      row('Seviye gereksinimi filtresi açık', check(S.reqLevel, v => set('reqLevel', v))),
      row('Kalite filtresi açık', check(S.quality, v => set('quality', v))),
      row('Soket filtresi açık', check(S.sockets, v => set('sockets', v))),
      row('Bozulmuşluk eşyaya göre', check(S.corrupted === 'match', v => set('corrupted', v ? 'match' : ''))),
      el('label', { className: 'pc-row' }, el('span', { textContent: 'Listelenme' }),
        el('select', { onchange: e => set('listed', e.target.value) }, ...[['', 'Her zaman'], ['1day', 'Son 1 gün'], ['3days', 'Son 3 gün'], ['1week', 'Son 1 hafta'], ['2weeks', 'Son 2 hafta']]
          .map(([v, t]) => el('option', { value: v, textContent: t, selected: S.listed === v })))),
      el('b', { textContent: 'Otomatik seçilen mod türleri' }),
      el('div', { className: 'pc-line' }, ...Object.keys(DEFAULTS.tags).map(tag => row(tag, check(S.tags[tag], v => { S.tags[tag] = v; save(); })))),
      el('button', { type: 'button', textContent: 'Bu eşyaya uygula', onclick: () => { defaults(); paintFilters(); } }),
      el('button', { type: 'button', textContent: 'Ayarları sıfırla', onclick: () => { S = structuredClone(DEFAULTS); save(); paintSettings(); } }));
  }

  function query() {
    const f = filters, opt = (on, v) => (on && v != null ? v : null);
    return {
      league: $('pc-league').value, status: $('pc-status').value,
      name: f.name ? item.name : null,
      base: f.base || f.name ? item.base : null,
      category: f.category ? item.category : null,
      rarity: item.rarity === 'Unique' ? 'unique' : item.category ? 'nonunique' : null,
      ilvlMin: opt(f.ilvl, f.ilvlMin), reqLevelMin: opt(f.reqLevel, f.reqLevelMin), reqLevelMax: opt(f.reqLevel, f.reqLevelMax), qualityMin: opt(f.quality, f.qualityMin), socketsMin: opt(f.sockets, f.socketsMin),
      mapTierMin: opt(f.mapTier, f.mapTierMin), gemLevelMin: opt(f.gemLevel, f.gemLevelMin),
      corrupted: f.corrupted === '' ? null : f.corrupted === 'true',
      collapse: S.collapse, listed: S.listed || null,
      stats: f.stats.filter(s => s.on && s.id).map(s => ({ id: s.id, min: s.min, max: s.max })),
      statMode: f.mode, countMin: f.count,
    };
  }

  // Göz düğmesi: eşya kartı fiyat penceresinin solunda ayrı overlay'de açılır.
  let cardFor = null;
  const hideCard = () => { cardFor = null; localStorage.removeItem('pc.card'); invoke('hide_item_card').catch(() => {}); };
  function showCard(it, key) {
    if (cardFor === key) { hideCard(); return; }
    cardFor = key;
    localStorage.setItem('pc.card', JSON.stringify(it));
    invoke('show_item_card').catch(report);
  }
  window.addEventListener('storage', event => { if (event.key === 'pc.card' && !event.newValue) cardFor = null; });

  // Currency, uncut gem ve tier'lı currency: poe.ninja (Ekonomi verisi) fiyatı, 7 günlük değişim; seviye/tier seçilebilir.
  const TIER = /^(Lesser|Greater|Perfect) /;
  const LEVEL = /^(.*) (Level (d+))$/;
  let stack = 1;
  async function paintEco() {
    const box = $('pc-eco');
    box.hidden = true;
    if (item.rarity === 'Unique') return;
    const snap = (await invoke('load_economy', { league: null, force: false }).catch(() => null))?.snapshot;
    if (!snap) return;
    const rate = snap.rates?.divine || divine;
    const rows = snap.items.filter(i => !i.base && !i.corrupted);
    const name = String(item.base || item.name || '').toLowerCase();
    const levels = new Map(rows.map(i => [i, i.name.match(LEVEL)]).filter(([, m]) => m && m[1].toLowerCase() === name).map(([i, m]) => [Number(m[2]), i]));
    let options, chosen;
    if (levels.size) {
      const top = Math.max(20, ...levels.keys());
      options = Array.from({ length: top }, (_, k) => ({ label: String(k + 1), row: levels.get(k + 1) }));
      chosen = Math.min(top, Math.max(1, item.gem_level || [...levels.keys()][0])) - 1;
    } else {
      const core = n => n.replace(TIER, '').toLowerCase();
      const family = rows.filter(i => core(i.name) === core(name));
      if (!family.length) return;
      const order = n => (n.startsWith('Lesser ') ? 0 : n.startsWith('Greater ') ? 2 : n.startsWith('Perfect ') ? 3 : 1);
      family.sort((a, b) => order(a.name) - order(b.name));
      options = family.map(i => ({ label: (i.name.match(TIER) || [, 'Normal'])[1], row: i }));
      chosen = Math.max(0, family.findIndex(i => i.name.toLowerCase() === name));
    }
    const num = ex => (ex < 1 ? ex.toFixed(2) : fmt.format(ex));
    const money = ex => (!rate ? num(ex) + ' ex' : ex >= rate ? fmt.format(ex / rate) + ' div · ' + num(ex) + ' ex' : num(ex) + ' ex · ' + (ex / rate).toFixed(3) + ' div');
    const spark = values => {
      const v = (values || []).filter(x => x != null);
      if (v.length < 2) return null;
      const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
      const pts = v.map((x, k) => (k * 108 / (v.length - 1) + 1).toFixed(1) + ',' + (26 - (x - lo) * 24 / span).toFixed(1)).join(' ');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 110 28');
      svg.innerHTML = '<polyline fill="none" stroke="currentColor" stroke-width="1.6" points="' + pts + '"/>';
      return svg;
    };
    const paint = () => {
      const pick = el('div', { className: 'eco-pick' }, el('span', { className: 'pc-dim', textContent: levels.size ? 'Seviye' : 'Tier' }),
        ...options.map((o, k) => el('button', { type: 'button', className: o.row ? '' : 'nodata', textContent: o.label, title: o.row ? o.row.name : 'Veri yok', 'aria-pressed': String(k === chosen), onclick: () => { chosen = k; paint(); } })));
      pick.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === chosen)));
      const row = options[chosen]?.row;
      const ch = row?.change;
      const info = row
        ? el('div', { className: 'eco-row' }, el('span', { className: 'eco-price', textContent: (stack > 1 ? stack + ' adet: ' : '') + money(row.price * stack) }),
          ch != null ? el('span', { className: ch >= 0 ? 'eco-up' : 'eco-down', textContent: (ch >= 0 ? '▲ ' : '▼ ') + fmt.format(Math.abs(ch)) + '% · 7 gün' }) : null,
          el('span', { className: ch != null && ch < 0 ? 'eco-down' : 'eco-up' }, spark(row.spark)),
          row.vol ? el('span', { className: 'pc-dim', textContent: 'hacim ' + fmt.format(row.vol) }) : null)
        : el('div', { className: 'eco-none', textContent: 'Bu ' + (levels.size ? 'seviye' : 'tier') + ' için veri yok (no data).' });
      const unit = row && stack > 1 ? el('div', { className: 'eco-unit', textContent: 'Birim fiyat: ' + money(row.price) }) : null;
      box.replaceChildren(...(options.length > 1 ? [pick] : []), info, ...(unit ? [unit] : []),
        el('div', { className: 'pc-dim', textContent: (row?.name || options[chosen]?.label || '') + ' · poe.ninja · ' + String(snap.updated || '').slice(0, 16).replace('T', ' ') }));
      box.hidden = false;
    };
    paint();
  }

  let searching = false;
  async function search() {
    if (!item || searching) return;
    searching = true;
    $('pc-search').disabled = true;
    $('pc-summary').textContent = 'Aranıyor…';
    try {
      const found = await invoke('trade_search', { search: query() });
      divine = found.divine || divine;
      if (cardFor !== null) hideCard();
      lastUrl = found.url;
      const kpi = (label, value, cls = '') => el('span', { className: 'pc-kpi ' + cls }, el('small', { textContent: label }), el('b', { textContent: value }));
      $('pc-summary').replaceChildren(kpi('en düşük', price(found.lowest), 'best'), kpi('ortanca', price(found.median)), kpi('ilan', String(found.total)));
      $('pc-results').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ...['', 'Fiyat', 'İlvl', 'Süre', 'Satıcı', ''].map(t => el('th', { textContent: t })))),
        el('tbody', {}, ...found.rows.map((r, n) => el('tr', {},
          el('td', {}, r.item ? el('button', { type: 'button', className: 'pc-eye', textContent: '👁', title: 'Eşyayı oyundaki gibi göster', onclick: () => showCard(r.item, n) }) : null),
          el('td', { className: 'pc-price', title: r.exalted != null ? price(r.exalted) : '' }, fmt.format(r.amount) + ' ', el('span', { className: 'cur cur-' + (CUR[r.currency] || 'x'), textContent: CUR[r.currency] || r.currency })),
          el('td', { textContent: r.ilvl ?? '' }), el('td', { textContent: r.indexed ? ago(r.indexed) : '' }),
          el('td', { textContent: r.account, className: 'pc-dim' }),
          el('td', { className: 'pc-linkcell' }, r.url ? el('button', { type: 'button', className: 'pc-link', textContent: 'Trade’de aç ↗', title: 'Bu satıcının ilanını resmî Trade sitesinde aç', onclick: () => invoke('open_trade_search', { url: r.url }).catch(e => { $('pc-summary').textContent = String(e); }) }) : null))))));
    } catch (error) {
      $('pc-summary').textContent = 'Trade araması başarısız: ' + ((error && (error.message || String(error))) || 'bilinmeyen hata');
    } finally {
      searching = false;
      $('pc-search').disabled = false;
    }
  }

  async function leagues(current) {
    const select = $('pc-league');
    let list = [];
    try { list = await invoke('trade_leagues'); } catch { /* çevrimdışı */ }
    // Kayıtlı lig artık listede yoksa (lig bitti) ekonomi ligine dön.
    const saved = localStorage.getItem('pc.league');
    const chosen = (saved && (!list.length || list.includes(saved)) ? saved : '') || current || list[0] || '';
    if (chosen && !list.includes(chosen)) list.unshift(chosen);
    select.replaceChildren(...list.map(l => el('option', { value: l, textContent: l, selected: l === chosen })));
    select.onchange = () => localStorage.setItem('pc.league', select.value);
  }

  async function start() {
    $('title').textContent = 'Fiyat kontrolü';
    $('price').hidden = false;
    document.body.classList.add('pc');
    const state = await invoke('price_overlay_state');
    if (!state.text) {
      $('price').hidden = true;
      status.textContent = state.error || 'Eşya okunamadı: oyunda imleç bir eşyanın üstündeyken Ctrl+Alt+D’ye bas.';
      return;
    }
    // poe.ninja fiyatı beklenmez: eşya ve Trade araması hemen başlar, ninja fiyatı gelince karta eklenir.
    quote = state.done ? state.quote : null;
    status.textContent = '';
    try { item = await invoke('price_item', { text: state.text }); }
    catch (error) { $('price').hidden = true; status.textContent = 'Eşya çözümlenemedi: ' + error; return; }
    if (!item || !Array.isArray(item.stats)) { $('price').hidden = true; status.textContent = 'Eşya çözümlenemedi.'; return; }
    $('pc-status').value = S.status;
    $('pc-status').onchange = e => { S.status = e.target.value; save(); };
    await leagues(quote?.league);
    defaults();
    paintItem();
    stack = Number((state.text.match(/^Stack Size: ([\d.,\s]+)\//m)?.[1] || '1').replace(/\D/g, '')) || 1;
    paintEco().catch(() => {});
    paintFilters();
    paintSettings();
    $('pc-gear').onclick = () => { const s = $('pc-settings'); s.hidden = !s.hidden; $('pc-gear').setAttribute('aria-pressed', String(!s.hidden)); };
    $('pc-search').onclick = search;
    $('pc-open').onclick = async () => {
      if (!lastUrl) await search();
      if (lastUrl) invoke('open_trade_search', { url: lastUrl }).catch(report);
    };
    search();
    if (!state.done) {
      const wait = async () => {
        const next = await invoke('price_overlay_state');
        if (next.text !== state.text) return;
        if (!next.done) { setTimeout(() => wait().catch(() => {}), 250); return; }
        quote = next.quote;
        paintItem();
      };
      wait().catch(() => {});
    }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') invoke('toggle_overlay', { panel }).catch(report); });
  // Beklenmeyen JS hataları "null" gibi anlamsız bir metin yerine açıklamasıyla görünsün.
  const explain = error => (error && (error.message || String(error))) || 'Bilinmeyen hata';
  window.addEventListener('error', event => { status.textContent = 'Fiyat kontrolü hatası: ' + explain(event.error || event.message); });
  window.addEventListener('unhandledrejection', event => { status.textContent = 'Fiyat kontrolü hatası: ' + explain(event.reason); });
  start().catch(error => { status.textContent = 'Fiyat kontrolü hatası: ' + explain(error); });
})();
