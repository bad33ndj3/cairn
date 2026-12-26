import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

/** A part of the Markdown tree. Only the fields we use. */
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

const parser = unified().use(remarkParse).use(remarkGfm)

/** Only a line feed ends a line for GitLab. A lone carriage return would shift all numbers. */
const clean = (text: string) => text.replace(/\r(?!\n)/g, ' ')

export const parseTree = (text: string) => parser.parse(clean(text)) as Node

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

/** The address of a link, as it stands in the source. */
const address = ({ label, url, title }: Node) => `[${label}]: ${url}${title ? ` "${title}"` : ''}`

/** The words of a part that a reader sees in GitLab. `all`: also the words that GitLab hides. */
export function plainText(node: Node, all = false): string {
  if (node.type === 'html') return !all && isComment(node.value!) ? '' : node.value!
  if (all && node.type === 'definition') return address(node)
  if (all && node.meta) return `${node.lang} ${node.meta}\n${node.value}`
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? ''
  if (node.type === 'break') return '\n'
  if (node.value !== undefined) return node.value
  const between = node.type === 'table' ? '\n' : node.type === 'tableRow' ? ' | ' : /^(blockquote|list|listItem|root)$/.test(node.type) ? '\n' : ''
  return (node.children ?? []).map((child) => plainText(child, all)).join(between)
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
    const words = node.type === 'code' ? raw.replace(/\r/g, '').replace(/^[ \t]+/gm, (s) => s.slice(Math.min(s.length, indent * 2))) : raw.replace(/\s+/g, ' ')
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
  const tree = parser.parse(front ? front[0].replace(/[^\n]/g, ' ') + text.slice(front[0].length) : text) as Node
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
    const match = /^([^\s#:][^:]*):(?:\s+(.*))?$/.exec(line)
    if (match) rows.push([match[1], (match[2] ?? '').replace(/^(["'])(.*)\1$/, '$2')])
    else if (line.trim() && rows.length) rows[rows.length - 1][1] += `${rows[rows.length - 1][1] && '\n'}${line.trim()}`
    else if (line.trim()) rows.push(['', line.trim()])
  }
  return rows
}
