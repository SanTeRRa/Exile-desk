// Craft Simülatörü sekmesi (Eşya Üretme Simülasyonu içinde; şimdilik site sahibi ve içerik üreticileri: js/craft.js simOk; 28 Kas 2026).
// Üç sütun: solda eşya / favoriler / elle mod ekleme / harcama / geçmiş; ortada currency deposu (al → eşyaya tıkla);
// sağda mod havuzu (seçili currency'ye göre olasılıklar), hedefler, Chaos analizi ve strateji simülatörü (Monte Carlo).
// Oyun kuralları ve olasılık motoru js/craft.js'tedir (E nesnesiyle gelir); burada yalnız arayüz ve ekrana dokunmayan deneme hesapları var.
import { t } from './i18n.js';

const LS = 'wp.craftsim.v1';
const DEF_FAV = ['o:trans:0', 'o:aug:0', 'o:regal:0', 'o:alch:0', 'o:exalt:0', 'o:chaos:0', 'o:annul:0', 'o:divine:0', 'o:exalt:1', 'o:exalt:2', 'o:chaos:2', 'o:fract:0'];
const PRESETS = [
  [t('Alchemy + Chaos'), 'alch, chaos'],
  [t('Trans–Aug–Regal–Exalt'), 'trans, aug, regal, exalt, exalt, exalt'],
  [t('Transmutation tekrarı'), 'new + trans + aug'],
  [t('Alchemy tekrarı (her seferinde yeni eşya)'), 'new + alch'],
];
// tarif sözcükleri -> orb anahtarı
const WORDS = {
  trans: 'trans', transmute: 'trans', transmutation: 'trans', aug: 'aug', augment: 'aug', augmentation: 'aug', regal: 'regal',
  alch: 'alch', alchemy: 'alch', exalt: 'exalt', exalted: 'exalt', ex: 'exalt', chaos: 'chaos', annul: 'annul', annulment: 'annul',
  divine: 'divine', fract: 'fract', fracture: 'fract', fracturing: 'fract', new: 'new', yeni: 'new', base: 'new',
};

export function craftSim(E) {
  const { x, esc, CUR, ORB_DEF, OMENS, OMEN_FOR, OMEN_ICON, ABYSS_OMENS, OMEN_INFO, ORB_INFO, BONE_INFO, fmtRange, fillVals, RANGE_RE, LORD_CLS } = E;
  const M = i => E.M(i);
  const nf = n => Number(n).toLocaleString('tr-TR');
  const pct = (p, d = 2) => E.pool().incomplete ? '—' : `${(p * 100).toFixed(d)}%`;
  const box = E.box;

  // ---- ayarlar (bu tarayıcıda)
  let ST = {};
  try { ST = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { ST = {}; }
  ST = { fav: Array.isArray(ST.fav) ? ST.fav.filter(k => typeof k === 'string').slice(0, 40) : [...DEF_FAV], tab: ST.tab || 'cur', side: ST.side || 'ps', blk: !!ST.blk, grp: ST.grp !== false,
    apool: 'craft', aside: 'ps', roll: ST.roll || 'random', afr: false, aq: '', pq: '', need: ST.need === 'any' ? 'any' : 'all', runs: +ST.runs || 1000, cap: +ST.cap || 400,
    trials: +ST.trials || 1000, rep: ST.rep !== false, max: +ST.max || 300, recipe: typeof ST.recipe === 'string' ? ST.recipe : 'alch, chaos' };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify({ fav: ST.fav, tab: ST.tab, side: ST.side, blk: ST.blk, grp: ST.grp, roll: ST.roll, need: ST.need, runs: ST.runs, cap: ST.cap, trials: ST.trials, rep: ST.rep, max: ST.max, recipe: ST.recipe })); } catch { /* kapalı */ } };

  let held = null, hover = null, hoverT = 0;

  // ---- depo öğeleri: 'o:<orb>:<kademe>', 'e:<Essence>', 'b:<kemik>', 'm:<Omen>'
  function ent(key) {
    const k = key[0], a = k === 'o' ? key.split(':')[1] : key.slice(2), b = k === 'o' ? key.split(':')[2] : '';
    if (k === 'o') { const d = ORB_DEF.find(o => o[0] === a); if (!d || !d[1][+b]) return null; return { key, k, id: a, tier: +b, name: d[1][+b] }; }
    if (k === 'e') return E.pool().ess[a] ? { key, k, id: a, name: a } : null;
    if (k === 'b') return E.boneNames().includes(a) ? { key, k, id: a, name: a } : null;
    if (k === 'm') return OMENS.some(o => o[0] === a) ? { key, k, id: a, name: a } : null;
    return null;
  }
  const engineW = en => (en.k === 'o' ? { k: 'orb', id: en.id, tier: en.tier } : en.k === 'e' ? { k: 'ess', id: en.id } : en.k === 'b' ? { k: 'bone', id: en.id } : null);
  const whyOf = en => (en.k === 'o' ? E.orbCheck(en.id, en.tier) : en.k === 'e' ? E.essCheck(en.id) : en.k === 'b' ? E.boneCheck(en.id) : '');
  function use(en) {
    if (!en || en.k === 'm') return;
    hideTip();
    if (en.k === 'o') E.apply(en.id, en.tier); else if (en.k === 'e') E.applyEss(en.id); else E.applyBone(en.id);
  }
  const ico = n => (CUR[n] ? `<img src="${esc(CUR[n])}" alt="" loading="lazy">` : `<i class="csm-noi">${esc((n || '?').slice(0, 2))}</i>`);
  function cell(key, extra = '') {
    const en = ent(key); if (!en) return '';
    const why = en.k === 'm' ? '' : whyOf(en), on = en.k === 'm' && E.omens.has(en.id), n = E.spend[en.name] || 0;
    const star = ST.fav.includes(key);
    return `<button type="button" class="csm-cell ${why ? 'no' : ''} ${on ? 'on' : ''} ${held?.key === key ? 'held' : ''} ${en.k === 'm' ? 'om' : ''}" data-sk="${esc(key)}" ${extra}>
      ${ico(en.name)}${en.k === 'o' && en.tier ? `<u class="csm-tg ${en.tier === 2 ? 'p' : 'g'}">${en.tier === 2 ? 'P' : 'G'}</u>` : ''}${star ? '<s class="csm-star">★</s>' : ''}${n ? `<b class="csm-n">${n}</b>` : ''}</button>`;
  }

  // ================================================================ iskelet (bir kez)
  const GRPN = Object.fromEntries(E.GROUPS);
  box.innerHTML = `<div class="csm">
    <div class="csm-top">
      <div class="csm-title"><h2>${t('Craft Simülatörü')}</h2></div>
      <div class="csm-ddw"><span>${t('Eşya türü')}</span><div class="csm-dd" data-sdd="cls"></div></div>
      <div class="csm-ddw"><span>${t('Temel eşya')}</span><div class="csm-dd" data-sdd="base"></div></div>
      <label class="sm">${t('Eşya seviyesi')}<input class="input" type="number" min="1" max="86" data-silvl></label>
      <button type="button" class="btn sm" data-snew>${t('Yeni eşya')}</button>
    </div>
    <div class="csm-grid">
      <div class="csm-col">
        <section class="csm-box"><header><h3>${t('Eşya')}</h3><span class="csm-hb"><button type="button" data-sundo>${t('Geri al')}</button><button type="button" data-scopy>${t('Kopyala')}</button></span></header>
          <div data-sitem></div><div class="csm-actom" data-somens></div></section>
        <section class="csm-box"><header><h3>★ ${t('Favoriler')}</h3><small>${t('Depoda Ctrl+tık: ekle · burada Ctrl+tık: çıkar')}</small><span class="csm-hb"><button type="button" data-sfavclr>${t('Varsayılan')}</button></span></header>
          <div class="csm-cells" data-sfav></div></section>
        <section class="csm-box"><header><h3>${t('Mod ekle')}</h3><small>${t('seçtiğin modu eşyaya doğrudan koy')}</small></header>
          <div class="csm-row"><select class="input" data-sapool></select>
            <select class="input" data-saside><option value="ps">${t('Ön ek + Son ek')}</option><option value="p">${t('Ön ek')}</option><option value="s">${t('Son ek')}</option></select>
            <label class="csm-inl">${t('Değer')}<select class="input" data-saroll><option value="random">${t('rastgele')}</option><option value="max">${t('en yüksek')}</option><option value="min">${t('en düşük')}</option></select></label></div>
          <label class="csm-chk"><input type="checkbox" data-safr> ${t('kırık (fractured) olarak')}</label>
          <input class="input csm-q" data-saq placeholder="${t('Mod ara: cast, life, resist…')}" autocomplete="off" lang="en">
          <p class="csm-hint">${t('Gerekirse eşya Normal → Magic → Rare olur. Aynı türden mod eşyadaysa eklenemez.')}</p>
          <div class="csm-alist" data-salist></div></section>
        <section class="csm-box"><header><h3>${t('Harcanan')}</h3><span class="csm-hb"><button type="button" data-sspreset>${t('Sıfırla')}</button></span></header><div data-sspent></div></section>
        <section class="csm-box"><header><h3>${t('Geçmiş')}</h3></header><ol class="csm-hist" data-shist></ol></section>
      </div>
      <div class="csm-col">
        <section class="csm-box csm-stash"><header><h3>${t('Depo')}</h3><small>${t('Tık: eline al · eşyaya tık: kullan · Shift basılıyken: elde kalır · çift tık: hemen bas · sağ tık ya da Esc: bırak')}</small></header>
          <div class="csm-tabs" data-stabs></div><div class="csm-sbody" data-sstash></div></section>
      </div>
      <div class="csm-col">
        <section class="csm-box"><header><h3>${t('Mod havuzu')}</h3><small data-spfor></small></header>
          <div class="csm-row"><input class="input csm-q" data-spq placeholder="${t('Modlarda ara…')}" autocomplete="off" lang="en">
            <select class="input" data-spside><option value="ps">${t('Ön ek + Son ek')}</option><option value="p">${t('Ön ek')}</option><option value="s">${t('Son ek')}</option></select>
            <label class="csm-chk"><input type="checkbox" data-spblk> ${t('gelemeyenleri göster')}</label>
            <label class="csm-chk"><input type="checkbox" data-spgrp> ${t('kademeleri grupla')}</label></div>
          <p class="csm-stat" data-spstat></p>
          <div class="csm-pool" data-spool></div></section>
        <section class="csm-box"><header><h3>${t('Hedefler')}</h3><small>${t('havuzdaki ◎ sütunuyla seç')}</small></header><div data-stargets></div></section>
        <section class="csm-box"><header><h3>${t('Chaos analizi')}</h3><small>${t('şu anki eşyadan · kırık modlar kalır')}</small></header>
          <div class="csm-row"><button type="button" class="btn sm" data-schaos>${t('Chaos / Greater / Perfect hesapla')}</button>
            <label class="csm-inl">${t('deneme')}<input class="input" type="number" min="100" max="20000" step="100" data-sruns></label>
            <label class="csm-inl">${t('en fazla basış')}<input class="input" type="number" min="10" max="5000" step="10" data-scap></label></div>
          <div data-schaosout></div></section>
        <section class="csm-box"><header><h3>${t('Strateji simülatörü')}</h3><small>${t('yeni temel eşyadan başlayarak, Monte Carlo')}</small></header>
          <div class="csm-row"><label class="csm-inl">${t('Deneme')}<input class="input" type="number" min="100" max="20000" step="100" data-strials></label>
            <label class="csm-chk"><input type="checkbox" data-srep> ${t('hedef tutana kadar son adımı tekrarla')}</label>
            <label class="csm-inl">${t('en fazla')}<input class="input" type="number" min="1" max="5000" data-smax></label></div>
          <textarea class="input csm-recipe" rows="2" data-srecipe lang="en" spellcheck="false"></textarea>
          <div class="csm-presets"><span>${t('Hazır tarifler')}:</span>${PRESETS.map(([n, r]) => `<button type="button" data-spre="${esc(r)}">${esc(n)}</button>`).join('')}</div>
          <div class="csm-row"><button type="button" class="btn sm" data-srun>${t('Simülasyonu çalıştır')}</button></div>
          <details class="csm-syn"><summary>${t('Tarif nasıl yazılır?')}</summary>
            <p>${t('Adımları virgülle ayır: <code>alch, chaos</code>. Bir adımda birden fazla işlem için + kullan: <code>new + alch</code> (yeni temel eşya al, Alchemy bas).')}</p>
            <p>${t('Sözcükler: <code>trans, aug, regal, alch, exalt, chaos, annul, divine, fract, new</code>. Greater / Perfect için başına <code>greater</code> ya da <code>perfect</code> yaz: <code>perfect exalt</code>. Tekrar için <code>exalt x3</code>.')}</p>
            <p>${t('Hedef tutunca deneme biter. "Son adımı tekrarla" açıksa tarif bitince son adım hedef tutana ya da en fazla adım sayısına kadar tekrar edilir.')}</p></details>
          <div data-sstratout></div></section>
      </div>
    </div>
    <div class="csm-heldc" data-sheld hidden></div><div class="csm-tip" data-stip hidden></div>
  </div>`;
  const $ = s => box.querySelector(s);
  $('[data-saroll]').value = ST.roll; $('[data-spside]').value = ST.side; $('[data-spblk]').checked = ST.blk; $('[data-spgrp]').checked = ST.grp;
  $('[data-sruns]').value = ST.runs; $('[data-scap]').value = ST.cap; $('[data-strials]').value = ST.trials; $('[data-srep]').checked = ST.rep; $('[data-smax]').value = ST.max; $('[data-srecipe]').value = ST.recipe;

  // ================================================================ üst çubuk
  function paintTop() {
    const it = E.item;
    // eşya türü ve temel eşya: simgeli açılır liste (tarayıcının kendi listesi resim gösteremez)
    const c = E.cls(), lvl = b => (b.il ? t('bölge {n}', { n: b.il }) : t('sv. {n}', { n: b.lvl }));
    const head = (img, txt, sub = '') => `<button type="button" class="csm-ddb" data-sddopen aria-haspopup="listbox" aria-expanded="false">${img ? `<img src="${esc(img)}" alt="">` : '<i></i>'}<span>${txt}${sub ? `<small>${sub}</small>` : ''}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>`;
    const opt = (v, img, txt, sub, on) => `<button type="button" role="option" class="csm-ddo ${on ? 'on' : ''}" data-sddv="${esc(v)}" aria-selected="${on}">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : '<i></i>'}<span>${txt}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
    $('[data-sdd="cls"]').innerHTML = head(c.icon, esc(t(c.tr || ''))) + `<div class="csm-ddl" role="listbox" hidden>${E.GROUPS.map(([g]) => {
      const list = E.idx.classes.filter(k => k.grp === g); if (!list.length) return '';
      return `<div class="csm-ddg">${esc(GRPN[g])}</div>${list.map(k => opt('cls|' + k.id, k.icon, esc(t(k.tr)), '', k.id === E.S.cls)).join('')}`; }).join('')}</div>`;
    $('[data-sdd="base"]').innerHTML = head(it.base.i, `<span lang="en">${esc(it.base.n)}</span>`, lvl(it.base)) + `<div class="csm-ddl" role="listbox" hidden>
      ${E.D.bases.length > 12 ? `<input class="input csm-ddq" data-sddq placeholder="${esc(t('Temel eşya ara…'))}" autocomplete="off" lang="en">` : ''}
      ${E.D.bases.map(b => opt('base|' + b.n, b.i, `<span lang="en">${esc(b.n)}</span>`, lvl(b), b.n === it.base.n)).join('')}</div>`;
    const il = $('[data-silvl]'); if (document.activeElement !== il) il.value = it.ilvl; il.disabled = E.isMap();
  }

  // ================================================================ eşya kartı
  const TIER_CLS = k => (k === 1 ? 't1' : k === 2 ? 't2' : k <= 4 ? 't3' : 't4');
  function rollPct(d, v) {
    let s = 0, n = 0, k = 0;
    for (const m of d.t.matchAll(RANGE_RE)) { const a = +m[1], b = +m[2], val = v?.[k++]; if (val == null) continue; s += b === a ? 1 : (val - a) / (b - a); n++; }
    return n ? Math.max(0, Math.min(100, Math.round((s / n) * 100))) : null;
  }
  const modHtml = (d, v) => esc(fillVals(d.t, v)).replace(/\u0001/g, '<em>').replace(/\u0002/g, '</em>').replace(/\n/g, '<br>');
  function paintItem() {
    const it = E.item, b = it.base, tierOf = E.tierOf(), mx = E.maxSide(it.rarity, it);
    const sideL = g => (g === 'p' ? 'Prefix' : 'Suffix');
    const row = m => {
      const d = M(m.i), tr = tierOf.get(m.i), rp = rollPct(d, m.v), src = [];
      if (m.fr) src.push(t('kırık'));
      if (d.e) src.push('Essence');
      if (d.ab) src.push(d.ab); else if (m.d) src.push(t('Abyss'));
      if (E.fresh?.has?.(m.i)) src.push(t('yeni'));
      return `<li class="csm-im ${m.fr ? 'fr' : ''} ${d.ab ? 'lord ' + LORD_CLS[d.ab] : ''}"><span class="csm-badge ${d.g} ${tr ? TIER_CLS(tr) : ''}">${sideL(d.g)}${tr && !d.e ? tr : ''}</span>
        <span class="csm-imt" lang="en">${modHtml(d, m.v)}${src.length ? `<small>${esc(src.join(' · '))}${d.n ? ` · ${esc(d.n)}` : ''}</small>` : d.n ? `<small lang="en">${esc(d.n)}</small>` : ''}</span>
        <span class="csm-rp">${rp != null ? rp + '%' : ''}</span></li>`;
    };
    const pre = it.mods.filter(m => M(m.i).g === 'p'), suf = it.mods.filter(m => M(m.i).g === 's');
    const veil = (it.veil || []).map((v, k) => `<li class="csm-im veil"><span class="csm-badge ${v.g}">${sideL(v.g)}</span><span class="csm-imt">${t('Gizli Abyss modu')}${v.lord ? ` · <b lang="en">${esc(v.lord)}</b>` : ''}</span><button type="button" class="csm-rv" data-srev="${k}">${t('Aç')}</button></li>`).join('');
    const nPre = pre.length + (it.veil || []).filter(v => v.g === 'p').length, nSuf = suf.length + (it.veil || []).filter(v => v.g === 's').length;
    const title = it.rarity === 'rare' ? `<b lang="en">${esc(it.name)}</b><span lang="en">${esc(b.n)}</span>` : `<b lang="en">${esc(E.itemName(it))}</b>`;
    $('[data-sitem]').innerHTML = `<div class="csm-card r-${it.rarity} ${held ? 'target' : ''}" data-sitem-card title="${held ? esc(t('{n} kullanmak için tıkla', { n: held.name })) : ''}">
      <div class="csm-ch">${title}</div>
      <div class="csm-cp">${E.isMap() ? t('Bölge seviyesi') : t('Eşya seviyesi')}: <b>${it.ilvl}</b>${it.q ? ` · ${t('Kalite')}: <b>+${it.q}%</b>` : ''}${it.sock ? ` · ${t('Ek yuva')}: <b>+${it.sock}</b>` : ''}</div>
      ${it.enc ? `<div class="csm-enc" lang="en">${modHtml(M(it.enc.i), it.enc.v)}</div>` : ''}
      ${b.imp.length ? `<div class="csm-imp" lang="en">${b.imp.map((s2, k) => (it.impv?.[k]?.length ? modHtml({ t: s2 }, it.impv[k]) : esc(s2).replace(/\n/g, '<br>'))).join('<br>')}</div>` : ''}
      ${it.mods.length || veil ? `<ul class="csm-ims">${pre.map(row).join('')}${suf.map(row).join('')}${veil}</ul>` : `<p class="csm-none">${it.uniq ? esc(t('Unique eşya: {u}', { u: it.uniq.n })) : t('Mod yok')}</p>`}
      ${it.cor ? `<p class="csm-cor">${t('Bozulmuş')} (Corrupted)</p>` : ''}${it.sanct ? `<p class="csm-cor sanct">${t('Kutsanmış')} (Sanctified)</p>` : ''}${it.gone ? `<p class="csm-cor">${t('Eşya yok oldu')}</p>` : ''}
      ${it.rarity === 'normal' && !it.mods.length ? '' : `<div class="csm-slots">${t('Ön ek')} ${nPre}/${mx} · ${t('Son ek')} ${nSuf}/${mx}</div>`}
    </div>`;
    $('[data-sundo]').disabled = !E.hist.length;
    const om = [...E.omens];
    $('[data-somens]').innerHTML = `<span>${t('Etkin Omen\'ler')}</span>${om.length ? om.map(n => `<button type="button" class="csm-omc" data-somoff="${esc(n)}" title="${esc(t('Kaldır'))}">${ico(n)}<b lang="en">${esc(n.replace(/^Omen of /, ''))}</b>×</button>`).join('') : `<em>${t('yok')}</em>`}`;
  }

  // ================================================================ favoriler, harcama, geçmiş
  function paintFav() {
    $('[data-sfav]').innerHTML = ST.fav.map(k => cell(k, 'data-sfavc')).join('') || `<p class="csm-empty">${t('Depoda bir currency\'ye Ctrl+tık ile ekle.')}</p>`;
  }
  function paintSpent() {
    const rows = Object.entries(E.spend).sort((a, b) => b[1] - a[1]);
    let tot = 0; for (const [n, c] of rows) tot += (E.price[n] || 0) * c;
    $('[data-sspent]').innerHTML = rows.length ? `<div class="csm-sp">${rows.map(([n, c]) => `<span>${ico(n)}<span lang="en">${esc(n)}</span>: <b>${c}</b></span>`).join('')}</div>
      <p class="csm-tot">${t('Toplam')}: <b>${tot ? E.fmtEx(tot) : '—'}</b> <small>${t('güncel borsa fiyatlarıyla')}</small></p>` : `<p class="csm-empty">${t('Henüz bir şey basmadın.')}</p>`;
  }
  function paintHist() {
    const l = E.log;
    $('[data-shist]').innerHTML = l.length ? l.map((e, k) => `<li value="${l.length - k}"><b lang="en">${esc(e.name)}</b>${e.msg ? ` <small>${esc(e.msg)}</small>` : ''}${(e.om || []).map(n => ` <small class="om" lang="en">${esc(n.replace(/^Omen of /, ''))}</small>`).join('')}${e.removed.map(n => ` <small class="rm" lang="en">− ${esc(n)}</small>`).join('')}${e.added.map(n => ` <small class="ad" lang="en">+ ${esc(n)}</small>`).join('')}</li>`).join('')
      : `<li class="csm-empty">${esc(t('Yeni {b} (sv. {n})', { b: E.item.base.n, n: E.item.ilvl }))}</li>`;
  }

  // ================================================================ elle mod ekleme
  function addPools() {
    const p = E.pool(), out = [['craft', t('Craft havuzu'), [...p.p, ...p.s]]];
    if (p.ab) out.push(['ab', t('Abyss (Desecration)'), [...p.ab.p, ...p.ab.s]]);
    const ess = [...new Set(Object.values(p.ess || {}).map(([i]) => i).filter(i => M(i).e))];
    if (ess.length) out.push(['ess', t('Yalnız Essence modları'), ess]);
    for (const [k, l] of Object.entries(p.ex || {})) if (l.length) out.push(['x:' + k, E.srcName(k), l]);
    return out;
  }
  function paintAddPools() {
    const ps = addPools(); if (!ps.some(([k]) => k === ST.apool)) ST.apool = 'craft';
    $('[data-sapool]').innerHTML = ps.map(([k, n, l]) => `<option value="${esc(k)}" ${k === ST.apool ? 'selected' : ''}>${esc(n)} (${l.length})</option>`).join('');
  }
  function paintAddList() {
    const it = E.item, tierOf = E.tierOf(), list = (addPools().find(([k]) => k === ST.apool) || [, , []])[2], q = ST.aq.trim().toLocaleLowerCase('en');
    const fam = new Map();
    for (const i of list) {
      const d = M(i); if (ST.aside !== 'ps' && d.g !== ST.aside) continue;
      if (q && !(`${d.t} ${d.n || ''} ${(d.tg || []).join(' ')}`).toLocaleLowerCase('en').includes(q)) continue;
      const k = E.famKey(d) + (d.ab ? '|' + d.ab : '');
      if (!fam.has(k)) fam.set(k, []); fam.get(k).push(i);
    }
    const rows = [...fam.values()].slice(0, q ? 80 : 40).map(l => {
      l.sort((a, b) => M(b).l - M(a).l);
      const ok = l.filter(i => M(i).l <= it.ilvl), pickI = ok[0] ?? l[l.length - 1], d = M(pickI);
      const why = E.hasGroup(it, d.gr) ? t('aynı türden mod eşyada') : it.cor || it.uniq || it.gone ? t('eşya değiştirilemez') : '';
      return `<div class="csm-ar ${why ? 'no' : ''}"><span class="csm-badge ${d.g}">${d.g === 'p' ? 'Prefix' : 'Suffix'}</span>
        <select class="input" data-satier>${l.map(i => `<option value="${i}" ${i === pickI ? 'selected' : ''} ${M(i).l > it.ilvl ? 'class="hi"' : ''}>${tierOf.get(i) ? 'T' + tierOf.get(i) : '—'} · ${t('sv.')} ${M(i).l}</option>`).join('')}</select>
        <span class="csm-art" lang="en">${esc(fmtRange(d.t)).replace(/\n/g, '<br>')}${d.n ? ` <small>${esc(d.n)}${d.ab ? ' · ' + esc(d.ab) : ''}</small>` : ''}${why ? `<small class="why">${esc(why)}</small>` : ''}</span>
        <button type="button" class="csm-addb" data-sadd ${why ? 'disabled' : ''}>${t('Ekle')}</button></div>`;
    });
    $('[data-salist]').innerHTML = rows.join('') || `<p class="csm-empty">${t('Eşleşen mod yok.')}</p>`;
  }
  function rollFor(d) {
    if (ST.roll === 'random') return E.rollVals(d.t);
    const out = [];
    for (const m of d.t.matchAll(RANGE_RE)) out.push(ST.roll === 'max' ? +m[2] : +m[1]);
    return out;
  }
  function addDirect(i) {
    const it = E.item, d = M(i);
    if (it.cor || it.uniq || it.gone) { x.toast(t('Bu eşya artık değiştirilemez.'), true); return; }
    if (E.hasGroup(it, d.gr)) { x.toast(t('Eşyada aynı türden bir mod zaten var.'), true); return; }
    const cnt = g => E.sideCount(it, g);
    // nadirlik: Normal → Magic (taraf başına 1) → Rare; Rare'de taraf doluysa eklenmez
    let rar = it.rarity === 'normal' ? 'magic' : it.rarity;
    if (rar === 'magic' && cnt(d.g) >= 1) { if (E.magicOnly()) { x.toast(t('Bu eşya türü en fazla Magic olur; bu tarafta yer yok.'), true); return; } rar = 'rare'; }
    if (rar === 'rare' && cnt(d.g) >= E.maxSide('rare', it)) { x.toast(d.g === 'p' ? t('Ön ek yerleri dolu.') : t('Son ek yerleri dolu.'), true); return; }
    E.snapshot();
    const before = new Set(it.mods.map(m => m.i));
    if (rar !== it.rarity) { it.rarity = rar; if (rar === 'rare' && !it.name) it.name = E.rareName(); }
    const m = { i, v: rollFor(d) };
    if (ST.afr) { if (it.mods.some(mm => mm.fr)) { x.toast(t('Eşyada zaten kırık bir mod var; bu mod kırık olmadan eklendi.')); } else m.fr = true; }
    if (d.ab || ST.apool === 'ab') m.d = 1;
    it.mods.push(m);
    E.after(t('Mod eklendi'), before, [], false, [], m.fr ? (d.n || d.t) : '', '');
  }

  // ================================================================ depo
  const TABS = [['cur', t('Currency')], ['ess', 'Essence'], ['abyss', t('Abyss')], ['omen', t('Omen')]];
  function stashGroups() {
    const g = [];
    if (ST.tab === 'cur') {
      const main = ['trans', 'aug', 'regal', 'exalt', 'chaos'];
      g.push([t('Temel'), main.map(k => `o:${k}:0`)], ['Greater', main.map(k => `o:${k}:1`)], ['Perfect', main.map(k => `o:${k}:2`)],
        [t('Diğer'), ['alch', 'annul', 'divine', 'fract', 'chance', 'vaal'].map(k => `o:${k}:0`)]);
    } else if (ST.tab === 'ess') {
      const names = Object.keys(E.pool().ess || {}), by = { Lesser: [], Normal: [], Greater: [], Perfect: [], Alloy: [], Other: [] };
      for (const n of names) { const m = n.match(/^(Lesser|Greater|Perfect) Essence/); (by[/ Alloy$/.test(n) ? 'Alloy' : m ? m[1] : /^Essence of/.test(n) ? 'Normal' : 'Other']).push(n); }
      for (const [k, l] of Object.entries(by)) if (l.length) g.push([k === 'Lesser' ? t('Küçük') : k === 'Normal' ? t('Normal') : k === 'Greater' ? t('Büyük') : k === 'Alloy' ? t('Alloy\'lar') : k === 'Other' ? t('Diğer') : 'Perfect', l.sort().map(n => 'e:' + n)]);
      if (!g.length) g.push([t('Bu eşyaya Essence basılamaz'), []]);
    } else if (ST.tab === 'abyss') {
      const bones = E.boneNames();
      g.push([t('Kemikler'), bones.map(n => 'b:' + n)]);
      for (const k of ['bone', 'reveal']) g.push([OMEN_FOR[k], OMENS.filter(o => o[1] === k).map(o => 'm:' + o[0])]);
      if (!bones.length) g[0][0] = t('Bu eşya türüne Abyss kemiği basılamaz');
    } else {
      const by = {};
      for (const o of OMENS) if (!ABYSS_OMENS.has(o[1]) && (!o[2].chaotic || E.isMap())) (by[o[1]] ||= []).push('m:' + o[0]);
      for (const [k, l] of Object.entries(by)) g.push([OMEN_FOR[k], l]);
    }
    return g;
  }
  function paintStash() {
    $('[data-stabs]').innerHTML = TABS.map(([k, n]) => `<button type="button" class="${k === ST.tab ? 'on' : ''}" data-stab="${k}">${esc(n)}</button>`).join('');
    $('[data-sstash]').innerHTML = stashGroups().map(([h, l]) => `<div class="csm-sg"><h4 lang="en">${esc(h)}</h4><div class="csm-cells">${l.map(k => cell(k)).join('')}</div></div>`).join('');
  }

  // ================================================================ mod havuzu (seçili / üzerinde durulan currency'ye göre)
  function autoW() {
    const it = E.item;
    const k = it.rarity === 'normal' ? 'o:trans:0' : it.rarity === 'magic' ? (E.sideCount(it, 'p') + E.sideCount(it, 's') < 2 && !E.magicOnly() ? 'o:aug:0' : 'o:regal:0') : 'o:exalt:0';
    return ent(k);
  }
  function blockWhy(i, probe, minLvl, sides) {
    const m = M(i);
    if (!(m.w > 0)) return t('ağırlığı yok');
    if (m.l > probe.ilvl) return t('eşya seviyesi {n} gerekli', { n: m.l });
    if (m.l < minLvl) return t('bu orb {n}+ seviye mod getirir', { n: minLvl });
    if (!sides.includes(m.g)) return t('Omen bu tarafı kapatıyor');
    if (E.hasGroup(probe, m.gr)) return t('aynı türden mod eşyada');
    if (!E.room(probe, m.g)) return m.g === 'p' ? t('ön ek yeri yok') : t('son ek yeri yok');
    return t('bu currency getirmez');
  }
  function paintPool() {
    const it = E.item, tierOf = E.tierOf(), famSize = E.famSize();
    let en = held || hover || autoW(); if (en?.k === 'm') en = autoW();
    const w = engineW(en), why = whyOf(en);
    const d = why ? { adds: [], rems: [] } : E.whatData(w);
    const dist = new Map(d.adds.map(a => [a.i, a.p]));
    const p = E.pool(), list = [...p.p, ...p.s, ...(w.k === 'bone' && p.ab ? [...p.ab.p, ...p.ab.s] : [])];
    const key = w.k === 'orb' ? w.id : '', e = w.k === 'orb' ? E.eff(key) : {};
    const minLvl = w.k === 'orb' ? E.lvlOf(key, w.tier) : 0, sides = e.add ? [e.add] : ['p', 's'];
    const probe = { ...it, rarity: key === 'trans' ? 'magic' : ['regal', 'alch'].includes(key) ? 'rare' : it.rarity, mods: key === 'alch' ? [] : it.mods, veil: key === 'alch' ? [] : it.veil };
    $('[data-spfor]').innerHTML = `${t('olasılıklar')}: ${ico(en.name)}<b lang="en">${esc(en.name)}</b>${held ? ` <em>${t('elinde')}</em>` : hover ? ` <em>${t('üzerinde')}</em>` : ` <em>${t('otomatik')}</em>`}`;
    const q = ST.pq.trim().toLocaleLowerCase('en');
    const okRow = i => { const m = M(i); return (ST.side === 'ps' || m.g === ST.side) && (!q || `${m.t} ${m.n || ''} ${(m.tg || []).join(' ')} ${m.ab || ''}`.toLocaleLowerCase('en').includes(q)); };
    let rollN = 0, rollW = 0, pP = 0;
    for (const [i, pp] of dist) { rollN++; rollW += M(i).w; if (M(i).g === 'p') pP += pp; }
    const stat = why ? `<b class="bad">${t('Şu an basılamaz')}:</b> ${esc(why)}`
      : d.sure != null ? `${t('Garanti mod')}: <b lang="en">${esc(fmtRange(M(d.sure).t)).replace(/\n/g, ' · ')}</b>${d.rems.length ? ` · ${t('silinebilecek {n} mod', { n: d.rems.length })}` : ''}`
      : dist.size ? t('{n} gelebilir mod · toplam ağırlık {w} · ön ek %{p} / son ek %{s}', { n: nf(rollN), w: nf(rollW), p: (pP * 100).toFixed(1), s: ((1 - pP) * 100).toFixed(1) })
      : d.rems.length ? t('Bu currency mod eklemez; {n} moddan biri silinir.', { n: d.rems.length }) : d.vaal ? t('Vaal Orb: sonuç rastgeledir (Bozulma).') : t('Şu anki eşya, currency ve Omen\'lerle gelebilecek mod yok.');
    $('[data-spstat]').innerHTML = stat;
    const head = `<div class="csm-ph ${ST.grp ? 'g' : ''}">${ST.grp ? '<span title="' + esc(t('Hedef')) + '">◎</span>' : ''}<span>${t('Mod türü')}</span><span>${t('Mod (gelebilecek en iyi kademe)')}</span><span>${t('Kademe')}</span><span>${t('Ağırlık')}</span><span>${t('Şans')}</span></div>`;
    const bar = pp => `<i class="csm-bar"><i style="width:${Math.min(100, pp * 400)}%"></i></i>`;
    let body = '';
    if (ST.grp) {
      const fams = new Map();
      for (const i of list) { if (!okRow(i)) continue; const m = M(i), k = m.ab ? 'ab|' + i : E.famKey(m); if (!fams.has(k)) fams.set(k, []); fams.get(k).push(i); }
      const rows = [...fams].map(([k, l]) => {
        l.sort((a, b) => (tierOf.get(a) || 99) - (tierOf.get(b) || 99));
        const r = l.filter(i => dist.has(i)), pp = r.reduce((s, i) => s + dist.get(i), 0), ww = r.reduce((s, i) => s + M(i).w, 0);
        const best = r[0] ?? l.find(i => M(i).l <= it.ilvl) ?? l[l.length - 1];
        const tr = r.map(i => tierOf.get(i)).filter(Boolean), size = famSize.get(l[0]) || l.length;
        return { k, l, r, pp, ww, best, tierTxt: M(best).ab ? M(best).ab : tr.length ? `${tr.length > 1 ? `T${Math.min(...tr)}–T${Math.max(...tr)}` : `T${tr[0]}`} / ${size}` : `– / ${size}`, why: r.length ? '' : blockWhy(best, probe, minLvl, sides) };
      }).filter(x2 => x2.r.length || ST.blk).sort((a, b) => b.pp - a.pp || b.ww - a.ww);
      body = rows.map(x2 => { const m = M(x2.best), on = E.targets.some(tg => tg.k === x2.k);
        return `<div class="csm-pr g ${x2.r.length ? '' : 'no'} ${on ? 'tg' : ''}"><button type="button" class="csm-tgb ${on ? 'on' : ''}" data-starg="${esc(x2.k)}" ${x2.k.startsWith('ab|') ? 'disabled' : ''} title="${esc(t('Hedef olarak işaretle'))}">${on ? '◉' : '○'}</button>
          <span class="csm-badge ${m.g}">${m.g === 'p' ? 'Prefix' : 'Suffix'}</span><span class="csm-pm" lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')}<small>${esc([m.n, ...(m.tg || []).map(g => g.replace(/_/g, ' '))].filter(Boolean).join(' · '))}${x2.why ? ` · <u>${esc(x2.why)}</u>` : ''}</small></span>
          <span class="csm-pt">${esc(x2.tierTxt)}</span><span class="csm-pw">${x2.ww ? nf(x2.ww) : '0'}</span><span class="csm-pc"><b>${pct(x2.pp)}</b>${bar(x2.pp)}</span></div>`; }).join('');
    } else {
      const rows = list.filter(okRow).map(i => ({ i, pp: dist.get(i) || 0 })).filter(r => r.pp || ST.blk).sort((a, b) => b.pp - a.pp || M(b.i).w - M(a.i).w);
      body = rows.map(({ i, pp }) => { const m = M(i), tr = tierOf.get(i);
        return `<div class="csm-pr ${pp ? '' : 'no'}"><span class="csm-badge ${m.g}">${m.g === 'p' ? 'Prefix' : 'Suffix'}</span><span class="csm-pm" lang="en">${esc(fmtRange(m.t)).replace(/\n/g, '<br>')}<small>${esc([m.n, t('sv.') + ' ' + m.l].filter(Boolean).join(' · '))}${pp ? '' : ` · <u>${esc(blockWhy(i, probe, minLvl, sides))}</u>`}</small></span>
          <span class="csm-pt">${m.ab ? esc(m.ab) : tr ? `T${tr}` : '—'}</span><span class="csm-pw">${nf(m.w)}</span><span class="csm-pc"><b>${pct(pp)}</b>${bar(pp)}</span></div>`; }).join('');
    }
    const rems = d.rems?.length ? `<h4 class="csm-rmh">${t('Silinebilecek modlar')}</h4>${d.rems.map(r => `<div class="csm-pr rm"><span class="csm-badge ${M(r.i).g}">${M(r.i).g === 'p' ? 'Prefix' : 'Suffix'}</span><span class="csm-pm" lang="en">${esc(fmtRange(M(r.i).t)).replace(/\n/g, '<br>')}</span><span></span><span></span><span class="csm-pc"><b>${pct(r.p)}</b>${bar(r.p)}</span></div>`).join('')}` : '';
    $('[data-spool]').innerHTML = head + (body || `<p class="csm-empty">${t('Gösterilecek mod yok.')}</p>`) + rems;
  }

  // ================================================================ hedefler
  const famBest = k => { const l = E.famIndex()[k]; return l ? fmtRange(M(l[l.length - 1]).t).replace(/\(([\d.]+)–[\d.]+\)/g, '#').replace(/\n/g, ' · ') : k; };
  const done = it => E.targets.length > 0 && (ST.need === 'any' ? E.targets.some(tg => E.hit(it, tg)) : E.targets.every(tg => E.hit(it, tg)));
  function paintTargets() {
    const tg = E.targets, fam = E.famIndex();
    $('[data-stargets]').innerHTML = tg.length ? `<div class="csm-tgl">${tg.map((x2, k) => { const l = fam[x2.k] || [], ok = E.hit(E.item, x2);
      return `<div class="csm-tgr ${ok ? 'ok' : ''}"><span class="csm-tgok">${ok ? '✓' : '·'}</span><span class="csm-tgt" lang="en">${esc(famBest(x2.k))}</span>
        <select class="input" data-stgt="${k}">${l.map((i, j) => `<option value="${j + 1}" ${j + 1 === x2.tier ? 'selected' : ''}>T${j + 1} ${t('ya da daha iyi')} (${t('sv.')} ${M(i).l})</option>`).join('')}</select>
        <button type="button" class="csm-x" data-stgdel="${k}" title="${esc(t('Kaldır'))}">×</button></div>`; }).join('')}</div>
      <div class="csm-row"><label class="csm-inl">${t('Gerekli')}<select class="input" data-sneed><option value="all" ${ST.need === 'all' ? 'selected' : ''}>${t('hepsi')}</option><option value="any" ${ST.need === 'any' ? 'selected' : ''}>${t('herhangi biri')}</option></select></label>
        <span class="csm-tgnow ${done(E.item) ? 'ok' : ''}">${done(E.item) ? t('Şu anki eşya hedefi tutuyor') : t('Şu anki eşya hedefi tutmuyor')}</span></div>`
      : `<p class="csm-empty">${t('Hedef yok. Mod havuzunda (kademeler gruplu görünümde) ○ işaretine tıklayarak ekle.')}</p>`;
  }

  // ================================================================ ekrana dokunmayan deneme hesapları
  const clone = it => ({ ...it, mods: it.mods.map(m => ({ ...m })), veil: [...(it.veil || [])] });
  const tick = () => new Promise(r => setTimeout(r, 0));
  // saf orb uygulaması (Omen'siz): uygulanamazsa false
  function simApply(it, key, tier) {
    const minLvl = E.lvlOf(key, tier), n = it.mods.length;
    if (it.cor) return false;
    if (minLvl && it.ilvl < minLvl) return false;
    switch (key) {
      case 'trans': if (it.rarity !== 'normal') return false; it.rarity = 'magic'; E.addRandom(it, minLvl); return true;
      case 'aug': if (it.rarity !== 'magic' || n >= 2) return false; return !!E.addRandom(it, minLvl);
      case 'regal': if (it.rarity !== 'magic' || E.magicOnly()) return false; it.rarity = 'rare'; E.addRandom(it, minLvl); return true;
      case 'alch': if (it.rarity === 'rare' || E.magicOnly()) return false; it.mods = it.mods.filter(m => m.fr); it.rarity = 'rare'; for (let k = 0; k < 4; k++) E.addRandom(it, 0); return true;
      case 'exalt': if (it.rarity !== 'rare') return false; return !!E.addRandom(it, minLvl);
      case 'chaos': { if (it.rarity !== 'rare') return false; const r = E.removeOne(it); if (!r) return false; E.addRandom(it, minLvl); return true; }
      case 'annul': return !!E.removeOne(it);
      case 'divine': for (const m of it.mods) if (!m.fr) m.v = E.rollVals(M(m.i).t); return n > 0;
      case 'fract': { if (it.rarity !== 'rare' || n < 4 || it.mods.some(m => m.fr)) return false; const c = it.mods.filter(m => !m.fr); c[Math.floor(Math.random() * c.length)].fr = true; return true; }
    }
    return false;
  }
  const orbName = (key, tier) => { const d = ORB_DEF.find(o => o[0] === key); return d[1][Math.min(tier, d[1].length - 1)]; };
  const pctl = (a, q2) => (a.length ? a[Math.min(a.length - 1, Math.floor(q2 * a.length))] : 0);
  let busy = false;

  async function runChaos() {
    if (E.pool().incomplete) return x.toast(t('Mod ağırlıkları eksik. Simülasyon çalıştırılamaz.'));
    if (busy) return;
    const it0 = E.item, out = $('[data-schaosout]');
    if (!E.targets.length) { x.toast(t('Önce mod havuzundan en az bir hedef seç.'), true); return; }
    if (it0.rarity !== 'rare') { x.toast(t('Chaos analizi Rare eşyada yapılır.'), true); return; }
    if (it0.cor) { x.toast(t('Bozulmuş eşya değiştirilemez.'), true); return; }
    ST.runs = Math.max(100, Math.min(20000, +$('[data-sruns]').value || 1000)); ST.cap = Math.max(10, Math.min(5000, +$('[data-scap]').value || 400)); save();
    busy = true;
    const res = [];
    try {
      for (const tier of [0, 1, 2]) {
        const name = orbName('chaos', tier), minLvl = E.lvlOf('chaos', tier);
        if (minLvl && it0.ilvl < minLvl) { res.push({ name, skip: t('eşya seviyesi en az {n} olmalı', { n: minLvl }) }); continue; }
        const got = []; let fail = 0;
        for (let r = 0; r < ST.runs; r++) {
          const it = clone(it0); let k = 0;
          if (!done(it)) { for (k = 1; k <= ST.cap; k++) { if (!simApply(it, 'chaos', tier)) { k = ST.cap + 1; break; } if (done(it)) break; } }
          if (k <= ST.cap) got.push(k); else fail++;
          if (r % 100 === 99) { out.innerHTML = `<p class="csm-hint">${esc(name)}: ${nf(r + 1)} / ${nf(ST.runs)}…</p>`; await tick(); if (!box.isConnected) return; }
        }
        got.sort((a, b) => a - b);
        const avg = got.length ? got.reduce((s, v) => s + v, 0) / got.length : 0;
        res.push({ name, ok: got.length / ST.runs, avg, med: pctl(got, 0.5), p90: pctl(got, 0.9), cost: (E.price[name] || 0) * avg, fail });
      }
    } finally { busy = false; }
    out.innerHTML = `<table class="csm-tab"><thead><tr><th>${t('Currency')}</th><th>${t('Tutma')} <small>(${t('≤{n} basış', { n: ST.cap })})</small></th><th>${t('Ortalama')}</th><th>${t('Ortanca')}</th><th>%90</th><th>${t('Ortalama maliyet')}</th></tr></thead><tbody>
      ${res.map(r => r.skip ? `<tr class="no"><td>${ico(r.name)}<span lang="en">${esc(r.name)}</span></td><td colspan="5">${esc(r.skip)}</td></tr>`
        : `<tr><td>${ico(r.name)}<span lang="en">${esc(r.name)}</span></td><td><b>${pct(r.ok, 1)}</b></td><td>${r.avg ? r.avg.toFixed(1) : '—'}</td><td>${r.med || '—'}</td><td>${r.p90 || '—'}</td><td>${r.cost ? E.fmtEx(r.cost) : '—'}</td></tr>`).join('')}</tbody></table>
      <p class="csm-hint">${t('Şu anki eşyaya hedef tutana kadar Chaos basılır; kırık modlar kalır. Ortalama ve ortanca, hedefi tutan denemelerin basış sayısıdır.')}</p>`;
  }

  function parseRecipe(src) {
    const steps = [], errs = [];
    for (const raw of src.split(/[,\n→>]+/)) {
      const s = raw.trim(); if (!s) continue;
      const acts = [];
      for (const part of s.split('+')) {
        const m = part.trim().toLowerCase().match(/^(greater|perfect|g|p)?\s*([a-zçğıöşü]+)\s*(?:[x*×]\s*(\d+))?$/);
        const key = m && WORDS[m[2]];
        if (!key) { errs.push(part.trim()); continue; }
        const tier = m[1] === 'greater' || m[1] === 'g' ? 1 : m[1] === 'perfect' || m[1] === 'p' ? 2 : 0;
        for (let k = 0; k < Math.min(20, +m[3] || 1); k++) acts.push({ key, tier });
      }
      if (acts.length) steps.push(acts);
    }
    return { steps, errs };
  }
  async function runStrat() {
    if (E.pool().incomplete) return x.toast(t('Mod ağırlıkları eksik. Simülasyon çalıştırılamaz.'));
    if (busy) return;
    const out = $('[data-sstratout]');
    ST.recipe = $('[data-srecipe]').value; ST.trials = Math.max(100, Math.min(20000, +$('[data-strials]').value || 1000)); ST.rep = $('[data-srep]').checked; ST.max = Math.max(1, Math.min(5000, +$('[data-smax]').value || 300)); save();
    const { steps, errs } = parseRecipe(ST.recipe);
    if (errs.length) { out.innerHTML = `<p class="csm-err">${t('Anlaşılmayan sözcük')}: <b lang="en">${esc(errs.join(', '))}</b></p>`; return; }
    if (!steps.length) { out.innerHTML = `<p class="csm-err">${t('Tarif boş.')}</p>`; return; }
    if (!E.targets.length) { x.toast(t('Önce mod havuzundan en az bir hedef seç.'), true); return; }
    busy = true;
    const used = {}, hitSteps = []; let hits = 0, bases = 0;
    try {
      for (let r = 0; r < ST.trials; r++) {
        let it = E.fresh0(); bases++;
        let n = 0, ok = false;
        const runStep = acts => {
          for (const a of acts) {
            if (a.key === 'new') { it = E.fresh0(); bases++; continue; }
            if (!simApply(it, a.key, a.tier)) return false;
            const nm = orbName(a.key, a.tier); used[nm] = (used[nm] || 0) + 1;
          }
          return true;
        };
        for (const st of steps) { n++; if (!runStep(st)) break; if (done(it)) { ok = true; break; } }
        if (!ok && ST.rep) { const last = steps[steps.length - 1]; while (n < ST.max) { n++; if (!runStep(last)) break; if (done(it)) { ok = true; break; } } }
        if (ok) { hits++; hitSteps.push(n); }
        if (r % 100 === 99) { out.innerHTML = `<p class="csm-hint">${nf(r + 1)} / ${nf(ST.trials)}…</p>`; await tick(); if (!box.isConnected) return; }
      }
    } finally { busy = false; }
    hitSteps.sort((a, b) => a - b);
    const rows = Object.entries(used).sort((a, b) => b[1] - a[1]);
    let cost = 0; for (const [n2, c] of rows) cost += (E.price[n2] || 0) * c;
    const per = v => (v / ST.trials);
    out.innerHTML = `<div class="csm-res"><div><small>${t('Hedefi tutma')}</small><b>${pct(hits / ST.trials, 1)}</b></div><div><small>${t('Tutanlarda ortanca adım')}</small><b>${hits ? pctl(hitSteps, 0.5) : '—'}</b></div>
      <div><small>${t('Deneme başına maliyet')}</small><b>${cost ? E.fmtEx(cost / ST.trials) : '—'}</b></div><div><small>${t('Tutan eşya başına maliyet')}</small><b>${cost && hits ? E.fmtEx(cost / hits) : '—'}</b></div></div>
      <table class="csm-tab"><thead><tr><th>${t('Currency')}</th><th>${t('Deneme başına')}</th><th>${t('Tutan eşya başına')}</th></tr></thead><tbody>
      ${rows.map(([n2, c]) => `<tr><td>${ico(n2)}<span lang="en">${esc(n2)}</span></td><td>${per(c).toFixed(2)}</td><td>${hits ? (c / hits).toFixed(1) : '—'}</td></tr>`).join('')}
      <tr><td>${t('Temel eşya')}</td><td>${per(bases).toFixed(2)}</td><td>${hits ? (bases / hits).toFixed(1) : '—'}</td></tr></tbody></table>
      <p class="csm-hint">${t('Omen\'siz, yeni bir temel eşyadan başlanır (seçili temel eşya ve seviye). Fiyatlar güncel borsa fiyatlarıdır; temel eşya fiyatı eklenmez.')}</p>`;
  }

  // ================================================================ kopyala (oyundaki Ctrl+C biçimi)
  function copyText() {
    const it = E.item, b = it.base, L = [`Item Class: ${E.cls().en || ''}`, `Rarity: ${{ normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique' }[it.rarity] || 'Normal'}`];
    if (it.rarity === 'rare' || it.rarity === 'unique') L.push(it.name || E.itemName(it));
    L.push(it.rarity === 'magic' ? E.itemName(it) : b.n, '--------', `Item Level: ${it.ilvl}`);
    const vals = m => fillVals(M(m.i).t, m.v).replace(/[\u0001\u0002]/g, '');
    if (b.imp.length) L.push('--------', ...b.imp.map((s2, k) => `${it.impv?.[k]?.length ? fillVals(s2, it.impv[k]).replace(/[\u0001\u0002]/g, '') : s2} (implicit)`));
    if (it.mods.length) L.push('--------', ...it.mods.map(m => vals(m) + (m.fr ? ' (fractured)' : m.d ? ' (desecrated)' : '')));
    if (it.cor) L.push('--------', 'Corrupted');
    const txt = L.join('\n');
    (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => x.toast(t('Eşya panoya kopyalandı'))).catch(() => x.toast(t('Kopyalanamadı'), true));
  }

  // ================================================================ ipucu ve eldeki currency
  const tip = $('[data-stip]'), heldEl = $('[data-sheld]');
  function hideTip() { tip.hidden = true; }
  function showTip(b) {
    const en = ent(b.dataset.sk); if (!en) return;
    const why = en.k === 'm' ? '' : whyOf(en), pr = E.price[en.name];
    let info = '';
    if (en.k === 'o') info = ORB_INFO[en.id] + (E.lvlOf(en.id, en.tier) ? ` ${t('En düşük mod seviyesi: {n}', { n: E.lvlOf(en.id, en.tier) })}` : '');
    else if (en.k === 'e') { const [i, rem] = E.pool().ess[en.id]; info = `${rem ? t('Rare eşyadan rastgele 1 modu silip bu modu garanti ekler:') : t('Magic eşyayı Rare yapıp bu modu garanti ekler:')} ${fmtRange(M(i).t).replace(/\n/g, ' · ')}`; }
    else if (en.k === 'b') info = BONE_INFO[E.cls().bone] || '';
    else { const o = OMENS.find(k => k[0] === en.id); info = `${OMEN_INFO[o[1]] || ''} ${E.omenShort(o[2], o[1])}.`; }
    tip.innerHTML = `<b lang="en">${esc(en.name)}</b><span>${esc(info)}</span>${pr ? `<i>${t('Fiyat')}: ${E.fmtEx(pr)}</i>` : ''}${why ? `<u>${esc(why)}</u>` : ''}
      <small>${en.k === 'm' ? (E.omens.has(en.id) ? t('Etkin · kapatmak için tıkla') : t('Etkinleştirmek için tıkla')) : t('Tık: eline al · çift tık: hemen bas')} · ${t('Ctrl+tık: favori')}</small>`;
    tip.hidden = false;
    const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let left = r.right + 8, top = r.top;
    if (left + w > innerWidth - 8) left = Math.max(8, r.left - w - 8);
    if (top + h > innerHeight - 8) top = Math.max(8, innerHeight - h - 8);
    tip.style.left = `${Math.round(left)}px`; tip.style.top = `${Math.round(top)}px`;
  }
  function setHeld(en) {
    held = en;
    heldEl.hidden = !en; heldEl.innerHTML = en ? ico(en.name) : '';
    box.classList.toggle('csm-holding', !!en);
    paintItem(); paintStash(); paintFav(); paintPool();
  }
  const onMove = e => { if (held) { heldEl.style.left = `${e.clientX + 14}px`; heldEl.style.top = `${e.clientY + 14}px`; } };
  function closeDD() { box.querySelectorAll('.csm-ddl:not([hidden])').forEach(l => { l.hidden = true; l.previousElementSibling?.setAttribute('aria-expanded', 'false'); }); }
  const onDocClick = e => { if (!e.target.closest?.('.csm-dd')) closeDD(); };
  document.addEventListener('click', onDocClick);
  const onKey = e => {
    if (!box.isConnected) return;
    if (e.key === 'Escape') closeDD();
    if (e.key === 'Escape' && held) setHeld(null);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea, select') && box.offsetParent) { e.preventDefault(); E.undo(); }
  };
  addEventListener('mousemove', onMove, { passive: true });
  addEventListener('keydown', onKey);

  // ================================================================ olaylar
  box.addEventListener('click', e => {
    const card = e.target.closest('[data-sitem-card]');
    const b = e.target.closest('button');
    if (card && held && !b) { const en = held; if (!e.shiftKey) setHeld(null); use(en); return; }
    if (!b) return;
    const d = b.dataset;
    if (d.sk) {
      const key = d.sk;
      if (e.ctrlKey || e.metaKey) {   // favori
        ST.fav = ST.fav.includes(key) ? ST.fav.filter(k => k !== key) : [...ST.fav, key]; save(); paintFav(); paintStash(); return;
      }
      const en = ent(key); if (!en) return;
      if (en.k === 'm') { E.toggleOmen(en.id); return; }
      if (e.detail >= 2) return;   // çift tık ayrıca işlenir
      setHeld(held?.key === key ? null : en);
      return;
    }
    if ('sddopen' in d) { const l = b.nextElementSibling, open = l.hidden; closeDD(); l.hidden = !open; b.setAttribute('aria-expanded', open);
      if (open) { l.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); l.querySelector('[data-sddq]')?.focus(); } return; }
    if (d.sddv) { closeDD(); const [k, v] = d.sddv.split(/\|(.*)/s); if (k === 'cls') { if (v !== E.S.cls) E.selectClass(v); } else { const bb = E.D.bases.find(x2 => x2.n === v); if (bb && bb.n !== E.item.base.n) E.selectBase(bb); } return; }
    if (d.stab) { ST.tab = d.stab; save(); paintStash(); hideTip(); }
    else if ('sundo' in d) E.undo();
    else if ('scopy' in d) copyText();
    else if ('snew' in d) { E.restart(true); E.log.unshift({ name: t('Yeni eşya'), added: [], removed: [], msg: `${E.item.base.n} · ${t('sv.')} ${E.item.ilvl}` }); paint(); }
    else if ('sfavclr' in d) { ST.fav = [...DEF_FAV]; save(); paintFav(); paintStash(); }
    else if ('sspreset' in d) { E.resetSpend(); }
    else if (d.somoff) E.toggleOmen(d.somoff);
    else if (d.srev != null) E.openReveal(+d.srev);
    else if ('sadd' in d) { const sel = b.closest('.csm-ar')?.querySelector('[data-satier]'); if (sel) addDirect(+sel.value); }
    else if (d.starg) { E.toggleTarget(d.starg); paintPool(); paintTargets(); }
    else if (d.stgdel != null) { E.targets.splice(+d.stgdel, 1); paintPool(); paintTargets(); }
    else if ('schaos' in d) runChaos();
    else if ('srun' in d) runStrat();
    else if (d.spre) { $('[data-srecipe]').value = d.spre; ST.recipe = d.spre; save(); }
  });
  box.addEventListener('dblclick', e => { const b = e.target.closest('[data-sk]'); if (!b || e.ctrlKey || e.metaKey) return; const en = ent(b.dataset.sk); if (en && en.k !== 'm') { setHeld(null); use(en); } });
  box.addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-sk]');
    if (b) { e.preventDefault(); const en = ent(b.dataset.sk); if (!en) return; if (en.k === 'm') E.toggleOmen(en.id); else setHeld(held?.key === en.key ? null : en); return; }
    if (held) { e.preventDefault(); setHeld(null); }
  });
  box.addEventListener('mouseover', e => {
    const b = e.target.closest('[data-sk]'); if (!b) return;
    showTip(b);
    const en = ent(b.dataset.sk);
    if (en && en.k !== 'm' && !held) { clearTimeout(hoverT); hoverT = setTimeout(() => { hover = en; paintPool(); }, 250); }
  });
  box.addEventListener('mouseout', e => {
    const b = e.target.closest('[data-sk]'); if (!b || b.contains(e.relatedTarget)) return;
    hideTip(); clearTimeout(hoverT);
    if (hover && !e.relatedTarget?.closest?.('[data-sk]')) hoverT = setTimeout(() => { hover = null; paintPool(); }, 400);
  });
  box.addEventListener('change', e => {
    const el = e.target;
    if (el.matches('[data-silvl]')) E.setIlvl(+el.value);
    else if (el.matches('[data-sapool]')) { ST.apool = el.value; paintAddList(); }
    else if (el.matches('[data-saside]')) { ST.aside = el.value; paintAddList(); }
    else if (el.matches('[data-saroll]')) { ST.roll = el.value; save(); }
    else if (el.matches('[data-safr]')) ST.afr = el.checked;
    else if (el.matches('[data-spside]')) { ST.side = el.value; save(); paintPool(); }
    else if (el.matches('[data-spblk]')) { ST.blk = el.checked; save(); paintPool(); }
    else if (el.matches('[data-spgrp]')) { ST.grp = el.checked; save(); paintPool(); }
    else if (el.matches('[data-stgt]')) { E.targets[+el.dataset.stgt].tier = +el.value; paintTargets(); }
    else if (el.matches('[data-sneed]')) { ST.need = el.value; save(); paintTargets(); }
    else if (el.matches('[data-srep]')) { ST.rep = el.checked; save(); }
  });
  let qT = 0;
  box.addEventListener('input', e => {
    const el = e.target;
    if (el.matches('[data-saq]')) { ST.aq = el.value; clearTimeout(qT); qT = setTimeout(paintAddList, 150); }
    else if (el.matches('[data-spq]')) { ST.pq = el.value; clearTimeout(qT); qT = setTimeout(paintPool, 150); }
    else if (el.matches('[data-sddq]')) { const q = el.value.trim().toLocaleLowerCase('en'); el.parentElement.querySelectorAll('[data-sddv]').forEach(o => { o.hidden = !!q && !o.textContent.toLocaleLowerCase('en').includes(q); }); }
  });
  addEventListener('scroll', hideTip, { passive: true, capture: true });

  // ================================================================ tümünü çiz
  function paint() {
    if (!E.item || !E.D) return;
    if (held && ent(held.key) === null) held = null;
    paintTop(); paintItem(); paintFav(); paintAddPools(); paintAddList(); paintSpent(); paintHist(); paintStash(); paintPool(); paintTargets();
  }
  return {
    paint,
    destroy() { document.removeEventListener('click', onDocClick); removeEventListener('mousemove', onMove); removeEventListener('keydown', onKey); removeEventListener('scroll', hideTip, { capture: true }); },
  };
}
