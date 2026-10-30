const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('zaloDesktop', Object.freeze({
  getStatus: () => ipcRenderer.invoke('tool:status'),
  startTool: () => ipcRenderer.invoke('tool:start'),
  stopTool: () => ipcRenderer.invoke('tool:stop'),
  openWebsite: () => ipcRenderer.invoke('app:open-website'),
  openLocalTool: () => ipcRenderer.invoke('app:open-local-tool'),
}))
