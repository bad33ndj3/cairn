import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { useCairn, useWords } from './account'
import { BarTools } from './BarTools'
import { besidesWords, hiddenMark, plainText, shownAddresses, type Block } from '../shared/blocks'
import { compareBlocks, compareWords, type Row, type Words } from '../shared/compare'
import { connectors } from '../shared/connectors'
import { slugOf, type Target } from '../shared/link'
import { compareSpec } from '../shared/openspec'
import { isMarkdown, pathOf } from '../shared/order'
import { reasonsFor, type Lines, type Reason } from '../shared/reading-order'
import { pinLimit, pinOf } from '../shared/pin'
import { otherVersions, placeAt, placeThreads, rowsAt, threadsByFile, type Placed } from '../shared/threads'
import type { ChangedFile, Draft, FileText, Problem, ReadingPlace, Side, Thread } from '../shared/types'
import { unseenLines } from '../shared/unseen'
import { knows } from './highlight'
import { PlaceKeeper } from './keeper'
import { useOffer } from './actions'
import { many, NearContext, useNear } from './near'
import { holds, lineShown } from './page-search'
import { BlockText, Check, type TextContext } from './render'
import { parse } from './parse'
import { NotLoaded } from './NotLoaded'
import { PinIcon } from './Pin'
import { ReasonCard, TopReasons } from './ReadingOrder'
import { UnseenCard } from './UnseenCard'
import { lineName, ofVersion, selectorOf, spotIn, useReview, type Target as PageTarget } from './review-context'
import { boxAt, offsetIn, quoteAt } from './text'
import { Composer, ThreadCard } from './Threads'

type Page = { source: FileText; rows: Row[]; definitions: Record<Side | 'current', Map<string, string>>; plain: boolean }
const none = new Map<string, string>()

/** A file that is not Markdown, as one block of code. */
function codeBlock(text: string, path: string): Block {
  const value = text.replace(/\n$/, '')
  const end = value.split('\n').length
  const ending = /\.(\w+)$/.exec(path)?.[1] ?? ''
  const node = { type: 'code', value, lang: knows(ending) ? ending : '', position: { start: { line: 1, offset: 0 }, end: { line: end, offset: value.length } } }
  return { id: 'n0', start: 1, end, node, indent: 0, hidden: false, key: '', text: value }
}

async function readPage(file: ChangedFile, source: FileText): Promise<Page> {
  const { current } = source
  if (current) {
    // A spec of a change. Its requirements are compared with the current spec, not with its own old text.
    const [own, now] = await Promise.all([parse(source.new!, 'n'), parse(current.text ?? '', 'c')])
    const definitions = { old: none, new: own.definitions, current: now.definitions }
    if (!current.problem) return { source, definitions, plain: false, rows: compareSpec(source.new!, own.blocks, current.text, now.blocks) }
    return { source, definitions, plain: true, rows: own.blocks.map((block) => ({ block, change: 'same', spec: { elsewhere: false, home: block } })) }
  }
  if (source.new !== undefined && !isMarkdown(file.newPath)) return { source, definitions: { old: none, new: none, current: none }, plain: true, rows: [{ block: codeBlock(source.new, file.newPath), change: 'same' }] }
  const [before, after] = await Promise.all([source.old === undefined ? undefined : parse(source.old, 'o'), source.new === undefined ? undefined : parse(source.new, 'n')])
  const definitions = { old: before?.definitions ?? none, new: after?.definitions ?? none, current: none }
  if (before && after) return { source, definitions, plain: false, rows: compareBlocks(before.blocks, after.blocks) }
  // One text and nothing to compare it with.
  return { source, definitions, plain: true, rows: ((after ?? before)?.blocks ?? []).map((block) => ({ block, change: 'same', ...(!after && { old: block }) })) }
}

type Notes = { reasons: (Lines & { reason: Reason })[]; threads: Placed[]; drafts: Draft[] }
const names = { same: 'Block', new: 'New block', changed: 'Changed block', removed: 'Removed block' }
const reasons = {
  file: 'On the whole file',
  'other-version': 'Written on another version. The text at these lines is different now',
  'lines-changed': 'The text at these lines is different now',
  'old-text': 'On old text of this file. This page compares it with the current spec, so that text is not here',
}
const otherView = 'On old text of this file. Choose All changes to see it there'

export function MarkdownFile({ file, unchanged, reviewed = false, place, target, heading, bar, onPlace }: {
  file: ChangedFile
  /** The merge request does not change this file. It is only there to read. */
  unchanged?: boolean
  /** Only what is new since the review of the user. */
  reviewed?: boolean
  place?: ReadingPlace
  /** Go here after opening. */
  target?: PageTarget
  heading?: string
  bar: ReactNode
  onPlace(place: ReadingPlace): void
}) {
  const cairn = useCairn()
  const { snapshot, drafts, order, pinned } = useReview()
  const service = useWords()
  const path = pathOf(file)
  const [page, setPage] = useState<Page>()
  const [problem, setProblem] = useState<Problem>()
  const reading = useRef(pinned.read)
  reading.current = pinned.read
  const load = useCallback(async () => {
    setProblem(undefined)
    const answer = await cairn.file(snapshot.ref, snapshot.refs, path, reviewed)
    if (!answer.ok) return setProblem(answer.problem)
    setPage(await readPage(file, answer.value))
    if (answer.value.new !== undefined) reading.current(path, snapshot.refs.head, answer.value.new)
  }, [path, snapshot.refs.head])
  useEffect(() => void load(), [load])

  // A comment on a version we did not see before. Ask what changed since.
  const asked = useRef(new Set<string>())
  const unknown = page && [...otherVersions(snapshot.refs, file, path, snapshot.threads, drafts).keys()].find((name) => !Object.hasOwn(page.source.since, name) && !asked.current.has(name))
  useEffect(() => {
    if (!unknown) return
    asked.current.add(unknown)
    void cairn.file(snapshot.ref, snapshot.refs, path, reviewed).then((a) => a.ok && setPage((p) => p && { ...p, source: { ...p.source, since: a.value.since } }))
  }, [unknown])

  if (problem)
    return (
      <div className="page">
        <div className="sheet-head">{bar}</div>
        <TopReasons reasons={reasonsFor(order, path).top} />
        <NotLoaded file={file} problem={problem} reviewed={reviewed} onAgain={load} />
      </div>
    )
  if (!page)
    return (
      <div className="page">
        <div className="sheet-head">{bar}</div>
        <div className="doc empty" data-not-searched="The file is loading."><p className="muted" role="status">The file is loading.</p></div>
      </div>
    )
  if (unchanged && page.source.new === undefined)
    return (
      <div className="page">
        <div className="sheet-head">{bar}</div>
        <div className="doc empty" data-not-searched="This file is not searched."><p>cairn cannot show this kind of file. Open it in {service.name} to see it.</p></div>
      </div>
    )
  return <Sheet {...{ file, unchanged, reload: load, path, page, place, target, heading, bar, onPlace }} />
}

function Sheet({ file, unchanged, reload, path, page, place, target, heading, bar, onPlace }: {
  file: ChangedFile; unchanged?: boolean; reload(): void; path: string; page: Page; place?: ReadingPlace; target?: PageTarget; heading?: string; bar: ReactNode; onPlace(place: ReadingPlace): void
}) {
  const cairn = useCairn()
  const { snapshot, drafts, begin, text, order, pinned } = useReview()
  const service = useWords()
  const { rows, source } = page
  const { head, base } = snapshot.refs
  const unseen = useMemo(() => (unchanged ? [] : unseenLines(source.old, source.new)), [source.old, source.new, unchanged])
  const scroller = useRef<HTMLDivElement>(null)
  const doc = useRef<HTMLDivElement>(null)
  const adder = useRef<HTMLDivElement>(null)
  const keeper = useRef<PlaceKeeper>(null)
  const lines = useRef<SVGPathElement>(null)
  const sizes = useRef<ResizeObserver>(null)
  const [allOld, setAllOld] = useState(false)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  /** The blocks the user chose, as numbers in `rows`. */
  const [chosen, setChosen] = useState<{ from: number; to: number }>()
  const deleted = file.kind === 'deleted'
  // A spec of a change only has new lines. What it removes, stands in another file.
  const sideOf = (row: Row): Side => (row.spec ? 'new' : deleted || row.change === 'removed' ? 'old' : 'new')
  const [said, setSaid] = useState('')
  useEffect(() => {
    const timer = said && setTimeout(() => setSaid(''), 6000)
    return () => clearTimeout(timer || undefined)
  }, [said])

  // Every thread and every unsent text gets a place. What has none, stands above the page.
  const { notes, marked, above, lost, why } = useMemo(() => {
    const notes = new Map<string, Notes>()
    const marked = new Set<string>()
    const at = (id: string) => notes.get(id) ?? (notes.set(id, { reasons: [], threads: [], drafts: [] }), notes.get(id)!)
    const placed = placeThreads(threadsByFile(snapshot.threads, snapshot.files).byFile.get(path) ?? [], rows, snapshot.refs, source)
    const above = placed.filter((p) => !p.rows.length)
    for (const p of placed) {
      if (!p.rows.length) continue
      at(p.rows[p.rows.length - 1]).threads.push(p)
      if (!p.thread.resolved) p.rows.forEach((id) => marked.add(id))
    }
    const lost: { draft: Draft; oldText: boolean }[] = []
    for (const d of drafts) {
      if (d.kind !== 'thread' || d.path !== path) continue
      const p = !d.start ? 'file' : placeAt(rows, snapshot.refs, source, { side: d.side!, start: d.start!, end: d.end!, head: d.head!, base: d.base })
      if (typeof p === 'string') lost.push({ draft: d, oldText: p === 'old-text' })
      else {
        // From here on it has the lines where it stands now. What is stored keeps the lines that the user chose.
        at(p.rows[p.rows.length - 1]).drafts.push({ ...d, start: p.start, end: p.end })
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
    const make = (side: Side, from = side === 'old' ? file.oldPath : file.newPath, definitions = page.definitions[side]): TextContext => ({
      ...text,
      path: from,
      definitions,
      image: async (url) => {
        const answer = await (/^https?:/i.test(url) ? cairn.outsideImage(url) : cairn.image(snapshot.ref, snapshot.refs, source.current?.path === from ? from : path, side, url))
        if (!answer.ok) throw new Error(answer.problem.message)
        return answer.value
      },
      go: (t: Target) => (t.kind === 'heading' ? goToHeading(t.heading) : text.go(t)),
      parts: !unchanged,
      whole: !unchanged,
    })
    return { old: make('old'), new: make('new'), current: make('new', source.current?.path, page.definitions.current) }
  }, [page.definitions, text])

  /** A dotted line from every card in the margin to its block. Reads everything first, and writes once. */
  const drawLines = () => {
    const list = [...doc.current!.querySelectorAll<HTMLElement>('.row > .notes')]
    // Below the text, a card needs no line.
    const beside = list.length > 0 && getComputedStyle(list[0]).float === 'right'
    const { left, top } = doc.current!.getBoundingClientRect()
    const span = (el: Element) => {
      const box = el.getBoundingClientRect()
      return { top: box.top - top - doc.current!.clientTop, bottom: box.bottom - top - doc.current!.clientTop }
    }
    const links = !beside ? [] : list.flatMap((notes) => {
      const block = span(notes.parentElement!.querySelector('.block')!)
      return [...notes.children].map((card) => ({ block, card: span(card) }))
    })
    const x = (n: number) => n - left - doc.current!.clientLeft
    const room = beside && { from: x(list[0].parentElement!.querySelector('.block')!.getBoundingClientRect().right), to: x(list[0].firstElementChild!.getBoundingClientRect().left) }
    lines.current!.setAttribute('d', room ? connectors(links, room).join('') : '')
  }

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
  /** The block with this line, or the nearest one when it is between two blocks. */
  const goToLine = (line: number, side: Side = 'new') => {
    const far = (r: Row) => Math.max(r.block.start - line, line - r.block.end, 0)
    const near = rows.flatMap((r, i) => (sideOf(r) === side && !r.spec?.elsewhere && !r.block.hidden ? [i] : [])).sort((a, b) => far(rows[a]) - far(rows[b]))[0]
    const row = near === undefined ? undefined : element(near)
    if (row) goTo(row, 'center')
    return row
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
      return words.trim() ? [{ row: Number(block.closest<HTMLElement>('[data-index]')!.dataset.index), block, part, words }] : []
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
      words: parts.map((p) => ({ row: p.row, before: p.block.textContent!.slice(0, offsetIn(p.block, p.part.startContainer, p.part.startOffset)), words: p.words })),
      start: line(rows[from.row], from.part.startContainer, from.part.startOffset, false),
      end: line(rows[to.row], to.part.endContainer, to.part.endOffset, true),
    }
  }

  /** The part of a diagram that the user commented on. The focus goes back there when the field closes. */
  const chosenPart = useRef<HTMLElement>(null)
  /** The block that a key or a button without a block is about. */
  const here = () => Number((current() ?? inView(element(Number(adder.current!.dataset.for ?? -1))) ?? firstSeen())?.dataset.index ?? -1)
  /** `part`: the name of a part of a diagram in this block. It is the quote, and the comment is on the whole diagram. */
  const comment = (index?: number, part?: string) => {
    if (unchanged) return setSaid(`You cannot comment here. ${service.name} takes no comments on the lines of a file that is not changed.`)
    const picked = part === undefined ? selection() : undefined
    if (part === undefined) chosenPart.current = null
    const at = index ?? here()
    const range = picked ?? (part === undefined && chosen && at >= chosen.from && at <= chosen.to ? chosen : { from: at, to: at })
    const list = rows.slice(range.from, range.to + 1).filter((r) => !r.block.hidden)
    if (!list.length) return setSaid(rows[at] ? `You cannot comment on text that ${service.name} hides. Comment on the text beside it.` : '')
    // Lines of the new text go first. Only removed text has old lines.
    const side: Side = list.some((r) => sideOf(r) === 'new') ? 'new' : 'old'
    if (side === 'old' && source.reviewed) return setSaid('You cannot comment on this old text here. Choose All changes, or comment on new text.')
    const own = list.filter((r) => sideOf(r) === side)
    const homes = own.map((r) => r.spec?.home ?? r.block)
    const whole = { start: Math.min(...homes.map((b) => b.start)), end: Math.max(...homes.map((b) => b.end)) }
    // Text of the current spec has no lines in this file. The comment goes to its requirement, and the quote has the words.
    const elsewhere = own.every((r) => r.spec?.elsewhere)
    const quote = part ?? picked?.quote ?? (elsewhere ? own.map((r) => r.block.text).join('\n') : undefined)
    const exact = picked && !rows[picked.from].spec?.elsewhere && !rows[picked.to].spec?.elsewhere && sideOf(rows[picked.from]) === side && sideOf(rows[picked.to]) === side && picked.start <= picked.end ? { start: picked.start, end: picked.end } : whole
    keeper.current?.userMoves()
    begin({ kind: 'thread', path, side, ...exact, head, base, ...(quote && { quote }) })
    getSelection()?.removeAllRanges()
    setChosen(undefined)
  }

  // Only a document has rules to pin. This page also shows code that the merge request does not change, and there the pinned text stands above it.
  const pins = isMarkdown(path)
  /** Is this the text that is pinned now? The pin only has a place here when it is about this version. */
  const { pin } = pinned
  const isPinned = (row: Row) => pin?.path === path && pinned.state === 'same' && sideOf(row) === 'new' && !row.spec?.elsewhere && row.block.start <= pin.end && row.block.end >= pin.start
  const pinText = (index?: number) => {
    const picked = selection()
    const at = index ?? here()
    const range = picked ?? (chosen && chosen.from < chosen.to && at >= chosen.from && at <= chosen.to ? chosen : { from: at, to: at })
    // The text of this file in this version. Removed text and text of the current spec are not what the code has to do.
    const own = rows.flatMap((row, i) => (sideOf(row) === 'new' && !row.spec?.elsewhere && !row.block.hidden ? [i] : []))
    const list = own.flatMap((i, n) => (i >= range.from && i <= range.to ? [n] : []))
    if (!list.length) return setSaid('This is old text. You can only pin text of the version you read.')
    const words = picked?.words.flatMap((w) => (own.includes(w.row) ? [{ ...w, block: own.indexOf(w.row) }] : []))
    const next = pinOf(own.map((i) => rows[i].block), list[0], list[list.length - 1], words)
    if (!next) return setSaid('There is no text here to pin.')
    if (next.parts.join('').length > pinLimit) return setSaid('This is too long to stay above the code. Choose less text.')
    getSelection()?.removeAllRanges()
    const again = pin?.path === path && pinned.state === 'same' && pin.start === next.start && pin.parts.join('\n') === next.parts.join('\n')
    pinned.set(again ? undefined : { path, head, ...next, ...(unchanged && { unchanged: base }) })
    setSaid(again ? 'Not pinned anymore.' : 'Pinned. This text stays above the code.')
  }

  const below = useMemo(() => {
    const below = new Map<string, Row[]>()
    for (const row of rows) if (row.spec?.under) below.set(row.spec.under, [...(below.get(row.spec.under) ?? []), row])
    return below
  }, [rows])
  const changes = useMemo(() => rows.flatMap((r, i) => (r.change !== 'same' && !page.plain && (i === 0 || rows[i - 1].change === 'same') ? [i] : [])), [rows])
  const nextChange = () => {
    const now = Number(current()?.dataset.index ?? Number(firstSeen()?.dataset.index ?? 0) - 1)
    const next = element(changes.find((i) => i > now) ?? changes[0])
    if (next) goTo(next, 'center')
  }

  useOffer({ actions: { comment: () => comment(), pin: pins && (() => pinText()), 'next-change': changes.length > 0 && nextChange, 'old-text': () => setAllOld((v) => !v) } })

  // The keys of the page. They work everywhere, except while the user types.
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    const on = event.target as HTMLElement
    if (scroller.current!.closest('[inert]')) return
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || on.closest('input, textarea, select, [popover]')) return
    if (event.key === 'Escape') {
      setChosen(undefined)
      return on.closest<HTMLElement>('.notes')?.closest<HTMLElement>('[data-index]')?.focus({ preventScroll: true })
    }
    if (event.key === 'c') comment()
    else if (event.key === 'p' && pins && !event.repeat) pinText()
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

  const placeOf = (block: HTMLElement, textOffset: number): ReadingPlace | undefined => {
    const box = boxAt(block, textOffset)
    if (!box) return
    const side = block.closest<HTMLElement>('[data-side]')!.dataset.side as Side
    // The other view has other old text. There the next new block counts.
    const next = side === 'old' ? rows.slice(Number(block.closest<HTMLElement>('[data-index]')!.dataset.index)).find((r) => sideOf(r) === 'new') : undefined
    return {
      path,
      side,
      ...(side === 'old' && { near: next?.block.start ?? source.new?.split('\n').length ?? 1 }),
      startLine: Number(block.dataset.start),
      endLine: Number(block.dataset.end),
      textOffset,
      quote: quoteAt(block, textOffset),
      top: box.top,
    }
  }
  const placeAtPoint = (x: number, y: number): ReadingPlace | undefined => {
    const caret = document.caretPositionFromPoint(x, y)
    const block = caret?.offsetNode.parentElement?.closest<HTMLElement>('.block [data-start]')
    if (!caret || !block || caret.offsetNode.nodeType !== Node.TEXT_NODE || block.closest('[data-side="current"]')) return
    return placeOf(block, offsetIn(block, caret.offsetNode, caret.offset))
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
        extend: (pixels) => {
          root.style.paddingBottom = `${parseFloat(getComputedStyle(root).paddingBottom) + pixels}px`
        },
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
      drawLines()
    })
    sizes.current = observer
    observer.observe(root)
    // The cards can be longer than the text. Then the text can move while the page keeps its height.
    observer.observe(root.querySelector('.rows')!)
    observer.observe(scroller.current!)
    watchSizes()
    performance.mark('cairn-page')
    return () => {
      observer.disconnect()
      k.destroy()
    }
  }, [])
  // A new comment can move the text in a narrow window. Put it back before the user sees it.
  useLayoutEffect(() => keeper.current?.correct(), [notes, above, lost, why])
  // A card can grow while the page keeps its height, such as a field the user types in.
  // What stands above the text can grow too, such as what happened to a thread there, which arrives later.
  const watched = useRef(new WeakSet<Element>())
  function watchSizes() {
    if (!sizes.current) return
    for (const el of [...doc.current!.querySelectorAll('.row > .notes'), ...scroller.current!.children]) if (!watched.current.has(el)) watched.current.add(el), sizes.current.observe(el)
  }
  useLayoutEffect(() => {
    watchSizes()
    drawLines()
  })
  // Another element took the place of the active one, or there is none yet.
  useEffect(() => {
    if (!active()) all()[0]?.setAttribute('tabindex', '0')
  })
  useEffect(() => {
    // The linked file can finish loading after the user has returned to the file tree.
    if (heading && !document.activeElement?.closest('[role="tree"]')) goToHeading(heading)
  }, [heading])
  useEffect(() => {
    if (target && 'line' in target) {
      const row = goToLine(target.line, target.side)
      if (!row) return
      lineShown()
      // The cards above still get their old lines. They must not push this one away.
      const text = row.querySelector<HTMLElement>('.block [data-start]')
      const place = text && placeOf(text, 0)
      if (place) keeper.current?.hold(place)
      return
    }
    const card = target && scroller.current!.querySelector<HTMLElement>(selectorOf(target))
    if (!card) return
    keeper.current?.userMoves()
    card.querySelector<HTMLElement>('.one-line[aria-expanded="false"]')?.click()
    const row = card.closest<HTMLElement>('[data-index]')
    if (row) activate(row)
    card.focus({ preventScroll: true })
    spotIn(card, target).scrollIntoView({ block: 'center' })
    keeper.current?.keep(card)
  }, [target])

  const click = (event: MouseEvent) => {
    const on = event.target as HTMLElement
    const row = on.closest<HTMLElement>('[data-index]')
    const part = on.closest<HTMLElement>('.block [data-part]')
    if (row && part) {
      chosenPart.current = part
      return comment(Number(row.dataset.index), part.dataset.part)
    }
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

  const noteText = file.noLines ? `${service.name} cannot place a comment on the lines of this file. It will show this comment at the file, and the text will name the lines. cairn shows it here.` : undefined
  /** `gone`: its lines are not on this page, so the page has no quote for it either. */
  const composer = (d: Draft, gone?: boolean, warning?: string) => {
    const list = rows.filter((r) => !r.spec?.elsewhere && (d.side === 'old' ? sideOf(r) === 'old' : sideOf(r) === 'new') && !r.block.hidden && r.block.start <= d.end! && r.block.end >= d.start!)
    return (
      <div className="card card-body" key={d.id}>
        <p className="muted small">{d.side === 'old' && !deleted ? `Old ${lineName(d.start!, d.end!)}` : `${lineName(d.start!, d.end!)[0].toUpperCase()}${lineName(d.start!, d.end!).slice(1)}`}</p>
        <Composer draft={d} label={`Comment on ${lineName(d.start!, d.end!)}`} notice={noteText} warning={warning} quoteForFile={gone ? '' : list.map((r) => r.block.text).join(' ').slice(0, 2000)} />
      </div>
    )
  }
  const { current: spec } = source
  const was = file.kind === 'renamed' ? `Was ${file.oldPath}. ` : ''
  const kind = unchanged ? (snapshot.filesMissing ? `This file is not in the list that ${service.name} gives. You can read it here, but not comment on it.` : `This ${service.thing} does not change this file. You can read it here, but ${service.name} takes no comments on its lines.`)
    : spec ? undefined
    : source.reviewed ? (source.old === undefined ? 'This file is new since your review.' : source.new === undefined ? 'Deleted since your review. This is the text as you reviewed it.' : 'Compared with the text that you reviewed.')
    : {
    new: 'New file. There is no old text to compare it with.',
    deleted: 'Deleted file. This is the text as it was.',
    renamed: `Was ${file.oldPath}.${changes.length ? '' : ' The text is the same.'}`,
    changed: changes.length ? '' : 'The text of this file is the same.',
  }[file.kind]
  const about = spec && (spec.problem ? (
    <div className="banner" role="alert">
      <p>The current spec <code>{spec.path}</code> did not load, so nothing is compared. {spec.problem.message}</p>
      <button className="btn-small" onClick={reload}>Try again</button>
    </div>
  ) : (
    <p>{was}{spec.text === undefined ? <>There is no <code>{spec.path}</code> on <code>{snapshot.targetBranch}</code> yet.</> : <>Compared with <code>{spec.path}</code> on <code>{snapshot.targetBranch}</code>.</>}</p>
  ))

  const near = useNear([...notes.values()].reduce((sum, n) => sum + n.threads.length, 0) > many, scroller, () => new Set(), 'ask')
  return (
    <NearContext value={near}><div className="page" style={{ '--hidden-text': `"Hidden in ${service.name}: "` } as CSSProperties} ref={scroller} data-testid="page" role="region" aria-label={path} tabIndex={-1} onFocus={(event) => event.target !== event.currentTarget && keeper.current?.userMoves()}>
      <div className="sheet-head">
        <BarTools value={{
          extra: !page.plain && changes.length > 0 && <>
            <button className="btn-small" onClick={nextChange}>Next change</button>
            <button className="btn-small" aria-pressed={allOld} onClick={() => setAllOld(!allOld)}>Show old text</button>
          </>,
          keys: <button className="btn-small keys-button" popoverTarget="keys">Keys</button>,
        }}>{bar}</BarTools>
      </div>
      <TopReasons
        reasons={why.top}
        beside={why.beside.map((b) => ({ name: lineName(b.start, b.end), level: b.reason.level, go: () => goTo(element(rows.findIndex((r) => r.block.id === b.row))!, 'center') }))}
      />
      {!unchanged && <UnseenCard path={path} lines={unseen} go={goToLine} />}
      {(above.length > 0 || lost.length > 0) && (
        <section className="above" aria-label="Comments without a place in the text">
          <h2>Comments without a place in this text</h2>
          {lost.map(({ draft: d, oldText }) => composer(d, true, !d.start ? undefined : oldText ? `You wrote this on old text of this file (${lineName(d.start!, d.end!)}). ${source.reviewed ? 'Choose All changes to see it there.' : 'That text is not on this page.'}` : `The lines of this comment changed after you wrote it (${lineName(d.start!, d.end!)}). Your text is safe. ${service.name} will place it on the version you read then.`))}
          {above.map((p) => (
            <ThreadCard key={p.thread.id} thread={p.thread} where={`${p.top === 'old-text' && source.reviewed ? otherView : reasons[p.top!]}${p.start ? ` (${p.side === 'old' ? 'old ' : ''}${lineName(p.start, p.end)}${p.top === 'old-text' ? ofVersion({ ...p.thread.place, side: p.side }, snapshot.refs) : ''})` : ''}`} />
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
          const part = chosenPart.current
          if (!part || !(event.relatedTarget as Element | null)?.closest('.notes')) return
          chosenPart.current = null
          if (event.target === row && row.contains(part)) part.focus({ preventScroll: true })
        }}
      >
        <svg className="connectors" aria-hidden><path ref={lines} /></svg>
        <div className="legend">
          {about}
          {kind && <p>{kind}</p>}
          {!page.plain && changes.length > 0 && <p className="colors"><span className="new">New</span><span className="changed">Changed</span><span className="removed">Removed</span></p>}
        </div>
        {/* Keeps the selected text. */}
        <div ref={adder} className="adders" hidden onMouseDown={(event) => event.preventDefault()}>
          <button className="adder" hidden={unchanged} tabIndex={-1} title="Comment (c)" aria-label="Comment on this block" onClick={() => comment(Number(adder.current!.dataset.for))}>
            <svg viewBox="0 0 16 16" aria-hidden><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z M8 5v4 M6 7h4" /></svg>
          </button>
          {pins && <button tabIndex={-1} title="Pin above the code (p)" aria-label="Pin this text above the code" onClick={() => pinText(Number(adder.current!.dataset.for))}><PinIcon /></button>}
        </div>
        <div className="rows">
          {rows.map((row, index) => {
            const under = row.spec?.under
            if (under && !allOld && !opened.has(under)) return null
            const own = notes.get(row.block.id)
            return (
              <RowView
                key={row.block.id}
                row={row}
                index={index}
                side={sideOf(row)}
                context={contexts[row.spec?.elsewhere ? 'current' : sideOf(row)]}
                opens={row.change === 'changed' ? !!row.old : row.change === 'removed' && !under && (!row.spec || row.spec.elsewhere || rows[index + 1]?.spec?.under === row.block.id)}
                oldOpen={allOld || opened.has(row.block.id)}
                chosen={!!chosen && index >= chosen.from && index <= chosen.to}
                marked={marked.has(row.block.id)}
                pointed={why.rows.has(row.block.id)}
                pinned={isPinned(row)}
                hasNotes={!!own}
                below={below.get(row.block.id)}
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
        </div>
        {!rows.length && <p className="muted">This file is empty.</p>}
      </div>
      <div className="said" role="status">{said}</div>
    </div></NearContext>
  )
}

const RowView = memo(
  ({ row, index, side, context, opens, oldOpen, chosen, marked, pointed, pinned, below, onToggle, children }: {
    row: Row; index: number; side: Side; context: TextContext; opens: boolean; oldOpen: boolean; chosen: boolean; marked: boolean; pointed: boolean; pinned: boolean; hasNotes: boolean; /** The folded rows under this one. */ below?: Row[]; onToggle(id: string): void; children?: ReactNode
  }) => {
    const { block, change, old, spec } = row
    if (block.hidden && !context.whole) return null
    const name = spec?.elsewhere ? `${spec.under ? 'Block' : names.removed} of the current spec` : `${names[change]}, ${lineName(block.start, block.end)}`
    // The name of a removed requirement always stays. Only the text below it opens.
    const named = change === 'removed' && !!spec && !spec.elsewhere
    const folded = change === 'removed' && !named && !spec?.under && !oldOpen
    return (
      <div
        className={`row ${spec?.under ? 'current' : change}${chosen ? ' chosen' : ''}${marked ? ' marked' : ''}${pointed ? ' pointed' : ''}${pinned ? ' pinned' : ''}`}
        data-index={index}
        data-row={block.id}
        tabIndex={-1}
        role="group"
        aria-label={pinned ? `${name}, pinned above the code` : name}
        aria-keyshortcuts="c p"
        style={block.indent || block.marker ? ({ '--indent': block.indent + (block.marker ? 1 : 0) } as CSSProperties) : undefined}
      >
        {change !== 'same' &&
          (!opens ? (
            <span className="bar" title={spec?.under ? 'Text of the current spec' : names[change].replace(' block', '')} />
          ) : (
            <button className="bar" tabIndex={-1} title={change === 'changed' ? 'Changed. Click for the old text.' : 'Removed. Click for the text.'} aria-label={`${oldOpen ? 'Hide' : 'Show'} the old text`} aria-pressed={oldOpen} ref={old && change === 'changed' && !oldOpen ? holds(() => oldAndNew(old, block).words.map((w) => ({ ...w, text: w.text.replaceAll(hiddenMark, '') }))) : undefined} onClick={() => onToggle(block.id)} />
          ))}
        {children}
        <div className={`block is-${block.node.type}${block.marker ? ' item' : ''}`} data-side={spec?.elsewhere ? 'current' : side} data-marker={block.checked == null ? block.marker : undefined}>
          {block.checked != null && <Check checked={block.checked} />}
          {folded ? (
            <button className="gone" ref={holds(() => [plainText(block.node, true, false), ...shownAddresses(block.node)].join('\n'))} data-start={block.start} data-end={block.end} onClick={() => onToggle(block.id)}>Removed: {block.hidden ? 'hidden text' : block.text.replace(/\s+/g, ' ').slice(0, 80) || block.node.type}</button>
          ) : old && change === 'changed' && oldOpen ? (
            <OldAndNew before={old} after={block} />
          ) : (
            <BlockText block={block} c={context} />
          )}
        </div>
        {spec?.note && (
          <p className="spec-note">
            {spec.note}
            {named && opens && <> <button className="btn-link" aria-expanded={oldOpen} ref={oldOpen || !below ? undefined : holds(() => below.map((r) => r.block.text).join('\n'))} onClick={() => onToggle(block.id)}>{oldOpen ? 'Hide' : 'Show'} the current text</button></>}
          </p>
        )}
      </div>
    )
  },
  // The notes are new elements every time. Only blocks with notes draw again.
  (a, b) => !a.hasNotes && !b.hasNotes && a.row === b.row && a.index === b.index && a.context === b.context && a.oldOpen === b.oldOpen && a.chosen === b.chosen && a.marked === b.marked && a.pointed === b.pointed && a.pinned === b.pinned,
)

const compared = new WeakMap<Block, { before: Block; words: Words[]; code: boolean }>()
function oldAndNew(before: Block, after: Block) {
  const known = compared.get(after)
  if (known?.before === before) return known
  // The words can be the same when only the signs changed, such as a link or bold text.
  const signs = before.text === after.text
  // Addresses are only in the way when they are the same.
  const besides = besidesWords(before.node).join('\n') !== besidesWords(after.node).join('\n')
  const text = (b: Block) => (signs ? b.key.slice(b.key.indexOf(' ', 2) + 1) : plainText(b.node, true, besides, hiddenMark))
  const code = signs || after.node.type === 'code' || after.node.type === 'source' || after.node.type === 'table' || after.node.type === 'front'
  const result = { before, words: compareWords(text(before), text(after), code), code }
  compared.set(after, result)
  return result
}

/** The words, with the label from the style before what GitLab hides. */
const labelled = (text: string) => text.split(hiddenMark).map((part, i) => <Fragment key={i}>{i > 0 && <span className="hidden-text muted" />}{part}</Fragment>)

/** The old and the new words of one block. */
function OldAndNew({ before, after }: { before: Block; after: Block }) {
  const { words, code } = oldAndNew(before, after)
  const Tag = after.node.type === 'heading' ? (`h${after.node.depth}` as 'h1') : 'p'
  return (
    <Tag className={`words${code ? ' as-code' : ''}`} data-start={after.start} data-end={after.end}>
      {words.map((w, i) => (w.change === 'new' ? <ins key={i}>{labelled(w.text)}</ins> : w.change === 'removed' ? <del key={i}>{labelled(w.text)}</del> : <Fragment key={i}>{labelled(w.text)}</Fragment>))}
    </Tag>
  )
}
