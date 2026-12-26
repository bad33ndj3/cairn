import { describe, expect, test } from 'vitest'
import { botComment, hostileTags } from '../../tests/rule-load'
import { parseTree, plainText, readDocument, type Node } from './blocks'

/** The tree as short words: `div(One strong(two))`. Text that stays as it was written is between ⟨ and ⟩. */
const short = (node: Node): string => {
  const inside = () => node.children!.map(short).join('')
  if (node.type === 'text') return node.value!.replace(/\s+/g, ' ')
  if (node.type === 'root') return inside().trim()
  // An empty comment stands where a script was.
  if (node.value === '<!-- -->') return ''
  if (node.type === 'html') return `⟨${node.value}⟩`
  if (node.type === 'image') return `image(${node.url})`
  const more = [...Object.entries(node.attributes ?? {}).map(([name, value]) => `${name}=${value}`), ...(node.type === 'link' ? [node.url] : [])].join(' ')
  return `${node.tag ?? node.type}${more && `[${more}]`}(${node.children ? inside() : (node.value ?? '')})`
}
const shape = (text: string) => short(parseTree(text))

describe('HTML in a description or a comment', () => {
  test('Comment of a review bot: the block goes on to the end, and the broken end tag is text in it', () => {
    const tree = parseTree(botComment)
    expect(tree.children!.map((node) => node.tag ?? node.type)).toEqual(['paragraph', 'details'])
    const [summary, ...rest] = tree.children![1].children!
    expect(short(summary)).toBe('summary(Details)')
    expect(rest.map((node) => node.type)).toEqual(['paragraph', 'paragraph', 'list', 'paragraph', 'paragraph', 'paragraph', 'paragraph', 'html'])
    expect(short(rest[4])).toBe('paragraph(</detailsreed.)')
    expect(short(rest[6])).toBe('paragraph(sub(some-model · 210838 tokens · link[https://example.com/jobs/1](job log)))')
    // Every word is there. Only the hidden comment is not, as in GitLab.
    const words = plainText(tree)
    for (const word of botComment.replace('\\|', '|').replace(/<!--.*-->|<\/?(?:details|summary|sub)>|\]\(.*?\)|[*`[]/g, ' ').match(/\S+/g)!.filter((word) => word !== '-')) expect(words).toContain(word)
  })
  test.each([
    ['tags in a sentence', 'H<sub>2</sub>O, x<sup>2</sup>, <kbd>Esc</kbd>, <ins>new</ins>', 'paragraph(Hsub(2)O, xsup(2), kbd(Esc), ins(new))'],
    ['two names for one tag', '<b>a</b> <i>b</i> <s>c</s> <STRONG>d</Strong>', 'paragraph(strong(a) em(b) del(c) strong(d))'],
    ['a line end and a line', 'one<br>two<br/>three\n\n<hr>', 'paragraph(onebreak()twobreak()three)thematicBreak()'],
    ['Markdown across blocks', '<div>\n\n# One\n\n- **two**\n\n</div>\n\nthree', 'div(heading(One)list(listItem(paragraph(strong(two)))))paragraph(three)'],
    ['Markdown in a tag of a sentence', '<b>one *two* `three`</b>', 'paragraph(strong(one emphasis(two) inlineCode(three)))'],
    ['no Markdown between tags on one line of a block, as in GitLab', '<div>one **two**</div>', 'div(one **two**)'],
    ['open', '<details open><summary>a</summary>b</details>', 'details[open=true](summary(a)b)'],
    ['details in details', '<details><summary>a</summary>\n\n<details>\n<summary>b</summary>\n\nc\n\n</details>\n\nd\n\n</details>\n\ne', 'details(summary(a)details( summary(b)paragraph(c))paragraph(d))paragraph(e)'],
    ['details without an end, in a block that ends', '<div><details>a</div>b', 'div(details(a))b'],
    ['details in an item go on to the end of the item', '- <details><summary>a</summary>\n\n  b\n- c', 'list(listItem(details(summary(a)paragraph(b)))listItem(paragraph(c)))'],
    ['lists', '<ul><li>a</li></ul><ol start="3"><li>b</li></ol>', 'ul(li(a))ol[start=3](li(b))'],
    ['a table with Markdown in it', '<table><tr><th width="50">a</th></tr><tr><td colspan="2">\n\n**b**\n\n</td></tr></table>', 'table(tr(th(a))tr(td[colSpan=2](paragraph(strong(b)))))'],
    ['a link and a picture', '<a href="https://a.example/?b=1&amp;c=2" target="_blank"><img src="d.png" width="20" alt="e"></a>', 'paragraph(link[https://a.example/?b=1&c=2](image(d.png)))'],
    ['signs with a name', '<div>a &lt;b&gt; &amp; &#99; &#x64; &unknown; &#0; &#x110000;</div>', 'div(a <b> & c d &unknown; &#0; &#x110000;)'],
    ['a hidden comment in a block', '<div><!-- <b> -->a</div>', 'div(⟨<!-- <b> -->⟩a)'],
  ])('%s', (_, text, wanted) => expect(shape(text)).toBe(wanted))

  test.each([
    ['another tag', '<b>a</b> <blink>b</blink>', 'paragraph(strong(a) ⟨<blink>⟩b⟨</blink>⟩)'],
    ['the name of a word of JavaScript', '<constructor>a</constructor> <__proto__>', 'paragraph(⟨<constructor>⟩a⟨</constructor>⟩ <strong(proto)>)'],
    ['an attribute that is not on the list', '<b onclick="a()">b</b> <i style="c">d</i> <sub id="e">f</sub> <sup class="g">h</sup>', 'paragraph(⟨<b onclick="a()">⟩b⟨</b>⟩ ⟨<i style="c">⟩d⟨</i>⟩ ⟨<sub id="e">⟩f⟨</sub>⟩ ⟨<sup class="g">⟩h⟨</sup>⟩)'],
    ['a value that is no small number', '<table><tr><td colspan="9999999">a</td></tr></table>', 'table(tr(⟨<td colspan="9999999">⟩a⟨</td>⟩))'],
    ['a start without an end', 'a <b>b', 'paragraph(a ⟨<b>⟩b)'],
    ['an end without a start', 'a</b> b', 'paragraph(a⟨</b>⟩ b)'],
    ['tags that cross', '<b>a<i>b</b>c</i>', 'paragraph(strong(a⟨<i>⟩b)c⟨</i>⟩)'],
    ['a tag outside its table or list', '<div><td>a</td><li>b</li><summary>c</summary></div>', 'div(⟨<td>⟩a⟨</td>⟩⟨<li>⟩b⟨</li>⟩⟨<summary>⟩c⟨</summary>⟩)'],
    ['a link without an address', '<a>b</a> <img alt="c">', 'paragraph(⟨<a>⟩b⟨</a>⟩ ⟨<img alt="c">⟩)'],
    ['a block with nothing to lay out stays one piece', '<iframe src="a">\n  <blink>b</blink>\n</iframe>', '⟨<iframe src="a">\n  <blink>b</blink>\n</iframe>⟩'],
    ['a comment that never ends', '<div>a</div><!-- b', 'div(a)⟨<!-- b⟩'],
  ])('stays text: %s', (_, text, wanted) => expect(shape(text)).toBe(wanted))

  test.each([
    ['a script', '<script>\nalert("a")\n\n**b**\n</script>\n\nc', 'paragraph(c)'],
    ['a style', 'a <style>b { color: red }</style> c', 'paragraph(a  c)'],
    ['in details', '<details><summary>a</summary><script src="b">c</script>\n\nd\n\n</details>', 'details(summary(a)paragraph(d))'],
    ['in a table', '<table><tr><td><SCRIPT type=module>a</Script ></td></tr></table>', 'table(tr(td()))'],
    ['with Markdown in it', 'a <script>b *c* `d` <b>e</script> f', 'paragraph(a  f)'],
    ['over blocks', '<div><script>a\n\n**b**\n\n<b>c</b>\n\n</script></div>\n\nd', 'div()paragraph(d)'],
    ['with an end between quotes', '<div><script>a<b c="</script>d"</div>', 'div(d")'],
    ['over blocks, with the end in a paragraph', '<details>\n<script>\na\n\nb\n</script>\n</details>\n\n**c**', 'details(  )paragraph(strong(c))'],
    ['with an end that is only in code', '<div><script>a\n\n`</script>`\n\n</script></div>', 'div()'],
    ['in a script, or made of the pieces around one', '<div><scr<script>a</script>ipt>b</div>', 'div(⟨<scr⟩ipt>b)'],
    ['two', '<div><script>a</script>b<script>c</script></div>', 'div(b)'],
    ['with words behind it', '<script>a</script> b [c](d)', 'b [c](d)'],
    ['in a tag that stays text', '<form><script>a</script>b</form>', '⟨<form>⟩b⟨</form>⟩'],
  ])('shows nothing: %s', (_, text, wanted) => expect(shape(text)).toBe(wanted))
  test.each([
    ['a script without an end', 'a <script>b\n\n**c**', 'paragraph(a ⟨<script>⟩b)paragraph(strong(c))'],
    ['a script without an end, as a block', '<script>a\n\n**b**', '⟨<script>a\n\n**b**⟩'],
    ['a style with the end of a script', 'a <style>b</script> c', 'paragraph(a ⟨<style>⟩b⟨</script>⟩ c)'],
    ['between backticks', '`<script>a</script>`', 'paragraph(inlineCode(<script>a</script>))'],
    ['in a block of code', '```html\n<script>a</script>\n```', 'code(<script>a</script>)'],
  ])('shows as it was written: %s', (_, text, wanted) => expect(shape(text)).toBe(wanted))

  test('a file keeps every tag as text, also a script', () => {
    const { blocks } = readDocument('<details><summary>a</summary>\n\n<b>b</b>\n\n<script>c</script>\n\n</details>')
    expect(blocks.map((block) => block.text)).toEqual(['<details><summary>a</summary>', '<b>b</b>', '<script>c</script>', '</details>'])
  })
  test('the words of the search are the words of the page: a line ends only where a block ends', () => {
    expect(plainText(parseTree('<div>one<b>two</b></div><div>three</div>'))).toBe('onetwo\nthree')
    expect(plainText(parseTree('a <div>b</div>'))).toBe('a \nb')
  })
  test('tags in each other are drawn to the same limit as quotes, and then stand there as they were written', () => {
    const nested = (levels: number) => `${'<div>'.repeat(levels)}x${'</div>'.repeat(levels)}`
    expect(parseTree(nested(90)).children![0].type).toBe('element')
    expect(parseTree(`**a**\n\n${nested(200)}\n\n**b**`).children!.map((node) => node.type)).toEqual(['paragraph', 'source', 'paragraph'])
    expect(plainText(parseTree(nested(200)))).toBe(nested(200))
  })
  test.each(hostileTags)('hostile: %s', (_, make) => {
    const text = make(20_000)
    // It can be read, and drawing it goes no deeper than the limit.
    const deepest = (node: Node): number => 1 + Math.max(0, ...(node.children ?? []).slice(0, 50).map(deepest))
    const tree = parseTree(text)
    expect(deepest(tree)).toBeLessThan(120)
    expect(plainText(tree)).toContain('x'.repeat(+/^<div>x/.test(text)))
  })
})
