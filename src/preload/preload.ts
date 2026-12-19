import { contextBridge, ipcRenderer } from 'electron'
import type { CairnApi } from '../shared/types'

const ask = (name: keyof CairnApi) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args)
const tell = (name: keyof CairnApi) => (...args: unknown[]) => ipcRenderer.send(name, ...args)

const api = {
  login: ask('login'),
  signIn: ask('signIn'),
  stopSignIn: tell('stopSignIn'),
  signOut: ask('signOut'),
  recent: ask('recent'),
  overview: ask('overview'),
  open: ask('open'),
  refresh: ask('refresh'),
  look: ask('look'),
  file: ask('file'),
  since: ask('since'),
  happened: ask('happened'),
  find: ask('find'),
  sizes: ask('sizes'),
  image: ask('image'),
  outsideImage: ask('outsideImage'),
  saveDraft: ask('saveDraft'),
  deleteDraft: ask('deleteDraft'),
  send: ask('send'),
  add: ask('add'),
  finish: ask('finish'),
  takeBack: ask('takeBack'),
  copy: ask('copy'),
  resolve: ask('resolve'),
  saveProgress: tell('saveProgress'),
  mark: ask('mark'),
  openLink: tell('openLink'),
  searchText: ask('searchText'),
  stopSearch: tell('stopSearch'),
  updates: ask('updates'),
  onUpdates: (listener: (updates: unknown) => void) => {
    const hear = (_: unknown, updates: unknown) => listener(updates)
    ipcRenderer.on('updates:changed', hear)
    return () => void ipcRenderer.off('updates:changed', hear)
  },
  restartNow: tell('restartNow'),
  openReleases: tell('openReleases'),
} as unknown as CairnApi

contextBridge.exposeInMainWorld('cairn', api)
