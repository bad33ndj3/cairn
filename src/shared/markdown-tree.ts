/** Reads Markdown into a tree that is never too much for the window. */
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified, type Processor } from 'unified'
import type { Node } from './blocks'

const parser = unified().use(remarkParse).use(remarkGfm)

/** The same parser, but a line of a sentence is one piece. It finds the paragraphs in a time that grows with the text, whatever is in them. */
const signsInText = ['attention', 'autolink', 'characterEscape', 'characterReference', 'codeText', 'emailAutolink', 'gfmFootnoteCall', 'gfmPotentialFootnoteCall', 'htmlText', 'labelEnd', 'labelStartImage', 'labelStartLink', 'protocolAutolink', 'strikethrough', 'wwwAutolink']
const paragraphs = unified().use(remarkParse).use(remarkGfm).use(function (this: Processor) {
  const data = this.data() as { micromarkExtensions?: object[] }
  data.micromarkExtensions = [...(data.micromarkExtensions ?? []), { disable: { null: signsInText }, text: { null: { name: 'wholeLine', tokenize: wholeLine } } }]
})
type State = (code: number | null) => State | undefined
/** The parser gives a negative number for a line end, and null at the end of the text. */
function wholeLine(effects: { enter(type: string): void; exit(type: string): void; consume(code: number | null): void }, ok: State, nok: State): State {
  const ends = (code: number | null) => code === null || code < -2
  const rest: State = (code) => {
    if (ends(code)) return (effects.exit('data'), ok(code))
    return (effects.consume(code), rest)
  }
  return (code) => (ends(code) ? nok(code) : (effects.enter('data'), rest(code)))
}

/** Quotes, items and bold text in each other. Nobody reads that deep, and the window cannot draw much deeper. */
const deepest = 100
/** A line that starts so many quotes and items that the parser itself cannot take it. */
const deepLine = /^(?:(?:[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))){100}|[ \t]{200,}(?:[-+*>]|\d{1,9}[.)]))/

/** Each sign that can open or close something looks at the signs before it, a `<` also at all that follows, and each line at the words of its paragraph. */
const signs = /[*_~[\]`<\n]/g
const weights: Record<string, number> = { '<': 4, '\n': 1 / 8 }
/** So the time grows with the signs times the length. */
const costOf = (text: string) => {
  let cost = 0
  for (const sign of text.match(signs) ?? []) cost += weights[sign] ?? 1
  cost *= text.length
  // A normal paragraph does not count, or a long file would have too many of them.
  return cost > 100_000 ? cost : 0
}
/** About half a second for one text. */
const budget = 5e7

function textCost(node: Node, text: string) {
  let cost = 0
  for (const todo = [node]; todo.length; ) {
    const { type, position, children } = todo.pop()!
    if (/^(paragraph|heading|tableCell)$/.test(type)) cost += costOf(text.slice(position!.start.offset, position!.end.offset))
    else for (const child of children ?? []) todo.push(child)
  }
  return cost
}

/** The steps from this part to its deepest one. The items of a list count, the list itself does not. */
function tooDeep(node: Node) {
  for (const todo = [{ node, depth: 1 }]; todo.length; ) {
    const { node, depth } = todo.pop()!
    if (depth > deepest) return true
    for (const child of node.children ?? []) todo.push({ node: child, depth: node.type === 'list' ? depth : depth + 1 })
  }
  return false
}

/**
 * The lines, but those of a code block are empty: the parser does not look for a list or a heading there, such as in a diff.
 * Only a fence at the start of a line counts. After a fence that may or may not count, because of spaces or raw HTML before it,
 * no other one does. So a line that is not code never gets lost.
 */
function withoutCode(text: string) {
  let [fence, html, sure] = ['', false, true]
  return text.split('\n').map((line) => {
    if (fence) {
      if (/^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line)?.[1].startsWith(fence)) fence = ''
      return ''
    }
    if (/^[ \t\r]*$/.test(line)) html = false
    else if (/^ {0,3}(?:```|~~~)/.test(line)) {
      if (html || line[0] === ' ') sure = false
      if (sure) fence = /^(?:`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[0] ?? ''
    } else if (/^ {0,3}<(?!!--(?!-?>).*-->)/.test(line)) {
      html = true
      // These end at a sign of their own, and not at an empty line.
      if (/^ {0,3}<(?:[!?]|(?:script|pre|style|textarea)(?![\w-]))/i.test(line)) sure = false
    }
    return fence || line
  })
}

/** For each line below a heading of two lines, the parser goes through all lines before it. */
const underline = /^[ \t>]*(?:=+|-+)[ \t\r]*$/gm
const tooManyHeadings = (lines: string[]) => (lines.join('\n').match(underline)?.length ?? 0) * lines.length > 3e7

/** The quotes, items and footnotes that start on a line. */
const within = /^(?:[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)]|\[\^[^\]\s]{1,999}\]:)(?=[ \t\r]|$))){1,100}/
/** For each quote or list that ends, the parser goes through all lines before it. The next item of the same list does not count. */
function tooManyQuotes(lines: string[]) {
  let [count, last, column] = [0, '', 0]
  for (const line of lines) {
    const found = within.exec(line)?.[0]
    if (found) {
      // One sign for each, whatever its number or name is.
      const now = found.replace(/\[[^\]]*\]:/g, 'f').replace(/\d+(?=[.)])/g, '')
      const signs = now.replace(/\s/g, '')
      const item = signs.search(/[^>]/)
      // The same signs again: the quote goes on, and an item starts everything inside it again. That costs twice as much.
      count += now !== last ? signs.length : item < 0 ? 0 : 2 * (signs.length - item - 1)
      // An empty item can end at the next line.
      ;[last, column] = [item >= 0 && line.trim() === found.trim() ? '' : now, found.length + (/^ {1,4}(?! )/.exec(line.slice(found.length))?.[0].length ?? 1)]
      // What does not stand below the words of an item ends the list. An empty line ends only a quote.
    } else if (last.includes('>') || (line.trim() && line.search(/\S/) < column)) last = ''
  }
  return count * lines.length > 5e7
}

/** A part of the text as it was written. */
const source = (text: string, { start, end }: NonNullable<Node['position']>): Node => ({ type: 'source', value: text.slice(start.offset, end.offset), position: { start, end } })

const whole = (text: string): Node => ({ type: 'root', children: [source(text, { start: { line: 1, offset: 0 }, end: { line: text.split('\n').length, offset: text.length } })] })

/** The same tree, with each part that is too deep as it was written. */
export const withinLimit = (text: string, tree: Node): Node => ({ ...tree, children: tree.children!.map((node) => (tooDeep(node) ? source(text, node.position!) : node)) })

/** The lines that are too deep, those that follow each other as one part. */
function deepLines(text: string) {
  const found: NonNullable<Node['position']>[] = []
  let offset = 0
  text.split('\n').forEach((words, i) => {
    const end = { line: i + 1, offset: offset + words.length }
    const last = found.at(-1)
    if (deepLine.test(words)) {
      if (last?.end.line === i) last.end = end
      else found.push({ start: { line: i + 1, offset }, end })
    }
    offset = end.offset + 1
  })
  return found
}

/** The same text with these parts empty, so all lines keep their numbers. `first` stands at the start of each. */
function without(text: string, parts: Node[], first = ' ') {
  let [rest, at] = ['', 0]
  for (const { position } of parts) {
    const [from, to] = [position!.start.offset, position!.end.offset]
    rest += text.slice(at, from) + first + text.slice(from + 1, to).replace(/[^\n]/g, ' ')
    at = to
  }
  return rest + text.slice(at)
}

/**
 * A part that is too deep, or that has too many signs, becomes one node of the type `source`. The rest of the text is laid out as always.
 * The whole text becomes one when it has too many underlined headings, quotes or lists, or when the parser cannot take it at all.
 */
export function treeOf(text: string): Node {
  const lines = withoutCode(text)
  if (tooManyHeadings(lines) || tooManyQuotes(lines)) return whole(text)
  try {
    const deep = deepLines(text).map((lines) => source(text, lines))
    let rest = deep.length ? without(text, deep) : text
    const heavy = new Map<number, Node>()
    // Text between two empty lines holds at least one paragraph, so this is never too low.
    if (rest.split(/\n[ \t\r]*(?=\n)/).reduce((sum, part) => sum + costOf(part), 0) > budget) {
      let left = budget
      for (const node of (paragraphs.parse(rest) as Node).children!) {
        const cost = textCost(node, rest)
        if (cost > left) heavy.set(node.position!.start.offset, source(rest, node.position!))
        else left -= cost
      }
      // An empty heading in its place keeps the parts around it apart.
      rest = without(rest, [...heavy.values()], '#')
    }
    const tree = withinLimit(rest, parser.parse(rest) as Node)
    const children = tree.children!.map((node) => heavy.get(node.position!.start.offset) ?? node)
    return { ...tree, children: deep.length ? [...children, ...deep].sort((a, b) => a.position!.start.offset - b.position!.start.offset) : children }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return whole(text)
  }
}
