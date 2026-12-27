'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('inkstone', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onMaximizeChange: (callback) => {
    const listener = (_event, value) => callback(Boolean(value));
    ipcRenderer.on('window:maximized', listener);
    return () => ipcRenderer.removeListener('window:maximized', listener);
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  openInBrowser: () => ipcRenderer.invoke('open-in-browser'),
  setWindowTheme: (color) => ipcRenderer.send('window:theme', color),
  setDirty: (dirty) => ipcRenderer.send('window:dirty', Boolean(dirty)),
  onSaveAndClose: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('app:save-and-close', listener);
    return () => ipcRenderer.removeListener('app:save-and-close', listener);
  },
  saveComplete: (success) => ipcRenderer.send('app:save-complete', Boolean(success)),
});
