// The tabs of the open merge requests, while the experiment is on. Main keeps them in the folder of their account.
import { useSyncExternalStore } from 'react'
import { inPlay, type AccountKey } from '../shared/account'
import { added, tabKey, type Tab } from '../shared/tabs'
import { accountsNow, askAccounts, callsOf } from './account'
import { chooseStored, stored, useStored } from './look'

const values = ['off', 'on'] as const
export const tabsOn = () => stored('tabs', values) === 'on'
export const useTabsOn = () => useStored('tabs', values)[0] === 'on'

let tabs: readonly Tab[] = []
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useTabs = () => useSyncExternalStore(subscribe, () => tabs)
export const tabsNow = () => tabs

/** Until the tabs of the time before are here, nothing is stored over them. */
let known = !tabsOn()
const save = (account: AccountKey) => known && callsOf(account).saveTabs(tabs.filter((t) => t.account === account).map(({ ref, title, at }) => ({ ref, title, at })))
function put(next: readonly Tab[]) {
  tabs = next
  for (const listener of listeners) listener()
}

/** Gives a merge request its tab, or its tab the newest title. Nothing while the experiment is off. */
export function addTab(tab: Omit<Tab, 'at'>) {
  if (!tabsOn()) return
  put(added(tabs, tab))
  save(tab.account)
}
export function dropTab(key: string) {
  const tab = tabs.find((t) => tabKey(t) === key)
  put(tabs.filter((t) => t !== tab))
  if (tab) save(tab.account)
}
/** The account is signed out or removed. Main already took away what was stored. */
export const dropTabsOf = (account: AccountKey) => put(tabs.filter((t) => t.account !== account))

/** Names only: nothing of this asks the service. A tab that the user opened in the meantime comes after the others. */
export async function loadTabs() {
  if (known) return
  await askAccounts()
  const before = await Promise.all(inPlay(accountsNow()).map(async ({ key }) => {
    const answer = await callsOf(key).tabs()
    return answer.ok ? answer.value.map((tab) => ({ ...tab, account: key })) : []
  }))
  // Turned off while main looked.
  if (known) return
  known = true
  const opened = tabs
  put(opened.reduce(added, before.flat().sort((a, b) => a.at - b.at)))
  for (const account of new Set(opened.map((t) => t.account))) save(account)
}

/** Off also forgets the tabs of the time before. Texts and places are not in a tab, so they stay. */
export function turnTabs(on: boolean) {
  chooseStored('tabs', on ? 'on' : 'off')
  known = true
  put([])
  if (!on) for (const { key } of accountsNow()) save(key)
}

const mac = navigator.platform.startsWith('Mac')
/** A click that gives a tab and stays in the list: with Cmd, or with the middle button. */
export const staysHere = (event: { button: number; metaKey: boolean; ctrlKey: boolean }) => tabsOn() && (event.button === 1 || (event.button === 0 && (mac ? event.metaKey : event.ctrlKey)))
