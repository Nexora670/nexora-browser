'use strict';

// Nexora Browser – start page (new tab). Talks to the main process through
// window.nexoraPage (see electron/page-preload.js).
(() => {
  const N = window.nexoraPage;

  const ACCENTS = {
    orange: { hex: '#ff6b1a', rgb: '255, 107, 26' },
    cyan: { hex: '#4dd0ff', rgb: '77, 208, 255' },
    gruen: { hex: '#7dff9b', rgb: '125, 255, 155' },
    pink: { hex: '#ff5c8a', rgb: '255, 92, 138' },
    amber: { hex: '#ffb347', rgb: '255, 179, 71' },
    violett: { hex: '#9b7bff', rgb: '155, 123, 255' },
  };

  const TILE_COLORS = ['#ff6b1a', '#4dd0ff', '#7dff9b', '#ff5c8a', '#ffb347', '#9b7bff'];

  const BOOT_LINES = [
    'initialisiere nexora-kern',
    'lade favoriten, tabs, filter',
    'verbinde schutzschild',
    'bereit. viel spaß im web.',
  ];

  const TICKER_PARTS = [
    'NEXORA BROWSER',
    'CHROMIUM-ENGINE',
    'BRAVE FILTERLISTEN',
    'WERBEBLOCKER AN',
    'EIN TERMINAL FÜR DAS WEB',
    'STRG+T NEUER TAB',
    'EST. 2026',
  ];

  const $ = (id) => document.getElementById(id);

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '') || String(url);
    } catch {
      return String(url || '');
    }
  }

  function colorFor(text) {
    let hash = 0;
    for (const ch of String(text || '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    return TILE_COLORS[hash % TILE_COLORS.length];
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

  // ---------------------------------------------------------------------
  // Settings (accent color + scanlines), live-updated from the browser
  // ---------------------------------------------------------------------

  function applySettings(next) {
    const merged = Object.assign({ scanlines: true, accent: 'orange' }, next || {});
    const accent = ACCENTS[merged.accent] || ACCENTS.orange;
    const root = document.documentElement;
    root.style.setProperty('--accent', accent.hex);
    root.style.setProperty('--accent-rgb', accent.rgb);
    root.style.setProperty('--accent-2', merged.accent === 'orange' ? '#ffb347' : mixWithWhite(accent.hex, 0.38));
    root.classList.toggle('no-scanlines', !merged.scanlines);
  }

  // ---------------------------------------------------------------------
  // Clock
  // ---------------------------------------------------------------------

  function tickClock() {
    const clock = $('clock');
    if (!clock) return;
    try {
      clock.textContent = new Date().toLocaleTimeString('de-DE', { hour12: false });
    } catch {
      clock.textContent = '--:--:--';
    }
  }

  // ---------------------------------------------------------------------
  // Boot console
  // ---------------------------------------------------------------------

  function renderBoot() {
    const host = $('boot');
    host.textContent = '';
    BOOT_LINES.forEach((text, index) => {
      const isFinal = index === BOOT_LINES.length - 1;
      const line = document.createElement('div');
      line.className = `boot-line${isFinal ? ' final' : ''}`;
      line.style.animationDelay = `${0.12 + index * 0.17}s`;

      const prompt = document.createElement('span');
      prompt.className = 'p';
      prompt.textContent = '> ';
      line.appendChild(prompt);

      if (isFinal) {
        line.appendChild(document.createTextNode(text + ' '));
        const cursor = document.createElement('span');
        cursor.className = 'cursor';
        line.appendChild(cursor);
      } else {
        line.appendChild(document.createTextNode(text + ' … '));
        const ok = document.createElement('span');
        ok.className = 'ok';
        ok.textContent = 'ok';
        line.appendChild(ok);
      }
      host.appendChild(line);
    });
  }

  // ---------------------------------------------------------------------
  // Quick links (favorites)
  // ---------------------------------------------------------------------

  function renderQuick(favorites) {
    const host = $('quick');
    host.textContent = '';
    const list = Array.isArray(favorites) ? favorites.filter((fav) => fav && typeof fav.url === 'string') : [];

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'quick-empty';
      empty.textContent = 'Noch keine Favoriten. Drücke ☆ in der Adressleiste, um eine Seite zu speichern.';
      host.appendChild(empty);
      return;
    }

    for (const fav of list) {
      const hostName = hostOf(fav.url);
      const color = colorFor(hostName);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qlink';
      btn.title = fav.url;

      const tile = document.createElement('span');
      tile.className = 'qtile';
      tile.textContent = (hostName[0] || '?').toUpperCase();
      tile.style.background = color;
      tile.style.color = '#0d0a08';

      const text = document.createElement('span');
      text.className = 'qtext';
      const name = document.createElement('span');
      name.className = 'qname';
      name.textContent = fav.title || hostName;
      const hostLabel = document.createElement('span');
      hostLabel.className = 'qhost';
      hostLabel.textContent = hostName;
      text.appendChild(name);
      text.appendChild(hostLabel);

      btn.appendChild(tile);
      btn.appendChild(text);
      btn.addEventListener('click', () => {
        if (N) N.navigate(fav.url);
      });
      host.appendChild(btn);
    }
  }

  // ---------------------------------------------------------------------
  // Ticker
  // ---------------------------------------------------------------------

  function renderTicker() {
    const track = $('ticker');
    if (!track) return;
    const text = TICKER_PARTS.join('  //  ') + '  //  ';
    for (let i = 0; i < 2; i += 1) {
      const span = document.createElement('span');
      span.textContent = text;
      track.appendChild(span);
    }
  }

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  function boot() {
    renderBoot();
    renderTicker();
    tickClock();
    setInterval(tickClock, 1000);

    const form = $('search-form');
    const input = $('q');

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value || !N) return;
      N.navigate(value);
    });

    if (N) {
      N.onSettings((next) => applySettings(next));
      N.onFavorites((next) => renderQuick(next));
      N.getState()
        .then((state) => {
          if (!state) return;
          applySettings(state.settings);
          renderQuick(state.favorites);
        })
        .catch(() => {
          renderQuick([]);
        });
    } else {
      renderQuick([]);
    }

    input.focus();
  }

  boot();
})();
