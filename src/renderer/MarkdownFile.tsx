import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { Document } from '../shared/blocks'
import { compareBlocks, compareWords, type Row } from '../shared/compare'
import { slugOf, type Target } from '../shared/link'
import { pathOf } from '../shared/order'
import { reasonsFor, type Lines, type Reason } from '../shared/reading-order'
import { placeAt, placeThreads, rowsAt, threadsByFile, type Placed } from '../shared/threads'
import type { ChangedFile, Draft, FileText, Problem, ReadingPlace, Side, Thread } from '../shared/types'
import { PlaceKeeper } from './keeper'
import { BlockText, Check, type TextContext } from './render'
import { ReasonCard, TopReasons } from './ReadingOrder'
import { lineName, useReview } from './review-context'
import { boxAt, offsetIn, quoteAt } from './text'
import { Composer, ThreadCard } from './Threads'

const parse = (text: string, prefix: string) =>
  new Promise<Document>((done, fail) => {
    const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })
    const end = (work: () => void) => (worker.terminate(), work())
    worker.onmessage = (event) => end(() => done(event.data))
    worker.onerror = (event) => end(() => fail(new Error(event.message)))
    worker.postMessage({ text, prefix })
  })

type Page = { source: FileText; rows: Row[]; definitions: Record<Side, Map<string, string>>; plain: boolean }
const none = new Map<string, string>()

async function readPage(file: ChangedFile, source: FileText): Promise<Page> {
  const [before, after] = await Promise.all([source.old === undefined ? undefined : parse(source.old, 'o'), source.new === undefined ? undefined : parse(source.new, 'n')])
  const definitions = { old: before?.definitions ?? none, new: after?.definitions ?? none }
  if (before && after) return { source, definitions, plain: false, rows: compareBlocks(before.blocks, after.blocks) }
  // One text and nothing to compare it with.
  return { source, definitions, plain: true, rows: (after ?? before)!.blocks.map((block) => ({ block, change: 'same', ...(!after && { old: block }) })) }
}

type Notes = { reasons: (Lines & { reason: Reason })[]; threads: Placed[]; drafts: Draft[] }
const names = { same: 'Block', new: 'New block', changed: 'Changed block', removed: 'Removed block' }
const reasons = {
  file: 'On the whole file',
  'other-version': 'Written on another version. The text at these lines is different now',
  'lines-changed': 'The text at these lines is different now',
}

export function MarkdownFile({ file, place, thread, heading, bar, onPlace }: {
  file: ChangedFile
  place?: ReadingPlace
  /** Go to this thread after opening. */
  thread?: string
  heading?: string
  bar: ReactNode
  onPlace(place: ReadingPlace): void
}) {
  const { snapshot, drafts, order } = useReview()
  const path = pathOf(file)
  const [page, setPage] = useState<Page>()
  const [problem, setProblem] = useState<Problem>()
  const load = useCallback(async () => {
    setProblem(undefined)
    const answer = await window.cairn.file(snapshot.ref, snapshot.refs.head, path)
    if (!answer.ok) return setProblem(answer.problem)
    setPage(await readPage(file, answer.value))
  }, [path, snapshot.refs.head])
  useEffect(() => void load(), [load])

  // A comment on a version we did not see before. Ask what changed since.
  const asked = useRef(new Set<string>())
  const unknown = page && [...snapshot.threads.filter((t) => t.place && (t.place.newPath === file.newPath || t.place.oldPath === file.oldPath)).map((t) => t.place!.head), ...drafts.filter((d) => d.path === path).map((d) => d.head!)]
    .find((head) => head !== snapshot.refs.head && !(head in page.source.since) && !asked.current.has(head))
  useEffect(() => {
    if (!unknown) return
    asked.current.add(unknown)
    void window.cairn.file(snapshot.ref, snapshot.refs.head, path).then((a) => a.ok && setPage((p) => p && { ...p, source: { ...p.source, since: a.value.since } }))
  }, [unknown])

  if (problem)
    return (
      <div className="page">
        <div className="sheet-head">{bar}</div>
        <TopReasons reasons={reasonsFor(order, path).top} />
        <div className="doc empty" role="alert">
          <p>{problem.kind === 'offline' ? 'This file needs a connection, because it was never fetched before.' : problem.message}</p>
          <button className="btn" onClick={load}>Try again</button>
        </div>
      </div>
    )
  if (!page)
    return (
      <div className="page">
        <div className="sheet-head">{bar}</div>
        <div className="doc empty"><p className="muted" role="status">The file is loading.</p></div>
      </div>
    )
  return <Sheet {...{ file, path, page, place, thread, heading, bar, onPlace }} />
}

function Sheet({ file, path, page, place, thread: target, heading, bar, onPlace }: {
  file: ChangedFile; path: string; page: Page; place?: ReadingPlace; thread?: string; heading?: string; bar: ReactNode; onPlace(place: ReadingPlace): void
}) {
  const { snapshot, drafts, begin, text, order } = useReview()
  const { rows, source } = page
  const head = snapshot.refs.head
  const scroller = useRef<HTMLDivElement>(null)
  const doc = useRef<HTMLDivElement>(null)
  const adder = useRef<HTMLButtonElement>(null)
  const keeper = useRef<PlaceKeeper>(null)
  const [allOld, setAllOld] = useState(false)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  /** The blocks the user chose, as numbers in `rows`. */
  const [chosen, setChosen] = useState<{ from: number; to: number }>()
  const deleted = file.kind === 'deleted'
  const sideOf = (row: Row): Side => (deleted || row.change === 'removed' ? 'old' : 'new')

  // Every thread and every unsent text gets a place. What has none, stands above the page.
  const { notes, marked, above, lost, why } = useMemo(() => {
    const notes = new Map<string, Notes>()
    const marked = new Set<string>()
    const at = (id: string) => notes.get(id) ?? (notes.set(id, { reasons: [], threads: [], drafts: [] }), notes.get(id)!)
    const placed = placeThreads(threadsByFile(snapshot.threads, snapshot.files).byFile.get(path) ?? [], rows, head, source)
    const above = placed.filter((p) => !p.rows.length)
    for (const p of placed) {
      if (!p.rows.length) continue
      at(p.rows[p.rows.length - 1]).threads.push(p)
      if (!p.thread.resolved) p.rows.forEach((id) => marked.add(id))
    }
    const lost: Draft[] = []
    for (const d of drafts) {
      if (d.kind !== 'thread' || d.path !== path) continue
      const p = placeAt(rows, head, source, { side: d.side!, start: d.start!, end: d.end!, head: d.head! })
      if (typeof p === 'string') lost.push(d)
      else {
        at(p.rows[p.rows.length - 1]).drafts.push(d)
        p.rows.forEach((id) => marked.add(id))
      }
    }
    const { top, beside } = reasonsFor(order, path, source.new?.replace(/\n$/, '').split('\n').length)
    const why = { top: [...top], beside: [] as (Lines & { reason: Reason; row: string })[], rows: new Set<string>() }
    for (const b of beside) {
      const found = rowsAt(rows, 'new', b.start, b.end)
      if (found.length) {
        // The first block, because the user reads the reason before the lines.
        at(found[0]).reasons.push(b)
        why.beside.push({ ...b, row: found[0] })
        found.forEach((id) => why.rows.add(id))
      } else if (!why.top.includes(b.reason)) why.top.push(b.reason)
    }
    return { notes, marked, above, lost, why }
  }, [snapshot.threads, drafts, rows, source, head, order])

  const contexts = useMemo(() => {
    const make = (side: Side): TextContext => ({
      ...text,
      path: side === 'old' ? file.oldPath : file.newPath,
      definitions: page.definitions[side],
      image: async (url) => {
        const answer = await (/^https?:/i.test(url) ? window.cairn.outsideImage(url) : window.cairn.image(snapshot.ref, head, path, side, url))
        if (!answer.ok) throw new Error(answer.problem.message)
        return answer.value
      },
      go: (t: Target) => (t.kind === 'heading' ? goToHeading(t.heading) : text.go(t)),
    })
    return { old: make('old'), new: make('new') }
  }, [page.definitions, text])

  const all = () => [...doc.current!.querySelectorAll<HTMLElement>('[data-index]')]
  const element = (index: number) => doc.current!.querySelector<HTMLElement>(`[data-index="${index}"]`)
  const active = () => doc.current!.querySelector<HTMLElement>('[data-index][tabindex="0"]')
  /** One block takes part in the Tab order. The others are reached with the keys. */
  const used = useRef(false)
  const activate = (next: HTMLElement) => {
    used.current = true
    const before = active()
    if (before !== next) before?.setAttribute('tabindex', '-1')
    next.setAttribute('tabindex', '0')
    pointAt(next)
  }
  const goTo = (next: HTMLElement, block: ScrollLogicalPosition = 'nearest') => {
    keeper.current?.userMoves()
    activate(next)
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block })
  }
  const goToHeading = (name: string) => {
    const wanted = slugOf(name)
    const found = [...doc.current!.querySelectorAll<HTMLElement>('[data-heading]')].find((h) => h.dataset.heading === wanted || h.dataset.heading === name)
    const row = found?.closest<HTMLElement>('[data-index]')
    if (row) goTo(row, 'start')
  }
  /** The block at the top of the screen, when the user did not choose one yet. */
  const firstSeen = () => {
    const top = scroller.current!.querySelector('.sheet-head')!.getBoundingClientRect().bottom
    return all().find((el) => el.getBoundingClientRect().bottom > top + 8)
  }
  const inView = (row: HTMLElement | null | undefined) => {
    const box = row?.getBoundingClientRect()
    return box && box.bottom > scroller.current!.querySelector('.sheet-head')!.getBoundingClientRect().bottom && box.top < scroller.current!.getBoundingClientRect().bottom ? row! : undefined
  }
  /** Where the user is. Never a block that scrolled away, because then the user cannot see what happens. */
  const current = () => (used.current ? inView(active()) : undefined)
  const pointAt = (row: HTMLElement) => {
    const button = adder.current!
    button.style.top = `${row.offsetTop}px`
    button.dataset.for = row.dataset.index
    button.hidden = false
  }

  /** What the user selected with the mouse, as whole lines and the exact words. */
  const selection = () => {
    const s = getSelection()
    if (!s || s.isCollapsed || !s.rangeCount) return
    const range = s.getRangeAt(0)
    if (!doc.current!.contains(range.startContainer) && !doc.current!.contains(range.endContainer)) return
    const parts = [...doc.current!.querySelectorAll<HTMLElement>('.block')].flatMap((block) => {
      if (!range.intersectsNode(block)) return []
      const part = document.createRange()
      part.selectNodeContents(block)
      if (block.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset)
      if (block.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset)
      const words = part.toString()
      return words.trim() ? [{ row: Number(block.closest<HTMLElement>('[data-index]')!.dataset.index), part, words }] : []
    })
    if (!parts.length) return
    const line = (row: Row, node: globalThis.Node, offset: number, last: boolean) => {
      const el = (node instanceof Element ? node : node.parentElement)!.closest<HTMLElement>('.block [data-start]')
      const block = sideOf(row) === 'old' ? (row.old ?? row.block) : row.block
      if (!el) return last ? block.end : block.start
      const first = Number(el.dataset.start)
      const before = el.dataset.code !== undefined || el.querySelector('[data-code]')
      const text = document.createRange()
      text.selectNodeContents(el)
      text.setEnd(node, offset)
      // The last line feed is not a chosen line when nothing after it is chosen.
      const lines = (last ? text.toString().replace(/\n$/, '') : text.toString()).split('\n').length - 1
      const fence = before && /^[\s>*+\-\d.]*(```|~~~)/.test(source[sideOf(row)]!.split('\n')[first - 1]) ? 1 : 0
      return Math.min(first + fence + lines, Number(el.dataset.end))
    }
    const from = parts[0]
    const to = parts[parts.length - 1]
    return {
      from: from.row,
      to: to.row,
      quote: parts.map((p) => p.words).join('\n').trim(),
      start: line(rows[from.row], from.part.startContainer, from.part.startOffset, false),
      end: line(rows[to.row], to.part.endContainer, to.part.endOffset, true),
    }
  }

  const comment = (index?: number) => {
    const picked = selection()
    const at = index ?? Number((current() ?? inView(element(Number(adder.current!.dataset.for ?? -1))) ?? firstSeen())?.dataset.index ?? -1)
    const range = picked ?? (chosen && at >= chosen.from && at <= chosen.to ? chosen : { from: at, to: at })
    const list = rows.slice(range.from, range.to + 1).filter((r) => !r.block.hidden)
    if (!list.length) return
    // Lines of the new text go first. Only removed text has old lines.
    const side: Side = list.some((r) => sideOf(r) === 'new') ? 'new' : 'old'
    const own = list.filter((r) => sideOf(r) === side)
    const whole = { start: Math.min(...own.map((r) => r.block.start)), end: Math.max(...own.map((r) => r.block.end)) }
    const exact = picked && sideOf(rows[picked.from]) === side && sideOf(rows[picked.to]) === side && picked.start <= picked.end ? { start: picked.start, end: picked.end } : whole
    keeper.current?.userMoves()
    begin({ kind: 'thread', path, side, ...exact, head, ...(picked && { quote: picked.quote }) })
    getSelection()?.removeAllRanges()
    setChosen(undefined)
  }

  const changes = useMemo(() => rows.flatMap((r, i) => (r.change !== 'same' && !page.plain && (i === 0 || rows[i - 1].change === 'same') ? [i] : [])), [rows])
  const nextChange = () => {
    const now = Number(current()?.dataset.index ?? Number(firstSeen()?.dataset.index ?? 0) - 1)
    const next = element(changes.find((i) => i > now) ?? changes[0])
    if (next) goTo(next, 'center')
  }

  // The keys of the page. They work everywhere, except while the user types.
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    const on = event.target as HTMLElement
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || on.closest('input, textarea, select, [popover]')) return
    if (event.key === 'Escape') {
      setChosen(undefined)
      return on.closest<HTMLElement>('.notes')?.closest<HTMLElement>('[data-index]')?.focus({ preventScroll: true })
    }
    if (event.key === 'c') comment()
    else if (event.key === 'n' && changes.length) nextChange()
    else if (event.key === 'o') setAllOld((v) => !v)
    else if (event.key === 'j' || event.key === 'k' || event.key === 'J' || event.key === 'K') {
      const now = current()
      const list = all()
      const at = now ? list.indexOf(now) : -1
      const next = now ? list[at + (event.key.toLowerCase() === 'j' ? 1 : -1)] : firstSeen()
      if (!next) return
      // With Shift, the choice grows.
      if (event.shiftKey && now) {
        const anchor = chosen && Number(now.dataset.index) === chosen.from ? chosen.to : (chosen?.from ?? Number(now.dataset.index))
        const to = Number(next.dataset.index)
        setChosen({ from: Math.min(anchor, to), to: Math.max(anchor, to) })
      } else setChosen(undefined)
      goTo(next)
    } else return
    event.preventDefault()
  }
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])

  const placeAtPoint = (x: number, y: number): ReadingPlace | undefined => {
    const caret = document.caretPositionFromPoint(x, y)
    const block = caret?.offsetNode.parentElement?.closest<HTMLElement>('.block [data-start]')
    if (!caret || !block || caret.offsetNode.nodeType !== Node.TEXT_NODE) return
    const textOffset = offsetIn(block, caret.offsetNode, caret.offset)
    const box = boxAt(block, textOffset)
    if (!box) return
    return {
      path,
      side: block.closest<HTMLElement>('[data-side]')!.dataset.side as Side,
      startLine: Number(block.dataset.start),
      endLine: Number(block.dataset.end),
      textOffset,
      quote: quoteAt(block, textOffset),
      top: box.top,
    }
  }

  useLayoutEffect(() => {
    const root = doc.current!
    const find = (p: ReadingPlace) => {
      // The innermost block wins: a quote and its first paragraph start on the same line.
      const found = root.querySelectorAll<HTMLElement>(`.block[data-side="${p.side}"] [data-start="${p.startLine}"][data-end="${p.endLine}"]`)
      return found[found.length - 1] as HTMLElement | undefined
    }
    /** The text may have moved since the last visit. Look for the same words, as near as possible. */
    const again = (p: ReadingPlace): ReadingPlace | undefined => {
      const same = find(p)
      if (same && quoteAt(same, p.textOffset) === p.quote) return p
      const blocks = [...root.querySelectorAll<HTMLElement>(`.block[data-side="${p.side}"] [data-start]`)]
      const near = (a: HTMLElement, b: HTMLElement) => Math.abs(Number(a.dataset.start) - p.startLine) - Math.abs(Number(b.dataset.start) - p.startLine)
      const words = p.quote.trim() ? blocks.filter((b) => b.textContent!.includes(p.quote)).sort(near)[0] : undefined
      const block = words ?? same ?? blocks.filter((b) => b.textContent).sort(near)[0]
      if (!block) return
      const textOffset = words ? words.textContent!.indexOf(p.quote) : 0
      return { ...p, startLine: Number(block.dataset.start), endLine: Number(block.dataset.end), textOffset, quote: quoteAt(block, textOffset) }
    }
    const k = new PlaceKeeper(
      {
        scroller: scroller.current!,
        locate: (p) => {
          const block = find(p)
          return block && boxAt(block, p.textOffset)
        },
        capture: (y) => {
          const { bottom } = scroller.current!.getBoundingClientRect()
          const x = root.getBoundingClientRect().left + 90
          for (let at = y; at < bottom; at += 6) {
            const place = placeAtPoint(x, at)
            if (place && place.top >= y - 30) return place
          }
        },
      },
      onPlace,
    )
    keeper.current = k
    const before = place && again(place)
    if (before) {
      const { top, bottom } = scroller.current!.getBoundingClientRect()
      k.hold({ ...before, top: before.top > top && before.top < bottom - 40 ? before.top : top + 80 })
    }
    // The page changes height when a picture or a comment arrives, and the window when the user wants it.
    const observer = new ResizeObserver(() => {
      k.correct()
      const row = adder.current!.dataset.for && element(Number(adder.current!.dataset.for))
      if (row) adder.current!.style.top = `${row.offsetTop}px`
    })
    observer.observe(root)
    observer.observe(scroller.current!)
    performance.mark('cairn-page')
    return () => {
      observer.disconnect()
      k.destroy()
    }
  }, [])
  // A new comment can move the text in a narrow window. Put it back before the user sees it.
  useLayoutEffect(() => keeper.current?.correct(), [notes, above, lost, why])
  // Another element took the place of the active one, or there is none yet.
  useEffect(() => {
    if (!active()) all()[0]?.setAttribute('tabindex', '0')
  })
  useEffect(() => {
    if (heading) goToHeading(heading)
  }, [heading])
  useEffect(() => {
    const card = target && scroller.current!.querySelector<HTMLElement>(`[data-thread="${CSS.escape(target)}"]`)
    if (!card) return
    keeper.current?.userMoves()
    card.querySelector<HTMLElement>('.one-line[aria-expanded="false"]')?.click()
    const row = card.closest<HTMLElement>('[data-index]')
    if (row) activate(row)
    card.focus({ preventScroll: true })
    card.scrollIntoView({ block: 'center' })
  }, [target])

  const click = (event: MouseEvent) => {
    const on = event.target as HTMLElement
    const row = on.closest<HTMLElement>('[data-index]')
    if (!row || on.closest('button, a, .notes, input') || (!event.shiftKey && !getSelection()?.isCollapsed)) return
    const index = Number(row.dataset.index)
    const anchor = active()
    if (event.shiftKey && anchor) {
      const from = chosen ? (index < chosen.from ? chosen.to : chosen.from) : Number(anchor.dataset.index)
      setChosen({ from: Math.min(from, index), to: Math.max(from, index) })
      pointAt(row)
      row.focus({ preventScroll: true })
      return
    }
    setChosen({ from: index, to: index })
    activate(row)
    row.focus({ preventScroll: true })
    const p = placeAtPoint(event.clientX, event.clientY)
    if (p) keeper.current?.hold(p)
  }
  const point = useCallback((thread: Thread, on: boolean) => {
    const placed = [...notes.values()].flatMap((n) => n.threads).find((p) => p.thread.id === thread.id)
    for (const id of placed?.rows ?? []) doc.current?.querySelector(`[data-row="${id}"]`)?.classList.toggle('linked', on)
  }, [notes])
  const toggle = useCallback((id: string) => setOpened((now) => {
    const next = new Set(now)
    if (!next.delete(id)) next.add(id)
    return next
  }), [])

  const noteText = file.noLines ? `GitLab cannot place a comment on the lines of this file. It will show this comment at the file, and the text will name the lines. cairn shows it here.` : undefined
  const composer = (d: Draft, warning?: string) => {
    const list = rows.filter((r) => (d.side === 'old' ? sideOf(r) === 'old' : sideOf(r) === 'new') && !r.block.hidden && r.block.start <= d.end! && r.block.end >= d.start!)
    return (
      <div className="card card-body" key={d.id}>
        <p className="muted small">{d.side === 'old' && !deleted ? `Old ${lineName(d.start!, d.end!)}` : `${lineName(d.start!, d.end!)[0].toUpperCase()}${lineName(d.start!, d.end!).slice(1)}`}</p>
        <Composer draft={d} label={`Comment on ${lineName(d.start!, d.end!)}`} notice={noteText} warning={warning} quoteForFile={list.map((r) => r.block.text).join(' ').slice(0, 2000)} />
      </div>
    )
  }
  const kind = {
    new: 'New file. There is no old text to compare it with.',
    deleted: 'Deleted file. This is the text as it was.',
    renamed: `Was ${file.oldPath}.${changes.length ? '' : ' The text is the same.'}`,
    changed: changes.length ? '' : 'The text of this file is the same.',
  }[file.kind]

  return (
    <div className="page" ref={scroller} data-testid="page" role="region" aria-label={path} onFocus={() => keeper.current?.userMoves()}>
      <div className="sheet-head">
        {bar}
        <div className="tools">
          {!page.plain && changes.length > 0 && (
            <>
              <button className="btn-small" onClick={nextChange}>Next change</button>
              <button className="btn-small" aria-pressed={allOld} onClick={() => setAllOld(!allOld)}>Show old text</button>
            </>
          )}
          <button className="btn-small" popoverTarget="keys">Keys</button>
        </div>
      </div>
      <TopReasons
        reasons={why.top}
        beside={why.beside.map((b) => ({ name: lineName(b.start, b.end), level: b.reason.level, go: () => goTo(element(rows.findIndex((r) => r.block.id === b.row))!, 'center') }))}
      />
      {(above.length > 0 || lost.length > 0) && (
        <section className="above" aria-label="Comments without a place in the text">
          <h2>Comments without a place in this text</h2>
          {lost.map((d) => composer(d, `The lines of this comment changed after you wrote it (${lineName(d.start!, d.end!)}). Your text is safe. GitLab will place it on the version you read then.`))}
          {above.map((p) => (
            <ThreadCard key={p.thread.id} thread={p.thread} where={`${reasons[p.top!]}${p.start ? ` (${p.side === 'old' ? 'old ' : ''}${lineName(p.start, p.end)})` : ''}`} />
          ))}
        </section>
      )}
      <div
        className={`doc${page.plain ? ' plain' : ''}`}
        ref={doc}
        onClick={click}
        onMouseDown={(event) => event.shiftKey && (event.target as HTMLElement).closest('.block') && event.preventDefault()}
        onPointerOver={(event) => {
          const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')
          if (row && event.buttons === 0 && !(event.target as HTMLElement).closest('.notes')) pointAt(row)
        }}
        onFocus={(event) => {
          const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')
          if (row) activate(row)
        }}
      >
        <div className="legend">
          {kind && <p>{kind}</p>}
          {!page.plain && changes.length > 0 && <p className="colors"><span className="new">New</span><span className="changed">Changed</span><span className="removed">Removed</span></p>}
        </div>
        <button
          ref={adder}
          className="adder"
          hidden
          tabIndex={-1}
          title="Comment (c)"
          aria-label="Comment on this block"
          // Keeps the selected text.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => comment(Number(adder.current!.dataset.for))}
        >
          <svg viewBox="0 0 16 16" aria-hidden><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z M8 5v4 M6 7h4" /></svg>
        </button>
        {rows.map((row, index) => {
          const own = notes.get(row.block.id)
          return (
            <RowView
              key={row.block.id}
              row={row}
              index={index}
              side={sideOf(row)}
              context={contexts[sideOf(row)]}
              oldOpen={allOld || opened.has(row.block.id)}
              chosen={!!chosen && index >= chosen.from && index <= chosen.to}
              marked={marked.has(row.block.id)}
              pointed={why.rows.has(row.block.id)}
              hasNotes={!!own}
              onToggle={toggle}
            >
              {own && (
                <div className="notes">
                  {own.reasons.map((r) => <ReasonCard key={`${r.start} ${r.end} ${r.reason.text}`} reason={r.reason} at={r} />)}
                  {own.threads.map((p) => (
                    <ThreadCard key={p.thread.id} thread={p.thread} where={p.rows.length > 1 ? `On ${p.rows.length} blocks, ${lineName(p.start, p.end)}` : undefined} onPoint={point} />
                  ))}
                  {own.drafts.map((d) => composer(d))}
                </div>
              )}
            </RowView>
          )
        })}
        {!rows.length && <p className="muted">This file is empty.</p>}
      </div>
    </div>
  )
}

const RowView = memo(
  ({ row, index, side, context, oldOpen, chosen, marked, pointed, onToggle, children }: {
    row: Row; index: number; side: Side; context: TextContext; oldOpen: boolean; chosen: boolean; marked: boolean; pointed: boolean; hasNotes: boolean; onToggle(id: string): void; children?: ReactNode
  }) => {
    const { block, change, old } = row
    if (block.hidden && change === 'same' && !children) return null
    const name = `${names[change]}, ${lineName(block.start, block.end)}`
    return (
      <div
        className={`row ${change}${chosen ? ' chosen' : ''}${marked ? ' marked' : ''}${pointed ? ' pointed' : ''}`}
        data-index={index}
        data-row={block.id}
        tabIndex={-1}
        role="group"
        aria-label={name}
        aria-keyshortcuts="c"
        style={block.indent || block.marker ? ({ '--indent': block.indent + (block.marker ? 1 : 0) } as CSSProperties) : undefined}
      >
        {change !== 'same' &&
          (change === 'new' ? (
            <span className="bar" title="New" />
          ) : (
            <button className="bar" tabIndex={-1} title={change === 'changed' ? 'Changed. Click for the old text.' : 'Removed. Click for the text.'} aria-label={`${oldOpen ? 'Hide' : 'Show'} the old text`} aria-pressed={oldOpen} onClick={() => onToggle(block.id)} />
          ))}
        {children}
        <div className={`block is-${block.node.type}${block.marker ? ' item' : ''}`} data-side={side} data-marker={block.checked == null ? block.marker : undefined}>
          {block.checked != null && <Check checked={block.checked} />}
          {change === 'removed' && !oldOpen ? (
            <button className="gone" data-start={block.start} data-end={block.end} onClick={() => onToggle(block.id)}>Removed: {block.hidden ? 'hidden text' : block.text.replace(/\s+/g, ' ').slice(0, 80) || block.node.type}</button>
          ) : change === 'changed' && oldOpen ? (
            <OldAndNew before={old!} after={block} />
          ) : block.hidden ? (
            <p className="muted small" data-start={block.start} data-end={block.end}>Hidden in GitLab: {(block.node.value ?? `[${block.node.label}]: ${block.node.url}`).slice(0, 200)}</p>
          ) : (
            <BlockText block={block} c={context} />
          )}
        </div>
      </div>
    )
  },
  // The notes are new elements every time. Only blocks with notes draw again.
  (a, b) => !a.hasNotes && !b.hasNotes && a.row === b.row && a.index === b.index && a.context === b.context && a.oldOpen === b.oldOpen && a.chosen === b.chosen && a.marked === b.marked && a.pointed === b.pointed,
)

/** The old and the new words of one block. */
function OldAndNew({ before, after }: { before: Row['block']; after: Row['block'] }) {
  // The words can be the same when only the signs changed, such as a link or bold text.
  const signs = before.text === after.text
  const text = (b: Row['block']) => (signs ? b.key.slice(b.key.indexOf(' ', 2) + 1) : b.text)
  const code = signs || after.node.type === 'code' || after.node.type === 'table' || after.node.type === 'front'
  const Tag = after.node.type === 'heading' ? (`h${after.node.depth}` as 'h1') : 'p'
  return (
    <Tag className={`words${code ? ' as-code' : ''}`} data-start={after.start} data-end={after.end}>
      {compareWords(text(before), text(after)).map((w, i) => (w.change === 'new' ? <ins key={i}>{w.text}</ins> : w.change === 'removed' ? <del key={i}>{w.text}</del> : w.text))}
    </Tag>
  )
}
