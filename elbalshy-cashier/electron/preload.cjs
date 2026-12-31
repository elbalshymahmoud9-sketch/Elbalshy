const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('updates', {
  version: () => ipcRenderer.invoke('version'),
  check: () => ipcRenderer.send('check-update'),
  install: () => ipcRenderer.send('install-update'),
  onStatus: (listener) => {
    ipcRenderer.removeAllListeners('update-status');
    ipcRenderer.on('update-status', (_, status) => listener(status));
  },
});
