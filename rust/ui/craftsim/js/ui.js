import { t, EN } from './i18n.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let wrap;
export function toast(msg, err = false) {
  if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(() => t.remove(), 2900);
}

export function modal(html, cls = '') {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal panel ${cls}">${html}</div>`;
  const box = back.firstElementChild;
  box.close = () => { back.remove(); window.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') box.close(); };
  window.addEventListener('keydown', onKey);
  back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) box.close(); });
  document.body.appendChild(back);
  return box;
}

const MONTHS = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  : ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];   // i18n-ok
export function fmtDate(s) {
  const d = new Date(s);
  return EN ? `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
export function ago(s) {
  const diff = (Date.now() - new Date(s)) / 1000;
  if (diff < 60) return t('az önce');
  if (diff < 3600) return t('{n} dk önce', { n: Math.floor(diff / 60) });
  if (diff < 86400) return t('{n} saat önce', { n: Math.floor(diff / 3600) });
  if (diff < 86400 * 30) return t('{n} gün önce', { n: Math.floor(diff / 86400) });
  return fmtDate(s);
}

export const store = {
  get(k, d) { try { const v = localStorage.getItem('wp.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('wp.' + k, JSON.stringify(v)); } catch {} },
};
