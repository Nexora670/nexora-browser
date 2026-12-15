'use strict';

// Bridge between the browser chrome (src/index.html) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => {
    try {
      callback(payload);
    } catch (error) {
      console.error(error);
    }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('nexora', {
  init: () => ipcRenderer.invoke('app:init'),
  onState: (callback) => subscribe('state', callback),
  onFiles: (callback) => subscribe('files', callback),
  onDownloads: (callback) => subscribe('downloads', callback),
  onWindowState: (callback) => subscribe('window:state', callback),
  onFocusAddress: (callback) => subscribe('ui:focus-address', callback),
  onClosePopups: (callback) => subscribe('ui:close-popups', callback),

  tabs: {
    create: (url) => ipcRenderer.invoke('tabs:create', url),
    close: (id) => ipcRenderer.invoke('tabs:close', id),
    activate: (id) => ipcRenderer.invoke('tabs:activate', id),
    navigate: (input, id) => ipcRenderer.invoke('tabs:navigate', { input, id }),
    back: (id) => ipcRenderer.invoke('tabs:back', id),
    forward: (id) => ipcRenderer.invoke('tabs:forward', id),
    reload: (id) => ipcRenderer.invoke('tabs:reload', id),
  },

  favorites: {
    toggle: (favorite) => ipcRenderer.invoke('favorites:toggle', favorite),
    remove: (url) => ipcRenderer.invoke('favorites:remove', url),
  },

  settings: {
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
  },

  browser: {
    openDefaultSettings: () => ipcRenderer.invoke('browser:open-default-settings'),
  },

  files: {
    refresh: () => ipcRenderer.invoke('files:refresh'),
    import: () => ipcRenderer.invoke('files:import'),
    open: (name) => ipcRenderer.invoke('files:open', name),
    reveal: (name) => ipcRenderer.invoke('files:reveal', name),
    remove: (name) => ipcRenderer.invoke('files:delete', name),
    openDir: () => ipcRenderer.invoke('files:open-dir'),
  },

  downloads: {
    open: (id) => ipcRenderer.invoke('downloads:open', id),
    reveal: (id) => ipcRenderer.invoke('downloads:reveal', id),
    clear: () => ipcRenderer.invoke('downloads:clear'),
  },

  view: {
    setBounds: (bounds) => ipcRenderer.send('view:bounds', bounds),
    setOverlay: (open) => ipcRenderer.send('ui:overlay', !!open),
  },

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
  },

  external: (url) => ipcRenderer.send('open-external', url),
});
