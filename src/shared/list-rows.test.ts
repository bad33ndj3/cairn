import { describe, expect, test } from 'vitest'
import { blocksOf, isMachine, since, splitTitle } from './list-rows'
import type { OverviewItem } from './types'

describe('splitTitle', () => {
  test.each([
    ['feat(billing): store customer corrections (OPS-152)', { kind: 'feat(billing)', scope: 'billing', words: 'store customer corrections', ticket: 'OPS-152' }],
    ['feat(api)!: drop the old route', { kind: 'feat(api)!', scope: 'api', words: 'drop the old route' }],
    ['ci: pull the base image', { kind: 'ci', words: 'pull the base image' }],
    ['OPS-143: Reserve the #alerts channel', { words: 'Reserve the #alerts channel', ticket: 'OPS-143' }],
    ['[OPS-143] Reserve the channel', { words: 'Reserve the channel', ticket: 'OPS-143' }],
    ['fix(parcels): OPS-9: count twice', { kind: 'fix(parcels)', scope: 'parcels', words: 'count twice', ticket: 'OPS-9' }],
    ['AI: make the spec the source', { kind: 'AI', words: 'make the spec the source' }],
    ['Show the courier on the label', { words: 'Show the courier on the label' }],
    ['Two words: that is a sentence', { words: 'Two words: that is a sentence' }],
    ['fix:', { words: 'fix:' }],
    ['Move to v2 at 10:30', { words: 'Move to v2 at 10:30' }],
  ])('%s', (title, parts) => expect(splitTitle(title)).toEqual(parts))
})

const item = (iid: number, id: number, title: string, name = `Person ${id}`) => ({ ref: { host: 'gitlab.com', project: 'a/b', iid }, title, author: { id, name, username: name.toLowerCase().replace(' ', '') } }) as OverviewItem

test('blocks: one author and one subject together, machines last, and the rest keeps its order', () => {
  const blocks = blocksOf([item(1, 9, 'chore(deps): Update a', 'update-bot'), item(2, 5, 'feat(alerts): a'), item(3, 6, 'Plain'), item(4, 5, 'feat(billing): b'), item(5, 5, 'fix(alerts): c'), item(6, 5, 'feat: d'), item(7, 5, 'feat: e')])
  expect(blocks.map((b) => [b.author.id, b.rows.map((r) => r.item.ref.iid)])).toEqual([[5, [2, 5, 4, 6, 7]], [6, [3]], [9, [1]]])
  expect(blocks[0].rows.map((r) => r.same)).toEqual([false, true, false, false, false])
})

test('a machine is known by a whole word in its name', () => {
  expect(['update-bot', 'renovate', 'project_12_bot_ab'].map((name) => isMachine({ name, username: 'x' }))).toEqual([true, true, true])
  expect(['Abbott', 'Botha', 'Sam'].map((name) => isMachine({ name, username: 'x' }))).toEqual([false, false, false])
})

test('since', () => {
  const now = Date.parse('2026-01-30T12:00:00Z')
  expect(['2026-01-30T11:59:50Z', '2026-01-30T11:19:00Z', '2026-01-30T07:00:00Z', '2026-01-10T12:00:00Z', 'x'].map((t) => since(t, now))).toEqual(['now', '41 min', '5 h', '20 d', ''])
})
