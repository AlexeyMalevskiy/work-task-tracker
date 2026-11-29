const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tracker', {
  list: () => ipcRenderer.invoke('tasks:list'),
  change: (action, data) => ipcRenderer.invoke('tasks:change', action, data)
});
