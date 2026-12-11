'use strict';
(() => {
  const root = document.querySelector('#instill-root');
  if (!root) return;
  const call = (name, args) => window.__TAURI__.core.invoke(name, args);
  const number = new Intl.NumberFormat('tr', { maximumFractionDigits: 1 });
  const state = { data: null, eco: null, tab: 'find', query: '', unit: 'ex', pick: [null, null, null], shown: 40 };

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return node;
  };
  const icon = emotion => el('img', { src: 'instill/' + emotion.icon.split('/').pop(), alt: '', width: 28, height: 28 });
  const chip = (emotion, extra = {}) => el('span', { className: 'in-emo', title: emotion.name, ...extra }, icon(emotion), el('b', {}, emotion.short));

  function price(emotion) {
    const item = state.eco?.items.find(row => row.name === emotion.name && !row.base);
    return item ? item.price : null;
  }
  function cost(emotions) {
    let total = 0;
    for (const index of emotions) {
      const value = price(state.data.emotions[index]);
      if (value === null) return null;
      total += value;
    }
    return total;
  }
  function money(value) {
    if (value === null) return el('span', { className: 'dim', textContent: 'fiyat yok' });
    const divine = state.eco?.rates?.divine;
    if (state.unit === 'div' && divine > 0) return el('span', { textContent: number.format(value / divine) + ' Divine' });
    return el('span', { textContent: number.format(value) + ' Exalted' });
  }

  function notableCard(notable) {
    const recipe = state.byNotable.get(notable.id);
    return el('article', { className: 'in-card' },
      el('h3', {}, notable.n, el('small', { textContent: notable.tree ? ' · Pasif ağaçta' : ' · Yalnız instill' })),
      el('ul', {}, (notable.s ?? []).map(line => el('li', { textContent: line }))),
      recipe
        ? el('div', { className: 'in-rec' },
            ...recipe.flatMap((index, position) => (position ? [el('i', { textContent: ' → ' }), chip(state.data.emotions[index])] : [chip(state.data.emotions[index])])),
            el('p', {}, 'Maliyet: ', money(cost(recipe))))
        : el('p', { className: 'dim', textContent: 'Tarifi yok.' }));
  }

  function paint() {
    const { data } = state;
    const unit = el('div', {}, ...[['ex', 'Exalted'], ['div', 'Divine']].map(([value, label]) =>
      el('button', { type: 'button', textContent: label, ariaPressed: String(state.unit === value), onclick: () => { state.unit = value; paint(); } })));
    const tabs = el('div', {}, ...[['find', 'Notable ara'], ['mix', 'Duygulardan bul']].map(([value, label]) =>
      el('button', { type: 'button', textContent: label, ariaPressed: String(state.tab === value), onclick: () => { state.tab = value; paint(); } })));
    const body = el('div', { className: 'in-body' });
    if (state.tab === 'find') {
      const list = el('div', { className: 'in-grid' });
      const count = el('span');
      const fill = () => {
        const query = state.query.trim().toLocaleLowerCase('tr');
        const hits = query ? data.notables.filter(n => n.n.toLowerCase().includes(query) || (n.s ?? []).some(line => line.toLowerCase().includes(query))) : data.notables;
        count.textContent = hits.length + ' notable';
        list.replaceChildren(...hits.slice(0, state.shown).map(notableCard));
        if (hits.length > state.shown) list.append(el('button', { type: 'button', textContent: 'Daha fazla göster', onclick: () => { state.shown += 40; fill(); } }));
      };
      const input = el('input', { type: 'search', value: state.query, placeholder: 'Notable ya da özellik ara (İngilizce)…', ariaLabel: 'Notable ara' });
      input.addEventListener('input', () => { state.query = input.value; state.shown = 40; fill(); });
      body.append(el('div', {}, input, count), list);
      fill();
    } else {
      const slots = el('div', { className: 'in-slots' }, ...state.pick.map((index, slot) =>
        el('button', { type: 'button', onclick: () => { state.pick[slot] = null; paint(); } },
          `${slot + 1}. `, index === null ? el('span', { className: 'dim', textContent: 'boş' }) : chip(data.emotions[index]))));
      const palette = el('div', { className: 'in-pal' }, ...data.emotions.map(emotion =>
        el('button', { type: 'button', title: emotion.name, onclick: () => {
          const slot = state.pick.indexOf(null);
          if (slot > -1) { state.pick[slot] = emotion.i; paint(); }
        } }, icon(emotion), el('b', { textContent: emotion.short }), el('span', { className: 'dim', textContent: price(emotion) === null ? '—' : number.format(price(emotion)) + ' ex' }))));
      const full = state.pick.every(index => index !== null);
      const id = full ? state.byKey.get(state.pick.join(',')) : null;
      body.append(slots, el('button', { type: 'button', textContent: 'Temizle', onclick: () => { state.pick = [null, null, null]; paint(); } }), palette,
        !full ? el('p', { className: 'dim', textContent: 'Üç duyguyu sırayla seç. Sıra önemli: aynı üç duygu farklı sırayla farklı notable verir.' })
          : id ? notableCard(state.notableById.get(id)) : el('p', { className: 'dim', textContent: 'Bu sırayla bir notable yok.' }));
    }
    root.replaceChildren(el('header', {}, el('h2', { textContent: 'Instilling Hesaplayıcı' }), unit), tabs, body,
      el('p', { className: 'dim', textContent: data.recipes.length + ' tarif oyunun kendi dosyalarından. Fiyatlar Ekonomi sayfasındaki borsa verisinden.' }));
  }

  async function open() {
    if (state.data) return;
    root.textContent = 'Yükleniyor…';
    try {
      const data = await call('instill_data');
      data.notables.sort((a, b) => a.n.localeCompare(b.n));
      const recipes = data.recipes.map(row => (Array.isArray(row) ? row : row.value));
      state.data = data;
      state.notableById = new Map(data.notables.map(n => [n.id, n]));
      state.byNotable = new Map(recipes.map(([emotions, id]) => [id, emotions]));
      state.byKey = new Map(recipes.map(([emotions, id]) => [emotions.join(','), id]));
      state.eco = (await call('load_economy', { league: null, force: false }).catch(() => null))?.snapshot ?? null;
      paint();
    } catch (error) {
      root.textContent = 'Instilling verisi yüklenemedi: ' + error;
    }
  }
  document.querySelector('[data-page="instill"]')?.addEventListener('click', open);
})();
