import { describe, expect, test } from 'vitest'
import { readDocument } from './blocks'
import { compareBlocks, compareWords } from './compare'
import { manyBlocks } from '../../tests/rule-load'

const compare = (a: string, b: string) =>
  compareBlocks(readDocument(a, 'o').blocks, readDocument(b).blocks)
    .filter((r) => r.change !== 'same')
    .map((r) => [r.change, r.block.text, ...(r.old ? [r.old.text] : [])])

describe('compare two versions', () => {
  test('new, changed and removed', () => {
    const before = '# T\n\nKeep this.\n\nThe system SHALL try 5 times.\n\nGone for good.\n\nEnd.\n'
    const after = '# T\n\nKeep this.\n\nThe system SHALL try 8 times.\n\nEnd.\n\nSomething fresh here.\n'
    expect(compare(before, after)).toEqual([
      ['changed', 'The system SHALL try 8 times.', 'The system SHALL try 5 times.'],
      ['removed', 'Gone for good.'],
      ['new', 'Something fresh here.'],
    ])
  })
  test('another line break or another number in a list is not a change', () => {
    expect(compare('one two\nthree\n', 'one two three\n')).toEqual([])
    expect(compare('1. a\n2. b\n', '1. new one\n2. a\n3. b\n')).toEqual([['new', 'new one']])
  })
  test('a ticked box is a change', () => expect(compare('- [ ] build it\n', '- [x] build it\n')).toEqual([['changed', 'build it', 'build it']]))
  test('code keeps its spaces', () => expect(compare('```\na  b\n```\n', '```\na b\n```\n')).toHaveLength(1))
  test('the rows give the whole new text, in order', () => {
    const after = readDocument('a b c\n\nd e f\n\ng h i\n').blocks
    const rows = compareBlocks(readDocument('a b x\n\nq r s\n\ng h i\n', 'o').blocks, after)
    expect(rows.filter((r) => r.change !== 'removed').map((r) => r.block)).toEqual(after)
  })
  // How long it takes: "the rules" in tests/speed.spec.ts, which holds the 15 seconds. Here it may take as long as a busy computer needs:
  // it takes 3 to 4 seconds, and the 5 seconds that a test gets by default are not a promise of cairn.
  test('a whole new text of thousands of blocks: every new block is there', { timeout: 60_000 }, () => {
    const rows = compareBlocks(readDocument(manyBlocks('apple'), 'o').blocks, readDocument(manyBlocks('pear')).blocks)
    expect(rows.filter((r) => r.change !== 'removed')).toHaveLength(6000)
  })
})

test('words', () => {
  expect(compareWords('at most 5 times', 'at most 8 times')).toEqual([
    { text: 'at most ', change: 'same' },
    { text: '5', change: 'removed' },
    { text: '8', change: 'new' },
    { text: ' times', change: 'same' },
  ])
})
