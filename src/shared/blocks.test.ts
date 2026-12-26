import { describe, expect, test } from 'vitest'
import { blocksAt, frontMatterRows, isComment, parseTree, plainText, readDocument } from './blocks'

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

describe('text that GitLab hides', () => {
  test.each([
    ['one comment', '<!-- a -->', true],
    ['more comments', ' <!-- a --> <!-- b\nc -->\n<!-- d -->\n', true],
    ['words between two comments', '<!-- a --> words <!-- b -->', false],
    ['words before', 'words <!-- a -->', false],
    ['words after', '<!-- a --> words', false],
    ['a comment that never ends', '<!-- a', false],
    ['a second comment that never ends', '<!-- a --> <!-- b', false],
    ['an end that browsers and the rules of Markdown read differently', '<!-- a --!> words <!-- b -->', false],
    ['a comment without words, with words after it', '<!--> words -->', false],
    ['other HTML', '<details hidden>', false],
    ['nothing', '', false],
  ])('%s', (_, html, hidden) => expect(isComment(html)).toBe(hidden))

  test('words between two comments are words of the page', () => {
    const [block] = readDocument('<!-- a --> words <!-- b -->\n').blocks
    expect(block).toMatchObject({ hidden: false, text: '<!-- a --> words <!-- b -->' })
    expect(plainText(parseTree('One <!-- a --> two\n\n<!-- b -->'))).toBe('One  two\n')
  })

  test.each([
    ['in a sentence', 'One <!-- secret --> two', 'One <!-- secret --> two'],
    ['in a heading', '# One <!-- secret -->', 'One <!-- secret -->'],
    ['in a quote', '> One\n>\n> <!-- secret -->', 'One\n<!-- secret -->'],
    ['in a table', '| a |\n| - |\n| b <!-- secret --> |', 'a\nb <!-- secret -->'],
    ['the address of a link in a quote', '> [a]: https://x.nl "secret"', '[a]: https://x.nl "secret"'],
    ['the words after the language of code', '```ts secret\nlet a\n```', 'ts secret\nlet a'],
    ['a comment in a diagram', '```mermaid\nflowchart LR\n  %% secret\n  A --> B\n```', 'flowchart LR\n  %% secret\n  A --> B'],
  ])('all words of a block, also what GitLab hides: %s', (_, text, all) => expect(plainText(readDocument(text).blocks[0].node, true)).toBe(all))
})
