'use strict';

// Nexora Browser – main process.
// Chromium engine via Electron, Brave's open-source filter lists for the ad blocker.

const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, dialog, Menu, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const {
  ensureWindowsBrowserRegistration,
  extractBrowserUrls,
  getDefaultAppsSettingsUrl,
  isWindowsDefaultBrowser,
} = require('./default-browser');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SRC_DIR = path.join(__dirname, '..', 'src');
const START_FILE = path.join(SRC_DIR, 'start.html');
const ERROR_FILE = path.join(SRC_DIR, 'error.html');
const CHROME_PRELOAD = path.join(__dirname, 'preload.js');
const PAGE_PRELOAD = path.join(__dirname, 'page-preload.js');
// Windows uses the multi-size .ico, other platforms use the PNG.
const ICON_FILE = path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

const SEARCH_URL = 'https://search.brave.com/search?q=';
const BRAVE_LISTS_URL = 'https://github.com/brave/adblock-lists';

const ACCENTS = {
  orange: '#ff6b1a',
  cyan: '#4dd0ff',
  gruen: '#7dff9b',
  pink: '#ff5c8a',
  amber: '#ffb347',
  violett: '#9b7bff',
};

const DEFAULT_SETTINGS = { scanlines: true, accent: 'orange' };

const DEFAULT_FAVORITES = [
  { title: 'Brave', url: 'https://brave.com/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Wikipedia', url: 'https://de.wikipedia.org/' },
  { title: 'YouTube', url: 'https://www.youtube.com/' },
];

// Brave's own open-source filter lists plus EasyList / EasyPrivacy.
const ADBLOCK_SOURCES = [
  { name: 'Brave Specific', url: 'https://cdn.jsdelivr.net/gh/brave/adblock-lists@master/brave-lists/brave-specific.txt' },
  { name: 'Brave Social', url: 'https://cdn.jsdelivr.net/gh/brave/adblock-lists@master/brave-lists/brave-social.txt' },
  { name: 'EasyList', url: 'https://cdn.jsdelivr.net/gh/ghostery/adblocker@master/packages/adblocker/assets/easylist/easylist.txt' },
  { name: 'EasyPrivacy', url: 'https://cdn.jsdelivr.net/gh/ghostery/adblocker@master/packages/adblocker/assets/easylist/easyprivacy.txt' },
];
const ADBLOCK_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Paths (inside the app's own user data folder)
// ---------------------------------------------------------------------------

const DATA_DIR = app.getPath('userData');
const FILES_DIR = path.join(DATA_DIR, 'Nexora Dateien');
const FAVORITES_FILE = path.join(DATA_DIR, 'favorites.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const BLOCKER_CACHE = path.join(DATA_DIR, 'blocker-engine.bin');

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------

let win = null;
let overlayOpen = false;
let chromeBounds = { x: 0, y: 0, width: 0, height: 0 };

const tabs = new Map();
const tabOrder = [];
let activeTabId = null;
let nextTabId = 1;
const tabByWcId = new Map();
const closedStack = [];

let favorites = [];
let settings = { ...DEFAULT_SETTINGS };

const adblock = { ready: false, error: null, totalBlocked: 0, blocker: null };

const downloads = [];
let downloadSeq = 0;

let browserStatus = {
  supported: process.platform === 'win32',
  canRegister: false,
  isDefault: false,
};
let lastBrowserRefreshAt = 0;

const STATE_DELAY = 30;
let stateTimer = null;
let downloadsTimer = null;
let filesTimer = null;
let filesWatcher = null;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function log(...args) {
  console.log('[nexora]', ...args);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    log('write failed:', file, error.message);
  }
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ''));
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || url;
  } catch {
    return String(url || '');
  }
}

function isStartPageUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'file:' && parsed.pathname.toLowerCase().endsWith('/src/start.html');
  } catch {
    return false;
  }
}

function isErrorPageUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'file:' && parsed.pathname.toLowerCase().endsWith('/src/error.html');
  } catch {
    return false;
  }
}

function normalizeInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;

  if (/^https?:\/\//i.test(text)) {
    try {
      return new URL(text).href;
    } catch {
      return SEARCH_URL + encodeURIComponent(text);
    }
  }

  if (/^localhost(:\d+)?([/?#].*)?$/i.test(text)) return 'http://' + text;

  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#].*)?$/.test(text)) return 'http://' + text;

  if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(text) && !/\s/.test(text)) {
    try {
      return new URL('https://' + text).href;
    } catch {
      /* fall through to search */
    }
  }

  return SEARCH_URL + encodeURIComponent(text);
}

function ensureFilesDir() {
  try {
    fs.mkdirSync(FILES_DIR, { recursive: true });
  } catch (error) {
    log('could not create files dir:', error.message);
  }
}

function safeFilePath(name) {
  if (typeof name !== 'string') return null;
  if (!name || name === '.' || name === '..') return null;
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) return null;
  if (path.basename(name) !== name) return null;
  const full = path.join(FILES_DIR, name);
  if (path.dirname(full) !== FILES_DIR) return null;
  return full;
}

function fileExists(file) {
  try {
    fs.accessSync(file);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Settings & favorites
// ---------------------------------------------------------------------------

function loadSettings() {
  const raw = readJson(SETTINGS_FILE, {});
  const merged = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  settings = {
    scanlines: merged.scanlines !== false,
    accent: Object.prototype.hasOwnProperty.call(ACCENTS, merged.accent) ? merged.accent : 'orange',
  };
}

function loadFavorites() {
  const raw = readJson(FAVORITES_FILE, null);
  if (Array.isArray(raw)) {
    favorites = raw
      .filter((item) => item && typeof item.url === 'string' && isHttpUrl(item.url))
      .map((item) => ({ title: String(item.title || hostOf(item.url)).slice(0, 120), url: item.url }))
      .slice(0, 100);
  } else {
    favorites = DEFAULT_FAVORITES.map((item) => ({ ...item }));
    writeJson(FAVORITES_FILE, favorites);
  }
}

// ---------------------------------------------------------------------------
// File helpers (Nexora Dateien)
// ---------------------------------------------------------------------------

async function listFilesPayload() {
  ensureFilesDir();
  const items = [];
  try {
    const entries = await fsp.readdir(FILES_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      try {
        const stat = await fsp.stat(path.join(FILES_DIR, entry.name));
        items.push({ name: entry.name, isDir: entry.isDirectory(), size: stat.size, mtime: stat.mtimeMs });
      } catch {
        /* file vanished while listing */
      }
    }
  } catch (error) {
    log('files listing failed:', error.message);
  }
  items.sort((a, b) => b.mtime - a.mtime);
  return { dir: FILES_DIR, items };
}

async function importFiles() {
  if (!win || win.isDestroyed()) return 0;
  ensureFilesDir();
  const result = await dialog.showOpenDialog(win, {
    title: 'Dateien zu Nexora Dateien hinzufügen',
    buttonLabel: 'Hinzufügen',
    properties: ['openFile', 'multiSelections'],
  });
  if (result.canceled || !result.filePaths.length) return 0;
  let copied = 0;
  for (const source of result.filePaths) {
    const base = path.basename(source);
    const ext = path.extname(base);
    const stem = base.slice(0, base.length - ext.length);
    let destination = path.join(FILES_DIR, base);
    let counter = 1;
    while (fs.existsSync(destination)) {
      destination = path.join(FILES_DIR, `${stem} (${counter})${ext}`);
      counter += 1;
    }
    try {
      await fsp.copyFile(source, destination);
      copied += 1;
    } catch (error) {
      log('file copy failed:', base, error.message);
    }
  }
  return copied;
}

function broadcastFiles() {
  if (!win || win.isDestroyed()) return;
  listFilesPayload().then((payload) => {
    if (win && !win.isDestroyed()) win.webContents.send('files', payload);
  });
}

function scheduleFilesBroadcast() {
  if (filesTimer) return;
  filesTimer = setTimeout(() => {
    filesTimer = null;
    broadcastFiles();
  }, 150);
}

function watchFilesDir() {
  ensureFilesDir();
  try {
    filesWatcher = fs.watch(FILES_DIR, () => scheduleFilesBroadcast());
    filesWatcher.on('error', () => {});
  } catch (error) {
    log('file watching not available:', error.message);
  }
}

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------

function serializeDownloads() {
  return downloads.map((item) => ({
    id: item.id,
    filename: item.filename,
    savePath: item.savePath,
    received: item.received,
    total: item.total,
    state: item.state,
    startedAt: item.startedAt,
  }));
}

function broadcastDownloads() {
  if (win && !win.isDestroyed()) win.webContents.send('downloads', serializeDownloads());
}

function scheduleDownloadsBroadcast(delay = 120) {
  if (downloadsTimer) return;
  downloadsTimer = setTimeout(() => {
    downloadsTimer = null;
    broadcastDownloads();
  }, delay);
}

function onWillDownload(_event, item) {
  const id = ++downloadSeq;
  const entry = {
    id,
    filename: item.getFilename(),
    savePath: '',
    received: 0,
    total: item.getTotalBytes(),
    state: 'progress',
    startedAt: Date.now(),
  };
  downloads.unshift(entry);
  if (downloads.length > 60) {
    for (let i = downloads.length - 1; i >= 0 && downloads.length > 60; i -= 1) {
      if (downloads[i].state !== 'progress') downloads.splice(i, 1);
    }
  }

  const update = () => {
    try {
      entry.filename = item.getFilename() || entry.filename;
      entry.savePath = item.getSavePath() || entry.savePath;
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
    } catch {
      /* download item already gone */
    }
  };

  item.on('updated', (_e, state) => {
    update();
    entry.state = state === 'interrupted' ? 'interrupted' : 'progress';
    scheduleDownloadsBroadcast();
  });

  item.on('done', (_e, state) => {
    update();
    entry.state = state; // 'completed' | 'cancelled' | 'interrupted'
    scheduleDownloadsBroadcast(0);
  });

  scheduleDownloadsBroadcast(0);
}

// ---------------------------------------------------------------------------
// Ad blocker (Brave filter lists + EasyList / EasyPrivacy)
// ---------------------------------------------------------------------------

async function loadBlockerEngine() {
  const { ElectronBlocker } = require('@ghostery/adblocker-electron');

  // 1. Fresh cache: load instantly and skip the network.
  try {
    const stat = await fsp.stat(BLOCKER_CACHE);
    if (Date.now() - stat.mtimeMs < ADBLOCK_MAX_AGE_MS) {
      const buffer = await fsp.readFile(BLOCKER_CACHE);
      const cached = ElectronBlocker.deserialize(new Uint8Array(buffer));
      log('adblock: loaded from cache');
      return cached;
    }
  } catch {
    /* no usable cache yet */
  }

  // 2. Download and parse the open-source lists.
  const listFetch = (input, init) =>
    fetch(input, { ...(init || {}), headers: { 'user-agent': 'NexoraBrowser/1.0 (adblock filter lists)' } });

  try {
    const urls = ADBLOCK_SOURCES.map((source) => source.url);
    const blocker = await ElectronBlocker.fromLists(listFetch, urls, {});
    try {
      await fsp.writeFile(BLOCKER_CACHE, Buffer.from(blocker.serialize()));
    } catch (error) {
      log('adblock: cache write failed:', error.message);
    }
    log('adblock: downloaded', urls.length, 'filter lists');
    return blocker;
  } catch (error) {
    log('adblock: list download failed:', error.message);
  }

  // 3. Stale cache as fallback.
  try {
    const buffer = await fsp.readFile(BLOCKER_CACHE);
    const cached = ElectronBlocker.deserialize(new Uint8Array(buffer));
    log('adblock: using stale cache');
    return cached;
  } catch {
    /* no cache at all */
  }

  // 4. Last resort: prebuilt Ghostery lists.
  const blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch);
  try {
    await fsp.writeFile(BLOCKER_CACHE, Buffer.from(blocker.serialize()));
  } catch {
    /* ignore cache write errors */
  }
  log('adblock: using prebuilt fallback lists');
  return blocker;
}

async function initAdblock() {
  adblock.ready = false;
  adblock.error = null;
  try {
    const blocker = await loadBlockerEngine();
    blocker.on('request-blocked', (request) => {
      adblock.totalBlocked += 1;
      const tab = tabByWcId.get(request.tabId);
      if (tab) tab.blocked += 1;
      scheduleState(90);
    });
    blocker.enableBlockingInSession(session.defaultSession);
    adblock.blocker = blocker;
    adblock.ready = true;
    log('adblock ready');
  } catch (error) {
    adblock.error = error && error.message ? error.message : String(error);
    log('adblock failed:', adblock.error);
  }
  broadcastState();
}

// ---------------------------------------------------------------------------
// State (main -> chrome renderer)
// ---------------------------------------------------------------------------

function serializeTab(tab) {
  return {
    id: tab.id,
    title: tab.title || (tab.isStart ? 'Neuer Tab' : hostOf(tab.url)),
    url: tab.url || '',
    favicon: tab.favicon || '',
    loading: !!tab.loading,
    blocked: tab.blocked,
    canGoBack: !!tab.canGoBack,
    canGoForward: !!tab.canGoForward,
    isStart: !!tab.isStart,
    isErrorPage: !!tab.isErrorPage,
  };
}

function getBrowserExecutablePath() {
  const portable = String(process.env.PORTABLE_EXECUTABLE_FILE || '').trim().replace(/^"|"$/g, '');
  if (portable && path.isAbsolute(portable)) return portable;
  return process.execPath;
}

function refreshBrowserStatus({ broadcast = false, throttle = false } = {}) {
  const now = Date.now();
  if (throttle && now - lastBrowserRefreshAt < 1000) return;
  lastBrowserRefreshAt = now;
  const supported = process.platform === 'win32';
  const next = {
    supported,
    canRegister: supported && app.isPackaged,
    isDefault: supported ? isWindowsDefaultBrowser() : false,
  };
  const changed =
    next.supported !== browserStatus.supported ||
    next.canRegister !== browserStatus.canRegister ||
    next.isDefault !== browserStatus.isDefault;
  browserStatus = next;
  if (broadcast && changed) broadcastState();
}

function getState() {
  return {
    tabs: tabOrder.map((id) => tabs.get(id)).filter(Boolean).map(serializeTab),
    activeId: activeTabId,
    favorites,
    settings,
    adblock: {
      ready: adblock.ready,
      error: adblock.error,
      totalBlocked: adblock.totalBlocked,
      lists: ADBLOCK_SOURCES.map((source) => source.name),
      listsUrl: BRAVE_LISTS_URL,
    },
    window: { maximized: !!(win && !win.isDestroyed() && win.isMaximized()) },
    browser: { ...browserStatus },
  };
}

function broadcastState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('state', getState());
}

function scheduleState(delay = STATE_DELAY) {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    broadcastState();
  }, delay);
}

function sendWindowState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('window:state', { maximized: win.isMaximized() });
}

function broadcastSettingsToStart() {
  for (const tab of tabs.values()) {
    if (!tab.isStart) continue;
    try {
      if (isStartPageUrl(tab.view.webContents.getURL())) {
        tab.view.webContents.send('page:settings', settings);
      }
    } catch {
      /* view is gone */
    }
  }
}

function broadcastFavoritesToStart() {
  for (const tab of tabs.values()) {
    if (!tab.isStart) continue;
    try {
      if (isStartPageUrl(tab.view.webContents.getURL())) {
        tab.view.webContents.send('page:favorites', favorites);
      }
    } catch {
      /* view is gone */
    }
  }
}

// ---------------------------------------------------------------------------
// Tabs & views
// ---------------------------------------------------------------------------

function updateNav(tab) {
  const wc = tab.view.webContents;
  try {
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
  } catch {
    tab.canGoBack = false;
    tab.canGoForward = false;
  }
}

function applyBounds() {
  if (!win || win.isDestroyed()) return;
  let fullSize = null;
  for (const [id, tab] of tabs) {
    const isActive = id === activeTabId;
    if (!isActive || overlayOpen) {
      tab.view.setVisible(false);
      continue;
    }
    if (chromeBounds.width < 2 || chromeBounds.height < 2) {
      tab.view.setVisible(false);
      continue;
    }
    if (tab.htmlFullscreen) {
      if (!fullSize) fullSize = win.getContentSize();
      tab.view.setBounds({ x: 0, y: 0, width: fullSize[0], height: fullSize[1] });
    } else {
      tab.view.setBounds(chromeBounds);
    }
    tab.view.setVisible(true);
  }
}

function wireTab(tab) {
  const wc = tab.view.webContents;
  const wcId = wc.id;

  wc.on('page-title-updated', (_event, title) => {
    if (tab.isStart || tab.isErrorPage) return;
    tab.title = title || hostOf(tab.url);
    scheduleState();
  });

  wc.on('page-favicon-updated', (_event, favicons) => {
    if (tab.isStart) return;
    const icon = Array.isArray(favicons)
      ? favicons.find((u) => isHttpUrl(u) || String(u).startsWith('data:'))
      : null;
    if (icon) {
      tab.favicon = icon;
      scheduleState();
    }
  });

  wc.on('did-start-loading', () => {
    if (tab.isStart) return;
    tab.loading = true;
    updateNav(tab);
    scheduleState();
  });

  wc.on('did-stop-loading', () => {
    tab.loading = false;
    updateNav(tab);
    scheduleState();
  });

  wc.on('did-navigate', (_event, url) => {
    if (isErrorPageUrl(url)) {
      tab.isErrorPage = true;
      updateNav(tab);
      scheduleState();
      return;
    }
    if (isHttpUrl(url)) {
      tab.isStart = false;
      tab.isErrorPage = false;
      tab.url = url;
      tab.favicon = '';
      if (!tab.title || tab.title === 'Neuer Tab' || tab.title === 'Seite nicht erreichbar') tab.title = hostOf(url);
    }
    updateNav(tab);
    scheduleState();
  });

  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || tab.isStart || tab.isErrorPage) return;
    if (isHttpUrl(url)) {
      tab.url = url;
      updateNav(tab);
      scheduleState();
    }
  });

  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) return; // aborted: a new navigation started
    const failedUrl = isHttpUrl(validatedURL) ? validatedURL : tab.url;
    if (!isHttpUrl(failedUrl)) return;
    tab.loading = false;
    tab.isErrorPage = true;
    tab.url = failedUrl;
    tab.title = 'Seite nicht erreichbar';
    tab.favicon = '';
    wc.loadFile(ERROR_FILE, {
      query: { url: failedUrl, code: String(errorCode), desc: errorDescription || 'Fehler' },
    }).catch(() => {});
    updateNav(tab);
    scheduleState();
  });

  wc.on('enter-html-full-screen', () => {
    tab.htmlFullscreen = true;
    applyBounds();
  });

  wc.on('leave-html-full-screen', () => {
    tab.htmlFullscreen = false;
    applyBounds();
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) {
      setImmediate(() => createTab(url, { activate: true }));
    } else if (/^(mailto|tel):/i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (isHttpUrl(url)) return;
    event.preventDefault();
    if (/^(mailto|tel):/i.test(url)) shell.openExternal(url).catch(() => {});
  });

  wc.on('context-menu', (_event, params) => {
    const template = [];
    if (params.isEditable) {
      template.push(
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { type: 'separator' },
        { role: 'selectAll', label: 'Alles auswählen' },
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy', label: 'Kopieren' });
    }
    if (params.linkURL && isHttpUrl(params.linkURL)) {
      if (template.length) template.push({ type: 'separator' });
      template.push(
        { label: 'Link in neuem Tab öffnen', click: () => createTab(params.linkURL, { activate: true }) },
        { label: 'Link kopieren', click: () => clipboard.writeText(params.linkURL) },
      );
    }
    if (!template.length) return;
    Menu.buildFromTemplate(template).popup({ window: win });
  });

  tabByWcId.set(wcId, tab);
}

// Replaces the start-page view with a normal sandboxed web view (no preload).
function createWebViewForTab(tab) {
  const view = new WebContentsView({
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  tab.view = view;
  tab.isStart = false;
  win.contentView.addChildView(view);
  view.setVisible(false);
  try {
    view.setBackgroundColor('#0b0908');
  } catch {
    /* older platforms */
  }
  wireTab(tab);
  attachShortcuts(view.webContents);
  return view;
}

function createTab(url, options = {}) {
  if (!win || win.isDestroyed()) return null;
  const raw = typeof url === 'string' && url.trim() && url !== 'nexora://start' ? url.trim() : null;
  const targetUrl = raw ? normalizeInput(raw) : null;
  const isStart = !targetUrl;
  const id = nextTabId++;

  const view = new WebContentsView({
    webPreferences: isStart
      ? { preload: PAGE_PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
      : { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const wc = view.webContents;

  const tab = {
    id,
    view,
    isStart,
    title: isStart ? 'Neuer Tab' : hostOf(targetUrl),
    url: targetUrl || '',
    favicon: '',
    loading: false,
    blocked: 0,
    canGoBack: false,
    canGoForward: false,
    isErrorPage: false,
    htmlFullscreen: false,
  };

  tabs.set(id, tab);
  tabOrder.push(id);
  win.contentView.addChildView(view);
  view.setVisible(false);
  try {
    view.setBackgroundColor('#0b0908');
  } catch {
    /* older platforms */
  }

  wireTab(tab);
  attachShortcuts(wc);

  try {
    if (isStart) {
      wc.loadFile(START_FILE).catch(() => {});
    } else {
      wc.loadURL(targetUrl).catch(() => {});
    }
  } catch (error) {
    log('tab load failed:', error.message);
  }

  if (options.activate !== false) setActiveTab(id, { focus: options.focus !== false });
  broadcastState();
  return tab;
}

function setActiveTab(id, options = {}) {
  if (!tabs.has(id)) return;
  const changed = activeTabId !== id;
  activeTabId = id;
  // A new or different tab becomes active: close any open shield/menu popup in the frame.
  if (changed && win && !win.isDestroyed()) win.webContents.send('ui:close-popups');
  applyBounds();
  broadcastState();
  if (options.focus !== false && !overlayOpen) {
    const tab = tabs.get(id);
    if (tab) {
      try {
        tab.view.webContents.focus();
      } catch {
        /* view is closing */
      }
    }
  }
}

function activateTab(id) {
  if (tabs.has(id)) setActiveTab(id, { focus: true });
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const index = tabOrder.indexOf(id);
  if (!tab.isStart && isHttpUrl(tab.url) && !tab.isErrorPage) {
    closedStack.push(tab.url);
    if (closedStack.length > 20) closedStack.shift();
  }
  tabOrder.splice(index, 1);
  tabs.delete(id);
  try {
    tabByWcId.delete(tab.view.webContents.id);
  } catch {
    /* already destroyed */
  }
  try {
    win.contentView.removeChildView(tab.view);
  } catch {
    /* view was not attached */
  }
  try {
    tab.view.webContents.close();
  } catch {
    /* already closed */
  }
  if (activeTabId === id) {
    activeTabId = null;
    const nextId = tabOrder[Math.min(index, tabOrder.length - 1)];
    if (nextId) setActiveTab(nextId, { focus: true });
    else createTab(undefined, { activate: true });
  }
  broadcastState();
}

function reopenClosedTab() {
  const url = closedStack.pop();
  if (url) createTab(url, { activate: true });
}

function navigateTab(tab, input, options = {}) {
  if (!tab) return false;
  const url = normalizeInput(input);
  if (!url) return false;
  let wc;
  try {
    if (tab.isStart) {
      // Leaving the start page: swap in a clean sandboxed web view without the start-page preload.
      const oldView = tab.view;
      const oldWcId = oldView.webContents.id;
      try {
        win.contentView.removeChildView(oldView);
      } catch {
        /* view was not attached */
      }
      tabByWcId.delete(oldWcId);
      try {
        oldView.webContents.close();
      } catch {
        /* already closed */
      }
      createWebViewForTab(tab);
      tab.url = url;
      tab.title = hostOf(url);
      tab.favicon = '';
      tab.canGoBack = false;
      tab.canGoForward = false;
      tab.isErrorPage = false;
      applyBounds();
      wc = tab.view.webContents;
    } else {
      wc = tab.view.webContents;
      tab.isErrorPage = false;
      tab.url = url;
      if (!tab.title || tab.title === 'Seite nicht erreichbar') tab.title = hostOf(url);
    }
    wc.loadURL(url).catch(() => {});
  } catch (error) {
    log('navigate failed:', error.message);
    return false;
  }
  if (options.focus !== false) {
    try {
      wc.focus();
    } catch {
      /* view is closing */
    }
  }
  broadcastState();
  return true;
}

function reloadTab(tab, options = {}) {
  if (!tab) return;
  const wc = tab.view.webContents;
  try {
    if (tab.isErrorPage && isHttpUrl(tab.url)) {
      tab.isErrorPage = false;
      wc.loadURL(tab.url).catch(() => {});
    } else {
      wc.reload();
    }
  } catch {
    /* view is closing */
  }
  if (options.focus) {
    try {
      wc.focus();
    } catch {
      /* ignore */
    }
  }
}

function goBack(tab) {
  if (!tab) return;
  try {
    if (tab.view.webContents.navigationHistory.canGoBack()) tab.view.webContents.navigationHistory.goBack();
  } catch {
    /* ignore */
  }
}

function goForward(tab) {
  if (!tab) return;
  try {
    if (tab.view.webContents.navigationHistory.canGoForward()) tab.view.webContents.navigationHistory.goForward();
  } catch {
    /* ignore */
  }
}

function cycleTab(direction) {
  if (!tabOrder.length) return;
  const index = Math.max(0, tabOrder.indexOf(activeTabId));
  const nextIndex = (index + direction + tabOrder.length) % tabOrder.length;
  setActiveTab(tabOrder[nextIndex], { focus: true });
}

function focusAddressBar() {
  if (!win || win.isDestroyed()) return;
  win.webContents.focus();
  win.webContents.send('ui:focus-address');
}

function activeTab() {
  return tabs.get(activeTabId) || null;
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts (work inside the browser chrome and inside web pages)
// ---------------------------------------------------------------------------

function attachShortcuts(wc) {
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const alt = input.alt;
    const shift = input.shift;
    const key = String(input.key || '').toLowerCase();
    const tab = activeTab();

    if (ctrl && !alt && key === 't') {
      event.preventDefault();
      if (shift) reopenClosedTab();
      else createTab(undefined, { activate: true });
      return;
    }
    if (ctrl && !alt && !shift && key === 'w') {
      event.preventDefault();
      if (tab) closeTab(tab.id);
      return;
    }
    if (ctrl && !alt && !shift && key === 'l') {
      event.preventDefault();
      focusAddressBar();
      return;
    }
    if ((ctrl && !alt && key === 'r') || (!ctrl && !alt && key === 'f5')) {
      event.preventDefault();
      reloadTab(tab, { focus: true });
      return;
    }
    if (alt && !ctrl && key === 'arrowleft') {
      event.preventDefault();
      goBack(tab);
      return;
    }
    if (alt && !ctrl && key === 'arrowright') {
      event.preventDefault();
      goForward(tab);
      return;
    }
    if (ctrl && !alt && key === 'tab') {
      event.preventDefault();
      cycleTab(shift ? -1 : 1);
      return;
    }
    if (ctrl && !alt && !shift && /^[1-9]$/.test(key)) {
      const index = key === '9' ? tabOrder.length - 1 : Number(key) - 1;
      const id = tabOrder[index];
      if (id) {
        event.preventDefault();
        setActiveTab(id, { focus: true });
      }
      return;
    }
    if (!ctrl && !alt && key === 'f12' && tab && !tab.isStart) {
      event.preventDefault();
      try {
        tab.view.webContents.toggleDevTools();
      } catch {
        /* ignore */
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

function setupSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'fullscreen' || permission === 'clipboard-sanitized-write');
  });
  ses.on('will-download', onWillDownload);
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function fromChrome(event) {
  return !!(win && !win.isDestroyed() && event.sender === win.webContents);
}

function registerIpc() {
  ipcMain.handle('app:init', async (event) => {
    if (!fromChrome(event)) return null;
    return {
      state: getState(),
      files: await listFilesPayload(),
      downloads: serializeDownloads(),
      info: {
        name: app.getName(),
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
    };
  });

  ipcMain.handle('browser:open-default-settings', async (event) => {
    if (!fromChrome(event) || process.platform !== 'win32') return { ok: false, error: 'not-supported' };
    if (!app.isPackaged) return { ok: false, error: 'not-packaged' };
    try {
      const registration = ensureWindowsBrowserRegistration(getBrowserExecutablePath());
      refreshBrowserStatus({ broadcast: true });
      const url = getDefaultAppsSettingsUrl(registration.scope || 'HKCU');
      await shell.openExternal(url);
      return { ok: true, url };
    } catch (error) {
      log('open default browser settings failed:', error.message);
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('tabs:create', (event, url) => {
    if (!fromChrome(event)) return null;
    const tab = createTab(typeof url === 'string' && url.trim() ? url : undefined, { activate: true });
    return tab ? tab.id : null;
  });
  ipcMain.handle('tabs:close', (event, id) => {
    if (fromChrome(event)) closeTab(id);
  });
  ipcMain.handle('tabs:activate', (event, id) => {
    if (fromChrome(event)) activateTab(id);
  });
  ipcMain.handle('tabs:navigate', (event, payload) => {
    if (!fromChrome(event)) return false;
    const { input, id } = payload || {};
    const tab = (id != null && tabs.get(id)) || activeTab();
    return tab ? navigateTab(tab, input, { focus: true }) : false;
  });
  ipcMain.handle('tabs:back', (event, id) => {
    if (fromChrome(event)) goBack((id != null && tabs.get(id)) || activeTab());
  });
  ipcMain.handle('tabs:forward', (event, id) => {
    if (fromChrome(event)) goForward((id != null && tabs.get(id)) || activeTab());
  });
  ipcMain.handle('tabs:reload', (event, id) => {
    if (fromChrome(event)) reloadTab((id != null && tabs.get(id)) || activeTab(), { focus: true });
  });

  ipcMain.handle('favorites:toggle', (event, favorite) => {
    if (!fromChrome(event) || !favorite || !isHttpUrl(favorite.url)) return false;
    const url = String(favorite.url);
    const index = favorites.findIndex((item) => item.url === url);
    let added = false;
    if (index >= 0) {
      favorites.splice(index, 1);
    } else {
      favorites.push({ title: String(favorite.title || hostOf(url)).slice(0, 120), url });
      added = true;
    }
    writeJson(FAVORITES_FILE, favorites);
    broadcastFavoritesToStart();
    broadcastState();
    return added;
  });

  ipcMain.handle('favorites:remove', (event, url) => {
    if (!fromChrome(event)) return;
    const index = favorites.findIndex((item) => item.url === url);
    if (index >= 0) {
      favorites.splice(index, 1);
      writeJson(FAVORITES_FILE, favorites);
      broadcastFavoritesToStart();
      broadcastState();
    }
  });

  ipcMain.handle('settings:set', (event, patch) => {
    if (!fromChrome(event) || !patch || typeof patch !== 'object') return settings;
    if (typeof patch.scanlines === 'boolean') settings.scanlines = patch.scanlines;
    if (typeof patch.accent === 'string' && Object.prototype.hasOwnProperty.call(ACCENTS, patch.accent)) {
      settings.accent = patch.accent;
    }
    writeJson(SETTINGS_FILE, settings);
    broadcastState();
    broadcastSettingsToStart();
    return settings;
  });

  // Nexora Dateien
  ipcMain.handle('files:refresh', (event) => {
    if (fromChrome(event)) broadcastFiles();
  });
  ipcMain.handle('files:import', async (event) => {
    if (!fromChrome(event)) return 0;
    const count = await importFiles();
    broadcastFiles();
    return count;
  });
  ipcMain.handle('files:open', async (event, name) => {
    if (!fromChrome(event)) return;
    const full = safeFilePath(name);
    if (!full) return;
    const error = await shell.openPath(full);
    if (error) log('open file failed:', error);
  });
  ipcMain.handle('files:reveal', (event, name) => {
    if (!fromChrome(event)) return;
    const full = safeFilePath(name);
    if (full) shell.showItemInFolder(full);
  });
  ipcMain.handle('files:delete', async (event, name) => {
    if (!fromChrome(event)) return false;
    const full = safeFilePath(name);
    if (!full) return false;
    try {
      await shell.trashItem(full);
      broadcastFiles();
      return true;
    } catch (error) {
      log('trash failed:', error.message);
      return false;
    }
  });
  ipcMain.handle('files:open-dir', async (event) => {
    if (!fromChrome(event)) return;
    ensureFilesDir();
    const error = await shell.openPath(FILES_DIR);
    if (error) log('open dir failed:', error);
  });

  // Downloads
  ipcMain.handle('downloads:open', async (event, id) => {
    if (!fromChrome(event)) return;
    const item = downloads.find((entry) => entry.id === id);
    if (!item || !item.savePath) return;
    if (item.state !== 'completed') {
      shell.showItemInFolder(item.savePath);
      return;
    }
    const error = await shell.openPath(item.savePath);
    if (error) log('open download failed:', error);
  });
  ipcMain.handle('downloads:reveal', (event, id) => {
    if (!fromChrome(event)) return;
    const item = downloads.find((entry) => entry.id === id);
    if (item && item.savePath) shell.showItemInFolder(item.savePath);
  });
  ipcMain.handle('downloads:clear', (event) => {
    if (!fromChrome(event)) return;
    for (let i = downloads.length - 1; i >= 0; i -= 1) {
      if (downloads[i].state !== 'progress') downloads.splice(i, 1);
    }
    broadcastDownloads();
  });

  // Window & overlay
  ipcMain.on('window:minimize', (event) => {
    if (fromChrome(event) && win) win.minimize();
  });
  ipcMain.on('window:toggle-maximize', (event) => {
    if (!fromChrome(event) || !win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('window:close', (event) => {
    if (fromChrome(event) && win) win.close();
  });
  ipcMain.on('open-external', (event, url) => {
    if (fromChrome(event) && isHttpUrl(url)) shell.openExternal(url).catch(() => {});
  });
  ipcMain.on('ui:overlay', (event, open) => {
    if (!fromChrome(event)) return;
    overlayOpen = !!open;
    applyBounds();
  });
  ipcMain.on('view:bounds', (event, bounds) => {
    if (!fromChrome(event) || !bounds) return;
    chromeBounds = {
      x: Math.max(0, Math.round(Number(bounds.x) || 0)),
      y: Math.max(0, Math.round(Number(bounds.y) || 0)),
      width: Math.max(0, Math.round(Number(bounds.width) || 0)),
      height: Math.max(0, Math.round(Number(bounds.height) || 0)),
    };
    applyBounds();
  });

  // Start page bridge (validated: only the bundled start.html)
  ipcMain.on('page:navigate', (event, input) => {
    const tab = tabByWcId.get(event.sender.id);
    if (!tab || !tab.isStart || !isStartPageUrl(event.sender.getURL())) return;
    navigateTab(tab, String(input || ''), { focus: true });
  });
  ipcMain.handle('page:get-state', (event) => {
    const tab = tabByWcId.get(event.sender.id);
    if (!tab || !isStartPageUrl(event.sender.getURL())) return null;
    return { favorites, settings, version: app.getVersion() };
  });
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#0b0908',
    title: 'Nexora Browser',
    icon: ICON_FILE,
    webPreferences: {
      preload: CHROME_PRELOAD,
      contextIsolation: true,
      sandbox: false,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.loadFile(path.join(SRC_DIR, 'index.html'));

  win.once('ready-to-show', () => {
    if (win && !win.isDestroyed()) win.show();
  });

  win.on('maximize', sendWindowState);
  win.on('unmaximize', sendWindowState);
  win.on('restore', sendWindowState);
  win.on('focus', () => refreshBrowserStatus({ broadcast: true, throttle: true }));

  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  attachShortcuts(win.webContents);

  win.on('closed', () => {
    win = null;
    for (const tab of tabs.values()) {
      try {
        tab.view.webContents.close();
      } catch {
        /* ignore */
      }
    }
    tabs.clear();
    tabOrder.length = 0;
    tabByWcId.clear();
    activeTabId = null;
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  const pendingLaunchUrls = extractBrowserUrls(process.argv);

  app.on('second-instance', (_event, commandLine) => {
    const urls = extractBrowserUrls(commandLine);
    if (!win || win.isDestroyed()) {
      pendingLaunchUrls.push(...urls);
      return;
    }
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
    for (const url of urls) createTab(url, { activate: true });
  });

  // Own taskbar identity on Windows (uses the window icon from assets/icon.ico).
  app.setAppUserModelId('com.nexora.browser');

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    loadSettings();
    loadFavorites();
    ensureFilesDir();
    watchFilesDir();
    registerIpc();
    setupSession();
    if (process.platform === 'win32' && app.isPackaged) {
      try {
        ensureWindowsBrowserRegistration(getBrowserExecutablePath());
      } catch (error) {
        log('browser registration failed:', error.message);
      }
    }
    refreshBrowserStatus();
    createWindow();
    const launchUrls = pendingLaunchUrls.splice(0);
    if (launchUrls.length) {
      for (const url of launchUrls) createTab(url, { activate: true });
    } else {
      createTab(undefined, { activate: true });
    }
    initAdblock();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    if (filesWatcher) {
      try {
        filesWatcher.close();
      } catch {
        /* ignore */
      }
      filesWatcher = null;
    }
  });
}
