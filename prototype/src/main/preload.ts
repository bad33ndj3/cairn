import { contextBridge, ipcRenderer } from 'electron'
import type { CairnApi } from '../shared/place'

const api: CairnApi = {
  load: () => ipcRenderer.invoke('load'),
  save: (saved) => ipcRenderer.send('save', saved),
  ready: (name) => ipcRenderer.send('ready', name),
}
contextBridge.exposeInMainWorld('cairn', api)
