import type { Nodes } from 'mdast'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { hostileHtml, hostileScripts, leftOutMarks } from '../../tests/rule-load'
import { parseTree, plainText, readDocument, type Node } from '../shared/blocks'
import { BlockText, Text, type TextContext } from './render'

// It draws in a frame of the window, and the source stands on the page until then.
vi.mock('./draw', () => ({}))

const markup = (text: string, whole = true) => {
  const { blocks, definitions } = readDocument(text)
  const c: TextContext = { path: 'docs/a.md', definitions, whole, image: async () => '', go() {} }
  return blocks.map((block) => renderToStaticMarkup(createElement(BlockText, { block, c }))).join('\n')
}
/** What a reader of a changed file can see of a text, before any picture came in: its words, and the words on hover. */
const pageOf = (text: string) => markup(text).replace(/<[^>]*>/g, (tag) => ` ${/ title="([^"]*)"/.exec(tag)?.[1] ?? ''} `)
const everyWord = (text: string) => {
  const words = text.match(/[a-z]{4,}/g) ?? []
  const page = pageOf(text)
  expect(words.filter((word) => !page.includes(word)), 'on the page of a changed file').toEqual([])
  const all = readDocument(text).blocks.map((block) => plainText(block.node, true)).join('\n')
  expect(words.filter((word) => !all.includes(word)), 'in the old and the new words of a block').toEqual([])
}

/**
 * Every kind of node that the Markdown parser can give, with its own fields and a text that has a word in each field with words.
 * Is a kind or a field missing here? Then first show its words in `render` and give them in `plainText`, and add it after that.
 * `yaml` is not here: the parser does not read the settings above a file, cairn does (`front`).
 */
const kinds: Record<Exclude<Nodes['type'], 'yaml'> | 'front' | 'source' | 'element', [fields: string, text: string]> = {
  root: ['', 'alpha'],
  paragraph: ['', 'alpha'],
  heading: ['depth', '# alpha'],
  thematicBreak: ['', 'alpha\n\n---\n\nbeta'],
  blockquote: ['', '> alpha'],
  list: ['ordered spread start', '3. alpha'],
  listItem: ['checked spread', '- [x] alpha'],
  table: ['align', '| alpha |\n| :-: |\n| beta |'],
  tableRow: ['', '| alpha |\n| - |\n| beta | more cells than the head |'],
  tableCell: ['', '| alpha |\n| - |\n| beta |'],
  html: ['value', 'One <!-- alpha --> <b title="beta">gamma</b>\n\n<!-- delta -->'],
  code: ['lang meta value', '```alpha beta\ngamma\n```'],
  inlineCode: ['value', '`alpha`'],
  text: ['value', 'alpha'],
  emphasis: ['', '*alpha*'],
  strong: ['', '**alpha**'],
  delete: ['', '~~alpha~~'],
  break: ['', 'alpha\\\nbeta'],
  link: ['title url', '[alpha](https://beta.example/gamma "delta")'],
  image: ['alt title url', '![alpha](https://beta.example/gamma "delta")'],
  definition: ['identifier label title url', '> [alpha]: https://beta.example/gamma "delta"'],
  linkReference: ['identifier label referenceType', '[alpha][beta]\n\n[beta]: https://gamma.example/delta "epsilon"'],
  imageReference: ['alt identifier label referenceType', '![alpha][beta]\n\n[beta]: https://gamma.example/delta "epsilon"'],
  footnoteReference: ['identifier label', 'One[^alpha]\n\n[^alpha]: beta'],
  footnoteDefinition: ['identifier label', 'One[^alpha]\n\n[^alpha]: beta'],
  front: ['value', '---\nalpha: beta\n# gamma\n---\n'],
  element: ['attributes tag', '<kbd>alpha</kbd>'],
  source: ['value', `${'> '.repeat(120)}alpha`],
}

describe('every word of a changed file', () => {
  test.each(Object.entries(kinds))('%s', (type, [fields, text]) => {
    const find = (node: Node): Node | undefined => (node.type === type ? node : node.children?.map(find).find(Boolean))
    const node = [parseTree(text), ...readDocument(text).blocks.map((block) => block.node)].map(find).find(Boolean)
    expect(Object.keys(node ?? {}).filter((name) => !['type', 'position', 'children'].includes(name)).sort().join(' '), 'the fields of this kind').toBe(fields)
    everyWord(text)
  })
  test.each([
    ['a link without words', 'One [](https://alpha.example/beta "gamma") two'],
    ['a link with only a space that shows nothing', 'One [\u00a0](https://alpha.example/beta "gamma") two'],
    ['a link without words to an address that stands elsewhere', 'One [][alpha] two\n\n[alpha]: https://beta.example/gamma'],
    ['a link around a picture', '[![alpha](https://beta.example/gamma "delta")](https://epsilon.example/zeta "theta")'],
    ['a picture that cairn does not open', '![alpha](javascript:beta "gamma")'],
    ['a picture from the repository', '![alpha](beta/gamma.png "delta")'],
    ['a link to a part of a file', '[alpha](beta/gamma.md?delta#epsilon "zeta")'],
    ['a list and a quote in each other', '- alpha\n  > beta\n  >\n  > 1. gamma\n  >    - delta'],
  ])('%s', (_, text) => everyWord(text))
  // `everyWord` also counts words on hover, but such a link has nothing to point at.
  test.each([
    ['alone', '[](https://alpha.example/beta "gamma")', 'https://alpha.example/beta &quot;gamma&quot;'],
    ['with only a space that shows nothing', '[\u00a0](https://alpha.example/beta "gamma")', 'https://alpha.example/beta &quot;gamma&quot;'],
    ['to an address that stands elsewhere', '[][alpha]\n\n[alpha]: https://beta.example/gamma', '[alpha]'],
  ])('the address of a link without words is on the page itself: %s', (_, text, address) => {
    expect(markup(text)).toContain(`<span class="hidden-text muted small">${address}</span>`)
  })
  test('the comments in a diagram stand above it, whatever space or line end is in them', () => {
    const html = markup('```mermaid\nflowchart LR\n  %% alpha\u2028beta\n\u00a0%% gamma\n  A --> B\n```')
    expect(html).toContain('<span class="hidden-text muted small">%% alpha\u2028beta\n%% gamma</span>')
  })
  test('a plain text block has no language to show', () => {
    for (const name of ['text', 'txt', 'Text', 'plaintext', 'ts']) expect(markup(`\`\`\`${name}\nalpha\n\`\`\``)).not.toContain('hidden-text')
  })
  test('HTML in a sentence has no lines of its own, so a place in the sentence stays the place of the sentence', () => {
    expect(markup('One <!-- alpha --> <b>two</b>').match(/data-start/g)).toHaveLength(1)
    expect(markup('<!-- alpha -->').match(/data-start/g)).toHaveLength(1)
  })
  test('text that is not changed shows a picture and a link as GitLab does', () => {
    const html = markup('![plan](https://alpha.example/beta "gamma")[](https://delta.example) <!-- epsilon -->', false)
    for (const words of ['gamma', 'epsilon', 'hidden-text']) expect(html).not.toContain(words)
  })
})

describe('HTML in a description or a comment', () => {
  const page = (text: string) => renderToStaticMarkup(createElement(Text, { text, c: { path: '', image: async () => '', go() {} } }))
  test('only the elements and the attributes of the list are there, with the look of cairn', () => {
    expect(page('<details open><summary>a</summary><div align="center">b <kbd>c</kbd></div></details>')).toBe('<div class="text"><details open="" class="laid"><summary>a</summary><div class="laid">b <kbd>c</kbd></div></details></div>')
  })
  test('a link and a picture are those of cairn: a website is asked for first, and an address that is not safe opens nothing', () => {
    expect(page('<a href="javascript:alert(1)" title="b">a</a>')).toContain('<span title="javascript:alert(1)\nb">a</span>')
    expect(page('<img src="https://a.example/b.png" alt="c">')).toContain('Load it from a.example')
    expect(page('<a href="https://a.example">https://b.example</a>').match(/<a /g)).toHaveLength(1)
  })
  test('hostile: no element, no attribute and no address of the text gets through', () => {
    const text = [...hostileScripts, ...hostileHtml].join('\n\n')
    const tags = page(text).match(/<[a-z][^>]*>/g)!
    expect([...new Set(tags.map((tag) => /^<([a-z\d]+)/.exec(tag)![1]))].filter((tag) => !/^(a|br|button|details|div|em|kbd|p|span|strong|summary|table|tbody|td|tr)$/.test(tag))).toEqual([])
    expect(tags.filter((tag) => / (on\w+|style|src|srcdoc|id|action|formaction)=| href="(?!https:|#)/i.test(tag))).toEqual([])
    for (const mark of leftOutMarks) expect(page(text)).not.toContain(mark)
  })
})
