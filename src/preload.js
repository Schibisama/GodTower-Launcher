const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('api', {
  serveur: () => ipcRenderer.invoke('serveur'),
  skin: () => ipcRenderer.invoke('skin'),
  maj: () => ipcRenderer.invoke('maj'),
  info: () => ipcRenderer.invoke('info'),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  play: (opts) => ipcRenderer.invoke('play', opts),
  setSettings: (s) => ipcRenderer.invoke('settings', s),
  majChercher: () => ipcRenderer.invoke('maj-chercher'),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  winControl: (a) => ipcRenderer.send('win', a),
  onEvent: (cb) => ipcRenderer.on('evt', (_e, d) => cb(d)),
})
