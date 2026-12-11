'use strict';
// Campaign checklist (Act 1–4): act sekmeleri + ilerleme, bölge kartları, kalıcı ödüller,
// bulunduğun bölgeyi vurgulama, filtreler ve "buraya kadar işaretle".
(() => {
  const invoke = window.__TAURI__.core.invoke;
  const ACTS = { act1: ['Act 1', '1–14'], act2: ['Act 2', '14–29'], act3: ['Act 3', '30–42'], act4: ['Act 4', '42–52'] };
  const KEY = 'checklist.view';
  const view = { act: 'act1', hideDone: false, rewardsOnly: false, query: '', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  const save = () => localStorage.setItem(KEY, JSON.stringify(view));
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; };
  const box = document.querySelector('#checklist');
  const status = el('p', { className: 'cl-status', role: 'status' });
  let tasks = [], marks = {}, character = '', zone = null, rewards = [];

  const zoneOf = task => task.zone ?? task.label.split(' · ')[0];
  const kind = task => task.kind ?? task.id.split(':')[2];
  const label = task => (localStorage.getItem('language') === 'en' && task.en) || task.label;
  const text = task => { const l = label(task); return l.includes(' · ') ? l.slice(l.indexOf(' · ') + 3) : l; };
  const checkable = task => kind(task) !== 'note';
  const done = id => !!marks[id];

  function progress(act) {
    const list = tasks.filter(t => (!act || t.act === act) && checkable(t));
    const count = list.filter(t => done(t.id)).length;
    return { count, total: list.length, pct: list.length ? Math.round(count * 100 / list.length) : 0 };
  }

  async function mark(id, checked) {
    marks[id] = checked;
    try { await invoke('campaign_marks', { character, id, checked }); }
    catch (error) { marks[id] = !checked; status.textContent = String(error); }
  }

  function check(task, extra = '') {
    const input = el('input', { type: 'checkbox', checked: done(task.id) });
    input.addEventListener('change', async () => {
      input.disabled = true;
      await mark(task.id, input.checked);
      input.disabled = false;
      paint();
    });
    return input;
  }

  function totals(list) {
    const points = list.reduce((sum, r) => sum + (r.points || 0) + (r.type === 'ascend' ? 2 : 0), 0);
    const got = list.filter(r => done(r.id)).reduce((sum, r) => sum + (r.points || 0) + (r.type === 'ascend' ? 2 : 0), 0);
    return `${got}/${points} pasif + ascendancy puanı · ${list.filter(r => done(r.id)).length}/${list.length} ödül`;
  }

  function rewardCard(act) {
    const list = rewards.filter(r => r.act === act);
    return el('aside', { className: 'cl-rewards' },
      el('header', {}, el('h3', { textContent: 'Kalıcı ödüller' }), el('small', { textContent: totals(list) })),
      el('ul', {}, ...list.map(r => el('li', { className: done(r.id) ? 'done' : '' },
        el('label', {}, check(r), el('span', {},
          el('b', { className: 'cl-reward ' + r.type, textContent: r.reward }),
          el('small', { textContent: `${r.zone} · ${r.source}` })))))),
      el('p', { className: 'cl-hint', textContent: 'Kaynak: topluluk rehberleri (0.5.x). Oyunda doğrula.' }));
  }

  function zoneCards(act) {
    const groups = new Map();
    for (const task of tasks.filter(t => t.act === act && kind(t) !== 'reward')) {
      const name = zoneOf(task);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(task);
    }
    const query = view.query.trim().toLowerCase();
    const cards = [];
    for (const [name, list] of groups) {
      const zoneRewards = rewards.filter(r => r.act === act && r.zone === name);
      const steps = list.filter(checkable);
      const complete = steps.length > 0 && steps.every(t => done(t.id)) && zoneRewards.every(r => done(r.id));
      if (view.hideDone && complete) continue;
      if (view.rewardsOnly && !zoneRewards.length) continue;
      if (query && !(name + ' ' + list.map(label).join(' ')).toLowerCase().includes(query)) continue;
      const visited = list.find(t => kind(t) === 'visited');
      const here = zone && zone.toLowerCase() === name.toLowerCase();
      const card = el('article', { className: 'cl-zone' + (complete ? ' done' : '') + (here ? ' here' : '') },
        el('header', {},
          visited ? check(visited) : null,
          el('h4', { textContent: name }),
          here ? el('span', { className: 'cl-chip here', textContent: 'Buradasın' }) : null,
          ...zoneRewards.map(r => el('span', { className: 'cl-chip reward', textContent: r.reward, title: r.source }))),
        el('ul', {},
          ...list.filter(t => kind(t) !== 'visited').map(task => kind(task) === 'note'
            ? el('li', { className: 'cl-note' + (/[+%]\d|\d+%|Res\b|Spirit|Skill Point/i.test(text(task)) ? ' gold' : ''), textContent: text(task) })
            : el('li', { className: done(task.id) ? 'done' : '' }, el('label', {}, check(task),
              el('span', {}, kind(task) === 'side' ? el('em', { className: 'cl-tag', textContent: 'Opsiyonel' }) : null, text(task)))))));
      cards.push(card);
    }
    return cards.length ? cards : [el('p', { className: 'cl-hint', textContent: 'Filtreye uyan bölge yok.' })];
  }

  async function catchUp() {
    if (!zone) { status.textContent = 'Önce oyunda bir bölgeye gir (Client.txt).'; return; }
    const index = tasks.findIndex(t => zoneOf(t).toLowerCase() === zone.toLowerCase());
    if (index < 0) { status.textContent = zone + ' checklist’te yok.'; return; }
    const before = tasks.slice(0, index).filter(t => ['visited', 'main', 'area'].includes(kind(t)) && !done(t.id));
    if (!confirm(window.t(`${zone} bölgesinden önceki ${before.length} adım tamamlandı olarak işaretlensin mi?`))) return;
    status.textContent = 'İşaretleniyor…';
    for (const task of before) await mark(task.id, true);
    status.textContent = `${before.length} adım işaretlendi.`;
    paint();
  }

  function paint() {
    if (!tasks.length) return;
    const total = progress();
    const toolbar = el('div', { className: 'cl-toolbar' },
      el('input', { type: 'search', placeholder: 'Bölge, boss ya da görev ara…', value: view.query,
        oninput: e => { view.query = e.target.value; save(); paintBody(); } }),
      el('label', {}, el('input', { type: 'checkbox', checked: view.hideDone, onchange: e => { view.hideDone = e.target.checked; save(); paintBody(); } }), 'Bitenleri gizle'),
      el('label', {}, el('input', { type: 'checkbox', checked: view.rewardsOnly, onchange: e => { view.rewardsOnly = e.target.checked; save(); paintBody(); } }), 'Sadece ödüllü bölgeler'),
      el('button', { type: 'button', textContent: 'Bulunduğum bölgeye kadar işaretle', onclick: catchUp }));
    const tabs = el('div', { className: 'cl-tabs', role: 'tablist' }, ...Object.entries(ACTS).map(([act, [name, levels]]) => {
      const p = progress(act);
      return el('button', { type: 'button', role: 'tab', className: 'cl-tab', ariaSelected: String(view.act === act),
        onclick: () => { view.act = act; save(); paint(); } },
        el('span', { className: 'cl-tab-name', textContent: name }),
        el('small', { textContent: `Lvl ${levels} · ${p.count}/${p.total}` }),
        el('i', { className: 'cl-bar' }, el('i', { style: `width:${p.pct}%` })));
    }));
    box.replaceChildren(
      el('div', { className: 'cl-summary' },
        el('div', {}, el('strong', { textContent: `%${total.pct}` }), el('span', { textContent: ` tamamlandı · ${total.count}/${total.total} adım · ${character}` })),
        el('i', { className: 'cl-bar big' }, el('i', { style: `width:${total.pct}%` }))),
      toolbar, tabs, status, el('div', { className: 'cl-body' }));
    paintBody();
  }

  function paintBody() {
    const body = box.querySelector('.cl-body');
    if (!body) return;
    body.replaceChildren(el('div', { className: 'cl-zones' }, ...zoneCards(view.act)), rewardCard(view.act));
    box.querySelector('.cl-zone.here')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    character = document.querySelector('#character').value.trim();
    if (!character) { box.replaceChildren(el('p', { className: 'cl-hint', textContent: 'Karakter adını yaz ya da oyunda bir bölgeye gir.' })); return; }
    try {
      [tasks, marks] = await Promise.all([invoke('campaign_tasks'), invoke('campaign_marks', { character })]);
      rewards = tasks.filter(t => t.kind === 'reward');
      if (!ACTS[view.act]) view.act = 'act1';
      paint();
    } catch (error) { box.textContent = String(error); }
  }

  // Client.txt'de konuşan boss/NPC'lere göre bölgedeki biten adımları otomatik işaretle (geri almaz).
  let heard = '';
  async function autoMark(current) {
    if (!current || !character) return;
    const activity = await invoke('zone_activity');
    const key = current + '|' + activity.speakers.join('|');
    if (activity.zone !== current || key === heard) return;
    heard = key;
    const list = tasks.filter(t => zoneOf(t).toLowerCase() === current.toLowerCase() && ['main', 'side'].includes(kind(t)));
    const steps = list.map(t => ({ en: (t.en || t.label).slice((t.en || t.label).indexOf(' · ') + 3), optional: kind(t) === 'side' }));
    const { done: finished } = window.campaignProgress(steps, activity.speakers);
    const fresh = list.filter((t, i) => finished.has(i) && !done(t.id));
    for (const task of fresh) await mark(task.id, true);
    if (fresh.length) paintBody();
  }

  document.querySelector('#load-checklist').addEventListener('click', load);
  // Bulunduğun bölgeyi Client.txt'den izle; değişince o bölgenin act'ine geç ve vurgula.
  setInterval(async () => {
    if (!tasks.length || document.querySelector('[data-panel=campaign]')?.hidden) return;
    try {
      const current = await invoke('current_zone');
      await autoMark(current);
      if (current === zone) return;
      zone = current;
      const task = zone && tasks.find(t => zoneOf(t).toLowerCase() === zone.toLowerCase());
      if (task && task.act !== view.act) { view.act = task.act; save(); paint(); } else paintBody();
    } catch { /* Client.txt yok */ }
  }, 3000);
})();
