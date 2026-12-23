// The colors of code. Coloring all of a very large diff takes seconds and hundreds of MB, so there only the lines near the screen get them.
// A line keeps its own element, so the focus stays. Only the text inside it gets colors.

/** Pieces of one line: how many characters, and the color. */
export type Token = { length: number; color: string }
export type Tokenize = (text: string) => Promise<Token[][]>
/** A line that is on the page now. */
export type ShownLine = { side: 'old' | 'new'; line: number; element: HTMLElement }

/** The names of the colors of code in design/tokens.json. */
const names = ['variable', 'keyword', 'control', 'type', 'function', 'string', 'number', 'comment'] as const
/** The rules for the styles of the diff. */
export const colorRules = names.map((name) => `[data-code-color='${name}'] { color: var(--code-${name}); }`).join('\n')

/** With more lines than this, the lines are colored in groups. A smaller file is colored at once. */
const large = 5000
/** Lines in a group. */
const small = 100
/** To know whether a line stands inside a comment or a text, the coloring starts this many lines above it. */
const before = 200
/** Groups to keep. The oldest one goes first. */
const most = 60

/** For each line: a length and a color, again and again. */
type Tokens = Uint16Array

export class CodeColors {
  private groups = new Map<string, { lines?: Tokens[] }>()
  private byColor = new Map<string, number>()
  /** What a line was colored with, and its first part then. The library uses its lines again for other text, and then both differ. */
  private done = new WeakMap<Element, { tokens: Tokens; first: Node | null }>()
  private stopped = false
  private group: number

  constructor(private texts: { old: string[]; new: string[] }, private tokenize: Tokenize, private changed: () => void) {
    this.group = Math.max(texts.old.length, texts.new.length) > large ? small : large
    const style = getComputedStyle(document.documentElement)
    names.forEach((name, i) => this.byColor.set(style.getPropertyValue(`--code-${name}`).trim().toLowerCase(), i))
  }

  /** Colors these lines, and asks for the ones that have none yet. Did a line get new elements? */
  paint(shown: ShownLine[]): boolean {
    let changed = false
    for (const { side, line, element } of shown) {
      const tokens = this.tokensOf(side, line)
      const known = this.done.get(element)
      if (!tokens || (known?.tokens === tokens && known.first === element.firstChild)) continue
      color(element, tokens)
      this.done.set(element, { tokens, first: element.firstChild })
      changed = true
    }
    if (this.group === large) return changed
    // The next screen in both directions.
    for (const end of [shown[0], shown[shown.length - 1]]) if (end) for (const by of [-small, small]) this.tokensOf(end.side, Math.min(Math.max(1, end.line + by), this.texts[end.side].length))
    return changed
  }

  private tokensOf(side: 'old' | 'new', line: number): Tokens | undefined {
    const { group } = this
    const number = Math.floor((line - 1) / group)
    const id = `${side} ${number}`
    let found = this.groups.get(id)
    if (found) {
      // The newest stands at the end.
      this.groups.delete(id)
      this.groups.set(id, found)
      return found.lines?.[(line - 1) % group]
    }
    this.groups.set(id, (found = {}))
    if (this.groups.size > most) this.groups.delete(this.groups.keys().next().value!)
    const from = number * group
    const start = Math.max(0, from - before)
    this.tokenize(this.texts[side].slice(start, from + group).join('\n')).then((lines) => {
      found.lines = lines.slice(from - start).map((tokens) => Uint16Array.from(tokens.flatMap((t) => [t.length, this.byColor.get(t.color.toLowerCase()) ?? names.length])))
      if (!this.stopped) this.changed()
    }, () => void this.groups.delete(id))
    return
  }

  stop() {
    this.stopped = true
  }
}

function color(element: HTMLElement, tokens: Tokens) {
  // A line that had colors already starts again from its plain text.
  for (const span of element.querySelectorAll('[data-code-color]')) span.replaceWith(...span.childNodes)
  element.normalize()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode()) texts.push(walker.currentNode as Text)
  let i = 0
  let left = tokens[0] ?? 0
  for (const text of texts) {
    // Changed words keep the color of the text: they need the contrast.
    const plain = text.parentElement!.closest('[data-diff-span]')
    const parts: Node[] = []
    for (let at = 0; at < text.length; ) {
      while (!left && i < tokens.length) left = tokens[(i += 2)] ?? 0
      const take = left ? Math.min(left, text.length - at) : text.length - at
      const words = text.data.slice(at, at + take)
      const name = names[tokens[i + 1]]
      if (name) {
        const span = document.createElement('span')
        span.dataset.codeColor = name
        span.textContent = words
        parts.push(span)
      } else parts.push(document.createTextNode(words))
      at += take
      left -= Math.min(left, take)
    }
    if (!plain && parts.some((part) => part.nodeType === Node.ELEMENT_NODE)) text.replaceWith(...parts)
  }
}
