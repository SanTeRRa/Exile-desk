const command = (name, args) => window.__TAURI__.core.invoke(name, args);
const statusLine = document.querySelector('#status');
const search = document.querySelector('#search');
const list = document.querySelector('#items');
const refresh = document.querySelector('#refresh');
const favoritesOnly = document.querySelector('#favorites-only');
const unitSelect = document.querySelector('#economy-unit');
const number = new Intl.NumberFormat('tr', { maximumFractionDigits: 2 });
const denominations = { exalted: 'Exalted', chaos: 'Chaos', divine: 'Divine' };
const favoriteKey = item => JSON.stringify([item.cat, item.name]);
const favorites = new Set(JSON.parse(localStorage.getItem('economy-favorites') || '[]'));
unitSelect.value = localStorage.getItem('economy-unit') || 'auto';
if (!unitSelect.value) unitSelect.value = 'auto';
let snapshot;

function priceLabel(item) {
  const chosen = unitSelect.value;
  const divine = snapshot.rates.divine;
  const unit = chosen === 'auto' ? (divine > 0 && item.price >= divine ? 'divine' : 'exalted') : chosen;
  const rate = unit === 'exalted' ? 1 : snapshot.rates[unit];
  if (!(rate > 0)) return denominations[unit] + ' kuru yok';
  const amount = item.price / rate;
  const formatted = amount < 0.01 ? new Intl.NumberFormat('tr', {maximumSignificantDigits: 3}).format(amount) : number.format(amount);
  return formatted + ' ' + denominations[unit];
}

const categories = document.querySelector('#market-categories');
const marketTitle = document.querySelector('#market-title');
const emptyMarket = document.querySelector('#market-empty');
const resultsCount = document.querySelector('#market-count');
const previous = document.querySelector('#market-prev');
const next = document.querySelector('#market-next');
const pageSize = 60;
let category = '';
let page = 0;
const labels = {
  currency: 'Currency', fragment: 'Fragments & Keys', abyss: 'Abyss', uncut: 'Uncut Gems',
  lineage: 'Lineage Gems', essence: 'Essences', soulcore: 'Soul Cores', idol: 'Idols',
  rune: 'Runes', omen: 'Omens', expedition: 'Expedition', emotion: 'Distilled Emotions',
  catalyst: 'Catalysts', verisium: 'Verisium', u_weapon: 'Unique Weapons', u_armour: 'Unique Armour',
  u_acc: 'Unique Accessories', u_flask: 'Unique Flasks', u_charm: 'Unique Charms',
  u_jewel: 'Unique Jewels', u_relic: 'Unique Relics', u_tablet: 'Unique Tablets', p_tablet: 'Tablets',
};
function paintCategories() {
  const sums = new Map([['', snapshot.items.length]]);
  const icons = new Map();
  for (const item of snapshot.items) {
    sums.set(item.cat, (sums.get(item.cat) ?? 0) + 1);
    if (item.icon && !icons.has(item.cat)) icons.set(item.cat,item);
  }
  if (!sums.has(category)) category = '';
  categories.replaceChildren(...Array.from(sums, ([key, count]) => {
    const button = Object.assign(document.createElement('button'), { type: 'button' });
    const quantity = Object.assign(document.createElement('span'), { className: 'category-count', textContent: number.format(count) });
    if (icons.has(key)) button.append(itemArt(icons.get(key)));
    button.append(Object.assign(document.createElement('span'), { className:'category-label', textContent:key ? labels[key] ?? key : 'Tüm eşyalar' }), quantity);
    button.dataset.category = key;
    button.addEventListener('click', () => {
      category = key;
      favoritesOnly.checked = false;
      resetMarket();
    });
    return button;
  }));
}
function itemArt(item) {
  const icon = Object.assign(document.createElement('span'), { className: 'item-art', textContent: '◇' });
  icon.setAttribute('aria-hidden', 'true');
  try {
    const url = new URL(item.icon);
    if (url.protocol === 'https:' && url.hostname === 'web.poecdn.com' && !url.port && !url.username && !url.password) {
      const image = Object.assign(document.createElement('img'), { src: url.href, alt: '', loading: 'lazy', decoding: 'async' });
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => { icon.textContent = '◇'; };
      icon.replaceChildren(image);
    }
  } catch { /* Older snapshots may contain no icon. */ }
  return icon;
}
function render() {
  const query = search.value.trim().toLowerCase();
  const items = (snapshot?.items || []).filter(item =>
    (favoritesOnly.checked ? favorites.has(favoriteKey(item)) : query || !category || item.cat === category) &&
    (item.name.toLowerCase().includes(query) || item.base?.toLowerCase().includes(query)));
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  page = Math.min(page, last);
  const start = page * pageSize;
  marketTitle.textContent = favoritesOnly.checked ? 'Favoriler' : labels[category] || 'Ekonomi';
  for (const button of categories.children) button.setAttribute('aria-pressed', String(!favoritesOnly.checked && button.dataset.category === category));
  const rows = document.createDocumentFragment();
  for (const item of items.slice(start, start + pageSize)) {
    const row = document.createElement('tr');
    const favorite = Object.assign(document.createElement('button'), { type:'button', className:'star' });
    const key = favoriteKey(item);
    const updateStar = () => {
      const active = favorites.has(key);
      favorite.textContent = active ? '★' : '☆';
      favorite.setAttribute('aria-pressed', String(active));
      favorite.setAttribute('aria-label', item.name + (active ? ' favorilerden çıkar' : ' favorilere ekle'));
    };
    updateStar();
    favorite.addEventListener('click', () => {
      if (!favorites.delete(key)) favorites.add(key);
      localStorage.setItem('economy-favorites', JSON.stringify([...favorites]));
      if (favoritesOnly.checked) render();
      else { updateStar(); paintHome(); }
    });
    row.insertCell().append(favorite);
    const name = Object.assign(document.createElement('div'), { className: 'market-item' });
    name.append(itemArt(item), item.name);
    row.insertCell().append(name);
    row.insertCell().textContent = priceLabel(item);
    const change = row.insertCell();
    change.textContent = item.change == null ? '—' : (item.change > 0 ? '+' : '') + number.format(item.change) + '%';
    change.className = item.change > 0 ? 'market-up' : item.change < 0 ? 'market-down' : '';
    const points = item.spark?.filter(Number.isFinite) ?? [];
    if (points.length > 1) {
      const spark = Object.assign(document.createElement('canvas'), { width:128,height:44,className:'market-spark' });
      spark.setAttribute('aria-hidden','true');
      const context = spark.getContext('2d');
      const min = Math.min(...points), max = Math.max(...points);
      context.beginPath();
      let connected = false;
      for (const [index,value] of item.spark.entries()) {
        if (!Number.isFinite(value)) { connected = false; continue; }
        const x = 2 + index * 124 / (item.spark.length - 1);
        const y = min === max ? 22 : 40 - 36 * (value - min) / (max - min);
        if (connected) context.lineTo(x,y); else context.moveTo(x,y);
        connected = true;
      }
      context.strokeStyle = item.change < 0 ? '#e77b76' : '#70c99a';
      context.lineWidth = 2.5;
      context.stroke();
      change.prepend(spark);
    }
    const volume = row.insertCell();
    volume.className = 'market-volume';
    volume.textContent = item.vol > 0 ? priceLabel({price:item.vol}) : '—';
    rows.append(row);
  }
  list.replaceChildren(rows);
  emptyMarket.hidden = !snapshot || items.length > 0;
  emptyMarket.textContent = favoritesOnly.checked && !favorites.size ? 'Yıldızla işaretlediğin eşyalar burada görünür.' : 'Aramana uyan eşya bulunamadı.';
  previous.disabled = page === 0;
  next.disabled = page >= last;
  paintHome();
  resultsCount.textContent = items.length ? `${number.format(start + 1)}–${number.format(Math.min(start + pageSize, items.length))} / ${number.format(items.length)}` : '';
}
function paintHome() {
  const box = document.querySelector('#home-favorites');
  const starred = (snapshot?.items ?? []).filter(item => favorites.has(favoriteKey(item))).slice(0,8);
  box.replaceChildren(...(starred.length ? starred.map(item => {
    const row = Object.assign(document.createElement('div'), { className:'home-favorite' });
    row.append(itemArt(item), item.name, Object.assign(document.createElement('strong'), {textContent:priceLabel(item)}));
    return row;
  }) : [Object.assign(document.createElement('p'), { textContent:'Ekonomide yıldız verdiğin eşyalar burada görünür.' })]));
}function resetMarket() {
  page = 0;
  render();
  document.querySelector('.market-table').scrollTop = 0;
}
favoritesOnly.addEventListener('change', resetMarket);
unitSelect.addEventListener('change', () => {
  localStorage.setItem('economy-unit', unitSelect.value);
  render();
});
for (const [button, direction] of [[previous, -1], [next, 1]]) {
  button.addEventListener('click', () => {
    page += direction;
    render();
    document.querySelector('.market-table').scrollTop = 0;
  });
}
async function load(force) {
  refresh.disabled = true;
  statusLine.textContent = 'Fiyatlar yükleniyor…';
  try {
    const result = await window.__TAURI__.core.invoke('load_economy', { league: null, force });
    snapshot = result.snapshot;
    const updated = new Date(snapshot.updated);
    const stamp = Number.isNaN(updated.getTime()) ? snapshot.updated : updated.toLocaleString('tr', { dateStyle:'short', timeStyle:'short' });
    const ageHours = Number.isNaN(updated.getTime()) ? 0 : (Date.now() - updated.getTime()) / 3600000;
    statusLine.textContent = [snapshot.league, snapshot.source, stamp, ageHours >= 6 && 'Veri ' + Math.floor(ageHours) + ' saat eski', result.warning && 'Önbellekteki fiyatlar'].filter(Boolean).join(' · ');
    for (const id of ['title-league','home-league','market-league']) document.getElementById(id).textContent = snapshot.league;
    document.querySelector('#home-updated').textContent = stamp;
    for (const unit of ['divine','chaos']) document.querySelector('#home-' + unit).textContent = snapshot.rates[unit] > 0 ? number.format(snapshot.rates[unit]) : '—';
    paintCategories();
    render();
  } catch (error) {
    statusLine.textContent = 'Fiyat alınamadı · ' + error;
  } finally { refresh.disabled = false; }
}
// Lig seçici: "Otomatik" besleme tarafından seçilen güncel challenge/mechanic ligini izler.
const leagueSelect = document.getElementById('league-select');
async function loadLeagues() {
  try {
    const view = await window.__TAURI__.core.invoke('economy_leagues');
    if (view.leagues.length < 2) return;
    const known = view.selected && view.leagues.some(league => league.id === view.selected);
    leagueSelect.replaceChildren(new Option('Otomatik · ' + view.default, ''), ...view.leagues.map(league => new Option(league.name || league.id, league.id)));
    leagueSelect.value = known ? view.selected : '';
    leagueSelect.hidden = false;
    document.getElementById('market-league').hidden = true;
  } catch { /* liste yoksa seçici gizli kalır */ }
}
leagueSelect.addEventListener('change', async () => {
  try { await window.__TAURI__.core.invoke('set_economy_league', { league: leagueSelect.value || null }); } catch (error) { statusLine.textContent = String(error); return; }
  load(true);
});
search.addEventListener('input', resetMarket);
refresh.addEventListener('click', () => load(true));
render();
load(false);
loadLeagues();
for (const tab of document.querySelectorAll('[data-page]')) {
  tab.addEventListener('click', () => {
    for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== tab.dataset.page;
    for (const button of document.querySelectorAll('[data-page]')) {
      if (button === tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
  });
}
document.querySelector('[data-go="market"]').addEventListener('click', () => document.querySelector('[data-page="market"]').click());
window.__TAURI__.core.invoke('price_shortcut').then(key => {
  document.querySelector('#home-price-key').textContent = 'Ctrl + Alt + ' + key;
}).catch(console.error);
document.querySelector('#read-zone').addEventListener('click', async () => {
  const output = document.querySelector('#zone');
  try {
    const path = document.querySelector('#client-log').value.trim();
    output.textContent = await window.__TAURI__.core.invoke('set_campaign_log', { path }) || 'Bölge bulunamadı.';
  } catch (error) {
    output.textContent = String(error);
  }
});
document.querySelector('#build-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  const output = document.querySelector('#build-result');
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('Dosya çok büyük.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const builds = bytes[0] === 80 && bytes[1] === 75
      ? await command('import_build_archive', { bytes: Array.from(bytes) })
      : [await command('import_build_json', { contents: new TextDecoder().decode(bytes) })];
    showBuilds(output, builds, true);
  } catch (error) { output.textContent = String(error); }
});

command('campaign_characters').then(profile => {
  const name = document.querySelector('#character');
  const list = document.querySelector('#character-list');
  list.replaceChildren(...(profile?.names ?? []).map(character => new Option(character, character)));
  if (!name.value && profile?.active) {
    name.value = profile.active;
    document.querySelector('#load-checklist').click();
  }
}).catch(console.error);
document.querySelector('#maxroll-import').addEventListener('click', async event => {
  const button = event.currentTarget;
  const output = document.querySelector('#build-result');
  button.disabled = true;
  output.textContent = 'Maxroll yükleniyor…';
  try {
    const builds = await command('import_maxroll', { url: document.querySelector('#maxroll-url').value });
    showBuilds(output, builds);
  } catch (error) {
    output.textContent = String(error);
  } finally { button.disabled = false; }
});

let artCatalog;
function loadBuildArt() {
  artCatalog ??= new Promise(resolve => {
    const script = document.createElement('script');
    script.src = 'build-art.js';
    script.onload = () => resolve(window.buildGuideGearArt);
    script.onerror = () => resolve(null);
    document.head.append(script);
  });
  return artCatalog;
}
function buildIcon(path, host, extension) {
  const img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.onerror = () => img.remove();
  img.src = host + path.split('/').map(encodeURIComponent).join('/') + extension;
  return img;
}
function renderBuildGear(section, rows, catalog) {
  const board = document.createElement('div');
  board.className = 'gear-slots';
  const set = document.createElement('select');
  set.setAttribute('aria-label', 'Silah seti');
  set.replaceChildren(new Option('Set 1', '1'), new Option('Set 2', '2'));
  const slots = new Map();
  const occurrences = new Map();
  for (const row of rows) {
    let slot = row.slot.toLowerCase();
    const seen = occurrences.get(slot) ?? 0;
    occurrences.set(slot, seen + 1);
    const position = row.x ?? seen;
    if (slot === 'flask1' && position === 1) slot = 'flask2';
    if (slot === 'charm1' && position > 0 && position < 3) slot = 'charm' + (position + 1);
    if (/^weapon[12]$/.test(slot) && position > 0) slot = 'offhand' + slot.at(-1);
    slots.set(slots.has(slot) ? slot + '#' + seen : slot, row);
  }
  set.hidden = !(slots.has('weapon2') || slots.has('offhand2'));
  const paint = () => {
    board.replaceChildren();
    for (const [slot, row] of slots) {
      if (!set.hidden && (set.value === '1' ? /^(weapon|offhand)2$/ : /^(weapon|offhand)1?$/).test(slot)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      const [first, ...rest] = row.note.split(/\r?\n/);
      const name = row.name || first || row.base || row.slot;
      button.append(name);
      const normalized = name.toLowerCase();
      const art = ((!row.rarity || row.rarity === 'unique') && catalog?.unique[normalized])
        || catalog?.id[row.base.toLowerCase()] || catalog?.name[normalized];
      if (art) button.prepend(buildIcon(art, 'https://cdn.poe2db.tw/image/', '.webp'));
      const tip = document.createElement('div');
      tip.className = 'gear-tip';
      tip.setAttribute('popover','manual');
      tip.textContent = [name, row.slot, row.name ? row.note : rest.join('\n')].filter(Boolean).join('\n');
      const open = () => {
        if (tip.matches(':popover-open')) return;
        tip.showPopover();
        const rect = button.getBoundingClientRect();
        tip.style.margin = '0';
        tip.style.left = Math.max(8, Math.min(rect.left, innerWidth - tip.offsetWidth - 8)) + 'px';
        tip.style.top = Math.max(8, Math.min(rect.bottom, innerHeight - tip.offsetHeight - 8)) + 'px';
      };
      const close = () => { if (tip.matches(':popover-open')) tip.hidePopover(); };
      button.onpointerenter = button.onfocus = open;
      button.onpointerleave = button.onblur = close;
      button.onkeydown = event => { if (event.key === 'Escape') close(); };
      board.append(button, tip);
    }
  };
  set.onchange = paint;
  section.append(set, board);
  paint();
}
// manual: indirilen build önce listelenir; oyun içi overlay'e/Build Planner'a ancak butona basınca aktarılır.
function showBuilds(output, builds, manual = false) {
  const skillStages = builds.filter(stage => stage.skills.length).map(({title, skills}) => ({title, skills}));
  output.replaceChildren();
  if (manual) {
    const bar = document.createElement('p');
    const apply = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Build Planner’a aktar', disabled: !skillStages.length });
    const note = document.createElement('span');
    note.textContent = skillStages.length ? ' ' : ' Aktarılacak skill içeren aşama yok.';
    apply.addEventListener('click', async () => {
      apply.disabled = true;
      try {
        await command('set_overlay_build', { builds: skillStages });
        note.textContent = ' Build Planner’a aktarıldı.';
      } catch (error) { note.textContent = ' ' + String(error); apply.disabled = false; }
    });
    bar.append(apply, note);
    output.append(bar);
  } else {
    command('set_overlay_build', { builds: skillStages }).catch(console.error);
  }
  for (const stage of builds) {
    const section = document.createElement('details');
    section.className = 'build-stage';
    section.append(Object.assign(document.createElement('summary'), {
      textContent: (stage.title || 'Build') + ' · ' + [stage.skills.length && 'Skill & Support Gems', stage.gear.length && 'Gear'].filter(Boolean).join(' · ')
    }));
    section.addEventListener('toggle', async () => {
      if (!section.open || section.dataset.loaded) return;
      section.dataset.loaded = '1';
      const catalog = await loadBuildArt();
      if (stage.skills.length) {
        const list = document.createElement('ul');
        list.className = 'gem-groups';
        for (const skill of stage.skills) {
          const row = document.createElement('li');
          for (const [index, name] of [skill.name, ...skill.supports].entries()) {
            const path = catalog?.gems?.[name.toLowerCase()];
            if (path) row.append(buildIcon(path, 'https://repoe-fork.github.io/poe2/', '.png'));
            row.append((index ? ' · ' : '') + name);
          }
          if (skill.note) row.append(' · ' + skill.note);
          list.append(row);
        }
        section.append(list);
      }
      if (stage.gear.length) renderBuildGear(section, stage.gear, catalog);
    });
    output.append(section);
  }
}
for (const button of document.querySelectorAll('[data-overlay]')) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await command('toggle_overlay', { panel: button.dataset.overlay }); }
    catch (error) { document.querySelector('#overlay-status').textContent = String(error); }
    finally { button.disabled = false; }
  });
}
for (const slider of document.querySelectorAll('[data-opacity]')) {
  const key = 'opacity-' + slider.dataset.opacity;
  slider.value = localStorage.getItem(key) ?? slider.value;
  slider.addEventListener('input', () => localStorage.setItem(key, slider.value));
}

const quoteStatus = document.querySelector('#quote-status');
const quoteTrade = document.querySelector('#quote-trade');
const quoteFilters = document.querySelector('#quote-filters');
let quoteLeague;
document.querySelector('#quote-item').addEventListener('click', async () => {
  quoteTrade.hidden = true;
  try {
    const quote = await command('quote_item', { contents: document.querySelector('#price-item').value });
    quoteLeague = quote.league;
    if (quote.rarity === 'Rare') {
      quoteStatus.textContent = quote.league + ' · Canlı ilanlar için resmî Trade’i aç.';
      quoteFilters.value = [quote.base, ...quote.filters].join('\n');
      quoteTrade.hidden = false;
      window.exileTrade?.show(quote, snapshot);
    } else {
      const rate = snapshot?.rates?.divine;
      const price = quote.price == null ? 'Fiyat bulunamadı'
        : rate > 0 && quote.price >= rate ? number.format(quote.price / rate) + ' Divine'
        : number.format(quote.price) + ' Exalted';
      quoteStatus.textContent = [quote.name, price, quote.league, quote.source, quote.updated].filter(Boolean).join(' · ');
    }
  } catch (error) { quoteStatus.textContent = String(error); }
});
document.querySelector('#quote-copy').addEventListener('click', async () => {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(quoteFilters.value);
    else {
      quoteFilters.select();
      if (!document.execCommand('copy')) throw Error('Metni seçip Ctrl+C ile kopyala.');
    }
    quoteStatus.textContent = 'Trade özellikleri kopyalandı.';
  } catch (error) {
    quoteFilters.select();
    quoteStatus.textContent = 'Metin seçildi, Ctrl+C ile kopyala.';
  }
});
document.querySelector('#quote-open').addEventListener('click', () =>
  command('open_official_trade', { league: quoteLeague }).catch(error => { quoteStatus.textContent = String(error); }));

const priceShortcut = document.querySelector('#price-shortcut');
priceShortcut.replaceChildren(...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', key => new Option(key, key)));
command('price_shortcut').then(key => { priceShortcut.value = key; }).catch(console.error);
priceShortcut.addEventListener('change', async () => {
  const status = document.querySelector('#price-shortcut-status');
  try {
    await command('save_price_shortcut', { key: priceShortcut.value });
    status.textContent = 'Kısayol kaydedildi. Exile Desk yeniden açılınca etkinleşir.';
  } catch (error) { status.textContent = String(error); }
});

document.querySelector('#mobalytics-import').addEventListener('click', async event => {
  const button = event.currentTarget;
  const output = document.querySelector('#build-result');
  button.disabled = true;
  try {
    await command('open_mobalytics', { url: document.querySelector('#mobalytics-url').value });
    output.textContent = 'Mobalytics build dosyası otomatik indiriliyor…';
    const until = Date.now() + 10 * 60 * 1000;
    while (Date.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 750));
      const builds = await command('take_mobalytics_import');
      if (builds) { showBuilds(output, builds, true); return; }
    }
    output.textContent = 'Build indirilemedi. Mobalytics sayfasındaki Download Build File ile indirip dosyayı seçerek içe aktarabilirsin.';
  } catch (error) { output.textContent = String(error); }
  finally { button.disabled = false; }
});

const routeKey = document.querySelector('#route-shortcut');
const routeOpacity = document.querySelector('#route-opacity');
const routeStatus = document.querySelector('#route-settings-status');
routeKey.replaceChildren(...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', key => new Option(key, key)));
routeOpacity.value = localStorage.getItem('route-opacity') ?? '78';
command('route_shortcut').then(key => { routeKey.value = key; }).catch(console.error);
routeKey.addEventListener('change', async () => {
  try {
    await command('save_route_settings', { key: routeKey.value });
    routeStatus.textContent = 'Kısayol sonraki rota sayacı açılışında etkinleşir.';
  } catch (error) {
    routeStatus.textContent = String(error);
    routeKey.value = await command('route_shortcut');
  }
});
routeOpacity.addEventListener('change', async () => {
  try {
    await command('save_route_settings', { opacity: Number(routeOpacity.value) });
    localStorage.setItem('route-opacity', routeOpacity.value);
    routeStatus.textContent = 'Şeffaflık sonraki rota sayacı açılışında etkinleşir.';
  } catch (error) { routeStatus.textContent = String(error); }
});
document.querySelector('#enable-route-timer').addEventListener('click', async () => {
  try {
    await command('enable_route_timer');
    routeStatus.textContent = 'Rota sayacı hazır. Görmek için kısayola bas.';
  } catch (error) { routeStatus.textContent = String(error); }
});
for (const slider of document.querySelectorAll('.setting-row input[type=range]')) {
  const display = slider.parentElement.querySelector('output');
  const show = () => { display.value = slider.value + '%'; };
  slider.addEventListener('input',show);
  show();
}

const menuKey = document.querySelector('#menu-shortcut');
menuKey.replaceChildren(...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', key => new Option(key,key)));
command('menu_shortcut').then(key => { menuKey.value = key; }).catch(console.error);
menuKey.addEventListener('change', async () => {
  const status = document.querySelector('#menu-shortcut-status');
  try {
    await command('save_menu_shortcut', { key:menuKey.value });
    status.textContent = 'Kısayol Exile Desk yeniden açılınca etkinleşir.';
  } catch (error) {
    status.textContent = String(error);
    menuKey.value = await command('menu_shortcut');
  }
});
