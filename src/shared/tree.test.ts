import { describe, expect, test } from 'vitest'
import { allViewed, buildTree, folderCounts, foldersOf, visibleRows, type TreeNode } from './tree'
import { viewState } from './viewed'
import type { ChangedFile } from './types'

const file = (path: string, kind: ChangedFile['kind'] = 'changed', from = path): ChangedFile => ({ oldPath: from, newPath: path, kind, tooLarge: false, noLines: false, diff: '' })
const entries = (files: (string | ChangedFile)[]) => files.map((f, i) => ({ file: typeof f === 'string' ? file(f) : f, number: i + 1 }))

/** The tree as lines: two spaces per level, a slash after a folder, and the number of a file. */
function draw(nodes: TreeNode<{ number: number }>[], depth = 0): string[] {
  return nodes.flatMap((n) => n.kind === 'folder' ? [`${'  '.repeat(depth)}${n.name}/`, ...draw(n.children, depth + 1)] : [`${'  '.repeat(depth)}${n.entry.number}. ${n.name}`])
}

describe('Folders in the file tree', () => {
  test('Nested folders', () => {
    expect(draw(buildTree(entries(['src/delivery/worker.go', 'src/delivery/retry/limit.go', 'src/api.go'])))).toEqual([
      'src/',
      '  delivery/',
      '    retry/',
      '      2. limit.go',
      '    1. worker.go',
      '  3. api.go',
    ])
  })
  test('Folder with one subfolder', () => {
    const tree = buildTree(entries(['openspec/changes/retry-parcels/proposal.md', 'openspec/changes/retry-parcels/specs/delivery/spec.md', 'openspec/changes/retry-parcels/design.md']))
    expect(draw(tree)).toEqual([
      'openspec/changes/retry-parcels/',
      '  specs/delivery/',
      '    2. spec.md',
      '  3. design.md',
      '  1. proposal.md',
    ])
    expect(tree[0].path).toBe('openspec/changes/retry-parcels')
    expect((tree[0] as any).children[0].path).toBe('openspec/changes/retry-parcels/specs/delivery')
  })
  test('File in the top folder', () => {
    expect(draw(buildTree(entries(['README.md', 'src/a.ts', 'docs/b.md', 'CHANGELOG.md'])))).toEqual([
      'docs/',
      '  3. b.md',
      'src/',
      '  2. a.ts',
      '4. CHANGELOG.md',
      '1. README.md',
    ])
  })
  test('Renamed or deleted file', () => {
    const tree = buildTree(entries([file('docs/couriers.md', 'renamed', 'old/partners.md'), file('docs/by-hand.md', 'deleted'), file('src/gone.ts', 'deleted', 'lib/gone.ts')]))
    expect(draw(tree)).toEqual(['docs/', '  2. by-hand.md', '  1. couriers.md', 'lib/', '  3. gone.ts'])
  })
  test('the order of the reading order does not change the tree, and each file keeps its number', () => {
    const paths = ['b/2.md', 'a/1.md', 'b/1.md']
    expect(draw(buildTree(entries(paths)))).toEqual(['a/', '  2. 1.md', 'b/', '  3. 1.md', '  1. 2.md'])
  })
  test('a name is only text', () => {
    expect(draw(buildTree(entries(['<b>/x.md', '<b>/y.md'])))).toEqual(['<b>/', '  1. x.md', '  2. y.md'])
  })
})

describe('Rows on the screen', () => {
  const tree = buildTree(entries(['src/delivery/worker.go', 'src/delivery/retry/limit.go', 'README.md']))
  test('the files of a closed folder have no row, and each row knows its level and folder', () => {
    const rows = visibleRows(tree, (path) => path !== 'src/delivery/retry')
    expect(rows.map((r) => [r.node.name, r.level, r.parent?.name, r.open])).toEqual([
      ['src/delivery', 1, undefined, true],
      ['retry', 2, 'src/delivery', false],
      ['worker.go', 2, 'src/delivery', undefined],
      ['README.md', 1, undefined, undefined],
    ])
  })
  test('the folders of a file, also of a joined folder', () => {
    expect(foldersOf('src/delivery/retry/limit.go')).toEqual(['src', 'src/delivery', 'src/delivery/retry'])
    expect(foldersOf('README.md')).toEqual([])
  })
})

describe('Viewed per folder', () => {
  const paths = ['src/delivery/a.go', 'src/delivery/b.go', 'src/delivery/c.go', 'src/delivery/retry/d.go', 'src/delivery/retry/e.go', 'src/api.go', 'README.md']
  const tree = buildTree(entries(paths))
  const about = (viewed: string[], threads: Record<string, number> = {}, pending: Record<string, number> = {}) => ({
    viewed: (p: string) => viewed.includes(p), threads: (p: string) => threads[p] ?? 0, pending: (p: string) => pending[p] ?? 0,
  })
  test('Count in a folder: subfolders count too', () => {
    const counts = folderCounts(tree, about(['src/delivery/a.go', 'src/delivery/retry/e.go', 'README.md']))
    expect(counts.get('src/delivery')).toEqual({ files: 5, viewed: 2, threads: 0, pending: 0 })
    expect(counts.get('src/delivery/retry')).toEqual({ files: 2, viewed: 1, threads: 0, pending: 0 })
    expect(counts.get('src')).toEqual({ files: 6, viewed: 2, threads: 0, pending: 0 })
    expect(counts.has('')).toBe(false)
  })
  test('Folder fully viewed, and Incomplete file list in the tree', () => {
    const counts = folderCounts(tree, about(paths.slice(0, 5)))
    expect(allViewed(counts.get('src/delivery')!, true)).toBe(true)
    expect(allViewed(counts.get('src/delivery')!, false)).toBe(false)
    expect(allViewed(counts.get('src')!, true)).toBe(false)
  })
  test('File changed after viewing in a folder', () => {
    const refs = { head: 'h2', base: 'b', start: 'b' }
    const marks: Record<string, { head: string; base: string; print?: string }> = Object.fromEntries(paths.slice(0, 5).map((p) => [p, { head: 'h1', base: 'b', print: 'same' }]))
    const files = new Map(paths.map((p) => [p, { ...file(p), print: p === 'src/delivery/b.go' ? 'other' : 'same' }]))
    const counts = folderCounts(tree, about(paths.filter((p) => viewState(marks[p], files.get(p)!, refs as any) === 'viewed')))
    expect(counts.get('src/delivery')).toMatchObject({ files: 5, viewed: 4 })
    expect(allViewed(counts.get('src/delivery')!, true)).toBe(false)
  })
  test('Threads in a closed folder: open threads and pending comments add up', () => {
    const counts = folderCounts(tree, about([], { 'src/delivery/a.go': 2, 'src/delivery/retry/d.go': 1, 'src/api.go': 4 }, { 'src/delivery/retry/e.go': 1 }))
    expect(counts.get('src/delivery')).toEqual({ files: 5, viewed: 0, threads: 3, pending: 1 })
    expect(counts.get('src')).toMatchObject({ threads: 7, pending: 1 })
  })
})
