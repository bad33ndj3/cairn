/**
 * Lays out the HTML in a description or a comment, as GitLab does, from a fixed list of tags. The text is not trusted:
 * nothing here gives HTML to the window. It makes parts of the tree, and `render.tsx` makes an element of each.
 * What is not on the list, or has no partner, stays the text that it is. Only a comment and a complete script show nothing, see `whatHides`.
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
 * A comment, a tag, or another sign that starts like one. It reads a tag as a browser does: up to its `>`, whatever stands in it.
 * The attributes are there when cairn can read them. The last two groups say that the tag is complete.
 * It takes what it read of a tag that is not complete too. So no sign is read twice, and the time grows with the text.
 */
const sign = /<!--[^]*?(?:-->|$)|<(\/?)([a-z][a-z\d-]*)(?:((?:\s+[a-z_:@][\w.:@-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?>)|[^>"']*(>)?)|<[a-z/!?]/gi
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

/** A browser reads what is in these in another way, so what looks like a script in one may be words. GitLab and cairn do not read `<script/>` the same. */
const other = /^<(?:(?:title|textarea|style|xmp|iframe|noembed|noframes|noscript|plaintext|svg|math)(?![\w-])|script\/)/i
const scriptEnd = /<\/script(?=[\s/>])(\s*>)?/gi
type Hides = { scripts: { from: number; to: number }[]; sure: number }

/**
 * Where the complete scripts are, and up to where cairn is `sure` of what a browser hides. Behind that, a comment and a script are text.
 * So no words go away that GitLab shows. It reads the HTML of the whole text in its order, because a script or a comment
 * can go on in another part of the tree, such as after an empty line. What only stands in code is not HTML in the tree.
 */
function whatHides(tree: Node): Hides {
  const scripts: Hides['scripts'] = []
  let script: number | undefined
  /** Gives the place where cairn is no longer sure. */
  const read = (node: Node, inside = 'root', moved = false): number | undefined => {
    const from = node.position?.start.offset ?? 0
    // GitLab puts a footnote at the end of the page.
    const note = node.type === 'footnoteDefinition'
    if (node.type === 'source' || (note && script !== undefined) || (moved && node.type === 'html')) return script ?? from
    for (const child of node.children ?? []) {
      const place = read(child, node.type, moved || note)
      if (place !== undefined) return place
    }
    if (node.type !== 'html') return
    // In a sentence, GitLab takes a comment with one more stripe at its end for words.
    if (node.value!.endsWith('--->') && !/^(root|blockquote|listItem)$/.test(inside)) return script ?? from
    for (let at = 0; ; ) {
      const reads = script === undefined ? sign : scriptEnd
      reads.lastIndex = at
      const match = reads.exec(node.value!)
      if (!match) return
      at = reads.lastIndex
      if (script !== undefined) {
        if (!match[1]) return script
        scripts.push({ from: script, to: from + at })
        script = undefined
      } else {
        const [all, slash, name, , closed, ends] = match
        if (name ? !(closed ?? ends) || other.test(all) : !isComment(all)) return from + match.index
        if (closed && !slash && name.toLowerCase() === 'script') script = from + match.index
      }
    }
  }
  const sure = read(tree) ?? script ?? Infinity
  return { scripts, sure }
}

/** The script that this place is in. */
function scriptAt({ scripts }: Hides, place: number) {
  let [low, high] = [0, scripts.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (scripts[middle].to > place) high = middle
    else low = middle + 1
  }
  return scripts[low]?.from <= place ? scripts[low] : undefined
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

function split(node: Node, hides: Hides): Piece[] {
  const text = node.value!
  const { start, end } = node.position!
  const of = { node, used: false }
  const pieces: Piece[] = []
  const position = (from: number, to: number) => ({ start: { line: start.line, offset: start.offset + from }, end: { line: end.line, offset: start.offset + to } })
  let at = 0
  const words = (to: number) => to > at && pieces.push({ of, node: { type: 'text', value: decoded(text.slice(at, to)), position: position(at, to) } })
  /** Goes on behind a script. */
  const pass = (from: number) => {
    const script = scriptAt(hides, start.offset + from)
    if (!script) return false
    words(from)
    at = sign.lastIndex = script.to - start.offset
    return (of.used = true)
  }
  sign.lastIndex = 0
  pass(0)
  for (let match; at < text.length && (match = sign.exec(text)); ) {
    if (pass(match.index)) continue
    const [all, slash, name, attributes, closed] = match
    words(match.index)
    at = sign.lastIndex
    // A comment behind the place where cairn is sure is text, so its piece stands apart.
    const shows = start.offset + match.index >= hides.sure && isComment(all)
    of.used ||= shows
    const piece: Piece = { of, node: { type: shows ? 'text' : 'html', value: all, position: position(match.index, at) } }
    pieces.push(piece)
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

function laidOut(nodes: Node[], hides: Hides): Node[] {
  const pieces = nodes.flatMap((node): Piece[] => (node.type === 'html' ? split(node, hides) : [{ node }]))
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

/** The tree with an `element`, `link`, `image` and so on for the tags of its HTML, and without its scripts. */
export function withTags(tree: Node): Node {
  const hides = whatHides(tree)
  const lay = (node: Node): Node => {
    if (!node.children) return node
    let end = node.position?.start.offset ?? 0
    const children = node.children.filter((child) => {
      // The parser gives no place to an address in a sentence that it made a link of.
      const script = scriptAt(hides, child.position?.start.offset ?? end)
      end = child.position?.end.offset ?? end
      return !script || end > script.to
    }).map(lay)
    return { ...node, children: children.some((child) => child.type === 'html') ? laidOut(children, hides) : children }
  }
  return lay(tree)
}
