import { expect, test } from 'vitest'
import { patchLines, threadDiff } from './thread-diff'

test('thread excerpt stays inside the same hunk and commit', () => {
  const lines = patchLines('@@ -1 +1 @@\n a\n@@ -12,2 +12,2 @@\n-old\n+new\n same')
  const now = { head: 'a', base: 'b' }
  const at = { oldPath: 'a', newPath: 'a', type: 'text', head: 'a', start: 12, end: 12, side: 'new' } as const
  expect(threadDiff(lines, at, now).map((l) => l.text)).toEqual(['old', 'new', 'same'])
  expect(threadDiff(lines, { ...at, side: 'old' }, now).map((l) => l.text)).toEqual(['old', 'new'])
  expect(threadDiff(lines, at, { ...now, head: 'b' })).toEqual([])
  expect(threadDiff([], at, now)).toEqual([])
})

test('an old line from before another target branch has no excerpt, until it has its line in the new old text', () => {
  const lines = patchLines('@@ -1,3 +1,3 @@\n first\n-another text of the new target\n+new\n last\n')
  const at = { oldPath: 'a', newPath: 'a', type: 'text', head: 'h', base: 'b1', start: 2, end: 2, side: 'old' } as const
  const now = { head: 'h', base: 'b2' }
  expect(threadDiff(lines, at, now)).toEqual([])
  for (const same of [{ ...at, base: 'b2' }, { ...at, base: undefined }]) expect(threadDiff(lines, same, now).map((l) => l.text)).toContain('another text of the new target')
  expect(threadDiff(lines, { ...at, side: 'new' }, now).map((l) => l.text)).toContain('new')
})
