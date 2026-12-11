'use strict';
// Görünüm: renk paleti, yazı tipi, yazı boyutu ve saydamlık. Ana pencere ve overlay'ler aynı
// localStorage'ı paylaştığı için ayar değişince tüm pencereler anında güncellenir.
(() => {
  const root = document.documentElement;
  const label = window.__TAURI__?.webviewWindow?.getCurrentWebviewWindow().label ?? 'main';
  const overlay = label !== 'main';
  const FONTS = {
    segoe: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
    bahnschrift: "Bahnschrift, 'Segoe UI', sans-serif",
    verdana: "Verdana, 'Segoe UI', sans-serif",
    calibri: "Calibri, 'Segoe UI', sans-serif",
  };
  const get = (key, fallback) => localStorage.getItem(key) ?? fallback;
  function apply() {
    root.dataset.theme = get('theme', 'kadim');
    root.style.setProperty('--font', FONTS[get('font', 'segoe')] ?? FONTS.segoe);
    const size = Number(get(overlay ? 'text-overlay' : 'text-app', overlay ? 15 : 16));
    root.style.setProperty('--fs', Math.min(24, Math.max(11, size || 15)) + 'px');
    const opacity = Math.min(100, Math.max(overlay ? 0 : 40, Number(get(overlay ? 'opacity-' + label : 'opacity-app', overlay ? (label === 'campaign-overlay' ? 50 : label === 'campaign-text' ? 100 : 67) : 100)) || 0));
    root.style.setProperty(overlay ? '--overlay-opacity' : '--app-opacity', String(opacity / 100));
    if (!overlay) {
      // Ana pencerede yüzeyler de saydamlaşsın; metin ve çizgiler tam opak kalır.
      for (const name of SURFACES) root.style.removeProperty(name);
      if (opacity < 100) {
        const css = getComputedStyle(root);
        for (const name of SURFACES) root.style.setProperty(name, `color-mix(in srgb, ${css.getPropertyValue(name).trim()} ${opacity}%, transparent)`);
      }
    }
  }
  const SURFACES = ['--bg-deep', '--panel', '--surface', '--raised', '--hover'];
  apply();
  function bind() {
    const pick = (id, key, fallback, suffix = '') => {
      const input = document.getElementById(id);
      if (!input) return;
      input.value = get(key, fallback);
      const output = input.parentElement.querySelector('output');
      const show = () => { if (output && input.type === 'range') output.value = input.value + suffix; };
      show();
      input.addEventListener('input', () => { show(); localStorage.setItem(key, input.value); apply(); });
    };
    pick('theme-palette', 'theme', 'kadim');
    pick('theme-font', 'font', 'segoe');
    pick('text-app', 'text-app', 16, ' px');
    pick('text-overlay', 'text-overlay', 15, ' px');
    pick('opacity-app', 'opacity-app', 100, '%');
    for (const slider of document.querySelectorAll('[data-opacity]')) {
      const output = slider.parentElement.querySelector('output');
      const show = () => { if (output) output.value = slider.value + '%'; };
      slider.addEventListener('input', show);
      setTimeout(show);
    }
    for (const group of document.querySelectorAll('[data-presets]')) {
      const key = 'opacity-' + group.dataset.presets;
      const slider = document.querySelector('[data-opacity="' + group.dataset.presets + '"]');
      const paint = () => { for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.value === String(localStorage.getItem(key) ?? slider?.value))); };
      for (const b of group.querySelectorAll('button')) b.addEventListener('click', () => {
        localStorage.setItem(key, b.dataset.value);
        if (slider) { slider.value = b.dataset.value; slider.dispatchEvent(new Event('input')); }
        paint();
      });
      slider?.addEventListener('input', paint);
      setTimeout(paint);
    }
    const toggle = document.getElementById('nav-toggle');
    if (toggle) {
      const set = collapsed => {
        root.classList.toggle('nav-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        localStorage.setItem('nav-collapsed', collapsed ? '1' : '');
      };
      set(get('nav-collapsed', '') === '1');
      toggle.addEventListener('click', () => set(!root.classList.contains('nav-collapsed')));
      for (const button of document.querySelectorAll('.desk-nav button')) button.title ||= window.t?.(button.lastChild.textContent.trim()) ?? button.lastChild.textContent.trim();
    }
    document.getElementById('theme-reset')?.addEventListener('click', () => {
      for (const key of ['theme', 'font', 'text-app', 'text-overlay', 'opacity-app']) localStorage.removeItem(key);
      location.reload();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  window.addEventListener('storage', event => {
    if (!event.key || /^(theme|font|text-|opacity-)/.test(event.key)) apply();
  });
  window.exileTheme = { apply };
})();
