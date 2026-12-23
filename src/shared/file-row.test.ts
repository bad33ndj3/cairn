import { describe, expect, test } from 'vitest'
import { cutStart, fileRow, folderLength, nameLength, walked } from './file-row'
import type { Reason } from './reading-order'

const why = (text: string): Reason => ({ level: 'high', text, lines: [] })
const row = (more: Partial<Parameters<typeof fileRow>[0]> = {}) => fileRow({ path: 'internal/delivery/worker.go', reasons: [], viewed: false, current: false, ...more })

describe('the row of a file', () => {
  test('Reason or folder: the first reason on line two, else the folder', () => {
    expect(row({ reasons: [why('Two workers can fetch the same row.')] }).second).toEqual({ kind: 'why', text: 'Two workers can fetch the same row.' })
    expect(row().second).toEqual({ kind: 'folder', text: 'internal/delivery' })
    expect(row({ path: 'go.sum' }).second).toEqual({ kind: 'folder', text: 'repository root' })
  })
  test('Several reasons: line two has the first, the tooltip has the path and each one', () => {
    const r = row({ reasons: [why('First.'), why('Second.')] })
    expect(r.second.text).toBe('First.')
    expect(r.tip).toBe('internal/delivery/worker.go\nFirst.\nSecond.')
    expect(row().tip).toBe('internal/delivery/worker.go')
  })
  test('Stones: open, then viewed, then skip, then high', () => {
    expect(row({ current: true, viewed: true, level: 'high' }).stone).toBe('current')
    expect(row({ viewed: true, level: 'high' }).stone).toBe('viewed')
    expect(row({ level: 'skip' }).stone).toBe('skip')
    expect(row({ viewed: true, same: true }).stone).toBe('same')
    expect(row({ level: 'high' }).stone).toBe('high')
    expect(row({ level: 'medium' }).stone).toBe('plain')
    expect(row().stone).toBe('plain')
  })
  test('Viewed file with high risk: the word stays', () => {
    expect(row({ viewed: true, level: 'high' }).risk).toBe('high')
    expect(row({ level: 'skip' }).risk).toBe('skip')
    expect(row({ level: 'medium' }).risk).toBeUndefined()
    expect(row({ level: 'low' }).risk).toBeUndefined()
  })
  test('Long path: the name is cut in the middle, the folder at the start', () => {
    const folder = 'services/hooks-api/internal/delivery/workers/background'
    const name = 'worker_with_exponential_backoff_and_dead_letter_handling.go'
    const r = row({ path: `${folder}/${name}` })
    expect(r.name).toHaveLength(nameLength)
    expect(r.name).toBe('worker_with_exp…er_handling.go')
    expect(r.second.text).toHaveLength(folderLength)
    expect(r.second.text).toBe('…ernal/delivery/workers/background')
    expect(r.tip).toBe(`${folder}/${name}`)
    // A spec keeps its folder in its name, as the list did before.
    expect(row({ path: 'openspec/changes/retry/specs/webhooks/spec.md' }).name).toBe('webhooks/spec.md')
  })
  test('cutStart keeps short text', () => {
    expect(cutStart('migrations')).toBe('migrations')
    expect(cutStart('abcdef', 4)).toBe('…def')
  })
})

describe('the trail', () => {
  test('the line is walked between two viewed files', () => {
    const viewed = [true, true, false, true, true]
    expect(viewed.map((_, i) => walked(viewed, i))).toEqual([true, true, false, false, true])
  })
})
