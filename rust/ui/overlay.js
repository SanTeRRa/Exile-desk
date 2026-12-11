'use strict';

const $ = id => document.getElementById(id);
const invoke = window.__TAURI__.core.invoke;
const panel = window.__TAURI__.webviewWindow.getCurrentWebviewWindow().label;
const status = $('status');
const listItem = text => Object.assign(document.createElement('li'), { textContent: text });
$('close').addEventListener('click', () => invoke('toggle_overlay', { panel }).catch(report));
$('drag').addEventListener('pointerdown', event => {
  if (event.button === 0 && !event.target.closest('button')) invoke('drag_overlay').catch(report);
});
function report(error) { status.textContent = String(error); }

async function campaign() {
  const textOnly = panel === 'campaign-text';
  $('title').textContent = 'Campaign';
  $(textOnly ? 'campaign-text' : 'campaign').hidden = false;
  if (textOnly) {
    document.body.classList.add('campaign-text-overlay');
    // Ayarlar: konum (XP bar üstü / sol üst), boyut, kompakt (opsiyonel işleri gizle).
    // Serbest mod: başlıktan sürüklenir, daraltılır, A−/A+ ve Ctrl+tekerlek ile boyutlanır; pencere içeriğe oturur.
    const layout = () => {
      const stored = localStorage.getItem('ctext-position');
      const position = stored === 'topleft' || stored === 'free' ? stored : 'xpbar';
      const size = Number(localStorage.getItem('ctext-size')) || 100;
      document.body.classList.toggle('ctext-topleft', position === 'topleft');
      document.body.classList.toggle('ctext-free', position === 'free');
      document.body.classList.toggle('ctext-compact', localStorage.getItem('ctext-compact') === '1');
      document.body.classList.toggle('ctext-collapsed', localStorage.getItem('ctext-collapsed') === '1');
      invoke('campaign_text_layout', { position, size }).catch(report);
    };
    layout();
    window.addEventListener('storage', event => { if (event.key?.startsWith('ctext-')) layout(); });
    const free = () => document.body.classList.contains('ctext-free');
    window.ctextSize = step => {
      const size = Math.min(160, Math.max(50, (Number(localStorage.getItem('ctext-size')) || 100) + step));
      localStorage.setItem('ctext-size', String(size));
      layout();
    };
    window.ctextCollapse = () => {
      localStorage.setItem('ctext-collapsed', localStorage.getItem('ctext-collapsed') === '1' ? '' : '1');
      layout();
    };
    $('campaign-text').addEventListener('wheel', event => {
      if (!free() || !event.ctrlKey) return;
      event.preventDefault();
      window.ctextSize(event.deltaY < 0 ? 5 : -5);
    }, { passive: false });
    $('campaign-text').addEventListener('pointerdown', event => {
      if (free() && event.button === 0 && event.target.closest('.g-title') && !event.target.closest('button')) invoke('drag_overlay').catch(report);
    });
    $('campaign-text').addEventListener('dblclick', event => { if (free() && event.target.closest('.g-title')) window.ctextCollapse(); });
    let fitted = '';
    setInterval(() => {
      if (!free()) { fitted = ''; return; }
      const rect = $('campaign-text').getBoundingClientRect();
      const key = Math.ceil(rect.width) + 'x' + Math.ceil(rect.height);
      if (key === fitted || !rect.width) return;
      fitted = key;
      invoke('fit_overlay', { height: Math.ceil(rect.height) + 2, width: Math.ceil(rect.width) + 2 }).catch(report);
    }, 400);
  }
  const response = await fetch('./campaign-areas.json');
  if (!response.ok) throw Error('Bölge rehberi yüklenemedi.');
  const areas = await response.json();
  // Lig mekaniği tamamlanınca bölge başına bir kez verilen garanti ödül (her ligde genelde aynı).
  const mechanics = await fetch('./campaign-mechanic.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  // Overwolf tarzı adım adım rehber (şimdilik Act 1); olmayan bölgede eski not/ödül görünümü kalır.
  const guides = await fetch('./campaign-guide.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  let current;
  let zone;
  let speakers = [];
  if (textOnly) {
    // Bölgede konuşan boss/NPC değişince kartı yenile (Client.txt'nin son kısmı okunur, ucuz).
    setInterval(async () => {
      try {
        const activity = await invoke('zone_activity');
        if (activity.zone !== zone || activity.speakers.join('|') === speakers.join('|')) return;
        speakers = activity.speakers;
        renderGuide(zone);
      } catch { /* Client.txt yok */ }
    }, 3000);
  }
  let index = 0;
  let angle = 0;
  const file = name => './campaign-maps/' + encodeURIComponent(name);
  const rawImages = new Map();
  const keyed = new Map();
  async function keyedSource(name, opacity) {
    if (opacity >= 0.99) return file(name);
    const cacheKey = name + '|' + opacity.toFixed(2);
    if (keyed.has(cacheKey)) return keyed.get(cacheKey);
    let image = rawImages.get(name);
    if (!image) {
      image = await new Promise((resolve, reject) => { const next = new Image(); next.onload = () => resolve(next); next.onerror = reject; next.src = file(name); });
      rawImages.set(name, image);
    }
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = data.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const light = Math.min(1, Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) / 96);
      pixels[i + 3] = Math.round(pixels[i + 3] * (opacity + (1 - opacity) * light));
    }
    context.putImageData(data, 0, 0);
    const url = canvas.toDataURL('image/png');
    if (keyed.size >= 30) keyed.delete(keyed.keys().next().value);
    keyed.set(cacheKey, url);
    return url;
  }
  function paintMap() {
    const name = current?.maps[index];
    $('map-tools').hidden = !name;
    $('map').hidden = !name;
    if (!name) return;
    // Zemin saydamlığı haritanın siyah arka planını da eritir: parlaklık = görünürlük, çizgiler ve ikonlar kalır.
    const op = Math.min(1, Math.max(0, Number(localStorage.getItem('opacity-campaign-overlay') ?? 50) / 100));
    const sig = name + '|' + op.toFixed(2);
    if ($('map').dataset.sig !== sig) {
      $('map').dataset.sig = sig;
      keyedSource(name, op).then(src => { if ($('map').dataset.sig === sig) $('map').src = src; })
        .catch(() => { if ($('map').dataset.sig === sig) $('map').src = file(name); });
    }
    $('map').style.transform = 'rotate(' + angle + 'deg) scale(' + $('zoom').value + ')';
    $('map-index').textContent = (index + 1) + '/' + current.maps.length;
    $('previous').disabled = $('next').disabled = current.maps.length < 2;
  }
  $('previous').onclick = () => { index = (index + current.maps.length - 1) % current.maps.length; angle = 0; paintMap(); };
  $('next').onclick = () => { index = (index + 1) % current.maps.length; angle = 0; paintMap(); };
  $('rotate').onclick = () => { angle = (angle + 90) % 360; paintMap(); };
  $('zoom').oninput = paintMap;
  for (const type of ['storage', 'cmp-opacity']) window.addEventListener(type, event => { if (!event.key || event.key === 'opacity-campaign-overlay') paintMap(); });
  let timer = 0;
  // Rehber kartı: başlık, not, "After X" bölümleri, OPTIONAL etiketi ve yeşil ödül rozetleri.
  function renderGuide(zoneName) {
    const key = zoneName?.toLowerCase();
    const guide = key && guides[key];
    const box = $('guide');
    if (!guide || key.startsWith('_')) return false;
    const lang = localStorage.getItem('language') === 'en' ? 'en' : 'tr';
    const pick = value => (typeof value === 'string' ? value : value?.[lang] ?? value?.en ?? '');
    const node = (tag, className, ...kids) => { const e = document.createElement(tag); e.className = className; e.append(...kids); return e; };
    const rich = text => String(text).split(/(\[\[[^\]]+\]\]| -> )/).filter(Boolean).map(part =>
      part === ' -> ' ? node('span', 'g-arrow', '➜') : part.startsWith('[[') ? node('span', 'g-zone', part.slice(2, -2)) : part);
    const sections = guide.sections.map(section => ({ ...section, steps: [...section.steps] }));
    let mechanic = null;
    if (mechanics[key]) {
      mechanic = { en: 'League Mechanic', tr: 'Lig mekaniği', optional: true, rewards: [mechanics[key]] };
      const plain = sections.find(section => !section.numbered && !section.after);
      if (plain) plain.steps.unshift(mechanic); else sections.unshift({ steps: [mechanic] });
    }
    const tool = (text, title, action) => { const b = node('button', 'g-tool', text); b.type = 'button'; b.title = window.t?.(title) ?? title; b.onclick = action; return b; };
    const collapsed = localStorage.getItem('ctext-collapsed') === '1';
    const tools = node('span', 'g-tools', tool('A−', 'Küçült', () => window.ctextSize(-10)), tool('A+', 'Büyüt', () => window.ctextSize(10)),
      tool(collapsed ? '▸' : '▾', collapsed ? 'Genişlet' : 'Daralt', () => { window.ctextCollapse(); renderGuide(zone); }));
    const card = node('div', 'g-card', node('div', 'g-title', node('span', 'g-name', areas[key]?.name || zoneName), tools));
    // Client.txt'deki boss/NPC konuşmalarına göre biten ve sıradaki adım.
    const flat = sections.filter(section => !section.numbered).flatMap(section => section.steps).filter(step => step !== mechanic);
    const progress = window.campaignProgress?.(flat, speakers) ?? { done: new Set(), active: -1 };
    if (guide.note) card.append(node('div', 'g-note', ...rich(pick(guide.note))));
    for (const section of sections) {
      if (section.after) {
        const label = lang === 'en' ? ['After ', node('span', 'g-zone', section.after)] : [node('span', 'g-zone', section.after), ' sonrası'];
        card.append(node('div', 'g-after', node('span', '', ...label)));
      }
      if (section.title) card.append(node('div', 'g-section', pick(section.title)));
      card.append(node('ul', 'g-steps' + (section.numbered ? ' numbered' : ''), ...section.steps.map((step, index) => {
        const at = flat.indexOf(step);
        const row = node('li', 'g-step' + (step.optional ? ' opt-row' : '') + (progress.done.has(at) ? ' g-done' : '') + (at >= 0 && progress.active === at ? ' g-active' : ''), node('span', 'g-text', ...rich(pick(step))));
        if (section.numbered) row.prepend(node('span', 'g-num', String(index + 1)));
        if (step.optional) row.append(node('em', 'g-opt', lang === 'en' ? 'OPTIONAL' : 'OPSİYONEL'));
        for (const reward of step.rewards ?? []) row.append(node('span', 'g-reward', pick(reward)));
        return row;
      })));
    }
    box.replaceChildren(card);
    box.hidden = false;
    for (const id of ['campaign-boss', 'campaign-rewards', 'notes']) $(id).hidden = true;
    return true;
  }
  const update = async () => {
    try {
      const currentZone = await invoke('current_zone');
      if (zone === currentZone) return;
      zone = currentZone;
      speakers = [];
      current = zone && Object.hasOwn(areas, zone.toLowerCase()) ? areas[zone.toLowerCase()] : null;
      status.textContent = zone ? zone + (current ? '' : ' · Rota bilgisi yok') : 'Client.txt’den bölge bekleniyor…';
      if (textOnly && renderGuide(zone)) return;
      if (textOnly) {
        $('guide').hidden = true;
        $('notes').hidden = false;
        const boss = $('campaign-boss');
        boss.hidden = !current?.boss;
        boss.textContent = current?.boss ? 'Boss · ' + current.boss : '';
        // "Sonraki bölge: X" satırına X'in kalıcı ödülünü ekle (ör. Freythorn: +30 Spirit) ki önceden görülsün.
        const perk = name => (areas[name.toLowerCase()]?.rewards ?? []).filter(r => r.kind === 'permanent')
          .map(r => r.note.slice(r.note.lastIndexOf(':') + 1).replace(/\.$/, '').replace(/^\s*kalıcı\s*/i, '').trim()).join(', ');
        // Atlanabilir işler etiketlenir: pasif puan verenler "Opsiyonel pasif", diğerleri "Opsiyonel".
        const OPTIONAL = /^[İi]steğe bağlı:?\s*/;
        const tag = (text, cls) => Object.assign(document.createElement('em'), { className: 'opt-tag ' + cls, textContent: text });
        const classify = text => (/pasif puan/i.test(text) ? ['Opsiyonel pasif', 'passive'] : OPTIONAL.test(text) || /isteğe bağlı|yan görev/i.test(text) ? ['Opsiyonel', 'opt'] : null);
        const english = localStorage.getItem('language') === 'en';
        const tidy = text => {
          if (english) { const t = window.t(text).replace(/^Optional:?\s*/i, ''); return t.charAt(0).toUpperCase() + t.slice(1); }
          const t = text.replace(OPTIONAL, ''); return t.charAt(0).toLocaleUpperCase('tr') + t.slice(1);
        };
        $('notes').replaceChildren(...(current?.notes ?? []).map(note => {
          const next = note.match(/^(Sonraki bölge|Buradan ayrıca): (.+?)\.?$/);
          const names = next ? next[2].split(/, | ya da /) : [];
          const extra = names.map(name => { const p = perk(name); return p ? (names.length > 1 ? name + ' → ' : '') + p : ''; }).filter(Boolean).join(' · ');
          const row = listItem(extra ? (english ? window.t(note) : note).replace(/\.?$/, '') + ' — ' + extra + (english ? ' (optional)' : ' (opsiyonel)') : tidy(note));
          const kind = extra ? null : classify(note);
          if (kind) row.prepend(tag(...kind), ' ');
          if (kind?.[1] === 'opt') row.classList.add('opt-row');
          return row;
        }));
        const rewardList = $('campaign-rewards');
        const labels = { skill:'Skill Gem', support:'Support Gem', spirit:'Spirit Gem', permanent:'Kalıcı ödül' };
        rewardList.replaceChildren(...(current?.rewards ?? []).map(({ kind,note }) => {
          const row = document.createElement('li');
          if (['skill','support','spirit'].includes(kind)) {
            row.append(Object.assign(document.createElement('img'), { src:'campaign-' + kind + '.png', alt:'' }));
          }
          const text = document.createElement('span');
          const optional = kind === 'permanent' ? (/pasif puan/i.test(note) ? ['Opsiyonel pasif', 'passive'] : ['Opsiyonel', 'opt']) : classify(note);
          text.append(Object.assign(document.createElement('strong'), { textContent:labels[kind] ?? 'Ödül' }), ...(optional ? [' ', tag(...optional)] : []), ' · ' + tidy(note));
          row.append(text);
          if (optional?.[1] === 'opt') row.classList.add('opt-row');
          return row;
        }));
        const mechanic = zone && mechanics[zone.toLowerCase()];
        if (mechanic) {
          const row = document.createElement('li');
          const text = document.createElement('span');
          text.append(Object.assign(document.createElement('strong'), { textContent: 'Lig mekaniği' }), ' · ' + mechanic);
          row.title = window.t('Bölge başına yalnızca bir kez verilir.');
          row.append(text);
          rewardList.append(row);
        }
        rewardList.hidden = !rewardList.children.length;
        return;
      }
      $('legend-images').replaceChildren(...(current?.legends ?? []).map(name =>
        Object.assign(document.createElement('img'), { src: file(name), alt: 'Rota işaretleri' })));
      $('legend').hidden = !current?.legends.length;
      $('legend').open = false;
      index = angle = 0;
      $('zoom').value = 1;
      paintMap();
    } finally {
      clearTimeout(timer);
      timer = setTimeout(() => update().catch(report), 10000);
    }
  };
  window.__TAURI__.event?.listen('zone-changed', () => update().catch(report)).catch(report);
  await update();
}

async function skills() {
  $('title').textContent = 'Skill Gems';
  $('gems').hidden = false;
  let snapshot = '';
  let timer = 0;
  window.__TAURI__.event?.listen('build-changed', () => update().catch(report)).catch(report);
  async function update() {
    try {
      const stages = (await invoke('overlay_build') ?? []).filter(stage => stage.skills.length);
      const signature = JSON.stringify(stages);
      if (signature === snapshot) return;
      snapshot = signature;
      const selection = $('stages');
      const previous = selection.value;
      selection.replaceChildren(...stages.map((stage, index) => new Option(stage.title || 'Aşama ' + (index + 1), index)));
      if (previous !== '' && Number(previous) < stages.length) selection.value = previous;
      const paint = () => $('gem-list').replaceChildren(...(stages[Number(selection.value)]?.skills ?? [])
        .map(skill => listItem([skill.name, ...skill.supports].join(' · '))));
      selection.onchange = paint;
      status.textContent = stages.length ? '' : 'Build Planner’da skill içeren bir build içe aktar.';
      paint();
    } finally {
      clearTimeout(timer);
      timer = setTimeout(() => update().catch(report), 30000);
    }
  }
  await update();
}
if (panel === 'campaign-overlay' || panel === 'campaign-text') campaign().catch(report);
// Campaign penceresi: zemin saydamlığı (100/75/50/25/0) ve haritayı aç/kapat. Harita gizlenince
// pencere başlığa küçülür; oyundaki hedef metni (ayrı pencere) açık kalır.
if (panel === 'campaign-overlay') {
  const tools = document.createElement('span');
  tools.id = 'cmp-tools';
  const key = 'opacity-campaign-overlay';
  const button = (text, title) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, title });
  const presets = [100, 75, 50, 25, 0].map(value => {
    const item = button(value + '%', 'Zemin saydamlığı');
    item.dataset.value = String(value);
    item.onclick = () => { localStorage.setItem(key, String(value)); window.exileTheme?.apply(); paintTools(); window.dispatchEvent(new Event('cmp-opacity')); };
    return item;
  });
  const fold = button('', 'Haritayı göster / gizle');
  fold.id = 'cmp-fold';
  const hidden = () => localStorage.getItem('campaign-map-hidden') === '1';
  fold.onclick = () => { localStorage.setItem('campaign-map-hidden', hidden() ? '' : '1'); paintTools(); };
  function paintTools() {
    const current = String(localStorage.getItem(key) ?? 50);
    for (const item of presets) item.setAttribute('aria-pressed', String(item.dataset.value === current));
    document.body.classList.toggle('map-hidden', hidden());
    fold.textContent = (hidden() ? '▸' : '▾') + ' Harita';
    fold.setAttribute('aria-pressed', String(!hidden()));
  }
  tools.append(...presets, fold);
  $('drag').insertBefore(tools, $('close'));
  paintTools();
  window.addEventListener('storage', event => {
    if (!event.key || event.key === key || event.key === 'campaign-map-hidden') paintTools();
  });
}
if (panel === 'gems-overlay') skills().catch(report);
if (panel === 'shortcuts-overlay') {
  $('title').textContent = 'Kısayollar';
  $('shortcuts').hidden = false;
}



// Fiyat penceresi sabit boyutludur (480×680); zoom ile birlikte ölçeklenir.
if (panel === 'price-overlay') {
  const size = () => { const zoom = window.overlayZoom?.() ?? 1; invoke('fit_overlay', { height: Math.round(680 * zoom), width: Math.round(480 * zoom) }).catch(() => {}); };
  size();
  window.addEventListener('storage', event => { if (event.key === 'overlay-scale' || event.key === 'overlay-auto-scale' || event.key === 'size-price-overlay') size(); });
}

// Pencere yüksekliğini içeriğe eşitle: haritanın altında boş, oyunu kapatan alan kalmasın.
if (['campaign-overlay', 'gems-overlay', 'shortcuts-overlay', 'overlay-menu', 'item-card'].includes(panel)) {
  let timer = 0, last = 0, lastWidth = 0;
  const fit = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
      // Genişlik de zoom ile ölçeklenir: küçük ekranda pencere boş alanla oyunu kapatmasın.
      const width = Math.round(430 * (Number(document.body.style.zoom) || 1));
      if (Math.abs(height - last) < 2 && width === lastWidth) return;
      last = height;
      lastWidth = width;
      invoke('fit_overlay', { height, width }).catch(report);
    }, 60);
  };
  const observer = new ResizeObserver(fit);
  observer.observe(document.body);
  observer.observe(document.documentElement);
  window.addEventListener('storage', fit);
}

// Başlıktaki A−/A+: bu overlay'in boyutu (%50–200, adım 10). Ayarlar sayfasıyla aynı anahtarı kullanır.
for (const [id, step] of [['size-down', -10], ['size-up', 10]]) {
  $(id)?.addEventListener('click', () => {
    const key = 'size-' + panel;
    const value = Math.min(200, Math.max(50, (Number(localStorage.getItem(key)) || 100) + step));
    localStorage.setItem(key, String(value));
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: String(value) }));
  });
}

if (panel === 'overlay-menu') {
  $('title').textContent = 'Oyun içi overlay’ler';
  const menu = $('game-overlay-menu');
  menu.hidden = false;
  const buttons = Array.from(menu.querySelectorAll('[data-game-panel]'));
  async function refreshMenu() {
    const enabled = await invoke('overlay_enabled');
    for (const button of buttons) button.setAttribute('aria-pressed', String(enabled.includes(button.dataset.gamePanel)));
  }
  refreshMenu().catch(report);
  for (const button of buttons) button.onclick = async () => {
    button.disabled = true;
    try {
      await invoke('toggle_overlay', { panel: button.dataset.gamePanel });
      await refreshMenu();
    } catch (error) { report(error); }
    finally { button.disabled = false; }
  };
  $('game-map').onclick = () => localStorage.setItem('campaign-map-hidden', localStorage.getItem('campaign-map-hidden') === '1' ? '' : '1');
  $('game-route').onclick = () => invoke('toggle_game_route').catch(report);
  $('game-runes').onclick = () => invoke('scan_runes').catch(report);
  for (const button of menu.querySelectorAll('[data-chat]')) button.onclick = async () => {
    button.disabled = true;
    try { await invoke('send_chat', { name: button.dataset.chat }); }
    catch (error) { report(error); }
    finally { setTimeout(() => { button.disabled = false; }, 1500); }
  };
}
