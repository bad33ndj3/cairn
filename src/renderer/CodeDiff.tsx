// The only file that knows @pierre/diffs.
// The library draws the rows. cairn decides which lines there are, and adds what the library does not have:
// a keyboard, names for a screen reader, choosing lines, and a place that survives a restart.
import { preloadHighlighter, registerCustomTheme, type FileDiffMetadata } from '@pierre/diffs'
import { CodeView, WorkerPoolContextProvider, useWorkerPool, type CodeViewHandle } from '@pierre/diffs/react'
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react'
import { patchOf, pickLines, type CodeRow, type Hunk } from '../shared/code'
import { splitLines } from '../shared/lines'
import { themes } from '../shared/settings'
import type { ReadingPlace, Side } from '../shared/types'
import { keepOrder } from '../shared/watch'
import { useOffer } from './actions'
import { CodeColors, colorRules, type Token } from './colors'
import { PlaceKeeper } from './keeper'
import { currentTheme } from './look'
import { lineShown, wordsMoved } from './page-search'
import { readDiff, type DiffInput } from './read-diff'
import { spotIn, type Target } from './review-context'
import { boxAt, offsetIn, quoteAt } from './text'

/** One line as the user sees it: in the side-by-side layout, an unchanged line stands in both columns. */
export type Spot = { side: Side; line: number }
export type Lines = { side: Side; start: number; end: number }
export type Layout = 'split' | 'unified'
export const spotKey = (side: Side, line: number) => `${side}:${line}`

export type DiffHandle = {
  nextChange(): void
  /** What scrolls now is on purpose. */
  userMoves(): void
  /** This line does not move on the screen, whatever comes above it. It also takes the focus. */
  keep(spot: Spot): void
  /** Goes to something that stands below a line, such as a thread. With `at`, to the comment in it that a link names. */
  show(selector: string, spot?: Spot, at?: Target): void
  /** Brings a line on the screen. The focus stays where it is. */
  reveal(spot: Spot): void
  /** The lines that are drawn now. */
  drawn(): { spot: Spot; element: HTMLElement }[]
  /** Goes to a line. */
  go(spot: Spot): void
}

type Props = {
  ref: Ref<DiffHandle>
  path: string
  before: string
  after: string
  hunks: Hunk[]
  rows: CodeRow[]
  layout: Layout
  /** How many digits the longest line number has. */
  digits: number
  /** What stands below a line. */
  notes: Map<string, ReactNode>
  /** Lines that a comment is about. */
  marked: Set<string>
  /** Lines that a reason in the reading order is about. */
  pointed: Set<string>
  top: ReactNode
  bottom: ReactNode
  place?: ReadingPlace
  /** Where the page was scrolled to. It only counts without a place. */
  scroll?: number
  onPlace(place: ReadingPlace): void
  onComment(lines: Lines): void
  /** The user wants more lines in the open field, up to this row. False: there is no open field. */
  onExtend(row: number): boolean
}

const librarySide = { old: 'deletions', new: 'additions' } as const

// The colors of code come from the same tokens as the rest of cairn. The worker needs the values, not the names.
// One name per theme: a name is read once, while that theme is on the screen.
const codeTheme = () => `cairn-${currentTheme()}`
for (const { id } of themes) registerCustomTheme(`cairn-${id}`, async () => {
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
  const color = (name: string, ...scope: string[]) => ({ scope, settings: { foreground: token(name) } })
  return {
    name: `cairn-${id}`,
    type: id === 'light' ? 'light' : 'dark',
    fg: token('text'),
    bg: token('bg'),
    colors: { 'editor.foreground': token('text'), 'editor.background': token('bg') },
    settings: [
      { settings: { foreground: token('text'), background: token('bg') } },
      color('code-variable', 'variable', 'support.variable', 'meta.object-literal.key', 'entity.other.attribute-name', 'support.type.property-name', 'variable.other.constant'),
      color('code-keyword', 'storage', 'storage.type', 'storage.modifier', 'constant.language', 'entity.name.tag', 'variable.language', 'keyword.type', 'keyword.package', 'keyword.import', 'keyword.function', 'keyword.var', 'keyword.const', 'keyword.struct', 'keyword.interface', 'keyword.map', 'keyword.channel', 'markup.heading'),
      color('code-control', 'keyword.control', 'keyword.other'),
      color('code-type', 'entity.name.type', 'entity.name.class', 'entity.name.namespace', 'support.type', 'support.class', 'entity.other.inherited-class', 'storage.type.numeric.go', 'storage.type.string.go', 'storage.type.boolean.go', 'storage.type.byte.go', 'storage.type.error.go', 'entity.name.package', 'entity.name.import'),
      color('code-function', 'entity.name.function', 'support.function', 'meta.function-call.generic'),
      color('code-string', 'string', 'markup.inline.raw', 'constant.character.escape'),
      color('code-number', 'constant.numeric', 'constant.other.color', 'keyword.other.unit'),
      color('code-comment', 'comment', 'punctuation.definition.comment', 'comment markup.link'),
      color('text', 'punctuation', 'keyword.operator', 'meta.brace', 'meta.template.expression'),
    ],
  }
})

// Custom properties come through the border of the shadow root, so the names of the tokens work here.
const styles = `
  :host {
    --diffs-light-bg: var(--bg); --diffs-light: var(--text);
    --diffs-dark-bg: var(--bg); --diffs-dark: var(--text);
    --diffs-font-family: var(--font-mono); --diffs-font-size: var(--text-ui); --diffs-line-height: var(--leading-code); --diffs-tab-size: 4;
    --diffs-gap-style: 0; --diffs-gap-block: 0px; --diffs-scrollbar-gutter-override: 0px; --diffs-min-number-column-width: calc(var(--digits) * 1ch);
    --diffs-bg-addition-emphasis-override: var(--diff-added-word); --diffs-bg-deletion-emphasis-override: var(--diff-removed-word);
    --diffs-fg-number-override: var(--text-muted); --diffs-fg-number-addition-override: var(--text-muted); --diffs-fg-number-deletion-override: var(--text-muted);
    --diffs-bg-context-override: var(--bg-bar); --diffs-bg-context-gutter-override: var(--bg-bar); --diffs-bg-separator-override: var(--bg-bar); --diffs-bg-buffer-override: var(--border);
  }
  [data-line-type='change-addition']:is([data-line], [data-column-number], [data-no-newline]) { background-color: var(--diff-added-bg); }
  [data-line-type='change-deletion']:is([data-line], [data-column-number], [data-no-newline]) { background-color: var(--diff-removed-bg); }
  /* Syntax colors are for the line background. Changed words need more contrast. */
  [data-diff-span], [data-diff-span] * { color: var(--text) !important; }
  /* The row for hidden lines already stands between two pieces of code. */
  [data-separator='simple'] { min-height: 0; }
  [data-additions] [data-gutter] { border-left-color: var(--border) !important; }
  [data-column-number] { cursor: pointer; touch-action: none; }
  [data-column-number]:hover { color: var(--text); text-decoration: underline; }
  [data-line] { text-indent: calc(-1 * var(--indent, 0ch)); padding-inline-start: calc(2ch + var(--indent, 0ch)); }
  [data-line]::before { text-indent: 0; }
  [data-line]:focus { outline: none; }
  [data-line]:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  [data-noted] { background-color: var(--bg-comment) !important; color: var(--text) !important; }
  [data-column-number][data-pointed] { box-shadow: var(--shadow-pointed); }
  [data-chosen] { background-color: color-mix(in srgb, var(--accent) 26%, var(--bg)) !important; color: var(--text) !important; }
  [data-line-annotation] { border-block: 1px solid var(--border); }
  /* The buttons for hidden lines stand under the line numbers, so what stands below a line lies on top of the margin. */
  [data-line-annotation] { z-index: 4; }
  [data-gutter-buffer='annotation'] { border-block: 1px solid var(--border); }
  ${colorRules}
  ::highlight(cairn-find) { background-color: var(--attention); color: var(--bg); }
  ::highlight(cairn-find-now) { background-color: var(--accent); color: var(--bg); }
`

/** The library knows a diff by its number, and its worker outlives a page. So a number is never used again. */
let versions = 0
/** With more rows than this, a worker reads the diff the first time. */
const large = 5000

type Pool = NonNullable<ReturnType<typeof useWorkerPool>>
let pieces = 0
/** The worker of the library colors a piece of text. Its answer is a tree for each line, and only the pieces with their color are used. */
const tokenizeWith = (pool: Pool, name: string) => async (text: string): Promise<Token[][]> => {
  const file = { name, contents: text, cacheKey: `cairn piece ${++pieces}` }
  await pool.initialize()
  await pool.primeFileHighlightCache(file)
  const found = pool.getFileResultCache(file)
  pool.evictFileFromCache(file.cacheKey)
  type Tree = { type: string; value?: string; properties?: Record<string, unknown>; children?: Tree[] }
  const read = (node: Tree, color: string, into: Token[]): Token[] => {
    if (node.type === 'text') into.push({ length: node.value!.replace(/\n$/, '').length, color })
    const own = /(?:^|;)\s*color:\s*([^;]+)/.exec(String(node.properties?.style ?? ''))?.[1].trim() ?? color
    node.children?.forEach((child) => read(child, own, into))
    return into
  }
  return ((found?.result.code ?? []) as Tree[]).map((line) => read(line, '', []))
}

const nameOf = (row: CodeRow, side: Side) => {
  const text = row.text.trim() || 'empty line'
  if (row.kind === 'added') return `Added, line ${row.new}: ${text}`
  if (row.kind === 'removed') return `Removed, old line ${row.old}: ${text}`
  return `${side === 'old' ? 'Old line' : 'Line'} ${row[side]}: ${text}`
}

/** Until this is done, the library draws no line at all. */
export const linesReady = () => preloadHighlighter({ themes: [codeTheme()], langs: ['text'] })

/** Colors are made in a worker of the app itself, so a large file does not block scrolling. There is one worker, as long as someone uses it. */
const Colors = ({ children }: { children?: ReactNode }) => (
  <WorkerPoolContextProvider
    poolOptions={{ workerFactory: () => new Worker(new URL('@pierre/diffs/worker/worker.js', import.meta.url), { type: 'module' }), poolSize: 1, totalASTLRUCacheSize: 6 }}
    highlighterOptions={{ theme: codeTheme(), langs: [] }}
  >
    {children}
  </WorkerPoolContextProvider>
)

/** Starts the worker for colors while the user reads something else, with the languages of these files. */
export function WarmColors({ names }: { names: string[] }) {
  return <Colors><Warm names={names} /></Colors>
}
function Warm({ names }: { names: string[] }) {
  const pool = useWorkerPool()
  useEffect(() => {
    for (const name of names) if (pool) void tokenizeWith(pool, name)('a').catch(() => {})
  }, [pool, names.join()])
  return null
}

type Input = Omit<DiffInput, 'cacheKey'>
const inputOf = ({ path, hunks, before, after }: Props): Input => {
  const name = path.split('/').pop()!
  return { name, before, after, patch: patchOf(name, hunks, before, after) }
}

export function CodeDiff(props: Props) {
  const isLarge = props.rows.length > large
  /** Of a very large diff, a worker reads it the first time. */
  const [first, setFirst] = useState<{ hunks: Hunk[]; diff: FileDiffMetadata }>()
  useEffect(() => {
    if (!isLarge || first) return
    const worker = new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' })
    const { hunks } = props
    const input = { ...inputOf(props), cacheKey: `${props.path} ${++versions}` }
    worker.onmessage = (event) => setFirst({ hunks, diff: event.data })
    // Then the window does it.
    worker.onerror = () => setFirst({ hunks, diff: readDiff(input) })
    worker.postMessage(input)
    return () => worker.terminate()
  }, [])
  if (isLarge && !first) return <div className="page" data-not-searched="The file is loading."><p className="muted" role="status">The file is loading.</p></div>
  return <Colors><Diff {...props} first={first} /></Colors>
}

function Diff(props: Props & { first?: { hunks: Hunk[]; diff: FileDiffMetadata } }) {
  const { path, before, after, hunks, rows, layout, notes, marked, pointed, top, bottom } = props
  const split = layout === 'split'
  const now = useRef(props)
  now.current = props
  const view = useRef<CodeViewHandle<undefined, undefined>>(null)
  const outer = useRef<HTMLDivElement>(null)
  const keeper = useRef<PlaceKeeper>(null)
  /** The line of the keyboard. */
  const current = useRef<Spot>(undefined)
  /** The lines the user chose: where that began, and where it is now. */
  const chosen = useRef<{ from: Spot; to: Spot }>(undefined)
  const dragging = useRef(false)

  /** Every row by its numbers, and by its height in the side-by-side layout. */
  const { index, pairs } = useMemo(() => {
    const index = new Map<string, number>()
    const pairs: { old?: number; new?: number }[] = []
    rows.forEach((row, i) => {
      const pair = (pairs[row.pair] ??= {})
      for (const side of ['old', 'new'] as const) {
        if (row[side] === null) continue
        index.set(spotKey(side, row[side]), i)
        pair[side] = i
      }
    })
    return { index, pairs }
  }, [rows])
  const at = useRef({ index, pairs })
  at.current = { index, pairs }
  const rowOf = (spot: Spot | undefined) => (spot ? at.current.index.get(spotKey(spot.side, spot.line)) : undefined)
  const spotOf = (row: number, side: Side): Spot => {
    const r = now.current.rows[row]
    // Inline, an unchanged line is known by its new number.
    const own = now.current.layout === 'unified' || r[side] === null ? r.side : side
    return { side: own, line: r[own]! }
  }

  // The library compares two diffs only by this key.
  const pool = useWorkerPool()
  const later = useRef(false)
  const diff = useMemo(() => {
    const diff = props.first?.hunks === hunks && !later.current ? props.first.diff : readDiff({ ...inputOf(props), cacheKey: `${path} ${++versions}` })
    // As plain text, the library does not color it. `CodeColors` does, without drawing the lines again.
    diff.lang = 'text'
    later.current = true
    return diff
  }, [hunks, before, after, path])
  const colors = useRef<CodeColors>(undefined)
  const paint = () => {
    const changed = colors.current?.paint(drawnLines().flatMap((element) => {
      const spot = spotAt(element)
      return spot ? [{ ...spot, element }] : []
    }))
    if (changed) wordsMoved()
  }
  const paintNow = useRef(paint)
  paintNow.current = paint
  useEffect(() => {
    if (!pool) return
    const own = (colors.current = new CodeColors({ old: splitLines(before), new: splitLines(after) }, tokenizeWith(pool, path.split('/').pop()!), () => outer.current && paintNow.current()))
    paintNow.current()
    return () => {
      own.stop()
      colors.current = undefined
    }
  }, [pool, before, after, path])
  const noted = [...notes.keys()].join()
  const drawing = useRef(0)
  const order = useRef<string[]>([])
  const items = useMemo(() => [{
    id: path,
    type: 'diff' as const,
    fileDiff: diff,
    version: (drawing.current += 1),
    // The library knows a note by its number in this list. With another number, a field loses the focus.
    annotations: (order.current = keepOrder(order.current, [...notes.keys()])).map((key) => {
      const [side, line] = key.split(':') as [Side, string]
      return { side: librarySide[side], lineNumber: Number(line), metadata: undefined }
    }),
  }], [diff, noted])

  const shadow = () => outer.current?.querySelector('diffs-container')?.shadowRoot
  const scroller = () => outer.current!.querySelector<HTMLElement>('.reader')!

  /** The line of a number in the margin or of a text. */
  const spotAt = (element: HTMLElement): Spot | undefined => {
    const line = Number(element.dataset.line ?? element.dataset.columnNumber)
    const column = element.closest('[data-code]')
    if (!line || !column) return
    const old = column.hasAttribute('data-deletions') || (column.hasAttribute('data-unified') && element.dataset.lineType === 'change-deletion')
    return { side: old ? 'old' : 'new', line }
  }
  const elementOf = (spot: Spot) => {
    const row = now.current.rows[rowOf(spot) ?? -1]
    const root = shadow()
    if (!row || !root) return
    if (now.current.layout === 'split') return root.querySelector<HTMLElement>(`[data-${librarySide[spot.side]}] [data-content] > [data-line="${spot.line}"]`) ?? undefined
    return root.querySelector<HTMLElement>(row.kind === 'removed' ? `[data-line="${row.old}"][data-line-type="change-deletion"]` : `[data-line="${row.new}"]:not([data-line-type="change-deletion"])`) ?? undefined
  }
  const drawnLines = () => [...(shadow()?.querySelectorAll<HTMLElement>('[data-content] > [data-line]') ?? [])]
  const frame = () => scroller().getBoundingClientRect()
  const seen = (element: HTMLElement | undefined) => {
    const box = element?.getBoundingClientRect()
    return box && box.bottom > frame().top + 4 && box.top < frame().bottom - 4 ? element : undefined
  }
  const firstSeen = () => drawnLines().find((e) => seen(e))
  /** Where the user is. Never a line that scrolled away, because then the user cannot see what happens. */
  const here = () => (current.current && seen(elementOf(current.current)) ? current.current : undefined)

  const makePlace = (element: HTMLElement, textOffset: number): ReadingPlace | undefined => {
    const spot = spotAt(element)
    if (!spot) return
    const box = boxAt(element, textOffset) ?? element.getBoundingClientRect()
    return { path, side: spot.side, startLine: spot.line, endLine: spot.line, textOffset, quote: quoteAt(element, textOffset).replace(/\n$/, ''), top: box.top }
  }
  const placeAt = (x: number, y: number) => {
    const root = shadow()
    if (!root) return
    const caret = document.caretPositionFromPoint(x, y, { shadowRoots: [root] })
    const node = caret?.offsetNode
    const element = (node instanceof HTMLElement ? node : node?.parentElement)?.closest<HTMLElement>('[data-line]')
    if (!caret || !element || !root.contains(element)) return
    return makePlace(element, node!.nodeType === Node.TEXT_NODE ? offsetIn(element, node!, caret.offset) : 0)
  }
  const bring = (spot: Spot, align: 'start' | 'center' | 'nearest') =>
    view.current?.scrollTo({ type: 'line', id: path, lineNumber: spot.line, side: librarySide[spot.side], align, behavior: 'instant' })

  const chosenLines = (): Lines | undefined => {
    const c = chosen.current
    const [from, to] = [rowOf(c?.from), rowOf(c?.to)]
    if (!c || from === undefined || to === undefined) return
    return pickLines(now.current.rows, from, to, now.current.layout === 'split' ? c.from.side : undefined)
  }

  /** Gives the drawn lines a name, a role and their marks. The library uses rows again, so this runs after each draw. */
  const dress = () => {
    const root = shadow()
    if (!root) return
    const { rows, marked, pointed, layout } = now.current
    const pick = chosenLines()
    const mark = (element: HTMLElement) => {
      const spot = spotAt(element)
      const row = rows[rowOf(spot) ?? -1]
      if (!spot || !row) return
      const own = (['old', 'new'] as const).filter((side) => row[side] !== null && (layout === 'unified' || side === spot.side))
      element.toggleAttribute('data-noted', element.dataset.columnNumber !== undefined && own.some((side) => marked.has(spotKey(side, row[side]!))))
      element.toggleAttribute('data-pointed', element.dataset.columnNumber !== undefined && own.some((side) => pointed.has(spotKey(side, row[side]!))))
      element.toggleAttribute('data-chosen', !!pick && own.includes(pick.side) && row[pick.side]! >= pick.start && row[pick.side]! <= pick.end)
      return { spot, row }
    }
    for (const gutter of root.querySelectorAll('[data-gutter]')) gutter.setAttribute('aria-hidden', 'true')
    root.querySelectorAll<HTMLElement>('[data-gutter] > [data-column-number]').forEach(mark)
    for (const list of root.querySelectorAll<HTMLElement>('[data-content]')) {
      list.role = 'list'
      const code = list.parentElement!
      list.ariaLabel = code.hasAttribute('data-deletions') ? 'Old version' : code.hasAttribute('data-additions') ? 'New version' : 'Changes'
      for (const other of list.querySelectorAll<HTMLElement>(':scope > :not([data-line])')) {
        if (other.hasAttribute('data-line-annotation')) other.role = 'listitem'
        else if (!other.hasAttribute('data-separator')) other.ariaHidden = 'true'
      }
    }
    const drawn = drawnLines()
    const stop = (current.current && elementOf(current.current)) ?? drawn[0]
    for (const element of drawn) {
      const found = mark(element)
      if (!found) continue
      // The library lets wrapped text start at the left edge. It belongs at the indentation of the line.
      const indent = `${/^[ \t]*/.exec(found.row.text)![0].replaceAll('\t', '    ').length}ch`
      if (element.style.getPropertyValue('--indent') !== indent) element.style.setProperty('--indent', indent)
      const label = nameOf(found.row, found.spot.side)
      if (element.ariaLabel !== label) element.ariaLabel = label
      if (element.role !== 'listitem') element.role = 'listitem'
      element.ariaKeyShortcuts = 'c'
      const tab = element === stop ? 0 : -1
      if (element.tabIndex !== tab || !element.hasAttribute('tabindex')) element.tabIndex = tab
    }
  }

  // Going to a line that is not drawn yet takes a few frames. `wanted` is what must get the focus then.
  const wanted = useRef<{ spot: Spot; align: 'center' | 'nearest'; quiet?: boolean; announce?: boolean }>(undefined)
  const focusWanted = () => {
    const spot = wanted.current?.spot
    const element = spot && elementOf(spot)
    if (!element) return false
    const { align, quiet, announce } = wanted.current!
    wanted.current = undefined
    view.current?.cancelScroll()
    // The library can still be drawing, so the line comes fully on screen by our own hand.
    const box = element.getBoundingClientRect()
    const { top, bottom, height } = frame()
    const outside = box.top < top ? box.top - top - 8 : box.bottom > bottom ? box.bottom - bottom + 8 : 0
    const by = outside && align === 'center' ? box.top - top - height / 3 : outside
    if (by) scroller().scrollTop += by
    const place = makePlace(element, 0)
    if (place) keeper.current?.hold(place)
    current.current = spot
    dress()
    // While the line was being drawn, the user can have opened a field, such as Cmd+F. That one keeps the focus.
    const field = document.activeElement?.matches('input, textarea') && !outer.current!.contains(document.activeElement)
    if (!quiet && !field) element.focus({ preventScroll: true })
    if (announce) lineShown()
    return true
  }
  /** `announce`: the line of a target, which the Cmd+F bar can wait for. */
  const goTo = (spot: Spot, align: 'center' | 'nearest' = 'nearest', quiet = false, announce = false) => {
    wanted.current = { spot, align, quiet, announce }
    if (!focusWanted()) bring(spot, align)
  }

  const target = useRef<{ selector: string; spot?: Spot; at?: Target; tries: number }>(undefined)
  const showTarget = () => {
    const t = target.current
    if (!t) return
    const found = outer.current?.querySelector<HTMLElement>(t.selector)
    if (!found?.getClientRects().length) {
      if (t.spot && t.tries++ < 60) bring(t.spot, 'center')
      return
    }
    target.current = undefined
    view.current?.cancelScroll()
    keeper.current?.userMoves()
    found.querySelector<HTMLElement>('.one-line[aria-expanded="false"]')?.click()
    found.focus({ preventScroll: true })
    // A field that moved is a new field, and that one starts before the words.
    if (found instanceof HTMLTextAreaElement) found.setSelectionRange(found.value.length, found.value.length)
    // The buttons below a field must be on screen too.
    const field = found.matches('textarea') && found.closest<HTMLElement>('.composer')
    const whole = field || spotIn(found, t.at)
    whole.scrollIntoView({ block: field ? 'nearest' : 'center' })
    // The library can still think that the page is shorter. Then it did not come on screen yet.
    const box = whole.getBoundingClientRect()
    const cut = field && box.bottom > frame().bottom && box.height < frame().height
    if ((cut || !seen(whole)) && t.tries++ < 60) {
      target.current = t
      return void requestAnimationFrame(() => outer.current && showTarget())
    }
    // Heights above it can still change. Its line keeps it where it is now.
    const line = t.spot && elementOf(t.spot)
    const place = line && makePlace(line, 0)
    if (place) keeper.current?.hold(place)
    if (found.matches('.thread')) keeper.current?.keep(found)
  }

  const changes = useMemo(() => rows.flatMap((r, i) => (r.kind !== 'same' && (i === 0 || rows[i - 1].kind === 'same') ? [i] : [])), [rows])
  const nextChange = () => {
    const first = firstSeen()
    const from = rowOf(here()) ?? (rowOf(first && spotAt(first)) ?? 0) - 1
    const next = changes.find((i) => i > from) ?? changes[0]
    if (next === undefined) return
    // Side by side, a change starts with the line that is gone. The user reads and comments on the new one beside it.
    const row = (split && pairs[rows[next].pair].new) || next
    goTo(spotOf(row, rows[row].side), 'center')
  }
  useImperativeHandle(props.ref, () => ({
    nextChange,
    userMoves: () => keeper.current?.userMoves(),
    keep: (spot) => {
      const element = elementOf(spot)
      if (!element) return
      const place = makePlace(element, 0)
      if (place) keeper.current?.hold(place)
      current.current = spot
      dress()
      element.focus({ preventScroll: true })
    },
    go: (spot) => (keeper.current?.userMoves(), goTo(spot, 'center', false, true)),
    show: (selector, spot, at) => {
      target.current = { selector, spot, at, tries: 0 }
      showTarget()
    },
    reveal: (spot) => (keeper.current?.userMoves(), goTo(spot, 'center', true)),
    drawn: () => drawnLines().flatMap((element) => {
      const row = rowOf(spotAt(element))
      // An unchanged line is known by its new number, also in the old column.
      return row === undefined ? [] : [{ spot: { side: rows[row].side, line: rows[row][rows[row].side]! }, element }]
    }),
  }))

  /** The line next to this one. With `stay`, it never changes to the other column. */
  const beside = (spot: Spot, by: 1 | -1, stay: boolean): Spot | undefined => {
    const row = rowOf(spot)
    if (row === undefined) return
    const { rows, layout } = now.current
    if (layout === 'unified') return rows[row + by] && spotOf(row + by, 'new')
    const { pairs } = at.current
    for (let p = rows[row].pair + by; pairs[p]; p += by) {
      const own = pairs[p][spot.side]
      if (own !== undefined) return spotOf(own, spot.side)
      if (!stay) return spotOf((pairs[p].old ?? pairs[p].new)!, spot.side === 'old' ? 'new' : 'old')
    }
  }

  const comment = (lines: Lines | undefined) => {
    chosen.current = undefined
    dress()
    if (!lines) return
    keeper.current?.userMoves()
    now.current.onComment(lines)
  }
  const extendTo = (spot: Spot) => {
    const row = rowOf(spot)
    if (row === undefined) return
    keeper.current?.userMoves()
    if (now.current.onExtend(row)) return
    chosen.current = { from: chosen.current?.from ?? here() ?? spot, to: spot }
    dress()
  }

  /** A comment on the chosen lines, the line with the focus, or the first line on the screen. False when there is none. */
  const commentHere = () => {
    const spot = here()
    const first = firstSeen()
    const from = spot ?? (first && spotAt(first))
    if (!from) return false
    const row = rowOf(from)!
    comment((spot && chosenLines()) ?? pickLines(rows, row, row, from.side))
    return true
  }
  useOffer({ actions: { 'next-change': () => nextChange(), comment: () => void commentHere() } })

  // The keys of the page. They work everywhere, except while the user types.
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    const on = event.composedPath()[0] as HTMLElement
    if (outer.current!.closest('[inert]')) return
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || !(on instanceof HTMLElement) || on.closest('input, textarea, select, [popover]')) return
    if (event.key === 'Escape') {
      if (chosen.current) {
        chosen.current = undefined
        dragging.current = false
        return dress()
      }
      const key = on.closest<HTMLElement>('[data-at]')?.dataset.at
      if (key) goTo({ side: key.split(':')[0] as Side, line: Number(key.split(':')[1]) })
      return
    }
    const arrow = event.key.startsWith('Arrow')
    // In a list or a thread, the arrows do what they always do.
    if (arrow && on !== document.body && !(outer.current!.contains(on) || shadow()?.contains(on))) return
    if (arrow && on.closest('.code-notes, .code-top, .code-bottom')) return
    const first = firstSeen()
    const spot = here()
    if (event.key === 'c') {
      if (!commentHere()) return
    } else if (event.key === 'n') nextChange()
    else if (split && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const side = event.key === 'ArrowLeft' ? 'old' : 'new'
      const other = spot && pairs[rows[rowOf(spot)!].pair][side]
      if (other !== undefined) goTo(spotOf(other, side))
    } else {
      const by = { j: 1, J: 1, ArrowDown: 1, k: -1, K: -1, ArrowUp: -1 }[event.key] as 1 | -1 | undefined
      if (!by) return
      const next = spot ? beside(spot, by, event.shiftKey) : first && spotAt(first)
      event.preventDefault()
      if (!next) return
      if (event.shiftKey && spot) chosen.current = { from: chosen.current?.from ?? spot, to: next }
      else chosen.current = undefined
      return goTo(next)
    }
    event.preventDefault()
  }
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])

  // The library draws all lines again after a change, and removes lines that scroll away. Both lose the focus.
  // So give it back to the same line. If that line is gone, the scroller takes it, and the keys go on from there.
  const hadFocus = useRef<Spot | false>(false)
  const returnFocus = () => {
    if (!hadFocus.current || document.activeElement !== document.body) return
    ;(elementOf(hadFocus.current) ?? scroller()).focus({ preventScroll: true })
  }
  useEffect(() => {
    const press = (event: PointerEvent) => !outer.current?.contains(event.target as Node) && (hadFocus.current = false)
    addEventListener('pointerdown', press)
    return () => removeEventListener('pointerdown', press)
  }, [])

  const ready = useRef(false)
  const afterDraw = useRef<() => void>(undefined)
  afterDraw.current = () => {
    dress()
    paint()
    returnFocus()
    if (target.current) showTarget()
    else if (wanted.current) focusWanted()
    else keeper.current?.correct()
    if (!ready.current && drawnLines().length) {
      ready.current = true
      performance.mark('cairn-page')
    }
  }
  const drawn = useCallback(() => queueMicrotask(() => outer.current && afterDraw.current?.()), [])
  useLayoutEffect(dress, [marked, pointed, rows, layout])

  useLayoutEffect(() => {
    const k = new PlaceKeeper(
      {
        scroller: scroller(),
        locate: (p) => {
          const element = elementOf({ side: p.side, line: p.startLine })
          if (!element) return
          view.current?.cancelScroll()
          return boxAt(element, p.textOffset) ?? element.getBoundingClientRect()
        },
        bring: (p) => bring({ side: p.side, line: p.startLine }, 'start'),
        // No hit test here: the library turns off pointer events while it scrolls.
        capture: (y) => {
          const lines = drawnLines().filter((e) => !e.closest('[data-deletions]') || !shadow()?.querySelector('[data-additions]'))
          const element = lines.find((e) => e.getBoundingClientRect().top >= y) ?? lines[lines.length - 1]
          return element && makePlace(element, 0)
        },
      },
      (place) => now.current.onPlace(place),
    )
    keeper.current = k
    if (props.place) {
      const { top, bottom } = frame()
      current.current = { side: props.place.side, line: props.place.startLine }
      k.hold({ ...props.place, top: props.place.top > top && props.place.top < bottom - 40 ? props.place.top : top + 80 })
    }
    // What stands above the code comes a few frames later, and until then the page is too short.
    let frames = 0
    let waiting = 0
    const scrollBack = () => {
      scroller().scrollTop = props.scroll!
      if (Math.abs(scroller().scrollTop - props.scroll!) > 1 && frames++ < 60) waiting = requestAnimationFrame(scrollBack)
    }
    if (!props.place && props.scroll) scrollBack()
    const observer = new ResizeObserver(() => k.correct())
    observer.observe(scroller())
    return () => {
      cancelAnimationFrame(waiting)
      observer.disconnect()
      k.destroy()
    }
  }, [])
  // Another layout, or other lines: the same line, at the same height.
  useLayoutEffect(() => {
    keeper.current?.correct()
    const frame = requestAnimationFrame(() => keeper.current?.correct())
    return () => cancelAnimationFrame(frame)
  }, [layout, items])

  const inDiff = (event: { nativeEvent: Event }) => event.nativeEvent.composedPath()[0] as HTMLElement
  /** The line under the pointer. While the user drags side by side, always in the column where that started. */
  const under = (x: number, y: number, side?: Side): Spot | undefined => {
    const element = (shadow()?.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-line], [data-column-number]')
    const spot = element ? spotAt(element) : undefined
    if (!spot || !side || spot.side === side) return spot
    const own = at.current.pairs[now.current.rows[rowOf(spot) ?? -1]?.pair]?.[side]
    return own === undefined ? undefined : spotOf(own, side)
  }
  const press = (event: ReactPointerEvent) => {
    const number = inDiff(event).closest?.<HTMLElement>('[data-column-number]')
    const spot = number && spotAt(number)
    if (!spot || event.button !== 0 || event.shiftKey) return
    chosen.current = { from: spot, to: spot }
    dragging.current = true
    keeper.current?.userMoves()
    dress()
    let [x, y, timer] = [event.clientX, event.clientY, 0]
    const look = () => {
      const to = under(x, y, now.current.layout === 'split' ? spot.side : undefined)
      if (to && chosen.current) chosen.current = { from: spot, to }
      dress()
    }
    // At the edge the page goes on, so that lines below the screen can be chosen too.
    const edge = () => {
      const { top, bottom } = frame()
      const by = y < top + 24 ? -12 : y > bottom - 24 ? 12 : 0
      if (by && moved) {
        keeper.current?.userMoves()
        scroller().scrollTop += by
        look()
      }
      timer = requestAnimationFrame(edge)
    }
    let moved = false
    const stop = new AbortController()
    const end = () => {
      stop.abort()
      cancelAnimationFrame(timer)
    }
    timer = requestAnimationFrame(edge)
    addEventListener('pointermove', (e) => ((moved ||= Math.abs(e.clientY - event.clientY) > 4), ([x, y] = [e.clientX, e.clientY]), look()), { signal: stop.signal })
    addEventListener('pointercancel', () => (end(), comment(undefined)), { signal: stop.signal })
    addEventListener('pointerup', () => {
      end()
      const lines = dragging.current ? chosenLines() : undefined
      dragging.current = false
      current.current = chosen.current?.to ?? spot
      comment(lines)
    }, { signal: stop.signal })
  }

  const click = (event: MouseEvent) => {
    const on = inDiff(event)
    if (on.closest?.('.code-notes, .code-top, .code-bottom, button, a')) return
    const element = on.closest?.<HTMLElement>('[data-line], [data-column-number]')
    const spot = element && spotAt(element)
    if (!spot) return
    if (event.shiftKey) {
      extendTo(spot)
      current.current = spot
      return
    }
    if (element.dataset.columnNumber !== undefined) return
    chosen.current = undefined
    current.current = spot
    const place = placeAt(event.clientX, event.clientY)
    if (place) keeper.current!.hold(place)
    dress()
    elementOf(spot)?.focus({ preventScroll: true })
  }

  return (
    <div
      ref={outer}
      className="diff"
      role="region"
      aria-label={`Changes in ${path}`}
      data-testid="diff"
      style={{ '--digits': props.digits } as CSSProperties}
      onPointerDown={press}
      // With Shift or on a number, the browser would select text.
      onMouseDown={(event) => {
        const on = inDiff(event)
        if (on.closest?.('[data-column-number]') || (event.shiftKey && on.closest?.('[data-line]'))) event.preventDefault()
      }}
      onClick={click}
      onBlur={(event) => {
        if (event.relatedTarget && !outer.current!.contains(event.relatedTarget)) hadFocus.current = false
      }}
      onFocus={(event) => {
        const on = inDiff(event)
        // Another handler already gave the focus to a line.
        if (!on.matches(':focus')) return
        const spot = on.dataset?.line ? spotAt(on) : undefined
        hadFocus.current = spot ?? false
        if (!spot || wanted.current) return
        current.current = spot
      }}
    >
      <CodeView
        ref={view}
        className="reader"
        items={items}
        options={{
          theme: codeTheme(),
          themeType: currentTheme() === 'light' ? 'light' : 'dark',
          diffStyle: layout,
          overflow: 'wrap',
          diffIndicators: 'classic',
          lineHoverHighlight: 'disabled',
          hunkSeparators: 'simple',
          // These sizes belong to the styles: no line between two pieces, and the page itself makes the room above and below the code.
          itemMetrics: { hunkSeparatorHeight: 0, spacing: 0 },
          // There is one file, so nothing stands around the gap. But the library draws this much more outside the screen, and with less than 20
          // the lines jump: it holds the drawn part with a sticky position that is up to 19 pixels off, by chance.
          layout: { paddingTop: 0, paddingBottom: 0, gap: 20 },
          disableFileHeader: true,
          pointerEventsOnScroll: true,
          unsafeCSS: styles,
          onPostRender: drawn,
          // cairn has its own search.
          searchOptions: { disableShortcuts: true },
        }}
        renderCodeViewHeader={() => <div className="code-top">{top}</div>}
        renderCodeViewFooter={() => <div className="code-bottom">{bottom}</div>}
        renderAnnotation={(...[a]) => {
          const key = spotKey('side' in a && a.side === 'deletions' ? 'old' : 'new', a.lineNumber)
          return <div className="code-notes" data-at={key}>{notes.get(key)}</div>
        }}
      />
    </div>
  )
}
