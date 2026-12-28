import { describe, expect, test } from 'vitest'
import { botComment, hostileTags } from '../../tests/rule-load'
import { parseTree, plainText, readDocument, type Node } from './blocks'

/** The tree as short words: `div(One strong(two))`. Text that stays as it was written is between ⟨ and ⟩. */
const short = (node: Node): string => {
  const inside = () => node.children!.map(short).join('')
  if (node.type === 'text') return node.value!.replace(/\s+/g, ' ')
  if (node.type === 'root') return inside().trim()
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
    ['signs with a name', '<div>a &lt;b&gt; &amp; &#99; &#x64; &unknown; &#0; &#x110000;</div>', 'div(a <b> & c d &unknown; \ufffd \ufffd)'],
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
    ['in details', '<details><summary>a</summary><script src="b">c</script>\n\nd\n\n</details>', 'details(summary(a)paragraph(d))'],
    ['in a table', '<table><tr><td><SCRIPT type=module>a</Script ></td></tr></table>', 'table(tr(td()))'],
    ['with Markdown in it', 'a <script>b *c* `d` <b>e</script> f', 'paragraph(a  f)'],
    ['over blocks', '<div>\n<script>a\n\n**b**\n\n</script>\n</div>\n\nd', 'div(  )paragraph(d)'],
    ['on lines of its own in details', '<details>\n\n<script>\na\n\n<b>b</b>\n</script>\n\n</details>\n\nc', 'details()paragraph(c)'],
    ['with an end between quotes', '<div><script>a<b c="</script>d"</div>', 'div(d")'],
    ['with an end that is only in code', '<div>\n<script>a\n\n`</script>`\n\n</script>\n</div>', 'div(  )'],
    ['with an address in it', 'a <script>https://b.example</script> https://c.example', 'paragraph(a  link[https://c.example](https://c.example))'],
    ['two', '<div><script>a</script>b<script>c</script></div>', 'div(b)'],
    ['with words behind it', '<script>a</script> b [c](d)', 'b [c](d)'],
    ['in a tag that stays text', '<form><script>a</script>b</form>', '⟨<form>⟩b⟨</form>⟩'],
  ])('shows nothing: %s', (_, text, wanted) => expect(shape(text)).toBe(wanted))
  test.each([
    ['a script without an end', 'a <script>b\n\n**c**', 'paragraph(a ⟨<script>⟩b)paragraph(strong(c))'],
    ['a script without an end, as a block', '<script>a\n\n**b**', '⟨<script>a\n\n**b**⟩'],
    ['a script that ends in a later paragraph', '<div><script>a\n\nb</script>\n\n</div>', 'div(⟨<script>⟩aparagraph(b⟨</script>⟩))'],
    ['a script in a text with a sign that only GitLab reads', '<script>a</script>\n\n$b', '⟨<script>a</script>⟩paragraph($b)'],
    ['a style', 'a <style>b { color: red }</style> c', 'paragraph(a ⟨<style>⟩b { color: red }⟨</style>⟩ c)'],
    ['a tag with a script in its name, as in GitLab', '<div><scr<script>a</script>ipt>b</div>', 'div(⟨<scr<script>⟩a⟨</script>⟩ipt>b)'],
    ['between backticks', '`<script>a</script>`', 'paragraph(inlineCode(<script>a</script>))'],
    ['in a block of code', '```html\n<script>a</script>\n```', 'code(<script>a</script>)'],
  ])('shows as it was written: %s', (_, text, wanted) => expect(shape(text)).toBe(wanted))

  // GitLab shows `Note.` in each of these. Checked with its own parser and cleaner.
  test.each([
    ['a script in a comment that goes over an empty line', '<div><!--\n\n<script>\n\n-->\n\nNote.\n\n<b></script></b></div>'],
    ['a script in an instruction', '<?a <script> ?> Note. </script>'],
    ['a script in CDATA', '<div><![CDATA[ <script> ]]> Note. </script></div>'],
    ['a script in a title', '<title><script></title>\n\nNote.\n\n<b></script></b>'],
    ['a comment in a tag', '<div>a <b =<!-- >Note.</b>--></div>'],
    ['a script behind the start of a comment', 'a <!-- Note. <script>b</script> c'],
    ['a script that ends in a tag', '<div><script>a</script <b>Note.<b></script></b></div>'],
    ['a script around a footnote', 'a[^1] <script>b\n\n[^1]: Note.\n\nc</script>'],
    ['a script in a footnote', 'a[^1]\n\n[^1]: <b><script></b>\n\nNote.\n\n<b></script></b>'],
    ['a script that closes itself', '<script/>a\n</script > Note. <b></script></b>'],
    ['a comment with one more stripe in a sentence', 'a <!-- Note. ---> b'],
    ['a comment in a style', '<style><!-- Note. --></style>'],
    ['a style', '<style>Note.</style>'],
    ['a hard space in a script', '<div><script\u00a0>Note.</script></div>'],
    ['a sign 0x0b in a script', '<div><script\u000b>Note.</script></div>'],
    ['a hard space in the end of a script', '<div><script></script\u00a0><!-- </script>Note.--></div>'],
    ['a hard space in a value', '<div><b a=x\u00a0b="><!--"><script>-->Note.</script></div>'],
    ['a script in mathematics', 'a $<script>$ Note. </script>'],
    ['a script in mathematics with two dollars', 'a $$<script>$$ Note. </script>'],
    ['a script in a link with two brackets', '[[<script>|b]] Note. </script>'],
    ['a lone carriage return', '<div><!--\r-> Note. --></div>'],
    ['a script in the title of an alert', '> [!note] <script>Note.</script>\n> b'],
    ['a script in a footnote before a style', '[^1]: <script>Note.</script>\n\na[^1] <style>'],
    ['a script in front matter', '---\na: <script>\n---\n\nNote.\n\n</script>'],
    ['a comment in mathematics', 'a $<!-- Note. -->$'],
    ['a comment over a line that starts a list in GitLab', 'a <!-- Note.\n: b --> c'],
  ])('no words go away that GitLab shows: %s', (_, text) => expect(plainText(parseTree(text))).toContain('Note.'))
  test('the hidden mark of a bot stays hidden beside a sign that only GitLab reads', () => {
    expect(plainText(parseTree('Costs $5, see [[a]].\n\n---\n\n<!-- mark -->'))).not.toContain('mark')
  })
  test('a folded part without an end can end with an address', () => {
    expect(shape('a <details>b https://c.example')).toBe('paragraph(a details(b link[https://c.example](https://c.example)))')
  })
  test('half a sign in an address is no address that stops the text', () => {
    const urls = (node: Node): string[] => [node.url ?? [], (node.children ?? []).map(urls)].flat(9)
    expect(urls(parseTree('<img src="&#xD800;.png"> <a href="&#56320;.md">a</a>\n\n![](&#xD800;.png)'))).toEqual(['\ufffd.png', '\ufffd.md', '\ufffd.png'])
  })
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
