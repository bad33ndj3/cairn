import { describe, expect, it } from 'vitest'
import type { AccountKey } from './account'
import { added, fitting, neighbour, step, tabKey, type Tab } from './tabs'

const [one, two] = ['first', 'second'] as AccountKey[]
const tab = (iid: number, account = one, title = `Change ${iid}`): Tab => ({ account, ref: { host: 'gitlab.com', project: 'parcels/api', iid }, title, at: iid })
const row = [tab(1), tab(2), tab(3)]
const key = (iid: number) => tabKey(tab(iid))

describe('The rules of the tabs', () => {
  it('Open a merge request that has a tab: there is no second one, and the title is the newest', () => {
    expect(added(row, { ...tab(2), title: 'New words' }).map((t) => t.title)).toEqual(['Change 1', 'New words', 'Change 3'])
    expect(added(row, tab(9)).map((t) => t.ref.iid)).toEqual([1, 2, 3, 9])
    expect(added(row, tab(9)).at(-1)!.at).toBe(4)
  })

  it('Two accounts: the same merge request has a tab for each', () => {
    expect(added(row, tab(2, two))).toHaveLength(4)
  })

  it('Close the current tab: the one after it, or the one before it at the end of the row', () => {
    expect(neighbour(row, key(1))).toBe(row[1])
    expect(neighbour(row, key(3))).toBe(row[1])
    expect(neighbour([row[0]], key(1))).toBeUndefined()
  })

  it('Next and previous tab: round and round, and from the list the first or the last', () => {
    expect(step(row, key(1), 1)).toBe(row[1])
    expect(step(row, key(3), 1)).toBe(row[0])
    expect(step(row, key(1), -1)).toBe(row[2])
    expect(step(row, undefined, 1)).toBe(row[0])
    expect(step(row, undefined, -1)).toBe(row[2])
    expect(step([], undefined, 1)).toBeUndefined()
  })

  it('More tabs than fit: the first ones stay, and the current one is always there', () => {
    const many = [1, 2, 3, 4, 5].map((iid) => tab(iid))
    const shown = (width: number, current?: string) => fitting(many, current, width).map((t) => t.ref.iid)
    expect(shown(5 * 156)).toEqual([1, 2, 3, 4, 5])
    expect(shown(5 * 156 - 1)).toEqual([1, 2, 3, 4])
    expect(shown(3 * 156)).toEqual([1, 2])
    expect(shown(3 * 156, key(5))).toEqual([1, 5])
    expect(shown(3 * 156, key(2))).toEqual([1, 2])
    expect(shown(0, key(4))).toEqual([4])
    expect(shown(0)).toEqual([1])
  })
})
