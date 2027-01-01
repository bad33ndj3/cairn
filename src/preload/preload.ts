import { contextBridge, ipcRenderer } from 'electron'
import type { CairnApi } from '../shared/types'

const ask = (name: keyof CairnApi) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args)
const tell = (name: keyof CairnApi) => (...args: unknown[]) => ipcRenderer.send(name, ...args)

const api = {
  accounts: ask('accounts'),
  onAccounts: (listener: () => void) => void ipcRenderer.on('accounts:changed', () => listener()),
  whoCanOpen: ask('whoCanOpen'),
  signIn: ask('signIn'),
  stopSignIn: tell('stopSignIn'),
  signOut: ask('signOut'),
  removeAccount: ask('removeAccount'),
  leave: tell('leave'),
  recent: ask('recent'),
  tabs: ask('tabs'),
  saveTabs: tell('saveTabs'),
  overview: ask('overview'),
  overviewStates: ask('overviewStates'),
  overviewSoon: ask('overviewSoon'),
  lastOverview: ask('lastOverview'),
  listShown: tell('listShown'),
  open: ask('open'),
  confirm: ask('confirm'),
  refresh: ask('refresh'),
  look: ask('look'),
  file: ask('file'),
  since: ask('since'),
  readAhead: tell('readAhead'),
  unseen: ask('unseen'),
  happened: ask('happened'),
  find: ask('find'),
  sizes: ask('sizes'),
  image: ask('image'),
  outsideImage: ask('outsideImage'),
  face: ask('face'),
  onFace: (listener: (...face: unknown[]) => void) => void ipcRenderer.on('face:changed', (_, ...face) => listener(...face)),
  saveDraft: ask('saveDraft'),
  deleteDraft: ask('deleteDraft'),
  send: ask('send'),
  add: ask('add'),
  finish: ask('finish'),
  takeBack: ask('takeBack'),
  merge: ask('merge'),
  copy: ask('copy'),
  resolve: ask('resolve'),
  saveProgress: tell('saveProgress'),
  knownText: ask('knownText'),
  mark: ask('mark'),
  openLink: tell('openLink'),
  searchText: ask('searchText'),
  stopSearch: tell('stopSearch'),
  commitList: ask('commitList'),
  commitChanges: ask('commitChanges'),
  pipelines: ask('pipelines'),
  pipeline: ask('pipeline'),
  jobLog: ask('jobLog'),
  updates: ask('updates'),
  onUpdates: (listener: (updates: unknown) => void) => {
    const hear = (_: unknown, updates: unknown) => listener(updates)
    ipcRenderer.on('updates:changed', hear)
    return () => void ipcRenderer.off('updates:changed', hear)
  },
  checkForUpdates: tell('checkForUpdates'),
  restartNow: tell('restartNow'),
  openReleases: tell('openReleases'),
  windowColor: tell('windowColor'),
  projects: ask('projects'),
  chooseProject: ask('chooseProject'),
  checkConnection: ask('checkConnection'),
} as unknown as CairnApi

contextBridge.exposeInMainWorld('cairn', api)
