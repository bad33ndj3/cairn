import { expect, test } from 'vitest'
import { orderFiles, pathOf, shortName } from './order'
import type { ChangedFile } from './types'

const file = (path: string, kind: ChangedFile['kind'] = 'changed'): ChangedFile => ({ oldPath: path, newPath: path, kind, tooLarge: false, noLines: false, diff: '' })

test('OpenSpec, then other Markdown, then code', () => {
  const paths = [
    'src/main.ts',
    'README.md',
    'openspec/changes/b-two/tasks.md',
    'openspec/changes/a-one/tasks.md',
    'openspec/changes/a-one/design.md',
    'openspec/changes/a-one/specs/z/spec.md',
    'openspec/changes/a-one/notes.md',
    'openspec/changes/a-one/specs/b/spec.md',
    'openspec/changes/a-one/proposal.md',
    'docs/a.MD',
    'openspec/changes/b-two/proposal.md',
    'openspec/changes/a-one/.openspec.yaml',
  ]
  expect(orderFiles(paths.map((p) => file(p))).map(pathOf)).toEqual([
    'openspec/changes/a-one/proposal.md',
    'openspec/changes/a-one/specs/b/spec.md',
    'openspec/changes/a-one/specs/z/spec.md',
    'openspec/changes/a-one/design.md',
    'openspec/changes/a-one/tasks.md',
    'openspec/changes/b-two/proposal.md',
    'openspec/changes/b-two/tasks.md',
    'README.md',
    'docs/a.MD',
    'openspec/changes/a-one/notes.md',
    'openspec/changes/a-one/.openspec.yaml',
    'src/main.ts',
  ])
})
test('short names', () => {
  expect(shortName('openspec/changes/x/specs/webhooks/spec.md')).toEqual({ name: 'webhooks/spec.md', folder: 'openspec/changes/x/specs' })
  expect(shortName('a.md')).toEqual({ name: 'a.md', folder: '' })
})
