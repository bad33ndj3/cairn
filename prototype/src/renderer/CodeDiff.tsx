// The only file that knows @pierre/diffs.
// The library draws the rows. This file adds what it does not have: a keyboard,
// names for a screen reader, and a place that survives a restart.
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { CodeView, WorkerPoolContextProvider, type CodeViewHandle } from '@pierre/diffs/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { Layout, ReadingPlace } from '../shared/place'
import { PlaceKeeper } from './keeper'
import { boxAt, offsetIn, quoteAt } from './text'

export type Thread = { id: string; startLine: number; endLine: number; text: string }
type Side = 'old' | 'new'
type Row = { kind: 'added' | 'removed' | 'same'; side: Side; line: number; old?: number; text: string; split: number }

const librarySide = { old: 'deletions', new: 'additions' } as const
const key = (side: Side, line: number) => `${side}:${line}`

/** All rows in reading order, also the ones that are not drawn now. */
function rowsOf(diff: FileDiffMetadata) {
  const rows: Row[] = []
  let split = 0
  for (const hunk of diff.hunks) {
    const oldLine = (index: number) => hunk.deletionStart + index - hunk.deletionLineIndex
    const newLine = (index: number) => hunk.additionStart + index - hunk.additionLineIndex
    for (const part of hunk.hunkContent) {
      if (part.type === 'context') {
        for (let i = 0; i < part.lines; i++) {
          const index = part.additionLineIndex + i
          rows.push({ kind: 'same', side: 'new', line: newLine(index), old: oldLine(part.deletionLineIndex + i), text: diff.additionLines[index], split: split++ })
        }
        continue
      }
      for (let i = 0; i < part.deletions; i++) {
        const index = part.deletionLineIndex + i
        rows.push({ kind: 'removed', side: 'old', line: oldLine(index), text: diff.deletionLines[index], split: split + i })
      }
      for (let i = 0; i < part.additions; i++) {
        const index = part.additionLineIndex + i
        rows.push({ kind: 'added', side: 'new', line: newLine(index), text: diff.additionLines[index], split: split + i })
      }
      split += Math.max(part.deletions, part.additions)
    }
  }
  return rows
}

const nameOf = (row: Row) => {
  const text = row.text.trim() || 'empty line'
  if (row.kind === 'added') return `Added, line ${row.line}: ${text}`
  if (row.kind === 'removed') return `Removed, old line ${row.line}: ${text}`
  return `Line ${row.line}: ${text}`
}

type Props = {
  path: string
  patch: string
  layout: Layout
  threads: Thread[]
  place?: ReadingPlace
  onPlace(place: ReadingPlace): void
  onReady?(): void
}

export function CodeDiff(props: Props) {
  // Colors are made in a worker, so a large file does not block scrolling.
  return (
    <WorkerPoolContextProvider
      poolOptions={{ workerFactory: () => new Worker(new URL('@pierre/diffs/worker/worker.js', import.meta.url), { type: 'module' }), poolSize: 1 }}
      highlighterOptions={{ theme: 'pierre-dark', langs: ['typescript'] }}
    >
      <Diff {...props} />
    </WorkerPoolContextProvider>
  )
}

function Diff(props: Props) {
  const { path, layout, onPlace } = props
  const view = useRef<CodeViewHandle<Thread, undefined>>(null)
  const outer = useRef<HTMLDivElement>(null)
  const keeper = useRef<PlaceKeeper>(null)
  const [current, setCurrent] = useState('')

  const { items, rows, index } = useMemo(() => {
    // Without disableLineMatching the library changes the order of changed lines, so it differs from GitLab.
    const fileDiff = parsePatchFiles(props.patch, { cacheKeyPrefix: path, disableLineMatching: true })[0].files[0]
    const rows = rowsOf(fileDiff)
    return {
      rows,
      index: new Map(rows.map((row, i) => [key(row.side, row.line), i])),
      items: [
        {
          id: path,
          type: 'diff' as const,
          fileDiff,
          annotations: props.threads.map((t) => ({ side: 'additions' as const, lineNumber: t.endLine, metadata: t })),
        },
      ],
    }
  }, [props.patch, props.threads])

  const shadow = () => outer.current?.querySelector('diffs-container')?.shadowRoot
  const scroller = () => outer.current!.querySelector<HTMLElement>('.reader')!

  /** An unchanged line stands in both columns. It is always known by its new number. */
  const rowOf = (element: HTMLElement) => {
    const { lineType, line, altLine } = element.dataset
    if (lineType === 'change-deletion') return index.get(key('old', Number(line)))
    const left = element.closest('[data-deletions]')
    return index.get(key('new', Number(left ? altLine : line)))
  }
  const elementOf = (side: Side, line: number) => {
    const root = shadow()
    if (side === 'old') return root?.querySelector<HTMLElement>(`[data-line="${line}"][data-line-type="change-deletion"]`)
    return root?.querySelector<HTMLElement>(`code:not([data-deletions]) [data-line="${line}"]:not([data-line-type="change-deletion"])`)
  }
  const drawnRows = () => [...(shadow()?.querySelectorAll<HTMLElement>('[data-content] > [data-line]') ?? [])]

  const makePlace = (element: HTMLElement, textOffset: number): ReadingPlace | undefined => {
    const row = rows[rowOf(element) ?? -1]
    const box = boxAt(element, textOffset) ?? element.getBoundingClientRect()
    if (!row) return
    return { path, side: row.side, startLine: row.line, endLine: row.line, commit: 'sample', textOffset, quote: quoteAt(element, textOffset), top: box.top }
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

  const bring = (side: Side, line: number, align: 'start' | 'nearest') =>
    view.current?.scrollTo({ type: 'line', id: path, lineNumber: line, side: librarySide[side], align, behavior: 'instant' })

  /** Gives the drawn rows a role and a name. The library reuses rows, so this runs after each draw. */
  const name = () => {
    const root = shadow()
    if (!root) return
    for (const gutter of root.querySelectorAll('[data-gutter]')) gutter.setAttribute('aria-hidden', 'true')
    for (const list of root.querySelectorAll<HTMLElement>('[data-content]')) {
      list.role = 'list'
      const code = list.parentElement!
      list.ariaLabel = code.hasAttribute('data-deletions') ? 'Old version' : code.hasAttribute('data-additions') ? 'New version' : 'Changes'
      for (const other of list.querySelectorAll<HTMLElement>(':scope > :not([data-line])')) {
        if (other.hasAttribute('data-line-annotation')) other.role = 'listitem'
        else if (!other.hasAttribute('data-separator')) other.ariaHidden = 'true'
      }
    }
    const drawn = drawnRows()
    const held = keeper.current?.place
    const stop = (held && elementOf(held.side, held.startLine)) ?? drawn[0]
    for (const element of drawn) {
      const row = rows[rowOf(element) ?? -1]
      if (!row) continue
      // The library lets wrapped text start at the left edge. The spec wants it at the indentation of the line.
      const indent = `${/^[ \t]*/.exec(row.text)![0].replaceAll('\t', '  ').length}ch`
      if (element.style.getPropertyValue('--indent') !== indent) element.style.setProperty('--indent', indent)
      const label = nameOf(row)
      if (element.ariaLabel !== label) element.ariaLabel = label
      if (element.role !== 'listitem') element.role = 'listitem'
      const tab = element === stop ? 0 : -1
      if (element.tabIndex !== tab || !element.hasAttribute('tabindex')) element.tabIndex = tab
    }
  }

  const wanted = useRef<Row>(undefined)
  const focusWanted = () => {
    const row = wanted.current
    const element = row && elementOf(row.side, row.line)
    if (!element) return false
    wanted.current = undefined
    view.current?.cancelScroll()
    // The library can still be drawing, so the row comes fully on screen by our own hand.
    const box = element.getBoundingClientRect()
    const frame = scroller().getBoundingClientRect()
    const by = box.top < frame.top ? box.top - frame.top - 8 : box.bottom > frame.bottom ? box.bottom - frame.bottom + 8 : 0
    if (by) scroller().scrollTop += by
    const place = makePlace(element, 0)
    if (place) keeper.current?.hold(place)
    name()
    element.focus({ preventScroll: true })
    setCurrent(key(row.side, row.line))
    return true
  }

  const step = (event: KeyboardEvent) => {
    const path_ = event.nativeEvent.composedPath()
    // Leave keys alone in a thread or on a button.
    if (path_.some((e) => e instanceof HTMLElement && (e.matches('.thread, button, [role=button]')))) return
    const place = keeper.current?.place
    const from = place && index.get(key(place.side, place.startLine))
    if (from === undefined) return
    const here = rows[from]
    let next: Row | undefined
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const by = event.key === 'ArrowDown' ? 1 : -1
      if (layout === 'unified') next = rows[from + by]
      else {
        // Side by side: stay in this column, unless the next row is empty here.
        let i = from + by
        while (rows[i]?.split === here.split) i += by
        const split = rows[i]?.split
        const pair = rows.slice(Math.max(0, i - 400), i + 400).filter((r) => r.split === split)
        next = pair.find((r) => r.side === here.side) ?? pair[0]
      }
    } else if (layout === 'split' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const side = event.key === 'ArrowLeft' ? 'old' : 'new'
      next = rows.slice(Math.max(0, from - 400), from + 400).find((r) => r.split === here.split && r.side === side)
    } else return
    event.preventDefault()
    if (!next) return
    wanted.current = next
    if (!focusWanted()) bring(next.side, next.line, 'nearest')
  }

  // The library replaces rows while it colors them, and removes rows that scroll away. Both lose the focus.
  // So give it back to the same line. If that line is gone, the scroller takes it, and the arrow keys go on from there.
  const hadFocus = useRef<Row | true | false>(false)
  const returnFocus = () => {
    const had = hadFocus.current
    if (!had || document.activeElement !== document.body) return
    const element = had === true ? undefined : elementOf(had.side, had.line)
    ;(element ?? scroller()).focus({ preventScroll: true })
  }
  useEffect(() => {
    const press = (event: PointerEvent) => !outer.current?.contains(event.target as Node) && (hadFocus.current = false)
    addEventListener('pointerdown', press)
    return () => removeEventListener('pointerdown', press)
  }, [])

  const ready = useRef(false)
  const drawn = useCallback(() => {
    queueMicrotask(() => {
      name()
      returnFocus()
      if (wanted.current) focusWanted()
      else keeper.current?.correct()
    })
    if (!ready.current && drawnRows().length) {
      ready.current = true
      props.onReady?.()
    }
  }, [])

  useLayoutEffect(() => {
    const k = new PlaceKeeper(
      {
        scroller: scroller(),
        drawsLate: true,
        locate: (p) => {
          const element = elementOf(p.side, p.startLine)
          if (!element) return
          view.current?.cancelScroll()
          return boxAt(element, p.textOffset) ?? element.getBoundingClientRect()
        },
        bring: (p) => bring(p.side, p.startLine, 'start'),
        // No hit test here: the library turns off pointer events while it scrolls.
        capture: (y) => {
          const drawn = drawnRows().filter((e) => !e.closest('[data-deletions]') || layout === 'unified')
          const element = drawn.find((e) => e.getBoundingClientRect().top >= y) ?? drawn[drawn.length - 1]
          return element && makePlace(element, 0)
        },
      },
      onPlace,
    )
    keeper.current = k
    if (props.place) k.hold(props.place)
    else bring('new', rows[0].line, 'nearest')
    const observer = new ResizeObserver(() => k.correct())
    observer.observe(scroller())
    return () => {
      observer.disconnect()
      k.destroy()
    }
  }, [])

  // Another layout: the same line, at the same height.
  useEffect(() => {
    keeper.current?.correct()
    requestAnimationFrame(() => keeper.current?.correct())
  }, [layout])

  const click = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest('.thread')) return
    const place = placeAt(event.clientX, event.clientY)
    if (!place) return
    keeper.current!.hold(place)
    name()
    elementOf(place.side, place.startLine)?.focus({ preventScroll: true })
    setCurrent(key(place.side, place.startLine))
  }

  return (
    <div
      ref={outer}
      className="diff"
      role="region"
      aria-label={`Changes in ${path}`}
      data-testid="diff"
      data-current={current}
      onKeyDown={step}
      onClick={click}
      onBlur={(event) => {
        if (event.relatedTarget && !outer.current!.contains(event.relatedTarget)) hadFocus.current = false
      }}
      onFocus={(event) => {
        const element = event.nativeEvent.composedPath()[0] as HTMLElement
        const row = element.dataset?.line ? rows[rowOf(element) ?? -1] : undefined
        hadFocus.current = row ?? true
        if (!row || wanted.current) return
        const held = keeper.current?.place
        if ((held && held.side === row.side && held.startLine === row.line)) return
        const place = makePlace(element, 0)
        if (place) keeper.current?.hold(place)
      }}
    >
      <CodeView<Thread>
        ref={view}
        className="reader"
        items={items}
        options={{
          theme: 'pierre-dark',
          themeType: 'dark',
          diffStyle: layout,
          overflow: 'wrap',
          diffIndicators: 'classic',
          disableFileHeader: true,
          unsafeCSS: `
            [data-line]:focus-visible { outline: 2px solid #5aaefc; outline-offset: -2px; }
            [data-line] { text-indent: calc(-1 * var(--indent, 0ch)); padding-inline-start: calc(2ch + var(--indent, 0ch)); }`,
          onPostRender: drawn,
        }}
        renderAnnotation={(...[a]) => (
          <section className="thread" data-testid="thread" aria-label={`Thread on ${lines(a.metadata!)}`}>
            <strong>{lines(a.metadata!)}</strong>
            <p>{a.metadata!.text}</p>
            <button>Open thread</button>
          </section>
        )}
      />
    </div>
  )
}

const lines = (t: Thread) => (t.startLine === t.endLine ? `Line ${t.endLine}` : `Lines ${t.startLine} to ${t.endLine}`)
