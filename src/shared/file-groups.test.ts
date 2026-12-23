import { expect, test } from 'vitest'
import { fileGroups, largeReviewThreshold, visibleCount } from './file-groups'
import { readingOrder } from './reading-order'
import { toFile } from './files'

const files = Array.from({ length: 21 }, (_, i) => toFile({ old_path: `src/${i}.ts`, new_path: `src/${i}.ts`, diff: '@@ -1 +1 @@\n-a\n+b\n' }))
test('folders begin above 20 and keep the current file visible beyond the first four', () => {
  const groups = (count: number) => fileGroups(readingOrder('', files.slice(0, count)).files, false, count > largeReviewThreshold)
  expect(groups(20).map((g) => g.name)).toEqual(['OpenSpec', 'Other files'])
  expect(groups(21).map((g) => g.name)).toEqual(['src'])
  const [folder] = groups(21)
  expect(visibleCount(folder)).toBe(4)
  expect(visibleCount(folder, folder.files[12].file.newPath)).toBe(13)
})
test('a large v1 block stays flat', () => {
  const order = readingOrder('<!-- cairn:v1 -->\n1. **high** `src/5.ts`: Look here.\n<!-- /cairn -->', files)
  const groups = fileGroups(order.files, true, true)
  expect(groups[0].name).toBe('Reading order')
  expect(groups[0].fold).toBeUndefined()
  expect(groups[1].files).toHaveLength(20)
})
