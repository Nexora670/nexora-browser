'use strict';

// Nexora Browser – browser frame logic (renderer for src/index.html).
(() => {
  const N = window.nexora;
  if (!N) {
    document.body.textContent = 'Nexora: Brücke zum Hauptprozess fehlt.';
    return;
  }

  // ---------------------------------------------------------------------
  // Constants & helpers
  // ---------------------------------------------------------------------

  const ACCENTS = {
    orange: { name: 'Orange', hex: '#ff6b1a', rgb: '255, 107, 26' },
    cyan: { name: 'Cyan', hex: '#4dd0ff', rgb: '77, 208, 255' },
    gruen: { name: 'Grün', hex: '#7dff9b', rgb: '125, 255, 155' },
    pink: { name: 'Pink', hex: '#ff5c8a', rgb: '255, 92, 138' },
    amber: { name: 'Amber', hex: '#ffb347', rgb: '255, 179, 71' },
    violett: { name: 'Violett', hex: '#9b7bff', rgb: '155, 123, 255' },
  };

  const TILE_COLORS = ['#ff6b1a', '#4dd0ff', '#7dff9b', '#ff5c8a', '#ffb347', '#9b7bff'];

  const ICON_PATHS = {
    back: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
    forward: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    reload: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/>',
    shield: '<path d="M12 3l7 3v5.5c0 4.4-2.9 7.4-7 9.5-4.1-2.1-7-5.1-7-9.5V6z"/>',
    star: '<path d="M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z"/>',
    starFill:
      '<path d="M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z" fill="currentColor"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    minus: '<path d="M5 12h14"/>',
    square: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
    restore:
      '<rect x="4" y="8" width="12" height="12" rx="1.5"/><path d="M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H16"/>',
    tabs: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 9h16"/><path d="M9 5v4"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    sliders:
      '<path d="M4 7h9"/><path d="M17 7h3"/><circle cx="15" cy="7" r="2"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="9" cy="17" r="2"/>',
    external:
      '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>',
    trash:
      '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    power: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    dotMore:
      '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
  };

  function icon(name, size = 16, strokeWidth = 1.7) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function isHttpUrl(value) {
    return /^https?:\/\//i.test(String(value || ''));
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '') || String(url || '');
    } catch {
      return String(url || '');
    }
  }

  function letterFor(text) {
    const clean = String(text || '').replace(/^www\./, '').trim();
    return (clean[0] || '?').toUpperCase();
  }

  function colorFor(text) {
    let hash = 0;
    for (const ch of String(text || '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    return TILE_COLORS[hash % TILE_COLORS.length];
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let index = -1;
    do {
      value /= 1024;
      index += 1;
    } while (value >= 1024 && index < units.length - 1);
    const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
    return `${value.toFixed(digits).replace('.', ',')} ${units[index]}`;
  }

  function formatDate(ms) {
    try {
      return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
    } catch {
      return '';
    }
  }

  function mixWithWhite(hex, amount) {
    try {
      const num = parseInt(hex.slice(1), 16);
      const r = (num >> 16) & 255;
      const g = (num >> 8) & 255;
      const b = num & 255;
      const mix = (c) => Math.round(c + (255 - c) * amount);
      return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      return hex;
    }
  }

  const FILE_KINDS = {
    doc: ['pdf', 'txt', 'md', 'doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'csv', 'ppt', 'pptx'],
    img: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'],
    arc: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'],
    media: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'mp4', 'mkv', 'mov', 'webm', 'avi'],
    code: ['js', 'ts', 'json', 'html', 'css', 'py', 'c', 'cpp', 'h', 'java', 'sh', 'bat', 'ps1', 'xml', 'yml', 'yaml', 'toml', 'jsx', 'tsx'],
  };

  function fileKind(name) {
    const dot = name.lastIndexOf('.');
    if (dot <= 0) return 'other';
    const ext = name.slice(dot + 1).toLowerCase();
    for (const [kind, list] of Object.entries(FILE_KINDS)) {
      if (list.includes(ext)) return kind;
    }
    return 'other';
  }

  function extLabel(name) {
    const dot = name.lastIndexOf('.');
    if (dot <= 0 || dot === name.length - 1) return 'DATEI';
    return name.slice(dot + 1, dot + 5).toUpperCase();
  }

  // ---------------------------------------------------------------------
  // DOM handles
  // ---------------------------------------------------------------------

  const el = {};
  const IDS = [
    'app', 'titlebar', 'tabs', 'new-tab', 'win-min', 'win-max', 'win-close',
    'nav-back', 'nav-forward', 'nav-reload', 'omnibox-form', 'omnibox', 'sec-chip',
    'shield-btn', 'shield-icon', 'shield-count', 'star-btn', 'menu-btn', 'nav-progress',
    'sidebar', 'panel', 'panel-title', 'panel-meta', 'panel-close', 'panel-body',
    'stage', 'view-host', 'popup-layer', 'sb-tab', 'sb-shield', 'sb-adblock', 'sb-clock', 'toast',
  ];

  function cacheDom() {
    for (const id of IDS) {
      const key = id.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
      el[key] = document.getElementById(id);
    }
  }

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------

  const PANEL_TITLES = {
    tabs: '// TABS',
    favorites: '// FAVORITEN',
    files: '// NEXORA DATEIEN',
    settings: '// EINSTELLUNGEN',
  };

  let S = null;
  let pendingState = null;
  let filesState = { dir: '', items: [] };
  let downloads = [];
  let info = null;
  let openPanel = null;
  let popup = null;
  let overlaySent = false;
  let omniboxDirty = false;
  let lastActiveId = null;
  let lastShieldCount = 0;
  let toastTimer = null;
  let boundsRaf = 0;
  let windowMaximized = false;
  let settingsKey = '';

  function activeTab() {
    return S ? S.tabs.find((tab) => tab.id === S.activeId) || null : null;
  }

  function isFavorite(tab) {
    return !!(tab && tab.url && S && S.favorites.some((fav) => fav.url === tab.url));
  }

  // ---------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------

  function applySettings() {
    if (!S) return;
    const accent = ACCENTS[S.settings.accent] || ACCENTS.orange;
    const root = document.documentElement;
    root.style.setProperty('--accent', accent.hex);
    root.style.setProperty('--accent-rgb', accent.rgb);
    root.style.setProperty('--accent-2', S.settings.accent === 'orange' ? '#ffb347' : mixWithWhite(accent.hex, 0.38));
    root.classList.toggle('no-scanlines', !S.settings.scanlines);
  }

  // ---------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------

  function tileColor(tab) {
    if (tab.isStart) return (ACCENTS[S.settings.accent] || ACCENTS.orange).hex;
    return colorFor(hostOf(tab.url) || tab.title);
  }

  function renderTabs() {
    if (!S) return;
    el.tabs.innerHTML = S.tabs
      .map((tab) => {
        const active = tab.id === S.activeId;
        const color = tileColor(tab);
        const letter = tab.isStart ? 'N' : letterFor(hostOf(tab.url) || tab.title);
        const favImg = !tab.isStart && tab.favicon
          ? `<img class="fav-img" src="${esc(tab.favicon)}" alt="" draggable="false">`
          : '';
        return `<div class="tab${active ? ' active' : ''}${tab.loading ? ' loading' : ''}" data-id="${tab.id}" role="tab" aria-selected="${active}" title="${esc(tab.title)}${tab.url ? ' — ' + esc(tab.url) : ''}">
          <span class="tab-fav" style="color:${color};background:color-mix(in srgb, ${color} 16%, transparent)">${esc(letter)}${favImg}</span>
          <span class="tab-title">${esc(tab.title || 'Neuer Tab')}</span>
          <button class="tab-close" data-close="${tab.id}" title="Tab schließen (Strg+W)" aria-label="Tab schließen">${icon('x', 11, 2)}</button>
        </div>`;
      })
      .join('');

    const activeEl = el.tabs.querySelector('.tab.active');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------------
  // Nav bar + status bar
  // ---------------------------------------------------------------------

  function renderNav() {
    if (!S) return;
    const tab = activeTab();
    const changed = S.activeId !== lastActiveId;
    if (changed) {
      lastActiveId = S.activeId;
      omniboxDirty = false;
      if (document.activeElement === el.omnibox) el.omnibox.blur();
    }

    el.navBack.disabled = !tab || !tab.canGoBack;
    el.navForward.disabled = !tab || !tab.canGoForward;
    el.navProgress.classList.toggle('on', !!(tab && tab.loading));

    const focused = document.activeElement === el.omnibox;
    if (changed || (!focused && !omniboxDirty)) {
      const value = tab && !tab.isStart ? tab.url || '' : '';
      if (el.omnibox.value !== value) el.omnibox.value = value;
    }
    el.omnibox.placeholder = tab && tab.isStart ? 'URL eingeben oder mit Brave suchen' : 'Adresse oder Suchbegriff';

    // Security chip
    if (tab && isHttpUrl(tab.url)) {
      const secure = /^https:\/\//i.test(tab.url);
      el.secChip.hidden = false;
      el.secChip.className = `sec-chip ${secure ? 'https' : 'http'}`;
      el.secChip.textContent = secure ? 'HTTPS' : 'HTTP';
      el.secChip.title = secure ? 'Verschlüsselte Verbindung' : 'Nicht verschlüsselte Verbindung';
    } else if (tab && tab.isStart) {
      el.secChip.hidden = false;
      el.secChip.className = 'sec-chip start';
      el.secChip.textContent = 'START';
      el.secChip.title = 'Nexora Startseite';
    } else {
      el.secChip.hidden = true;
    }

    // Favorite star
    const fav = isFavorite(tab);
    el.starBtn.disabled = !tab || tab.isStart;
    el.starBtn.classList.toggle('on', fav);
    el.starBtn.innerHTML = icon(fav ? 'starFill' : 'star', 17);
    el.starBtn.title = fav ? 'Favorit entfernen' : 'Als Favorit speichern';

    // Shield counter
    const count = tab ? tab.blocked : 0;
    el.shieldCount.textContent = String(count);
    el.shieldBtn.classList.toggle('error', !!(S.adblock && S.adblock.error));
    if (count > lastShieldCount) {
      el.shieldBtn.classList.remove('bump');
      void el.shieldBtn.offsetWidth;
      el.shieldBtn.classList.add('bump');
    }
    lastShieldCount = count;
  }

  function renderStatus() {
    if (!S) return;
    const tab = activeTab();
    const index = S.tabs.findIndex((item) => item.id === S.activeId);
    el.sbTab.textContent = `tab ${Math.max(1, index + 1)}/${Math.max(1, S.tabs.length)}`;
    el.sbShield.textContent = `schild: ${tab ? tab.blocked : 0} blockiert`;
    const ad = S.adblock || {};
    el.sbAdblock.textContent = ad.error ? 'filter: fehler' : ad.ready ? 'filter: aktiv' : 'filter: lädt…';
  }

  function tickClock() {
    if (!el.sbClock) return;
    try {
      el.sbClock.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    } catch {
      el.sbClock.textContent = '--:--';
    }
  }

  function renderWindowButtons() {
    if (!el.winMax) return;
    el.winMax.innerHTML = icon(windowMaximized ? 'restore' : 'square', 14, 1.6);
    el.winMax.title = windowMaximized ? 'Verkleinern' : 'Maximieren';
  }

  // ---------------------------------------------------------------------
  // Sidebar rail + panels
  // ---------------------------------------------------------------------

  function renderRail() {
    document.querySelectorAll('.rail-btn').forEach((btn) => {
      const active = btn.dataset.panel === openPanel;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function togglePanel(name) {
    closePopup();
    openPanel = openPanel === name ? null : name;
    el.panel.hidden = !openPanel;
    renderRail();
    if (openPanel) {
      renderPanel();
      if (openPanel === 'files') N.files.refresh();
    }
    scheduleBounds();
  }

  function openSidePanel(name) {
    closePopup();
    openPanel = name;
    el.panel.hidden = false;
    renderRail();
    renderPanel();
    if (name === 'files') N.files.refresh();
    scheduleBounds();
  }

  function renderPanel() {
    if (!openPanel || !S) {
      el.panel.hidden = true;
      return;
    }
    el.panel.hidden = false;
    el.panelTitle.textContent = PANEL_TITLES[openPanel] || '';
    if (openPanel === 'tabs') renderTabsPanel();
    else if (openPanel === 'favorites') renderFavoritesPanel();
    else if (openPanel === 'files') renderFilesPanel();
    else if (openPanel === 'settings') renderSettingsPanel();
  }

  function renderTabsPanel() {
    el.panelMeta.textContent = `${S.tabs.length} offen`;
    const rows = S.tabs
      .map((tab) => {
        const active = tab.id === S.activeId;
        const color = tileColor(tab);
        const host = tab.isStart ? 'nexora://start' : hostOf(tab.url);
        return `<div class="row${active ? ' active' : ''}" data-tab-row="${tab.id}">
          <span class="favtile" style="color:${color};background:color-mix(in srgb, ${color} 16%, transparent)">${esc(tab.isStart ? 'N' : letterFor(host))}</span>
          <div class="r-main">
            <div class="r-title">${esc(tab.title || 'Neuer Tab')}</div>
            <div class="r-sub">${esc(host)}${tab.blocked ? ` · ${tab.blocked} blockiert` : ''}</div>
          </div>
          <div class="r-actions"><button class="r-act danger" data-close-tab="${tab.id}" title="Tab schließen">${icon('x', 13, 2)}</button></div>
        </div>`;
      })
      .join('');
    el.panelBody.innerHTML = `${rows}<div class="hint-list">
      <div><kbd>Strg+T</kbd><span>neuer Tab</span></div>
      <div><kbd>Strg+W</kbd><span>Tab schließen</span></div>
      <div><kbd>Strg+Tab</kbd><span>Tab wechseln</span></div>
      <div><kbd>Strg+Shift+T</kbd><span>Tab wieder öffnen</span></div>
    </div>`;
  }

  function renderFavoritesPanel() {
    const favs = S.favorites;
    el.panelMeta.textContent = `${favs.length} ${favs.length === 1 ? 'Eintrag' : 'Einträge'}`;
    const tab = activeTab();
    const canAdd = !!(tab && !tab.isStart && tab.url);
    const rows = favs.length
      ? favs
          .map((fav, index) => {
            const color = colorFor(hostOf(fav.url));
            return `<div class="row" data-fav-row="${index}" title="${esc(fav.url)}">
              <span class="favtile" style="color:${color};background:color-mix(in srgb, ${color} 16%, transparent)">${esc(letterFor(hostOf(fav.url)))}</span>
              <div class="r-main">
                <div class="r-title">${esc(fav.title)}</div>
                <div class="r-sub">${esc(hostOf(fav.url))}</div>
              </div>
              <div class="r-actions"><button class="r-act danger" data-fav-remove="${esc(fav.url)}" title="Favorit entfernen">${icon('x', 13, 2)}</button></div>
            </div>`;
          })
          .join('')
      : `<div class="empty">Noch keine Favoriten.<br>Klicke auf ☆ in der Adressleiste, um die aktuelle Seite zu speichern.</div>`;
    el.panelBody.innerHTML = `${rows}
      <button class="btn block" data-action="fav-add-current" ${canAdd ? '' : 'disabled'}>${icon('plus', 14)} Aktuellen Tab hinzufügen</button>
      <div class="hint">Favoriten erscheinen auch auf der Startseite unter „Schnellzugriff“.</div>`;
  }

  function renderFilesPanel() {
    const count = (filesState.items || []).length;
    el.panelMeta.textContent = count ? `${count} ${count === 1 ? 'Datei' : 'Dateien'}` : '';
    el.panelBody.innerHTML = `
      <div class="dir-bar">
        <span class="dir-label">ORDNER</span>
        <span class="dir-path" title="${esc(filesState.dir)}">${esc(filesState.dir || '…')}</span>
      </div>
      <div class="btn-row">
        <button class="btn primary sm" data-action="files-import">${icon('plus', 13)} Datei hinzufügen</button>
        <button class="btn sm" data-action="files-open-dir" title="Ordner im Explorer öffnen">${icon('folder', 13)} Ordner</button>
        <button class="btn sm" data-action="files-refresh" title="Liste aktualisieren">${icon('reload', 13)}</button>
      </div>
      <div class="sec-label">DATEIEN</div>
      <div id="files-list"></div>
      <div class="sec-label">DOWNLOADS</div>
      <div id="dl-list"></div>`;
    updateFilesList();
    updateDownloadsList();
  }

  function updateFilesList() {
    const host = document.getElementById('files-list');
    if (!host) return;
    const items = filesState.items || [];
    if (!items.length) {
      host.innerHTML = `<div class="empty">Der Ordner ist leer.<br>Klicke auf „Datei hinzufügen“, um eine Datei abzulegen.</div>`;
      return;
    }
    host.innerHTML = items
      .map((item) => {
        const kind = item.isDir ? 'dir' : fileKind(item.name);
        const label = item.isDir ? 'DIR' : extLabel(item.name);
        const sub = `${item.isDir ? 'Ordner' : formatBytes(item.size)} · ${formatDate(item.mtime)}`;
        return `<div class="row" data-file-row="${esc(item.name)}" title="${esc(item.name)}">
          <span class="ftype ${kind}">${esc(label)}</span>
          <div class="r-main">
            <div class="r-title">${esc(item.name)}</div>
            <div class="r-sub">${esc(sub)}</div>
          </div>
          <div class="r-actions">
            <button class="r-act" data-file-reveal="${esc(item.name)}" title="Im Explorer zeigen">${icon('folder', 13)}</button>
            <button class="r-act danger" data-file-delete="${esc(item.name)}" title="In den Papierkorb verschieben">${icon('trash', 13)}</button>
          </div>
        </div>`;
      })
      .join('');
  }

  function updateDownloadsList() {
    const host = document.getElementById('dl-list');
    if (!host) return;
    if (!downloads.length) {
      host.innerHTML = `<div class="empty">Keine Downloads in dieser Sitzung.</div>`;
      return;
    }
    const rows = downloads
      .map((item) => {
        const pct = item.total > 0 ? Math.max(0, Math.min(100, Math.round((item.received / item.total) * 100))) : item.state === 'completed' ? 100 : 0;
        let status = '';
        let cls = '';
        if (item.state === 'progress') {
          status = item.total > 0 ? `lädt … ${pct} % · ${formatBytes(item.received)} / ${formatBytes(item.total)}` : `lädt … ${formatBytes(item.received)}`;
        } else if (item.state === 'completed') {
          status = `fertig · ${formatBytes(item.total || item.received)}`;
          cls = ' ok';
        } else if (item.state === 'cancelled') {
          status = 'abgebrochen';
          cls = ' err';
        } else {
          status = 'fehlgeschlagen';
          cls = ' err';
        }
        const bar = item.state === 'progress' ? `<div class="dl-bar"><i style="width:${item.total > 0 ? pct : 15}%"></i></div>` : '';
        return `<div class="dl-row">
          <div class="dl-top">
            <span class="ftype ${item.state === 'completed' ? 'code' : 'other'}">${icon(item.state === 'completed' ? 'check' : 'download', 13)}</span>
            <div class="r-main" data-dl-row="${item.id}" title="${esc(item.savePath || item.filename)}">
              <div class="dl-name">${esc(item.filename)}</div>
              <div class="dl-status${cls}">${esc(status)}</div>
            </div>
            <div class="r-actions" style="opacity:1">
              <button class="r-act" data-dl-reveal="${item.id}" title="Im Explorer zeigen">${icon('folder', 13)}</button>
            </div>
          </div>
          ${bar}
        </div>`;
      })
      .join('');
    const hasFinished = downloads.some((item) => item.state !== 'progress');
    host.innerHTML = `${rows}${hasFinished ? `<button class="btn ghost sm block" data-action="dl-clear">Erledigte entfernen</button>` : ''}`;
  }

  function settingsSignature() {
    // Only rebuild the settings panel for real setting/adblock/browser-status changes, not for every blocked request.
    return JSON.stringify([
      S.settings,
      S.adblock.ready,
      S.adblock.error,
      S.browser ? [!!S.browser.supported, !!S.browser.canRegister, !!S.browser.isDefault] : null,
    ]);
  }

  function renderSettingsPanel() {
    if (!S) return;
    settingsKey = settingsSignature();
    el.panelMeta.textContent = `nexora v${info ? info.version : '1.0.2'}`;
    const scan = !!S.settings.scanlines;
    const accentKey = S.settings.accent;
    const swatches = Object.entries(ACCENTS)
      .map(
        ([key, a]) =>
          `<button class="swatch${key === accentKey ? ' sel' : ''}" data-accent="${key}" style="--sw:${a.hex};--sw-rgb:${a.rgb}" title="Akzentfarbe ${esc(a.name)}"><span class="dot"></span>${esc(a.name)}</button>`,
      )
      .join('');
    const ad = S.adblock || {};
    const listNames = (ad.lists || []).join(', ');
    const browser = S.browser || {};
    const browserCard = browser.supported
      ? `<div class="sec-label">STANDARDBROWSER</div>
        <div class="set-card">
          <div>
            <div class="set-name">Standardbrowser${browser.isDefault ? ' <span class="set-badge">AKTIV</span>' : ''}</div>
            <div class="set-desc">${browser.isDefault ? 'Nexora Browser ist als Standardbrowser eingetragen.' : browser.canRegister ? 'In den Windows-Einstellungen Nexora Browser als Standardbrowser auswählen.' : 'Nur in der installierten oder portablen Version verfügbar.'}</div>
          </div>
          <button class="btn ${browser.isDefault ? '' : 'primary'} sm" data-action="set-default-browser" ${browser.canRegister ? '' : 'disabled'}>${browser.isDefault ? 'Ändern' : 'Festlegen'}</button>
        </div>`
      : '';
    el.panelBody.innerHTML = `
      ${browserCard}
      <div class="sec-label">DARSTELLUNG</div>
      <div class="set-card">
        <div>
          <div class="set-name">CRT-Scanlines</div>
          <div class="set-desc">Feine Zeilen über dem Browser-Rahmen. Webseiten bleiben klar.</div>
        </div>
        <button class="switch${scan ? ' on' : ''}" data-action="toggle-scanlines" role="switch" aria-checked="${scan}" aria-label="CRT-Scanlines"><span class="knob"></span></button>
      </div>
      <div class="sec-label">AKZENTFARBE</div>
      <div class="swatches">${swatches}</div>
      <div class="sec-label">SYSTEM</div>
      <div class="info-card">
        <div class="info-row"><span>Browser</span><b>Nexora ${esc(info ? info.version : '1.0.2')}</b></div>
        <div class="info-row"><span>Engine</span><b>Chromium ${esc(info ? info.chrome : '')}</b></div>
        <div class="info-row"><span>Laufzeit</span><b>Electron ${esc(info ? info.electron : '')}</b></div>
        <div class="info-row"><span>Werbeblocker</span><b class="${ad.error ? '' : 'ok'}">${ad.error ? 'nicht geladen' : ad.ready ? 'aktiv' : 'lädt …'}</b></div>
        <div class="info-row"><span>Filterlisten</span><b title="${esc(listNames)}">${esc(listNames)}</b></div>
        <div class="info-row"><span>Blockiert gesamt</span><b id="adblock-total">${Number(ad.totalBlocked) || 0}</b></div>
      </div>
      <button class="btn ghost sm block" data-ext="${esc(ad.listsUrl || 'https://github.com/brave/adblock-lists')}">${icon('external', 13)} Brave-Filterlisten auf GitHub öffnen</button>
      <div class="hint">Der Werbeblocker nutzt die offenen Filterlisten von Brave (<b>brave/adblock-lists</b>) sowie EasyList und EasyPrivacy. Die Filter werden alle 3 Tage aktualisiert.</div>`;
  }

  // ---------------------------------------------------------------------
  // Popups (shield + menu)
  // ---------------------------------------------------------------------

  function syncOverlay() {
    const should = !!popup;
    if (should === overlaySent) return;
    overlaySent = should;
    N.view.setOverlay(should);
  }

  function closePopup() {
    if (!popup) return;
    popup = null;
    el.popupLayer.hidden = true;
    el.popupLayer.innerHTML = '';
    syncOverlay();
  }

  function openPopup(name) {
    if (popup === name) {
      closePopup();
      return;
    }
    popup = name;
    renderPopup();
    syncOverlay();
  }

  function renderPopup() {
    if (!popup || !S) {
      el.popupLayer.hidden = true;
      el.popupLayer.innerHTML = '';
      return;
    }
    const tab = activeTab();
    let html = `<div class="popup-backdrop" data-action="close-popup"></div>`;

    if (popup === 'shield') {
      const ad = S.adblock || {};
      const badge = ad.error
        ? '<span class="badge err">FEHLER</span>'
        : ad.ready
          ? '<span class="badge ok">AKTIV</span>'
          : '<span class="badge wait">LÄDT</span>';
      const count = tab ? tab.blocked : 0;
      const note = ad.error
        ? 'Die Filter konnten nicht geladen werden. Surfen funktioniert, aber ohne Werbeblocker.'
        : 'Offene Filterlisten von Brave (brave/adblock-lists) und EasyList/EasyPrivacy. Aktualisierung alle 3 Tage.';
      html += `<div class="popup anchor-shield" role="dialog" aria-label="Schutzschild">
        <div class="popup-head">${icon('shield', 17)} SCHUTZSCHILD ${badge}</div>
        <div class="shield-big"><span class="num">${count}</span><span class="lbl">Werbung &amp; Tracker<br>auf diesem Tab blockiert</span></div>
        <div class="popup-rows">
          <div><span>Status</span><b>${ad.error ? 'Filter nicht geladen' : ad.ready ? 'Filter aktiv' : 'Filter werden geladen …'}</b></div>
          <div><span>Quellen</span><b>${esc((ad.lists || []).join(' · '))}</b></div>
          <div><span>Gesamt blockiert</span><b>${Number(ad.totalBlocked) || 0}</b></div>
        </div>
        <div class="popup-note">${esc(note)}</div>
        <button class="btn ghost sm" data-ext="${esc(ad.listsUrl || 'https://github.com/brave/adblock-lists')}">Brave-Filterlisten öffnen ↗</button>
      </div>`;
    } else if (popup === 'menu') {
      const canStar = !!(tab && !tab.isStart && tab.url);
      const fav = isFavorite(tab);
      html += `<div class="popup anchor-menu" role="menu" aria-label="Menü">
        <button class="menu-item" data-menu="new-tab">${icon('plus', 15)} Neuer Tab <span class="k">Strg+T</span></button>
        <button class="menu-item" data-menu="focus-address">${icon('search', 15)} Adresse eingeben <span class="k">Strg+L</span></button>
        <button class="menu-item" data-menu="reload">${icon('reload', 15)} Neu laden <span class="k">Strg+R</span></button>
        <button class="menu-item" data-menu="add-favorite" ${canStar ? '' : 'disabled'}>${icon('star', 15)} ${fav ? 'Favorit entfernen' : 'Als Favorit speichern'}</button>
        <div class="menu-sep"></div>
        <button class="menu-item" data-menu="open-files">${icon('folder', 15)} Nexora Dateien</button>
        <button class="menu-item" data-menu="open-settings">${icon('sliders', 15)} Einstellungen</button>
        <div class="menu-sep"></div>
        <div class="menu-caption">NEXORA BROWSER ${esc(info ? info.version : '1.0.2')} // CHROMIUM ${esc(info ? info.chrome : '')}</div>
        <button class="menu-item danger" data-menu="quit">${icon('power', 15)} Beenden</button>
      </div>`;
    }

    el.popupLayer.innerHTML = html;
    el.popupLayer.hidden = false;
  }

  // ---------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------

  function focusOmnibox() {
    el.omnibox.focus();
    el.omnibox.select();
  }

  async function toggleCurrentFavorite() {
    const tab = activeTab();
    if (!tab || tab.isStart || !tab.url) return;
    const added = await N.favorites.toggle({ url: tab.url, title: tab.title || hostOf(tab.url) });
    showToast(added ? '★ Zu Favoriten hinzugefügt' : 'Favorit entfernt');
  }

  function handleMenu(action) {
    switch (action) {
      case 'new-tab':
        N.tabs.create();
        break;
      case 'focus-address':
        focusOmnibox();
        break;
      case 'reload':
        if (S) N.tabs.reload(S.activeId);
        break;
      case 'add-favorite':
        toggleCurrentFavorite();
        break;
      case 'open-files':
        openSidePanel('files');
        break;
      case 'open-settings':
        openSidePanel('settings');
        break;
      case 'quit':
        N.window.close();
        break;
      default:
        break;
    }
  }

  function showToast(message, kind = '') {
    el.toast.textContent = message;
    el.toast.className = `show${kind === 'err' ? ' err' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.className = '';
    }, 2300);
  }

  async function onPanelClick(event) {
    const btn = event.target.closest('button');

    if (!btn) {
      const tabRow = event.target.closest('[data-tab-row]');
      if (tabRow) {
        N.tabs.activate(Number(tabRow.dataset.tabRow));
        return;
      }
      const favRow = event.target.closest('[data-fav-row]');
      if (favRow && S) {
        const fav = S.favorites[Number(favRow.dataset.favRow)];
        if (fav) N.tabs.navigate(fav.url);
        return;
      }
      const fileRow = event.target.closest('[data-file-row]');
      if (fileRow) {
        N.files.open(fileRow.dataset.fileRow);
        return;
      }
      const dlRow = event.target.closest('[data-dl-row]');
      if (dlRow) {
        N.downloads.open(Number(dlRow.dataset.dlRow));
      }
      return;
    }

    const ds = btn.dataset;
    if (ds.closeTab != null) {
      N.tabs.close(Number(ds.closeTab));
      return;
    }
    if (ds.favRemove != null) {
      N.favorites.remove(ds.favRemove);
      return;
    }
    if (ds.fileReveal) {
      N.files.reveal(ds.fileReveal);
      return;
    }
    if (ds.fileDelete) {
      const removed = await N.files.remove(ds.fileDelete);
      if (removed) showToast('Datei in den Papierkorb verschoben');
      return;
    }
    if (ds.dlOpen != null) {
      N.downloads.open(Number(ds.dlOpen));
      return;
    }
    if (ds.dlReveal != null) {
      N.downloads.reveal(Number(ds.dlReveal));
      return;
    }
    if (ds.ext) {
      N.external(ds.ext);
      return;
    }
    if (ds.accent) {
      N.settings.set({ accent: ds.accent });
      return;
    }

    switch (ds.action) {
      case 'fav-add-current':
        await toggleCurrentFavorite();
        break;
      case 'files-import': {
        const count = await N.files.import();
        if (count > 0) showToast(`${count} ${count === 1 ? 'Datei' : 'Dateien'} hinzugefügt`);
        break;
      }
      case 'files-open-dir':
        N.files.openDir();
        break;
      case 'files-refresh':
        N.files.refresh();
        break;
      case 'dl-clear':
        N.downloads.clear();
        break;
      case 'toggle-scanlines':
        if (S) N.settings.set({ scanlines: !S.settings.scanlines });
        break;
      case 'set-default-browser': {
        const result = N.browser ? await N.browser.openDefaultSettings() : null;
        if (result && result.ok) showToast('Windows-Einstellungen geöffnet');
        else showToast('Windows-Einstellungen konnten nicht geöffnet werden', 'err');
        break;
      }
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------
  // Incoming updates
  // ---------------------------------------------------------------------

  function onState(state) {
    if (!state) return;
    if (!S) {
      pendingState = state;
      return;
    }
    S = state;
    applySettings();
    renderTabs();
    renderNav();
    renderStatus();
    renderRail();

    if (popup) renderPopup();

    if (openPanel === 'tabs') {
      renderTabsPanel();
    } else if (openPanel === 'favorites') {
      renderFavoritesPanel();
    } else if (openPanel === 'settings') {
      if (settingsSignature() !== settingsKey) {
        renderSettingsPanel();
      } else {
        const total = document.getElementById('adblock-total');
        if (total) total.textContent = String(Number(S.adblock.totalBlocked) || 0);
      }
    } else if (openPanel === 'files') {
      const count = (filesState.items || []).length;
      el.panelMeta.textContent = count ? `${count} ${count === 1 ? 'Datei' : 'Dateien'}` : '';
    }
  }

  function onFiles(payload) {
    filesState = payload && Array.isArray(payload.items) ? payload : { dir: '', items: [] };
    if (openPanel === 'files') {
      const count = filesState.items.length;
      el.panelMeta.textContent = count ? `${count} ${count === 1 ? 'Datei' : 'Dateien'}` : '';
      const dirPath = el.panelBody.querySelector('.dir-path');
      if (dirPath) {
        dirPath.textContent = filesState.dir || '…';
        dirPath.title = filesState.dir || '';
      }
      updateFilesList();
    }
  }

  function onDownloads(list) {
    if (!Array.isArray(list)) return;
    downloads = list;
    if (openPanel === 'files') updateDownloadsList();
  }

  // ---------------------------------------------------------------------
  // View bounds
  // ---------------------------------------------------------------------

  function scheduleBounds() {
    if (boundsRaf) return;
    boundsRaf = requestAnimationFrame(() => {
      boundsRaf = 0;
      const rect = el.viewHost.getBoundingClientRect();
      N.view.setBounds({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
    });
  }

  // ---------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------

  function bindEvents() {
    // Title bar
    el.newTab.addEventListener('click', () => N.tabs.create());
    el.winMin.addEventListener('click', () => N.window.minimize());
    el.winMax.addEventListener('click', () => N.window.toggleMaximize());
    el.winClose.addEventListener('click', () => N.window.close());

    el.tabs.addEventListener('click', (event) => {
      const closeBtn = event.target.closest('.tab-close');
      if (closeBtn) {
        event.stopPropagation();
        N.tabs.close(Number(closeBtn.dataset.close));
        return;
      }
      const tabEl = event.target.closest('.tab');
      if (tabEl) N.tabs.activate(Number(tabEl.dataset.id));
    });
    el.tabs.addEventListener('mousedown', (event) => {
      if (event.button === 1) event.preventDefault();
    });
    el.tabs.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const tabEl = event.target.closest('.tab');
      if (tabEl) {
        event.preventDefault();
        N.tabs.close(Number(tabEl.dataset.id));
      }
    });
    // Favicons that fail to load fall back to the letter tile.
    el.tabs.addEventListener(
      'error',
      (event) => {
        const target = event.target;
        if (target && target.classList && target.classList.contains('fav-img')) target.remove();
      },
      true,
    );

    // Nav bar
    el.navBack.addEventListener('click', () => S && N.tabs.back(S.activeId));
    el.navForward.addEventListener('click', () => S && N.tabs.forward(S.activeId));
    el.navReload.addEventListener('click', () => S && N.tabs.reload(S.activeId));
    el.shieldBtn.addEventListener('click', () => openPopup('shield'));
    el.menuBtn.addEventListener('click', () => openPopup('menu'));
    el.starBtn.addEventListener('click', () => toggleCurrentFavorite());

    el.omniboxForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = el.omnibox.value.trim();
      if (!value) return;
      omniboxDirty = false;
      el.omnibox.blur();
      N.tabs.navigate(value, S ? S.activeId : undefined);
    });
    el.omnibox.addEventListener('input', () => {
      omniboxDirty = true;
    });
    el.omnibox.addEventListener('focus', () => {
      setTimeout(() => {
        try {
          el.omnibox.select();
        } catch {
          /* ignore */
        }
      }, 0);
    });
    el.omnibox.addEventListener('blur', () => {
      omniboxDirty = false;
      renderNav();
    });
    el.omnibox.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        omniboxDirty = false;
        el.omnibox.blur();
        renderNav();
      }
    });

    // Sidebar
    document.querySelectorAll('.rail-btn').forEach((btn) => {
      btn.addEventListener('click', () => togglePanel(btn.dataset.panel));
    });
    el.panelClose.addEventListener('click', () => togglePanel(openPanel));
    el.panelBody.addEventListener('click', onPanelClick);

    // Popups
    el.popupLayer.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="close-popup"]')) {
        closePopup();
        return;
      }
      const ext = event.target.closest('[data-ext]');
      if (ext) {
        N.external(ext.dataset.ext);
        return;
      }
      const item = event.target.closest('[data-menu]');
      if (item) {
        const action = item.dataset.menu;
        closePopup();
        handleMenu(action);
      }
    });

    // Keys handled inside the browser frame (web pages use main-process shortcuts)
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (popup) closePopup();
        else if (openPanel && event.target === document.body) togglePanel(openPanel);
      }
    });
  }

  function initStatic() {
    cacheDom();
    el.newTab.innerHTML = icon('plus', 17);
    el.winMin.innerHTML = icon('minus', 14, 1.6);
    el.winClose.innerHTML = icon('x', 15, 1.6);
    el.navBack.innerHTML = icon('back', 17);
    el.navForward.innerHTML = icon('forward', 17);
    el.navReload.innerHTML = icon('reload', 16);
    el.shieldIcon.innerHTML = icon('shield', 16);
    el.starBtn.innerHTML = icon('star', 17);
    el.menuBtn.innerHTML = icon('dotMore', 17);
    el.panelClose.innerHTML = icon('x', 14, 2);

    const railDefs = {
      tabs: { icon: 'tabs', label: 'Tabs' },
      favorites: { icon: 'bookmark', label: 'Favoriten' },
      files: { icon: 'folder', label: 'Dateien' },
      settings: { icon: 'sliders', label: 'Optionen' },
    };
    document.querySelectorAll('.rail-btn').forEach((btn) => {
      const def = railDefs[btn.dataset.panel];
      if (!def) return;
      btn.innerHTML = `${icon(def.icon, 18)}<span>${def.label}</span>`;
    });

    renderWindowButtons();

    const observer = new ResizeObserver(() => scheduleBounds());
    observer.observe(el.viewHost);
    window.addEventListener('resize', scheduleBounds);
  }

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  async function boot() {
    initStatic();
    bindEvents();

    N.onState(onState);
    N.onFiles(onFiles);
    N.onDownloads(onDownloads);
    N.onWindowState((state) => {
      windowMaximized = !!(state && state.maximized);
      renderWindowButtons();
    });
    N.onFocusAddress(() => focusOmnibox());
    N.onClosePopups(() => closePopup());

    tickClock();
    setInterval(tickClock, 10000);

    try {
      const data = await N.init();
      if (!data) return;
      info = data.info;
      filesState = data.files || { dir: '', items: [] };
      downloads = data.downloads || [];
      S = pendingState || data.state;
      windowMaximized = !!(S.window && S.window.maximized);
      renderWindowButtons();
      applySettings();
      renderTabs();
      renderNav();
      renderStatus();
      renderRail();
      if (openPanel) renderPanel();
      scheduleBounds();
      document.body.classList.add('ready');
      setTimeout(scheduleBounds, 60);
    } catch (error) {
      console.error('Nexora init failed', error);
      document.body.classList.add('ready');
      showToast('Start fehlgeschlagen: ' + (error && error.message ? error.message : error), 'err');
    }
  }

  boot();
})();
