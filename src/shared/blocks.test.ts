import { describe, expect, test } from 'vitest'
import { longText, manyParts, oddMarkdown } from '../../tests/rule-load'
import { besidesWords, blocksAt, frontMatterRows, hiddenMark, isComment, parseTree, plainText, readDocument, shownAddresses } from './blocks'
import { compareWords } from './compare'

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
  test('a setting with a value of a megabyte', () => {
    const [[name, value]] = frontMatterRows(longText().settings)
    expect([name, value]).toEqual(['title', 'a\u2028b'])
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

describe('text that is too much to lay out', () => {
  const kinds = (text: string) => readDocument(text).blocks.map((b) => [b.start, b.end, b.node.type])
  test.each(oddMarkdown())('%s: that part stays as it was written, and the rest is a page', (_, odd) => {
    const { blocks } = readDocument(`# Head\n\n${odd}\n\nLast **words**.\n`)
    const between = blocks.slice(1, -1)
    expect(new Set(between.map((b) => b.node.type))).toEqual(new Set(['source']))
    expect(between.map((b) => b.text).join('\n')).toBe(odd)
    expect(blocks[0].node.type).toBe('heading')
    expect(blocks.at(-1)!).toMatchObject({ start: odd.split('\n').length + 4, text: 'Last words.', node: { type: 'paragraph' } })
    // A description and a comment are read in the same way.
    expect(plainText(parseTree(odd))).toBe(odd)
  })
  test.each(manyParts)('very many %s: the whole text stays as it was written', (_, text) => {
    expect(kinds(text)).toEqual([[1, text.split('\n').length, 'source']])
  })
  test('many headings, quotes and lists of a normal size are laid out', () => {
    expect(new Set(kinds('Head\n===\n\nWords\n\n'.repeat(300)).map((k) => k[2]))).toEqual(new Set(['heading', 'paragraph']))
    const mail = 'I would keep the old number here.\n\n> How many times do we try a parcel again?\n> And who decides that?\n>\n> - the shop\n> - the courier\n\n'.repeat(1000)
    expect(new Set(kinds(mail).map((k) => k[2]))).toEqual(new Set(['paragraph', 'blockquote']))
    const changes = '## 1.2.3\n\n- Send a parcel again\n  after an hour\n\n- Ask the shop\n  - by mail\n  - by phone\n\n10. Tell the courier\n\n'.repeat(800)
    expect(new Set(kinds(changes).map((k) => k[2]))).toEqual(new Set(['heading', 'paragraph']))
    // The items of one list never count, however many there are.
    expect(new Set(kinds('- Send a parcel again\n\n'.repeat(8000)).map((k) => k[2]))).toEqual(new Set(['paragraph']))
  })
  test('Large diff in a code block: it is laid out, and the lists after it still count', () => {
    const diff = `\`\`\`diff\n${'-  - a parcel\n+ - b\n-\n> c\n'.repeat(3000)}\`\`\`\n`
    expect(kinds(`One\n\n${diff}\nTwo\n`).map((k) => k[2])).toEqual(['paragraph', 'code', 'paragraph'])
    for (const [, text] of manyParts) {
      expect(kinds(`${diff}\n${text}`).map((k) => k[2])).toEqual(['source'])
      // Not a code block: the fence is in raw HTML, in an item, or has another sign in its line.
      for (const top of ['<!--\n```\n-->\n\n', '<div>\n```\n\n', '- a\n  ```\n\n', '``` a`b\n\n']) expect(kinds(top + text).map((k) => k[2]), top).toEqual(['source'])
    }
  })
  test('text around it keeps its own form', () => {
    expect(kinds(`- one\n# ${'*a_ '.repeat(4000)}\nnext\n\n5. five`)).toEqual([[1, 1, 'paragraph'], [2, 2, 'source'], [3, 3, 'paragraph'], [5, 5, 'paragraph']])
    expect(readDocument(`1. one\n\n${'*a_ '.repeat(4000)}\n\n5. five`).blocks.map((b) => b.marker)).toEqual(['1.', undefined, '5.'])
  })
  test('text of a normal size is never too much', () => {
    const deep = `${'> '.repeat(20)}a\n\n${Array.from({ length: 20 }, (_, i) => `${'  '.repeat(i)}- a`).join('\n')}\n`
    const code = `\`\`\`json\n${'{ "a_b": [1, [2]], "c*d": "`" }\n'.repeat(5000)}\`\`\`\n`
    const table = `| a | b |\n| - | - |\n${'| `a_b` | **c** [d](e) |\n'.repeat(2000)}`
    const lines = 'a line of a normal paragraph, that ends here\n'.repeat(500)
    const words = 'A **normal** sentence with `code`, a [link](https://docs.example.net/a_b) and *more*. '.repeat(20)
    expect(new Set(kinds(`${deep}\n${code}\n${table}\n${lines}\n${words}\n`).map((k) => k[2]))).toEqual(new Set(['blockquote', 'paragraph', 'code', 'table']))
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
  test('the words of a block can have a mark before what GitLab hides', () => {
    const marked = (text: string) => plainText(readDocument(text).blocks[0].node, true, false, hiddenMark)
    expect(marked('One <!-- two --> three')).toBe(`One ${hiddenMark}<!-- two --> three`)
    expect(marked('```ts four\nfive\n```')).toBe(`${hiddenMark}ts four\nfive`)
    expect(marked('[six]: seven')).toBe(`${hiddenMark}[six]: seven`)
    // No text from outside has the mark.
    expect(marked(`One${hiddenMark}`)).toBe('One\ufffd')
    expect(readDocument(`---\na: ${hiddenMark}\n---\n`).blocks[0].text).not.toContain(hiddenMark)
  })
  test('the addresses that stand on the page of a changed file', () => {
    const shown = (text: string) => readDocument(text).blocks.flatMap((b) => shownAddresses(b.node))
    expect(shown('![a](https://x.nl/a.png "b") and [](https://x.nl/c) and [words](https://x.nl/d)')).toEqual(['https://x.nl/a.png "b"', 'https://x.nl/c'])
    // Those of the repository load by themselves, and then show no address.
    expect(shown('![a](./a.png) ![b](data:image/png;base64,AAAA)')).toEqual([])
    expect(shown('[![a](https://x.nl/a.png)](https://x.nl/b)')).toEqual(['https://x.nl/b', 'https://x.nl/a.png'])
  })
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
    ['a comment in a diagram', '```mermaid\nflowchart LR\n  %% secret\n  A --> B\n```', 'mermaid\nflowchart LR\n  %% secret\n  A --> B'],
    ['a link and a picture', '[one](https://x.nl/a "secret") ![two](b.png)', '[one](https://x.nl/a "secret") ![two](b.png)'],
    ['links that are their own words', 'https://x.nl www.x.nl <a@x.nl>', 'https://x.nl www.x.nl a@x.nl'],
    ['links to an address that stands elsewhere', '[one][a] ![two][a]\n\n[a]: https://x.nl', '[one][a] ![two][a]'],
  ])('all words of a block, also what GitLab hides: %s', (_, text, all) => expect(plainText(readDocument(text).blocks[0].node, true)).toBe(all))

  test('Another address: the addresses are apart from the words, so the old and the new words can show them', () => {
    const block = (address: string, times: number) => readDocument(`Read [the guide](${address}) in ${times} minutes.`).blocks[0].node
    const [before, after] = [block('https://x.nl/one', 3), block('https://x.nl/two "new"', 8)]
    expect(besidesWords(before)).toEqual(['https://x.nl/one'])
    const changes = compareWords(plainText(before, true), plainText(after, true)).filter((w) => w.change !== 'same')
    expect(changes.map((w) => w.text.trim())).toEqual(['one', 'two "new"', '3', '8'])
    expect(plainText(after, true, false)).toBe('Read the guide in 8 minutes.')
    expect(besidesWords(readDocument('```ts\na\n```').blocks[0].node)).toEqual(['ts'])
  })
})
