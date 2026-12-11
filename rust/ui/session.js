'use strict';
(() => {
  const tauri = window.__TAURI__;
  const call = (name, args) => tauri.core.invoke(name, args);
  const english = localStorage.getItem('language') === 'en';
  const text = (tr, en) => (english ? en : tr);
  const box = document.querySelector('#home-session');
  const debugBox = document.querySelector('#debug-log');

  const duration = seconds => {
    const minutes = Math.round(seconds / 60);
    return minutes >= 60 ? Math.floor(minutes / 60) + text(' sa ', ' h ') + (minutes % 60) + text(' dk', ' min') : minutes + text(' dk', ' min');
  };
  const line = (label, value) => {
    const row = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = value;
    row.append(label + ': ', strong);
    return row;
  };

  async function refreshSession() {
    if (!box) return;
    const session = await call('session_summary');
    if (!session.active) {
      box.replaceChildren(Object.assign(document.createElement('p'), {
        textContent: 'Client.txt bulunamadı. Ayarlar → Campaign bölümünden dosya yolunu seç.',
      }));
      return;
    }
    const rows = [
      line(text('Bölge', 'Zone'), session.zone ?? '—'),
      line(text('Karakter', 'Character'), session.last_character
        ? session.last_character + ' · Lv ' + (session.characters.find(c => c.name === session.last_character)?.level ?? '?')
        : '—'),
      line(text('Bugün', 'Today'), session.today.maps + text(' harita · ', ' maps · ') + duration(session.today.map_seconds) + ' · ' + session.today.deaths + text(' ölüm', ' deaths')),
    ];
    const week = session.week.map(([date, day]) => date.slice(5) + ' ' + day.maps + text(' harita ', ' maps ') + duration(day.map_seconds));
    if (week.length) rows.push(Object.assign(document.createElement('p'), { textContent: text('Son günler: ', 'Recent days: ') + week.join(' · ') }));
    for (const character of session.characters.slice(0, 6)) {
      const button = Object.assign(document.createElement('button'), {
        type: 'button',
        textContent: character.name + ' · ' + character.class + ' · Lv ' + character.level,
      });
      button.addEventListener('click', async () => {
        await call('select_character', { name: character.name });
        refreshSession();
      });
      rows.push(button);
    }
    box.replaceChildren(...rows);
  }

  async function refreshDebug() {
    if (!debugBox) return;
    const entries = await call('debug_snapshot');
    debugBox.textContent = entries
      .map(entry => new Date(entry.time * 1000).toLocaleTimeString('tr') + ' [' + entry.source + '] ' + entry.message)
      .join('\n') || 'Kayıt yok.';
  }

  const span = seconds => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    return days > 0 ? days + text(' gün ', ' d ') + hours + text(' sa', ' h') : hours + text(' sa', ' h');
  };
  async function refreshCalendar() {
    const target = document.querySelector('#home-calendar');
    if (!target) return;
    try {
      const events = await call('poe2db_events');
      const now = Date.now() / 1000;
      target.replaceChildren(...events.map(event => {
        const name = event.title + (event.version ? ' (' + event.version + ')' : '');
        const running = /running|ends/i.test(event.label);
        const value = event.at > now
          ? span(event.at - now) + text(running ? ' sonra biter' : ' sonra', running ? ' left' : ' from now')
          : span(now - event.at) + text(' önce', ' ago');
        return line(name + ' · ' + event.label, value);
      }));
    } catch (error) {
      target.textContent = text('Takvim alınamadı: ', 'Calendar unavailable: ') + error;
    }
  }

  let releaseUrl = '';
  const updateStatus = document.querySelector('#update-status');
  const install = document.querySelector('#update-install');
  const badge = document.querySelector('#title-update');
  const showUpdate = info => {
    releaseUrl = info.url;
    if (updateStatus) updateStatus.textContent = info.newer
      ? text('Yeni sürüm var: ', 'New version available: ') + info.latest + ' (' + info.current + ')'
      : text('Güncelsin: ', 'Up to date: ') + info.current;
    for (const button of [install, document.querySelector('#update-open'), badge]) if (button) button.hidden = !info.newer;
    if (badge && info.newer) badge.title = text('Yeni sürüm: ', 'New version: ') + info.latest;
  };
  document.querySelector('#update-check')?.addEventListener('click', async () => {
    document.querySelector('#update-open').hidden = true;
    updateStatus.textContent = text('Denetleniyor…', 'Checking…');
    try { showUpdate(await call('check_update')); }
    catch (error) { updateStatus.textContent = text('Denetlenemedi: ', 'Could not check: ') + error; }
  });
  // İndir, doğrula, dosyaları değiştir ve yeniden başlat (ayarlar ve kayıtlar korunur).
  async function installUpdate() {
    if (!confirm(text('Yeni sürüm indirilip kurulacak ve uygulama yeniden başlayacak. Devam edilsin mi?', 'The new version will be downloaded and installed, then the app restarts. Continue?'))) return;
    for (const button of [install, badge]) if (button) button.disabled = true;
    if (updateStatus) updateStatus.textContent = text('İndiriliyor ve doğrulanıyor…', 'Downloading and verifying…');
    if (badge) badge.textContent = text('⬇ İndiriliyor…', '⬇ Downloading…');
    try {
      const version = await call('install_update');
      if (updateStatus) updateStatus.textContent = text('Kuruldu: ', 'Installed: ') + version + text(' · yeniden başlatılıyor…', ' · restarting…');
    } catch (error) {
      if (updateStatus) updateStatus.textContent = text('Güncellenemedi: ', 'Update failed: ') + error;
      if (badge) badge.textContent = text('⬇ Güncelleme var', '⬇ Update available');
      for (const button of [install, badge]) if (button) button.disabled = false;
    }
  }
  install?.addEventListener('click', installUpdate);
  badge?.addEventListener('click', installUpdate);
  // Açılışta sessiz denetim (hata gösterilmez; repo erişilemiyorsa düğme gizli kalır).
  setTimeout(() => call('check_update').then(showUpdate).catch(() => {}), 4000);
  document.querySelector('#update-open')?.addEventListener('click', () => call('open_release', { url: releaseUrl }).catch(console.error));

  document.querySelector('#debug-refresh')?.addEventListener('click', () => refreshDebug().catch(console.error));
  document.querySelector('#debug-clear')?.addEventListener('click', async () => {
    await call('debug_clear');
    refreshDebug();
  });
  document.querySelector('#debug-panel')?.addEventListener('toggle', event => {
    if (event.currentTarget.open) refreshDebug().catch(console.error);
  });

  tauri.event.listen('session-changed', () => refreshSession().catch(console.error));
  tauri.event.listen('character-changed', name => {
    const field = document.querySelector('#character');
    if (field && !field.value) {
      field.value = name.payload;
      document.querySelector('#load-checklist')?.click();
    }
  });
  tauri.event.listen('campaign-marks-changed', () => {
    const field = document.querySelector('#character');
    if (field?.value) document.querySelector('#load-checklist')?.click();
  });
  refreshSession().catch(console.error);
  refreshCalendar();
  setInterval(refreshCalendar, 3 * 3600 * 1000);
})();

// Bildirim sesleri: olay başına ses, ses seviyesi ve tarz düğmeleri (Rust sound modülü çalar).
(() => {
  const tauri = window.__TAURI__;
  const panel = document.getElementById('sound-panel');
  if (!tauri || !panel) return;
  const call = (name, args) => tauri.core.invoke(name, args);
  const EVENTS = [['trade', 'Ticaret fısıltısı geldi', 'Biri eşyanı satın almak istediğini yazınca.'],
    ['joined', 'Alıcı bölgene girdi', 'Fısıltı atan alıcı saklanağına ya da bulunduğun bölgeye girince.'],
    ['stashSale', 'Stash indirimi başladı', 'poe2db sayacındaki stash sekmesi indirimi başlayınca.']];
  const STYLE_NAMES = { klasik: 'Klasik', relax: 'Rahatlatıcı', gotik: 'Gotik', rave: 'Rave' };
  let state;
  const save = () => call('save_sound_settings', { settings: state.settings }).catch(console.error);
  const play = id => id && id !== 'none' && call('play_sound', { id }).catch(console.error);
  function paint() {
    const { settings, sounds, styles } = state;
    document.getElementById('sound-enabled').checked = settings.enabled;
    const volume = document.getElementById('sound-volume');
    volume.value = settings.volume; volume.nextElementSibling.textContent = '%' + settings.volume;
    const styleBox = document.getElementById('sound-styles');
    styleBox.replaceChildren(...styles.map(style => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = style.tr;
      button.setAttribute('aria-pressed', String(Object.entries(style.events).every(([k, v]) => settings.events[k] === v)));
      button.onclick = () => { Object.assign(settings.events, style.events); save(); paint(); play(style.events.trade); };
      return button;
    }));
    const rows = EVENTS.map(([key, title, desc]) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const label = document.createElement('span');
      label.innerHTML = `<b></b><br><small></small>`;
      label.querySelector('b').textContent = title; label.querySelector('small').textContent = desc;
      const select = document.createElement('select');
      select.add(new Option('Sessiz', 'none'));
      for (const [style, name] of Object.entries(STYLE_NAMES)) {
        const group = document.createElement('optgroup'); group.label = name;
        for (const sound of sounds.filter(s => s.style === style)) group.append(new Option(sound.tr, sound.id));
        select.append(group);
      }
      select.value = settings.events[key] || 'none';
      const listen = document.createElement('button');
      listen.type = 'button'; listen.textContent = 'Dinle';
      listen.onclick = () => play(select.value);
      select.onchange = () => { settings.events[key] = select.value; save(); play(select.value); paint(); };
      const controls = document.createElement('span');
      controls.append(select, listen);
      row.append(label, controls);
      return row;
    });
    document.getElementById('sound-events').replaceChildren(...rows);
  }
  document.getElementById('sound-enabled').addEventListener('change', event => { state.settings.enabled = event.target.checked; save(); });
  document.getElementById('sound-volume').addEventListener('input', event => { event.target.nextElementSibling.textContent = '%' + event.target.value; });
  document.getElementById('sound-volume').addEventListener('change', async event => {
    state.settings.volume = Number(event.target.value); await save(); play(state.settings.events.trade || 'zil');
  });
  call('sound_state').then(value => { state = value; paint(); }).catch(console.error);
})();
