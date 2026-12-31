const { contextBridge, ipcRenderer } = require('electron')
const vehicles = process.argv.find(value => value.startsWith('--twrap-vehicles='))
contextBridge.exposeInMainWorld('tWrapVehicles', vehicles?.split('=')[1]?.split(',').filter(Boolean) ?? [])
contextBridge.exposeInMainWorld('tWrapAi', {
  request: (payload) => ipcRenderer.invoke('t-wrap:ai', payload),
  cancel: (id) => ipcRenderer.send('t-wrap:ai-cancel', id),
})
contextBridge.exposeInMainWorld('vault', {
  read: () => ipcRenderer.invoke('t-wrap:vault', 'read'),
  save: (value) => ipcRenderer.invoke('t-wrap:vault', 'save', value),
  remove: () => ipcRenderer.invoke('t-wrap:vault', 'remove'),
})
