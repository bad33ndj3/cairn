/**
 * Lays out the HTML in a description or a comment, as GitLab does, from a fixed list of tags. The text is not trusted:
 * nothing here gives HTML to the window. It makes parts of the tree, and `render.tsx` makes an element of each.
 * What is not on the list, or has no partner, stays the text that it is. Only a complete script or style shows nothing, see `withoutCode`.
 */
import type { Node } from './blocks'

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
 * A comment, or a tag with its attributes. The last group is there when the tag is complete.
 * It takes what it read of a tag that is not complete too. So no sign is read twice, and the time grows with the text.
 */
const sign = /<!--[^]*?(?:-->|$)|<(\/?)([a-z][a-z\d-]*)((?:\s+[a-z_:@][\w.:@-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?>)?/gi
const attribute = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }
/** Signs with a name or a number. The parser does this in Markdown, but not between the tags of a block. */
const decoded = (text: string) => text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,7})|#x([\da-f]{1,6}));/gi, (all, name?: string, ten?: string, hex?: string) => {
  if (name) return named[name.toLowerCase()]
  const code = ten ? Number(ten) : parseInt(hex!, 16)
  return code && code <= 0x10ffff ? String.fromCodePoint(code) : all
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

/** What stands in the place of a script or a style. An empty comment shows nothing, and keeps the parts around it apart. */
const nothing = '<!-- -->'

function split(node: Node): Piece[] {
  const text = node.value!
  const { start, end } = node.position!
  const of = { node, used: false }
  const pieces: Piece[] = []
  const position = (from: number, to: number) => ({ start: { line: start.line, offset: start.offset + from }, end: { line: end.line, offset: start.offset + to } })
  let at = 0
  const words = (to: number) => to > at && pieces.push({ of, node: { type: 'text', value: decoded(text.slice(at, to)), position: position(at, to) } })
  sign.lastIndex = 0
  for (let match; (match = sign.exec(text)); ) {
    const [all, slash, name, attributes, closed] = match
    words(match.index)
    at = sign.lastIndex
    const piece: Piece = { of, node: { type: 'html', value: all, position: position(match.index, at) } }
    pieces.push(piece)
    // Its own piece, or it shows with the text around it.
    if (all === nothing) of.used = true
    if (!closed || (slash && attributes)) continue
    piece.name = name.toLowerCase()
    if (slash) piece.ends = true
    else if ((piece.made = partOf(piece.name, attributes))) piece.made.position = piece.node.position
  }
  words(text.length)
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

function laidOut(nodes: Node[]): Node[] {
  const pieces = nodes.flatMap((node): Piece[] => (node.type === 'html' ? split(node) : [{ node }]))
  pair(pieces)
  const root: Node = { type: 'root', children: [] }
  const open: Piece[] = [{ node: root, made: root }]
  const close = (end?: Node) => {
    const { made } = open.pop()!
    if (end) made!.position = { start: made!.position!.start, end: end.position!.end }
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

/** The tree with an `element`, `link`, `image` and so on for the tags of its HTML. */
export function withTags(node: Node): Node {
  if (!node.children) return node
  const children = node.children.map(withTags)
  return { ...node, children: children.some((child) => child.type === 'html') ? laidOut(children) : children }
}

const code = new RegExp(`<(script|style)(?=[\\s/>])|${sign.source}`, 'gi')
const codeEnd = /<\/(script|style)(?=[\s/>])[^<>]*>/gi
/**
 * The text with `nothing` in the place of each complete script and style, so nothing of it shows. A start without an end stays.
 * `tree` is the tree of this text: it knows what is HTML, and what only stands in a block of code or between backticks.
 * It looks at the text, because a script can end in another part of the tree than where it starts, such as after an empty line.
 */
export function withoutCode(text: string, tree: Node): string {
  if (!/<\/(?:script|style)/i.test(text)) return text
  const parts: { from: number; html: string }[] = []
  for (const todo = [tree]; todo.length; ) {
    const { type, position, children } = todo.pop()!
    if (type === 'html') parts.push({ from: position!.start.offset, html: text.slice(position!.start.offset, position!.end.offset) })
    for (let i = (children?.length ?? 0) - 1; i >= 0; i--) todo.push(children![i])
  }
  const ends = { script: [] as { from: number; to: number }[], style: [] as { from: number; to: number }[] }
  const nameOf = (match: RegExpExecArray) => match[1]?.toLowerCase() as keyof typeof ends | undefined
  for (const { from, html } of parts) for (const match of html.matchAll(codeEnd)) ends[nameOf(match)!].push({ from: from + match.index, to: from + match.index + match[0].length })
  const next = { script: 0, style: 0 }
  let [rest, at] = ['', 0]
  for (const { from, html } of parts) {
    code.lastIndex = Math.max(0, at - from)
    for (let match; (match = code.exec(html)); ) {
      const name = nameOf(match)
      if (!name) continue
      while (ends[name][next[name]]?.from < from + code.lastIndex) next[name]++
      const end = ends[name][next[name]]
      if (!end) continue
      rest += `${text.slice(at, from + match.index)}${nothing}`
      at = end.to
      code.lastIndex = at - from
    }
  }
  return rest + text.slice(at)
}
