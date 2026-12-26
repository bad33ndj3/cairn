import { withoutCode, withTags } from './html'
import { treeOf, withinLimit } from './markdown-tree'

/** A part of the Markdown tree. Only the fields we use. Two types are ours. `source`: a part that is too much to lay out, as it was written. `element`: a tag of HTML, see `html.ts`. */
export type Node = {
  type: string
  children?: Node[]
  value?: string
  depth?: number
  ordered?: boolean
  start?: number | null
  checked?: boolean | null
  lang?: string | null
  /** The words after the language of code. */
  meta?: string | null
  url?: string
  alt?: string | null
  title?: string | null
  label?: string
  identifier?: string
  align?: (string | null)[]
  /** Of an `element`. Both come from the lists in `html.ts`, and never straight from a text. */
  tag?: string
  attributes?: { open?: boolean; start?: number; colSpan?: number; rowSpan?: number }
  position?: { start: { line: number; offset: number }; end: { line: number; offset: number } }
}

/**
 * A piece of the page that can have a comment.
 * Every item of a list is a block of its own, because a comment is often about one item.
 */
export type Block = {
  id: string
  start: number
  end: number
  node: Node
  /** How deep in a list. */
  indent: number
  marker?: string
  checked?: boolean | null
  /** GitLab does not show it: an HTML comment or the address of a link. */
  hidden: boolean
  /** Equal keys mean equal blocks. Spaces and line breaks in a sentence do not count. */
  key: string
  /** The words a reader sees. */
  text: string
}

export type Document = { blocks: Block[]; definitions: Map<string, string>; lineCount: number }

/** Stands before the words that GitLab hides, for who asks for it in `plainText`. No text has it, because `clean` takes it out. */
export const hiddenMark = '\0'
/** Only a line feed ends a line for GitLab. A lone carriage return would shift all numbers. A sign 0 is this other sign in Markdown. */
const clean = (text: string) => text.replace(/\r(?!\n)/g, ' ').replaceAll(hiddenMark, '\ufffd')

/** A description or a comment. Its HTML is laid out. That of a file is not: see `readDocument`. */
export function parseTree(source: string): Node {
  const text = clean(source)
  const tree = treeOf(text)
  if (!text.includes('<')) return tree
  const rest = withoutCode(text, tree)
  return withinLimit(rest, withTags(rest === text ? tree : treeOf(rest)))
}

const frontMatter = /^---[ \t]*\r?\n([\s\S]*?\n)?---[ \t]*(?=\r?\n|$)/

/**
 * Only comments, so GitLab shows nothing of it. Words before, between and after comments GitLab does show.
 * Where a comment ends in one reading and goes on in another, it counts as text: then no words get lost.
 */
export function isComment(html: string) {
  const end = /--!?>/g
  const word = /\S/g
  for (let at = html.search(/\S/); ; at = word.exec(html)?.index ?? -1) {
    if (at < 0) return end.lastIndex > 0
    if (!html.startsWith('<!--', at) || /^-?>/.test(html.slice(at + 4, at + 6))) return false
    end.lastIndex = at + 4
    if (end.exec(html)?.[0] !== '-->') return false
    word.lastIndex = end.lastIndex
  }
}

/** Where a link or a picture goes to, as in the source: its address and title, or the name of an address that stands elsewhere. */
export const addressOf = ({ label, url, title }: Node) => (url === undefined ? `[${label}]` : `${url}${title ? ` "${title}"` : ''}`)

/** A link without a word of its own, such as one around a picture. A reader sees nothing to point at. */
export const isWordless = (node: Node): boolean =>
  /^image/.test(node.type) || (node.children ? node.children.every(isWordless) : !/[\p{L}\p{N}\p{P}\p{S}]/u.test(plainText(node)))

/** What a reader of GitLab finds only on hover or in the source: addresses, titles and the language of code. */
export const besidesWords = (node: Node): string[] => [
  ...(node.type !== 'definition' && (node.url !== undefined || /Reference$/.test(node.type)) ? [addressOf(node)] : node.lang ? [node.lang] : []),
  ...(node.children ?? []).flatMap(besidesWords),
]

/** The addresses that stand on the page of a changed file: of a picture that waits for a click, and of a link without words. */
export const shownAddresses = (node: Node): string[] => [
  ...((node.type.startsWith('image') ? /^(?!data:)[a-z][\w+.-]*:/i.test(node.url ?? 'elsewhere:') : node.type.startsWith('link') && isWordless(node)) ? [addressOf(node)] : []),
  ...(node.children ?? []).flatMap(shownAddresses),
]

/** The words of a part that a reader sees in GitLab. `all`: also the words that GitLab hides, with `mark` before them. `besides`: also `besidesWords`, as in the source. */
export function plainText(node: Node, all = false, besides = all, mark = ''): string {
  if (node.type === 'html') return !isComment(node.value!) ? node.value! : all ? mark + node.value! : ''
  if (all && node.type === 'definition') return `${mark}[${node.label}]: ${addressOf(node)}`
  if ((all && node.meta) || (besides && node.lang)) return `${mark}${[node.lang, node.meta].filter(Boolean).join(' ')}\n${node.value}`
  if (besides && node.type === 'footnoteReference') return `[^${node.label}]`
  if (besides && node.type === 'footnoteDefinition') return `[^${node.label}]: ${wordsIn(node, all, besides, mark)}`
  if (besides && /^(link|image)/.test(node.type)) {
    const words = node.alt ?? wordsIn(node, all, besides, mark)
    // An address that is its own words stands there once.
    if ([words, `http://${words}`, `mailto:${words}`].includes(node.url!) && !node.title) return words
    return `${/^image/.test(node.type) ? '!' : ''}[${words}]${node.url === undefined ? addressOf(node) : `(${addressOf(node)})`}`
  }
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? ''
  if (node.type === 'break') return '\n'
  if (node.value !== undefined) return node.value
  return wordsIn(node, all, besides, mark)
}
function wordsIn(node: Node, all: boolean, besides: boolean, mark: string) {
  const between = node.type === 'table' ? '\n' : node.type === 'tableRow' ? ' | ' : /^(blockquote|list|listItem|root|element)$/.test(node.type) ? '\n' : ''
  const { children = [] } = node
  return children.map((child, i) => (i ? betweenTags(children[i - 1], child) ?? between : '') + plainText(child, all, besides, mark)).join('')
}
/** HTML can put words of a sentence beside each other where Markdown has only blocks, and a block in a sentence. Undefined: as in Markdown. */
function betweenTags(a: Node, b: Node) {
  const kind = ({ type, tag }: Node) => (type === 'element' ? (/^(code|del|em|ins|kbd|strong|sub|sup)$/.test(tag!) ? 'words' : 'block') : /^(text|link|image)$/.test(type) ? 'words' : undefined)
  const kinds = [kind(a), kind(b)]
  return kinds.includes('block') ? '\n' : kinds.includes('words') && [a, b].every((node) => kind(node) || node.type === 'html') ? '' : undefined
}

/** The addresses of links that stand elsewhere in the text: `[name]: address`. */
export function definitionsOf(node: Node, found = new Map<string, string>()) {
  if (node.type === 'definition' && !found.has(node.identifier!)) found.set(node.identifier!, node.url!)
  node.children?.forEach((child) => definitionsOf(child, found))
  return found
}

export function readDocument(source: string, prefix = 'n'): Document {
  const text = clean(source)
  const blocks: Block[] = []
  const add = (node: Node, indent: number, extra: Partial<Block> = {}) => {
    const [from, to] = [node.position!.start.offset, node.position!.end.offset]
    const raw = text.slice(from, to)
    const words = node.type === 'code' || node.type === 'source' ? raw.replace(/\r/g, '').replace(/^[ \t]+/gm, (s) => s.slice(Math.min(s.length, indent * 2))) : raw.replace(/\s+/g, ' ')
    blocks.push({
      id: `${prefix}${blocks.length}`,
      start: node.position!.start.line,
      end: node.position!.end.line,
      node,
      indent,
      hidden: node.type === 'definition' || (node.type === 'html' && isComment(node.value!)),
      text: plainText(node),
      ...extra,
      key: `${indent} ${node.type} ${extra.marker ? (/\d/.test(extra.marker) ? '1.' : '-') : ''}${extra.checked ?? ''} ${node.type === 'table' ? words.replace(/ ?\| ?/g, '|').replace(/:?-{3,}:?/g, '---') : words}`,
    })
  }
  const walk = (nodes: Node[], indent: number) => {
    for (const node of nodes) {
      if (node.type !== 'list') {
        add(node, indent)
        continue
      }
      node.children!.forEach((item, i) => {
        const marker = node.ordered ? `${(node.start ?? 1) + i}.` : '•'
        const [first, ...rest] = item.children!
        const own = { marker, checked: item.checked }
        if (!first || first.type === 'list') {
          // An item without own text.
          const line = item.position!.start
          add({ type: 'paragraph', children: [], position: { start: line, end: { ...line, offset: line.offset } } }, indent, own)
          walk(item.children!, indent + 1)
        } else {
          add(first, indent, { ...own, start: item.position!.start.line })
          walk(rest, indent + 1)
        }
      })
    }
  }
  const front = frontMatter.exec(text)
  // Blank lines keep the numbers of all other lines right.
  const tree = treeOf(front ? front[0].replace(/[^\n]/g, ' ') + text.slice(front[0].length) : text)
  if (front) {
    const value = front[1] ?? ''
    const lines = front[0].split('\n').length
    const node = { type: 'front', value, position: { start: { line: 1, offset: 0 }, end: { line: lines, offset: front[0].length } } }
    add(node, 0)
  }
  walk(tree.children!, 0)
  return { blocks, definitions: definitionsOf(tree), lineCount: text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0) }
}

/**
 * The blocks that belong to these lines. A line without a block, such as an empty line or a hidden comment,
 * belongs to the nearest block above it. So a comment always has a place, unless there are no blocks.
 */
export function blocksAt<T extends { start: number; end: number; hidden?: boolean }>(blocks: T[], start: number, end: number): T[] {
  const shown = blocks.filter((b) => !b.hidden)
  const hits = shown.filter((b) => b.start <= end && b.end >= start)
  if (hits.length) return hits
  const above = shown.filter((b) => b.end < start).pop() ?? shown[0]
  return above ? [above] : []
}

/** The simple `key: value` lines of front matter. Deeper lines stay with their key. */
export function frontMatterRows(value: string): [string, string][] {
  const rows: [string, string][] = []
  for (const line of value.split(/\r?\n/)) {
    const match = /^([^\s#:][^:]*):(?:\s+(.*))?$/s.exec(line)
    if (match) rows.push([match[1], (match[2] ?? '').replace(/^(["'])(.*)\1$/, '$2')])
    else if (line.trim() && rows.length) rows[rows.length - 1][1] += `${rows[rows.length - 1][1] && '\n'}${line.trim()}`
    else if (line.trim()) rows.push(['', line.trim()])
  }
  return rows
}
