'use strict';
// Eşya kartı: fiyat penceresindeki göz düğmesiyle açılan, oyundaki görünüme benzeyen ayrı overlay.
window.renderItemCard = (it, target) => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; };
  const clean = t => String(t ?? '').replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');
  const cls = { Unique: 'u', Rare: 'r', Magic: 'm' }[it.rarity] || 'n';
  const sec = (...kids) => { const k = kids.flat().filter(Boolean); return k.length ? el('div', { className: 'ic-sec' }, ...k) : null; };
  const prop = p => { const v = (p.values || []).map(x => x[0]).join(', '); return el('div', { className: 'ic-dim' }, clean(p.name) + (v ? ': ' : ''), v ? el('b', { textContent: v }) : ''); };
  const mods = (list, kind) => (list || []).map(m => {
    const text = typeof m === 'string' ? m : m.description;
    const tier = typeof m === 'string' ? '' : (m.mods?.[0]?.tier || '');
    return el('div', { className: 'ic-mod ' + kind }, el('span', { className: 'ic-tier ' + tier.slice(0, 1).toLowerCase(), textContent: tier }), el('span', { textContent: clean(text) }));
  });
  const req = (it.requirements || []).map(r => clean(r.name) + ' ' + (r.values || []).map(x => x[0]).join(', '));
  target.replaceChildren(...[
    el('div', { className: 'ic-head ' + cls }, ...(it.name ? [it.name, el('br')] : []), it.typeLine || it.baseType || ''),
    sec((it.properties || []).map(prop)),
    sec(it.ilvl ? el('div', { className: 'ic-dim' }, 'Item Level: ', el('b', { textContent: it.ilvl })) : null, req.length ? el('div', { className: 'ic-dim', textContent: 'Requires: ' + req.join(', ') }) : null),
    sec(mods(it.enchantMods, 'alt')), sec(mods(it.implicitMods, 'alt')), sec(mods(it.runeMods, 'rune')),
    sec(mods(it.fracturedMods, ''), mods(it.desecratedMods, ''), mods(it.explicitMods, ''), mods(it.craftedMods, 'alt')),
    sec(it.corrupted ? el('div', { className: 'ic-mod corr' }, el('span'), el('span', { textContent: 'Corrupted' })) : null),
    sec(it.note ? el('div', { className: 'ic-note', textContent: it.note }) : null)].filter(Boolean));
};
if (panel === 'item-card') {
  document.body.classList.add('item-card');
  $('title').textContent = 'Eşya';
  const box = $('pc-card');
  document.body.append(box);
  const paint = () => {
    try { const it = JSON.parse(localStorage.getItem('pc.card') || 'null'); if (it) { window.renderItemCard(it, box); box.hidden = false; box.scrollTop = 0; } }
    catch (error) { report(error); }
  };
  paint();
  window.addEventListener('storage', event => { if (event.key === 'pc.card' && event.newValue) paint(); });
  $('close').addEventListener('click', () => localStorage.removeItem('pc.card'));
}
