'use strict';

// Preload for the local Nexora start page. The main process rejects calls
// from any URL that is not the bundled start.html.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexoraPage', {
  navigate: (input) => ipcRenderer.send('page:navigate', String(input ?? '')),
  getState: () => ipcRenderer.invoke('page:get-state'),
  onSettings: (callback) => {
    ipcRenderer.on('page:settings', (_event, settings) => {
      try {
        callback(settings);
      } catch (error) {
        console.error(error);
      }
    });
  },
  onFavorites: (callback) => {
    ipcRenderer.on('page:favorites', (_event, favorites) => {
      try {
        callback(favorites);
      } catch (error) {
        console.error(error);
      }
    });
  },
});
