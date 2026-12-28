/**
 * Lays out the HTML in a description or a comment, as GitLab does, from a fixed list of tags. The text is not trusted:
 * nothing here gives HTML to the window. It makes parts of the tree, and `render.tsx` makes an element of each.
 * What is not on the list, or has no partner, stays the text that it is. Only a comment and a complete script show nothing, see `split`.
 */
import { isComment, type Node } from './blocks'

const same = 'a blockquote br code dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr img ins kbd li ol p pre strong sub summary sup table tbody td tfoot th thead tr ul'
/** The tags on the list, each with the one that cairn makes of it. */
const tags = new Map([...same.split(' ').map((tag) => [tag, tag] as const), ['b', 'strong'], ['i', 'em'], ['s', 'del'], ['strike', 'del'], ['tt', 'code']])
/** The attributes that cairn uses. */
const takes: Record<string, string[] | undefined> = { a: ['href', 'title'], details: ['open'], img: ['src', 'alt', 'title'], ol: ['start'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] }
/** Attributes that say nothing to a reader. cairn has its own look, so it does nothing with them. With any other attribute, the tag stays text. */
const looks = /^(?:align|valign|width|height|border|cellpadding|cellspacing|target|rel|data-[\w-]+)$/
/** These only have a place inside another one. */
const within: Record<string, string[] | undefined> = {
  summary: ['details'], li: ['ul', 'ol'], dt: ['dl'], dd: ['dl'],
  thead: ['table'], tbody: ['table'], tfoot: ['table'], tr: ['table', 'thead', 'tbody', 'tfoot'], td: ['tr'], th: ['tr'],
}

/**
 * A comment, a tag, another sign that starts like one, or the border of a node, see `lay`. It reads a tag as a browser does: up to its `>`.
 * The attributes are there when cairn can read them. The last two groups say that the tag is complete.
 * It takes what it read of a tag that is not complete too. So no sign is read twice, and the time grows with the text.
 */
const sign = /\0[ab]|<!--[^\0]*?(?:-->|(?=\0)|$)|<(\/?)([a-z][a-z\d-]*)(?:((?:[ \t\n\f\r]+[a-z_:@][\w.:@-]*(?:[ \t\n\f\r]*=[ \t\n\f\r]*(?:"[^"\0]*"|'[^'\0]*'|[^\0 \t\n\f\r"'=<>`]+))?)*)[ \t\n\f\r]*(\/?>)|[^\0>"']*(>)?)|<[a-z/!?]/gi
/** What follows on the start of a script that shows nothing: its words, whole nodes without HTML, and its own end. */
const script = /[^<\0]*(?:(?:<(?!\/?script)|\0a)[^<\0]*)*<\/script[ \t\n\f\r]*>/iy
/** A browser reads what is in these in another way. So is a script that has another shape. */
const other = /^(?:script|title|textarea|style|xmp|iframe|noembed|noframes|noscript|plaintext|svg|math)$/i
/**
 * What only GitLab reads: mathematics, a link with `[[`, an alert with `[!`, a footnote with `[^`, a comment with one more stripe, front matter, a table with `+--`, a list with `:`, a quote with `>>>`.
 * With one of these in the text every script is text, and with one in a sentence every comment in that sentence.
 */
const foreign = /\$|\[[[!^]|--->|^[ \t>]*(?:---|\+[+-]|;;;|:|>>>)/m
/** GitLab makes a block of code of what is between two such lines at the start, and reads these signs in another way. Then every comment is text too. */
const changed = /^(?:(?=.*coding:).*\n)?\s*(---|\+\+\+|;;;)[^]*\n\1|\r(?!\n)|[\v\f]/
const attribute = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }
/** Signs with a name or a number. The parser does this in Markdown, but not between the tags of a block. */
const decoded = (text: string) => text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,7})|#x([\da-f]{1,6}));/gi, (_, name?: string, ten?: string, hex?: string) => {
  if (name) return named[name.toLowerCase()]
  const code = ten ? Number(ten) : parseInt(hex!, 16)
  // What is no sign, such as half of one, becomes the sign for that, as in a browser. An address with half a sign cannot be asked for.
  return code && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\ufffd'
})

/** Undefined when the tag or an attribute is not on the list. */
function partOf(name: string, words: string): Node | undefined {
  const tag = tags.get(name)
  if (!tag) return
  const found = new Map<string, string>()
  for (const [, key, double, single, bare] of words.matchAll(attribute)) {
    const own = key.toLowerCase()
    if (takes[tag]?.includes(own)) found.set(own, found.get(own) ?? decoded(double ?? single ?? bare ?? ''))
    else if (!looks.test(own)) return
  }
  if (tag === 'br') return { type: 'break' }
  if (tag === 'hr') return { type: 'thematicBreak' }
  const title = found.get('title')
  if (tag === 'img') return found.has('src') ? { type: 'image', url: found.get('src'), alt: found.get('alt'), title } : undefined
  if (tag === 'a') return found.has('href') ? { type: 'link', url: found.get('href'), title, children: [] } : undefined
  const attributes: Node['attributes'] = found.has('open') ? { open: true } : {}
  for (const [key, own] of [['start', 'start'], ['colspan', 'colSpan'], ['rowspan', 'rowSpan']] as const) {
    if (!found.has(key)) continue
    if (!/^\d{1,2}$/.test(found.get(key)!)) return
    attributes[own] = Number(found.get(key))
  }
  return { type: 'element', tag, attributes, children: [] }
}

type Piece = {
  /** What stands there when the piece is not a tag that cairn lays out. */
  node: Node
  /** The HTML that this is a piece of. When nothing in it is used, it stays in one piece. */
  of?: { node: Node; used: boolean }
  name?: string
  /** What a start tag makes. */
  made?: Node
  ends?: boolean
  /** The start tag of this end tag. */
  start?: Piece
  /** A start tag that has its end. */
  paired?: boolean
  placed?: boolean
}

/** Up to where cairn is `sure` of what a browser hides, the first place that it is not sure of, and if it hides scripts. */
type Hides = { sure: number; odd: number; scripts: boolean }

/**
 * The tags and the words in nodes that stand beside each other. `html` is their HTML in one text, see `lay`.
 * A comment shows nothing, and neither does a script with the shape of `script`. Where cairn is not sure, both are text, so no words go away that GitLab shows.
 */
function split(nodes: Node[], html: string, plain: boolean, hides: Hides): Piece[] {
  const pieces: Piece[] = []
  let [i, from, at] = [-1, 0, 0]
  let of = { node: nodes[0], used: false }
  const position = (start: number, end: number) => {
    const all = of.node.position!
    return { start: { line: all.start.line, offset: all.start.offset + start - from }, end: { line: all.end.line, offset: all.start.offset + end - from } }
  }
  const words = (to: number) => to > at && pieces.push({ of, node: { type: 'text', value: decoded(html.slice(at, to)), position: position(at, to) } })
  sign.lastIndex = 0
  for (let match; (match = sign.exec(html)); ) {
    const [all, slash, name, attributes, closed, ends] = match
    words(match.index)
    at = sign.lastIndex
    if (all[0] === '\0') {
      from = at
      of = { node: nodes[++i], used: false }
      if (of.node.type !== 'html') pieces.push({ node: of.node })
      continue
    }
    const place = position(match.index, at)
    const sure = plain && place.start.offset < hides.sure
    script.lastIndex = at
    const [rest] = (hides.scripts && sure && closed === '>' && !slash && /^script$/i.test(name) && script.exec(html)) || []
    if (rest) {
      of.used = true
      at = sign.lastIndex = script.lastIndex
      const borders = rest.split('\0').length - 1
      if (borders) {
        from = at - rest.length + rest.lastIndexOf('\0') + 2
        of = { node: nodes[(i += borders)], used: true }
      }
      continue
    }
    const comment = isComment(all)
    if (name ? !(closed ?? ends) || (!slash && other.test(name)) : !comment) hides.odd = Math.min(hides.odd, place.start.offset)
    of.used ||= comment && !sure
    const piece: Piece = { of, node: { type: comment && !sure ? 'text' : 'html', value: all, position: place } }
    pieces.push(piece)
    if (!closed || (slash && attributes)) continue
    piece.name = name.toLowerCase()
    if (slash) piece.ends = true
    else if ((piece.made = partOf(piece.name, attributes))) piece.made.position = place
  }
  words(html.length)
  return pieces
}

/** Finds the partner of each tag. Tags without one stay text. Only `details` goes on to the end of what it is in, as in GitLab. */
function pair(pieces: Piece[]) {
  const open: Piece[] = []
  const names = new Map<string, number>()
  const count = (piece: Piece, by: number) => names.set(piece.name!, (names.get(piece.name!) ?? 0) + by)
  const use = (piece: Piece) => (piece.of!.used = piece.paired = true)
  const close = () => {
    const last = open.pop()!
    count(last, -1)
    if (last.name === 'details') use(last)
    return last
  }
  for (const piece of pieces) {
    if (piece.made?.children) count(piece, open.push(piece) && 1)
    else if (piece.made) use(piece)
    else if (piece.ends && names.get(piece.name!)) {
      do piece.start = close()
      while (piece.start.name !== piece.name)
      use(piece.start)
      piece.of!.used = true
    }
  }
  while (open.length) close()
}

function laidOut(pieces: Piece[]): Node[] {
  pair(pieces)
  const root: Node = { type: 'root', children: [] }
  const open: Piece[] = [{ node: root, made: root }]
  const close = (end?: Node) => {
    const { made } = open.pop()!
    if (end?.position) made!.position = { start: made!.position!.start, end: end.position.end }
  }
  for (const piece of pieces) {
    const { node, of, made, start } = piece
    const inside = open.at(-1)!.made!
    const into = inside.children!
    const place = made?.tag && within[made.tag]
    if (of && !of.used) {
      if (into.at(-1) !== of.node) into.push(of.node)
    } else if (start?.placed) {
      while (open.at(-1) !== start) close(node)
      close(node)
    } else if (piece.paired && (!place || place.includes(inside.tag!))) {
      into.push(made!)
      if (made!.children) piece.placed = !!open.push(piece)
    } else into.push(node)
  }
  while (open.length > 1) close(pieces.at(-1)!.node)
  return root.children!
}

/** The tree of `text` with an `element`, `link`, `image` and so on for the tags of its HTML, and without its scripts. */
export function withTags(text: string, tree: Node, sure = changed.test(text) ? 0 : Infinity): Node {
  const hides: Hides = { sure, odd: Infinity, scripts: !foreign.test(text) }
  let seen = 0
  const lay = (node: Node, plain: boolean): Node => {
    const { type, children, position } = node
    if (type === 'source') hides.odd = Math.min(hides.odd, position!.start.offset)
    // GitLab puts a footnote at the end of the page.
    if (/^(source|html|footnoteDefinition)$/.test(type)) seen++
    if (!children) return node
    if (/^(heading|paragraph|table)$/.test(type)) plain = !foreign.test(text.slice(position!.start.offset, position!.end.offset))
    // Each node starts with a border: `b` for one in which a script can end, or that GitLab moves.
    let html = ''
    const inside = children.map((child) => {
      const before = seen
      const laid = lay(child, plain)
      html += child.type === 'html' ? `\0a${child.value}` : seen > before ? '\0b' : '\0a'
      return laid
    })
    return { ...node, children: html.includes('<') ? laidOut(split(inside, html, plain, hides)) : inside }
  }
  const laid = lay(tree, true)
  return hides.odd < sure ? withTags(text, tree, hides.odd) : laid
}
