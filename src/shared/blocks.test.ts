import { describe, expect, test } from 'vitest'
import { blocksAt, frontMatterRows, readDocument, withoutCairnBlock } from './blocks'

const places = (text: string) => readDocument(text).blocks.map((b) => [b.start, b.end, b.marker ?? b.node.type, b.indent, b.text])

describe('blocks know their lines', () => {
  test('headings, wrapped paragraphs, code and tables', () => {
    expect(places('# One\n\nTwo\nlines\n\n```ts\nlet a\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n')).toEqual([
      [1, 1, 'heading', 0, 'One'],
      [3, 4, 'paragraph', 0, 'Two\nlines'],
      [6, 8, 'code', 0, 'let a'],
      [10, 12, 'table', 0, 'a | b\n1 | 2'],
    ])
  })
  test('every item of a list is a block', () => {
    expect(places('- one\n  - deep\n\n  more\n- [x] done\n\n3. three\n4. four\n')).toEqual([
      [1, 1, '•', 0, 'one'],
      [2, 2, '•', 1, 'deep'],
      [4, 4, 'paragraph', 1, 'more'],
      [5, 5, '•', 0, 'done'],
      [7, 7, '3.', 0, 'three'],
      [8, 8, '4.', 0, 'four'],
    ])
    expect(readDocument('- [x] done').blocks[0].checked).toBe(true)
  })
  test('front matter keeps all line numbers right', () => {
    const doc = readDocument('---\ntitle: Parcels\ntags:\n  - a\n---\n\n# Head\n')
    expect(doc.blocks.map((b) => [b.start, b.end, b.node.type])).toEqual([[1, 5, 'front'], [7, 7, 'heading']])
    expect(frontMatterRows(doc.blocks[0].node.value!)).toEqual([['title', 'Parcels'], ['tags', '- a']])
    expect(readDocument('---\n\ntext').blocks.map((b) => b.node.type)).toEqual(['thematicBreak', 'paragraph'])
  })
  test('Windows line ends and a lone carriage return', () => {
    expect(places('a\r\n\r\nb\rc\r\n\r\nd\r\n').map((b) => b.slice(0, 2))).toEqual([[1, 1], [3, 3], [5, 5]])
  })
  test('a hidden comment is there, but not shown', () => {
    expect(readDocument('<!-- x -->\n\n<b>y</b>\n\n[a]: https://x.nl\n').blocks.map((b) => b.hidden)).toEqual([true, false, true])
  })
  test('an empty item and an empty file', () => {
    expect(places('-\n- a\n')).toEqual([[1, 1, '•', 0, ''], [2, 2, '•', 0, 'a']])
    expect(readDocument('')).toMatchObject({ blocks: [], lineCount: 0 })
    expect(readDocument('a\nb').lineCount).toBe(2)
  })
})

test('a line always finds a block', () => {
  const { blocks } = readDocument('<!-- top -->\n\none\n\n<!-- hidden -->\n\ntwo\n\n- a\n- b\n')
  const at = (a: number, b = a) => blocksAt(blocks, a, b).map((x) => x.text)
  expect(at(3)).toEqual(['one'])
  expect(at(4)).toEqual(['one'])
  expect(at(5)).toEqual(['one'])
  expect(at(1)).toEqual(['one'])
  expect(at(7, 10)).toEqual(['two', 'a', 'b'])
  expect(at(99)).toEqual(['b'])
})

test('the cairn block is left out of the description', () => {
  const block = '<!-- cairn:v1 head=abc123 -->\n1. **high** `a.md`: read this\n<!-- /cairn -->\n'
  expect(withoutCairnBlock(`Why\n\n${block}\nAfter`)).toBe('Why\n\n\nAfter')
  expect(withoutCairnBlock(block)).toBe('')
  expect(withoutCairnBlock('Text <!-- cairn:v1 --> in a line')).toBe('Text <!-- cairn:v1 --> in a line')
  expect(withoutCairnBlock('<!-- cairn:v1 head=a -->\nnever closed')).toContain('never closed')
})
