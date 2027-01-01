import type { AccountKey } from './account'
import { keyOf } from './link'
import type { StoredTab } from './types'

/** A tab is a name and a place, never a page. It opens as the account that it was opened with. */
export type Tab = StoredTab & { account: AccountKey }

export const tabKey = ({ account, ref }: Pick<Tab, 'account' | 'ref'>) => `${account} ${keyOf(ref)}`

/** With a tab for this merge request at the end, or with its newest title when it has one. */
export function added(tabs: readonly Tab[], next: Omit<Tab, 'at'>): Tab[] {
  const key = tabKey(next)
  if (tabs.some((t) => tabKey(t) === key)) return tabs.map((t) => (tabKey(t) === key ? { ...t, title: next.title } : t))
  return [...tabs, { ...next, at: Math.max(0, ...tabs.map((t) => t.at)) + 1 }]
}

/** Where the user goes when this tab closes: to the one after it, or the one before it at the end of the row. */
export function neighbour(tabs: readonly Tab[], key: string): Tab | undefined {
  const at = tabs.findIndex((t) => tabKey(t) === key)
  return tabs[at + 1] ?? tabs[at - 1]
}

/** The next tab or the one before, round and round. Without a current one, the first or the last. */
export function step(tabs: readonly Tab[], current: string | undefined, by: 1 | -1): Tab | undefined {
  const at = tabs.findIndex((t) => tabKey(t) === current)
  return tabs.at(at < 0 ? (by === 1 ? 0 : -1) : (at + by) % tabs.length)
}

/** In pixels: a title that can be read, with its cross, and the button with the number of tabs that do not fit. */
const least = 156
const more = 92

/** The tabs that fit in this width. The first ones stay where they are, and a current one that does not fit takes the last place. */
export function fitting(tabs: readonly Tab[], current: string | undefined, width: number): Tab[] {
  if (tabs.length * least <= width) return [...tabs]
  const room = Math.max(1, Math.floor((width - more) / least))
  const shown = tabs.slice(0, room)
  const hidden = tabs.slice(room).find((t) => tabKey(t) === current)
  return hidden ? [...shown.slice(0, -1), hidden] : shown
}
