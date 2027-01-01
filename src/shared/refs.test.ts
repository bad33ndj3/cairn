import { expect, test } from 'vitest'
import { nameOf, onOtherOldText, sameRefs } from './refs'

const read = { head: 'h1', base: 'b1' }

test('The same head and base is the same version', () => {
  expect(sameRefs(read, { ...read })).toBe(true)
  expect(nameOf(read)).toBe(nameOf({ ...read }))
})

test.each([
  ['a new commit', { head: 'h2', base: 'b1' }],
  ['another target branch: the same head, another base', { head: 'h1', base: 'b2' }],
])('After %s it is another version', (_, now) => {
  expect(sameRefs(read, now)).toBe(false)
  expect(nameOf(now)).not.toBe(nameOf(read))
})

test('A part that is missing is only the same as a missing part', () => {
  expect(sameRefs({ head: 'h1' }, read)).toBe(false)
  expect(sameRefs({ head: 'h1' }, { head: 'h1' })).toBe(true)
})

test('Only an old line with a base of its own stands on the old text of another target branch', () => {
  const now = { head: 'h1', base: 'b2' }
  expect(onOtherOldText({ ...read, side: 'old' }, now)).toBe(true)
  expect(onOtherOldText({ ...read, side: 'new' }, now)).toBe(false)
  expect(onOtherOldText({ ...read, side: 'old' }, read)).toBe(false)
  // From an older cairn, or from before a push.
  expect(onOtherOldText({ head: 'h1', side: 'old' }, now)).toBe(false)
  expect(onOtherOldText({ ...read, side: 'old' }, { ...now, head: 'h2' })).toBe(false)
})
