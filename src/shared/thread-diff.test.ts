import { expect, test } from 'vitest'
import { patchLines, threadDiff } from './thread-diff'

test('thread excerpt stays inside the same hunk and commit', () => {
  const lines = patchLines('@@ -1 +1 @@\n a\n@@ -12,2 +12,2 @@\n-old\n+new\n same')
  const at = { oldPath: 'a', newPath: 'a', type: 'text', head: 'a', start: 12, end: 12, side: 'new' } as const
  expect(threadDiff(lines, at, 'a').map((l) => l.text)).toEqual(['old', 'new', 'same'])
  expect(threadDiff(lines, { ...at, side: 'old' }, 'a').map((l) => l.text)).toEqual(['old', 'new'])
  expect(threadDiff(lines, at, 'b')).toEqual([])
  expect(threadDiff([], at, 'a')).toEqual([])
})
