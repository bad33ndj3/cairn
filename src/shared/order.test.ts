import { describe, expect, test } from 'vitest'
import { orderFiles, pathOf, shortName } from './order'
import type { ChangedFile } from './types'

const file = (path: string, kind: ChangedFile['kind'] = 'changed'): ChangedFile => ({ oldPath: path, newPath: path, kind, tooLarge: false, noLines: false, diff: '' })

const moved = (from: string, to: string, diff = ''): ChangedFile => ({ ...file(to, 'renamed'), oldPath: from, diff, noLines: !diff })
const ordered = (files: (string | ChangedFile)[]) => orderFiles(files.map((f) => (typeof f === 'string' ? file(f) : f))).map(pathOf)

describe('Order without a block', () => {
  test('OpenSpec change with code', () => {
    const a = 'openspec/changes/a'
    expect(ordered(['cmd/main.go', `${a}/tasks.md`, `${a}/design.md`, `${a}/specs/z/spec.md`, `${a}/.openspec.yaml`, `${a}/specs/b/spec.md`, `${a}/proposal.md`])).toEqual([
      `${a}/proposal.md`, `${a}/specs/b/spec.md`, `${a}/specs/z/spec.md`, `${a}/design.md`, `${a}/tasks.md`, `${a}/.openspec.yaml`, 'cmd/main.go',
    ])
  })
  test('Two OpenSpec changes', () => {
    expect(ordered(['openspec/changes/b/proposal.md', 'openspec/changes/a-2/proposal.md', 'openspec/changes/a/notes.md', 'openspec/changes/a/tasks.md', 'openspec/changes/b/design.md'])).toEqual([
      'openspec/changes/a-2/proposal.md', 'openspec/changes/a/tasks.md', 'openspec/changes/a/notes.md', 'openspec/changes/b/proposal.md', 'openspec/changes/b/design.md',
    ])
  })
  test('Archived change', () => {
    const to = 'openspec/changes/archive/2026-01-05-a'
    expect(ordered([moved('openspec/changes/a/proposal.md', `${to}/proposal.md`), moved('openspec/changes/a/tasks.md', `${to}/tasks.md`, '@@ -1 +1 @@\n-a\n+b\n'), 'src/a.ts', 'openspec/specs/delivery/spec.md'])).toEqual([
      'openspec/specs/delivery/spec.md', `${to}/tasks.md`, 'src/a.ts', `${to}/proposal.md`,
    ])
  })
  test('Only code', () => {
    expect(ordered(['src/b.ts', 'README.md', 'docs/a.md', moved('src/old.ts', 'src/a.ts')])).toEqual(['README.md', 'docs/a.md', 'src/a.ts', 'src/b.ts'])
  })
  test('a project in a folder of a larger repository', () => {
    expect(ordered(['app/a.ts', 'app/openspec/changes/x/proposal.md', 'app/not-openspec/changes/x/proposal.md'])[0]).toBe('app/openspec/changes/x/proposal.md')
  })
})
test('short names', () => {
  expect(shortName('openspec/changes/x/specs/webhooks/spec.md')).toEqual({ name: 'webhooks/spec.md', folder: 'openspec/changes/x/specs' })
  expect(shortName('a.md')).toEqual({ name: 'a.md', folder: '' })
})
