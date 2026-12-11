'use strict';
(() => {
  const call = (name, args) => window.__TAURI__.core.invoke(name, args);
  const rows = document.querySelector('#quote-rows');
  const button = document.querySelector('#quote-live');
  const result = document.querySelector('#quote-live-result');
  const open = document.querySelector('#quote-live-open');
  if (!rows || !button) return;
  const number = new Intl.NumberFormat('tr', { maximumFractionDigits: 2 });
  let current = null;
  let searchUrl = '';

  const money = (value, rates) => {
    if (!(value > 0)) return '—';
    return rates?.divine > 0 && value >= rates.divine
      ? number.format(value / rates.divine) + ' Divine'
      : number.format(value) + ' Exalted';
  };

  function show(quote, snapshot) {
    current = { quote, rates: snapshot?.rates ?? {} };
    searchUrl = '';
    open.hidden = true;
    result.textContent = '';
    rows.replaceChildren(...quote.filters.map(text => {
      const values = text.replace(/\((rune|implicit|enchant|fractured|crafted|desecrated)\)\s*$/i, '').match(/\d+(?:\.\d+)?/g) ?? [];
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', ariaLabel: text + ' filtresini kullan' });
      const min = Object.assign(document.createElement('input'), { type: 'number', step: 'any', placeholder: 'min', ariaLabel: text + ' en düşük değer', value: values.length === 1 ? values[0] : '' });
      const max = Object.assign(document.createElement('input'), { type: 'number', step: 'any', placeholder: 'max', ariaLabel: text + ' en yüksek değer' });
      for (const input of [min, max]) input.style.width = '5.5em';
      const row = document.createElement('label');
      row.className = 'trade-row';
      row.dataset.text = text;
      row.append(box, ' ', text, ' ', min, ' – ', max);
      return row;
    }));
  }

  button.addEventListener('click', async () => {
    if (!current) return;
    const filters = Array.from(rows.children, row => {
      const [box, min, max] = row.querySelectorAll('input');
      return {
        text: row.dataset.text,
        enabled: box.checked,
        min: min.value === '' ? null : Number(min.value),
        max: max.value === '' ? null : Number(max.value),
      };
    });
    button.disabled = true;
    open.hidden = true;
    result.textContent = 'Resmî Trade sorgulanıyor…';
    try {
      const found = await call('trade_listings', { league: current.quote.league, base: current.quote.base, filters, rates: current.rates });
      searchUrl = found.url;
      const parts = [found.total + ' ilan', 'örnek ' + found.sampled];
      if (found.sampled) parts.push('en düşük ' + money(found.lowest, current.rates), 'medyan ' + money(found.median, current.rates));
      if (found.unmatched.length) parts.push(found.unmatched.length + ' özellik Trade listesinde bulunamadı');
      result.textContent = parts.join(' · ');
      open.hidden = false;
    } catch (error) {
      result.textContent = String(error);
    } finally {
      button.disabled = false;
    }
  });
  open.addEventListener('click', () => call('open_trade_search', { url: searchUrl }).catch(error => { result.textContent = String(error); }));
  window.exileTrade = { show };
})();
