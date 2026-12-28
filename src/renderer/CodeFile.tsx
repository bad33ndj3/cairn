import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount, useCairn } from './account'
import { BarTools } from './BarTools'
import { asNewLines, countLines, findLine, hunksOf, linesAround, pickLines, rowsOf, showMore, viewOf, type CodeRow, type Gap, type Hunk, type Range } from '../shared/code'
import { changesFromDiff, changesFromTexts, nearNew, splitLines } from '../shared/lines'
import { pathOf } from '../shared/order'
import { reasonsFor, type Lines as ReasonLines, type Reason } from '../shared/reading-order'
import { linesNow, placeOnLines, threadsByFile, type Placed } from '../shared/threads'
import { parseTree, plainText } from '../shared/blocks'
import type { Unit } from '../shared/find'
import type { ChangedFile, Draft, FileSizes, FileText, Problem, ReadingPlace, Side } from '../shared/types'
import { unseenLines } from '../shared/unseen'
import { StateCard } from './StateCard'
import { UnseenCard } from './UnseenCard'
import { CodeDiff, spotKey, type DiffHandle, type Layout, type Lines, type Spot } from './CodeDiff'
import { many, NearContext, useNear } from './near'
import { ReasonCard, TopReasons } from './ReadingOrder'
import { drawnUnits, unitOf, usePartlyDrawn, type Drawn } from './page-search'
import { lineName, selectorOf, useReview, type Target } from './review-context'
import { Composer, draftWords, ThreadCard, threadWords } from './Threads'

type Props = {
  file: ChangedFile
  /** Only what is new since the review of the user. */
  reviewed: boolean
  place?: ReadingPlace
  /** How far the page was scrolled when the user left it. Only when the user goes back. */
  scroll?: number
  /** Go here after opening. */
  target?: Target
  bar: ReactNode
  /** This page stands for all files with the same edit. `lines`: only the edit, for when the file cannot be read. */
  together?: { name: string; top: ReactNode; bottom: ReactNode; lines: ReactNode }
  onPlace(place: ReadingPlace): void
}

export { linesReady, WarmColors } from './CodeDiff'

/** What the search says about a file without lines on the page. */
const notSearched: Record<ReturnType<typeof viewOf>, string | undefined> = {
  lines: undefined,
  binary: 'This is not a text file, so it is not searched.',
  'too-large': 'The lines are not searched. Choose “Compare both versions” first.',
  generated: 'The lines are not searched. Choose “Show the changes” first.',
  moved: 'The text did not change, so it is not searched.',
  mode: 'The text did not change, so it is not searched.',
}
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
const linesText = (count: number) => `${count} ${count === 1 ? 'line' : 'lines'}`

export default function CodeFile(props: Props) {
  const { file, bar, target, reviewed } = props
  const { drafts, order } = useReview()
  const path = pathOf(file)
  const own = viewOf(file)
  // It only moved, but its text can be another one than the user reviewed.
  const view = reviewed && (own === 'moved' || own === 'mode') ? 'lines' : own
  const [chosen, setChosen] = useState(false)
  // Text that is not sent yet, the card the user asked for, and a place where the user was, are never behind a button.
  // Viewing a group counts for every file in it, so its lines are always on the page.
  const open = view === 'lines' || !!props.together || ((view === 'generated' || view === 'too-large') && (chosen || !!target || !!props.place || drafts.some((d) => d.kind === 'thread' && d.path === path)))
  if (open) return <Loaded {...props} />
  return (
    <div className="page">
      <div className="sheet-head">{bar}</div>
      <TopReasons reasons={reasonsFor(order, path).top} />
      <div className="doc empty" data-not-searched={notSearched[view]}>
        {reviewed && view === 'binary' && <p className="muted small">This file changed since your review. cairn shows all its changes here.</p>}
        <NoLines file={file} view={view} onOpen={() => setChosen(true)} />
      </div>
      <FileThreads file={file} />
    </div>
  )
}

/** All comments on a file that cairn does not show line by line. */
function FileThreads({ file }: { file: ChangedFile }) {
  const { snapshot, drafts } = useReview()
  const threads = threadsByFile(snapshot.threads, snapshot.files).byFile.get(pathOf(file)) ?? []
  const own = drafts.filter((d) => d.kind === 'thread' && d.path === pathOf(file))
  if (!threads.length && !own.length) return
  return (
    <section className="above" aria-label="Comments on this file">
      <h2>Comments on this file</h2>
      {threads.map((t) => <ThreadCard key={t.id} thread={t} where={t.place!.start ? capital(`${t.place!.side === 'old' ? 'old ' : ''}${lineName(t.place!.start, t.place!.end)}`) : 'On the whole file'} />)}
      {own.map((d) => <div className="card card-body" key={d.id}><Composer draft={d} label="Comment on the whole file" /></div>)}
    </section>
  )
}

function NoLines({ file, view, onOpen }: { file: ChangedFile; view: ReturnType<typeof viewOf>; onOpen(): void }) {
  if (view === 'binary') return <Binary file={file} />
  if (view === 'moved')
    return (
      <>
        <p>This file only moved. The text is the same.</p>
        <dl className="facts"><dt>Old path</dt><dd><code>{file.oldPath}</code></dd><dt>New path</dt><dd><code>{file.newPath}</code></dd></dl>
      </>
    )
  if (view === 'mode') return <p>Only the mode of this file changed, from <code>{file.modes![0]}</code> to <code>{file.modes![1]}</code>. The text is the same.</p>
  if (view === 'too-large')
    return (
      <StateCard icon="warn" tone="attention" head="GitLab does not show this diff, because it is too large." actions={<button className="btn" onClick={onOpen}>Compare both versions</button>}>
        <p>cairn can load both versions and compare them on this computer.</p>
      </StateCard>
    )
  const { added, removed } = countLines(changesFromDiff(file.diff))
  return (
    <>
      <p>This file is made by a program. {linesText(added)} added, {linesText(removed)} removed.</p>
      <button className="btn" onClick={onOpen}>Show the changes</button>
    </>
  )
}

const size = new Intl.NumberFormat('en-GB')
const pictures = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i

function Binary({ file }: { file: ChangedFile }) {
  const cairn = useCairn()
  const { snapshot } = useReview()
  const path = pathOf(file)
  const [sizes, setSizes] = useState<FileSizes>()
  const [problem, setProblem] = useState<Problem>()
  const load = async () => {
    setProblem(undefined)
    const answer = await cairn.sizes(snapshot.ref, snapshot.refs, path)
    if (answer.ok) setSizes(answer.value)
    else setProblem(answer.problem)
  }
  useEffect(() => void load(), [])
  const sides = [['old', 'Old version', file.oldPath, file.kind !== 'new'], ['new', 'New version', file.newPath, file.kind !== 'deleted']] as const
  return (
    <>
      <StateCard icon="skip" tone="muted" head="Binary file">
        <p>This is not a text file, so there are no lines to show. Compare the sizes and available previews below.</p>
      </StateCard>
      <div className="versions">
        {sides.map(([side, name, at, exists]) => (
          <figure key={side}>
            <figcaption><strong>{name}</strong> <span className="muted">{!exists ? 'None' : sizes?.[side] !== undefined ? `${size.format(sizes[side])} bytes` : problem ? 'Size unknown' : 'Loading'}</span></figcaption>
            {exists && pictures.test(at) && <Picture side={side} path={path} at={at} name={name} />}
          </figure>
        ))}
      </div>
      {problem && <><p className="problem" role="alert">{problem.message}</p><button className="btn" onClick={load}>Try again</button></>}
    </>
  )
}

function Picture({ side, path, at, name }: { side: Side; path: string; at: string; name: string }) {
  const cairn = useCairn()
  const { snapshot } = useReview()
  const [data, setData] = useState<string>()
  const [failed, setFailed] = useState('')
  useEffect(() => {
    void cairn.image(snapshot.ref, snapshot.refs, path, side, `/${at.split('/').map(encodeURIComponent).join('/')}`).then((a) => (a.ok ? setData(a.value) : setFailed(a.problem.message)))
  }, [])
  if (failed) return <p className="no-picture">{failed}</p>
  return data ? <img className="picture" src={data} alt={name} /> : <p className="muted small" role="status">The picture is loading.</p>
}

function Loaded(props: Props) {
  const cairn = useCairn()
  const { file, bar, reviewed, together } = props
  const { snapshot, drafts, order } = useReview()
  const path = pathOf(file)
  const [source, setSource] = useState<FileText>()
  const [problem, setProblem] = useState<Problem>()
  const load = useCallback(async () => {
    setProblem(undefined)
    const answer = await cairn.file(snapshot.ref, snapshot.refs, path, reviewed)
    if (answer.ok) setSource(answer.value)
    else setProblem(answer.problem)
  }, [])
  useEffect(() => void load(), [])

  // A comment on a version we did not see before. Ask what changed since.
  const asked = useRef(new Set<string>())
  const own = snapshot.threads.filter((t) => t.place && (t.place.newPath === file.newPath || t.place.oldPath === file.oldPath))
  const unknown = source && [...own.map((t) => t.place!.head), ...drafts.filter((d) => d.path === path).map((d) => d.head!)].find((head) => head !== snapshot.refs.head && !Object.hasOwn(source.since, head) && !asked.current.has(head))
  useEffect(() => {
    if (!unknown) return
    asked.current.add(unknown)
    void cairn.file(snapshot.ref, snapshot.refs, path, reviewed).then((a) => a.ok && setSource((s) => s && { ...s, since: a.value.since }))
  }, [unknown])

  if (source) return <Sheet {...props} source={source} />
  return (
    <div className="page">
      <div className="sheet-head">{bar}</div>
      {problem ? (
        <>
          {together?.top}
          <TopReasons reasons={reasonsFor(order, path).top} />
          <div className="doc empty" role="alert" data-not-searched="This file did not load, so its text is not searched.">
            <p>{problem.kind === 'offline' ? 'This file needs a connection, because it was never fetched before.' : problem.message}</p>
            <button className="btn" onClick={load}>Try again</button>
          </div>
          {together?.lines}
          {together?.bottom}
        </>
      ) : (
        <>
          {together?.top}
          {/* The changed lines are here already. Who marks the group now, saw them. */}
          {together?.lines}
          <div className="doc empty" data-not-searched="The file is loading."><p className="muted" role="status">The file is loading.</p></div>
        </>
      )}
    </div>
  )
}

/** A reason of the author, directly above its lines. Escape goes from here to the first one. */
const LineReason = ({ id, at }: { id: number; at: ReasonLines & { reason: Reason } }) => (
  <div data-reason={id} data-at={spotKey('new', at.start)} tabIndex={-1}><ReasonCard reason={at.reason} at={at} /></div>
)

const arrows = {
  // From the edge of the code that gets longer, into the hidden lines.
  below: 'M3 2.5h10M8 5.5v8M4.5 10 8 13.5l3.5-3.5',
  above: 'M3 13.5h10M8 10.5v-8M4.5 6 8 2.5 11.5 6',
  all: 'M8 2v12M5 5l3-3 3 3M5 11l3 3 3-3',
}
const Arrow = ({ to }: { to: keyof typeof arrows }) => <svg viewBox="0 0 16 16" aria-hidden><path d={arrows[to]} /></svg>

/** Stands for unchanged lines that are not on the page. The small buttons stand under the line numbers, each beside the code that it makes longer. */
function HiddenLines({ count, first, last, onShow }: { count: number; first: boolean; last: boolean; onShow(where: 'above' | 'below' | 'all'): void }) {
  const steps = count > 10 ? (['below', 'above'] as const).filter((where) => !(where === 'below' ? first : last)) : []
  const words = `${count} unchanged ${count === 1 ? 'line' : 'lines'}`
  return (
    <div className="gap">
      {/* The title is also the name. With a label next to it, a screen reader says the same words twice. */}
      {steps.map((where) => (
        <button key={where} className="gap-step" title={`Show 10 lines ${where}`} onClick={() => onShow(where)}><Arrow to={where} /></button>
      ))}
      <button className="gap-all" aria-label={`Show ${steps.length ? 'all ' : ''}${words}`} onClick={() => onShow('all')}>{!steps.length && <Arrow to="all" />}<span aria-hidden>{words}</span></button>
    </div>
  )
}

/** The unchanged lines that the user asked for, by account. They stay until cairn closes, also when the user reads another file in between. */
const asked = new Map<string, Range[]>()

const wideWindow = matchMedia('(min-width: 1201px)')
/**
 * The layout of a wide window is remembered. A narrow window opens every file inline,
 * and what the user chooses there says nothing about a wide window.
 */
function useLayout() {
  const [wide, setWide] = useState(wideWindow.matches)
  const [preferred, setPreferred] = useState<Layout>(() => (localStorage.getItem('layout') === 'unified' ? 'unified' : 'split'))
  const [narrow, setNarrow] = useState<Layout>('unified')
  useEffect(() => {
    const change = () => setWide(wideWindow.matches)
    wideWindow.addEventListener('change', change)
    return () => wideWindow.removeEventListener('change', change)
  }, [])
  const choose = (layout: Layout) => {
    if (!wide) return setNarrow(layout)
    localStorage.setItem('layout', layout)
    setPreferred(layout)
  }
  return [wide ? preferred : narrow, choose] as const
}

function Sheet({ file, reviewed, place, scroll, target, bar, together, onPlace, source }: Props & { source: FileText }) {
  const account = useAccount()
  const { snapshot, drafts, begin, write, words, order } = useReview()
  const path = pathOf(file)
  const { head, base } = snapshot.refs
  const before = source.old ?? ''
  const after = source.new ?? ''
  const [chosenLayout, setLayout] = useLayout()
  // One version has nothing to stand beside.
  const single = source.old === undefined || source.new === undefined
  const layout = single ? 'unified' : chosenLayout
  const diff = useRef<DiffHandle>(null)

  const texts = useMemo(() => ({ old: splitLines(before), new: splitLines(after) }), [before, after])
  // The lines of GitLab lead. Only without them, cairn compares by itself.
  const changes = useMemo(() => (file.diff && !reviewed ? changesFromDiff(file.diff) : changesFromTexts(before, after)), [file.diff, before, after])

  const start = useMemo(() => {
    const at = place && findLine(texts[place.side], place)
    return at && { place: at, lines: asNewLines(changes, at.side, at.startLine, at.endLine) }
  }, [])
  const own = useMemo(() => threadsByFile(snapshot.threads, snapshot.files).byFile.get(path) ?? [], [snapshot.threads, snapshot.files, path])
  const near = useNear(own.length > many, useRef(null), () => new Set(target && 'thread' in target ? [target.thread] : []))
  /** Unchanged lines that the user wants to see. */
  const id = JSON.stringify([account, snapshot.ref, head, path, reviewed])
  const lineSide = target && 'line' in target ? (target.side ?? 'new') : 'new'
  const line = target && 'line' in target ? Math.max(1, Math.min(target.line, texts[lineSide].length)) : undefined
  const [more, setMore] = useState<Range[]>(() => [...(asked.get(id) ?? []), ...(start?.lines ? [linesAround(...start.lines)] : []), ...(line ? [linesAround(line, line)] : [])])
  const show = (range: Range) => {
    asked.set(id, [...(asked.get(id) ?? []), range])
    setMore((now) => [...now, range])
  }

  const why = useMemo(() => reasonsFor(order, path, texts.new.length), [order, texts])
  const unseen = useMemo(() => unseenLines(before, after, changes), [changes, after])

  // Every thread and every unsent text gets a place. What has none, stands above the diff.
  const { at, marked, pointed, above, lost, shown } = useMemo(() => {
    const at = new Map<string, { threads: Placed[]; drafts: Draft[] }>()
    const marked = new Set<string>()
    const pointed = new Set<string>()
    // The author wants the user to see these lines, so they are never behind a button.
    const shown: Range[] = [...more, ...why.beside.map((b) => linesAround(b.start, b.end))]
    for (const b of why.beside) for (let i = b.start; i <= b.end; i++) pointed.add(spotKey('new', i))
    const put = (side: Side, start: number, end: number) => {
      const lines = asNewLines(changes, side, start, end)
      if (lines) shown.push(linesAround(...lines))
      const key = spotKey(side, end)
      return at.get(key) ?? (at.set(key, { threads: [], drafts: [] }), at.get(key)!)
    }
    const mark = (side: Side, start: number, end: number) => {
      for (let i = start; i <= end; i++) marked.add(spotKey(side, i))
    }
    const placed = placeOnLines(own, head, source)
    for (const p of placed) {
      if (p.top) continue
      put(p.side, p.start, p.end).threads.push(p)
      if (!p.thread.resolved) mark(p.side, p.start, p.end)
    }
    const lost: Draft[] = []
    for (const d of drafts) {
      if (d.kind !== 'thread' || d.path !== path) continue
      const now = !d.start ? 'file' : linesNow(head, source, { side: d.side!, start: d.start!, end: d.end!, head: d.head! })
      if (typeof now === 'string') {
        lost.push(d)
        continue
      }
      put(d.side!, now.start, now.end).drafts.push(d)
      mark(d.side!, now.start, now.end)
    }
    return { at, marked, pointed, above: placed.filter((p) => p.top), lost, shown }
  }, [snapshot.threads, drafts, source, changes, more, why])

  // Most of the time, a new comment changes nothing about the lines. Then they stay the same objects.
  const lines = useRef<{ hunks: Hunk[]; gaps: (Gap | undefined)[]; rows: ReturnType<typeof rowsOf>; key: string }>(undefined)
  const { hunks, gaps, rows } = useMemo(() => {
    const next = hunksOf(changes, texts.old.length, texts.new.length, shown)
    const key = next.hunks.map((h) => `${h.new},${h.newCount},${h.oldCount}`).join()
    if (lines.current?.key !== key) lines.current = { ...next, rows: rowsOf(next.hunks, texts.old, texts.new), key }
    return lines.current
  }, [changes, texts, shown])

  /** The field where the user writes now. Shift and click gives it more lines. */
  const writing = useRef<string>(undefined)
  const refocus = useRef<string>(undefined)
  const [said, setSaid] = useState('')
  const comment = useCallback((lines: Lines) => {
    if (lines.side === 'old' && reviewed) return setSaid('You cannot comment on these old lines here. Choose All changes, or comment on a new line.')
    setSaid('')
    begin({ kind: 'thread', path, ...lines, head, base })
  }, [path, head, base, begin])
  const extend = (row: number) => {
    const draft = drafts.find((d) => d.id === writing.current && d.head === head && d.base === base && !d.pending)
    if (!draft) return false
    const find = (line: number) => rows.findIndex((r) => r[draft.side!] === line)
    const [first, end] = [find(draft.start!), find(draft.end!)]
    const lines = pickLines(rows, row < first ? end : first, row, draft.side)
    if (!lines) return true
    refocus.current = draft.id
    void write(draft.id, words(draft.id), { start: lines.start, end: lines.end })
    return true
  }
  // The field moved to another line. The user goes on writing there.
  useLayoutEffect(() => {
    if (!refocus.current) return
    const d = drafts.find((d) => d.id === refocus.current)
    diff.current?.show(`[data-draft="${CSS.escape(refocus.current)}"] textarea`, d && { side: d.side!, line: d.end! })
    refocus.current = undefined
  }, [drafts])

  useEffect(() => {
    if (!target) return
    if ('line' in target) return line ? diff.current?.go({ side: lineSide, line }) : undefined
    const key = [...at].find(([, n]) => ('thread' in target ? n.threads.some((p) => p.thread.id === target.thread) : n.drafts.some((d) => d.id === target.draft)))?.[0].split(':')
    diff.current?.show(selectorOf(target), key && { side: key[0] as Side, line: Number(key[1]) }, target)
  }, [target])

  // The search knows every line and every comment, also the ones that are not drawn.
  const allLines = useRef<{ changes: typeof changes; texts: typeof texts; rows: CodeRow[]; units: Unit[] }>(undefined)
  const box = useRef<HTMLDivElement>(null)
  /** Where a thread, a field or a reason stands. */
  const lineOf = (key: string): Spot | undefined => {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
    if (kind === 'old' || kind === 'new') return { side: kind, line: Number(id) }
    if (kind === 'reason') return why.beside[Number(id)] && { side: 'new', line: why.beside[Number(id)].start }
    const found = [...at].find(([, n]) => n.threads.some((p) => p.thread.id === id || drafts.some((d) => d.id === id && d.threadId === p.thread.id)) || n.drafts.some((d) => d.id === id))
    return found && lineOf(found[0])
  }
  const drawnTop = () => drawnUnits(box.current!.querySelector('.code-top, .doc') ?? document.createElement('div'))
  const drawnBottom = () => (together ? drawnUnits(box.current!.querySelector('.code-bottom') ?? document.createElement('div')).map((u) => ({ ...u, key: `bottom ${u.key}` })) : [])
  usePartlyDrawn({
    units: () => {
      if (allLines.current?.changes !== changes || allLines.current.texts !== texts) {
        const every = rowsOf(hunksOf(changes, texts.old.length, texts.new.length, [[1, texts.new.length]]).hunks, texts.old, texts.new)
        allLines.current = { changes, texts, rows: every, units: every.map((r) => ({ key: spotKey(r.side, r[r.side]!), text: r.text })) }
      }
      const { rows: every, units } = allLines.current
      const draftUnit = (d: Draft): Unit => ({ key: `draft:${d.id}`, text: draftWords(d, words(d.id)) })
      // What stands above and below a line. A comment can name an unchanged line by its old number.
      const around = new Map<number, { above: Unit[]; below: Unit[] }>()
      const put = (side: Side, line: number, where: 'above' | 'below', more: Unit[]) => {
        const row = every.findIndex((r) => r[side] === line)
        const own = around.get(row) ?? { above: [], below: [] }
        own[where].push(...more)
        around.set(row, own)
      }
      why.beside.forEach((b, i) => put('new', b.start, 'above', [{ key: `reason:${i}`, text: plainText(parseTree(b.reason.text)) }]))
      for (const [key, here] of at) {
        const { side, line } = lineOf(key)!
        put(side, line, 'below', [
          ...here.threads.flatMap(({ thread }) => [{ key: `thread:${thread.id}`, text: threadWords(thread, snapshot.me.id) }, ...drafts.filter((d) => d.threadId === thread.id).map(draftUnit)]),
          ...here.drafts.map(draftUnit),
        ])
      }
      return [...drawnTop().map(unitOf), ...units.flatMap((u, i) => (around.has(i) ? [...around.get(i)!.above, u, ...around.get(i)!.below] : u)), ...drawnBottom().map(unitOf)]
    },
    drawn: () => {
      // The library keeps what stands below a line, also when that line is not drawn.
      const below = [...box.current!.querySelectorAll<HTMLElement>('.code-notes')].flatMap((notes) => drawnUnits(notes)).filter((u) => u.parts.some((p) => p.getClientRects().length))
      return [...drawnTop(), ...(diff.current?.drawn() ?? []).map(({ spot, element }): Drawn => ({ key: spotKey(spot.side, spot.line), parts: [element] })), ...below, ...drawnBottom()]
    },
    bring: (key) => {
      const spot = lineOf(key)
      if (!spot) return true
      if (!rows.some((r) => r[spot.side] === spot.line)) return show(linesAround(spot.line, spot.line)), false
      diff.current?.reveal(spot)
      return !!diff.current
    },
  })

  const deleted = source.new === undefined
  const nameLines = (side: Side, start: number, end: number) => `${side === 'old' && !deleted ? 'old ' : ''}${lineName(start, end)}`
  const noteText = file.noLines ? 'GitLab cannot place a comment on the lines of this file. It will show this comment at the file, and the text will name the lines. cairn shows it here.' : undefined
  const composer = (d: Draft, warning?: string) => {
    // On the page of a group, the user must know which file gets the comment.
    const name = `${nameLines(d.side!, d.start!, d.end!)}${together ? ` of ${path}` : ''}`
    return (
      <div
        className="card card-body"
        key={d.id}
        data-index=""
        tabIndex={-1}
        // The field gives the focus back when it closes. Here that is the line.
        onFocus={(event) => event.target === event.currentTarget && diff.current?.keep({ side: d.side!, line: d.end! })}
      >
        <p className="muted small">{d.pending ? capital(name) : `New thread on ${name}`}</p>
        <Composer draft={d} label={`Comment on ${name}`} notice={noteText} warning={warning} quoteForFile={texts[d.side!].slice(d.start! - 1, d.end!).join('\n').slice(0, 2000)} />
      </div>
    )
  }

  const reveal = (gap: Gap, where: 'above' | 'below' | 'all', last: boolean) => {
    // The lines that the user reads stay where they are. New ones come at the other side of the button.
    const up = where === 'above' || (where === 'all' && gap.new === 1 && !last)
    diff.current?.keep({ side: 'new', line: up ? gap.new + gap.count : gap.new - 1 })
    show(showMore(gap, where))
  }
  const gapRow = (gap: Gap, first: boolean, last: boolean) => <HiddenLines count={gap.count} {...{ first, last }} onShow={(where) => reveal(gap, where, last)} />

  // What stands below a line.
  const notes = new Map<string, ReactNode>()
  for (const [key, { threads, drafts }] of at) {
    const last = threads[threads.length - 1]
    const again = last && { side: last.side, start: last.start, end: last.end }
    notes.set(key, (
      <div className="line-notes">
        {threads.map((p) => (
          <ThreadCard key={p.thread.id} thread={p.thread} where={p.start !== p.end || (p.side === 'old' && !deleted) ? capital(nameLines(p.side, p.start, p.end)) : undefined} />
        ))}
        {drafts.map((d) => composer(d))}
        {again && !drafts.some((d) => !d.pending && d.side === again.side && d.start === again.start && d.end === again.end) && <button className="btn-small" onClick={() => (diff.current?.userMoves(), comment(again))}>New thread</button>}
      </div>
    ))
  }
  // The user reads a reason before its lines, so it stands below the line before them. Line 1 has no line before it.
  const reasonsAbove = new Map<number, ReactNode[]>()
  why.beside.forEach((b, i) => reasonsAbove.set(b.start, [...(reasonsAbove.get(b.start) ?? []), <LineReason key={i} id={i} at={b} />]))
  for (const [start, cards] of reasonsAbove) {
    if (start > 1) notes.set(spotKey('new', start - 1), <>{notes.get(spotKey('new', start - 1))}<div className="line-notes">{cards}</div></>)
  }
  for (const [i, gap] of gaps.entries()) {
    if (!gap || i === 0 || i === gaps.length - 1) continue
    const key = layout === 'split' ? spotKey('old', gap.old - 1) : spotKey('new', gap.new - 1)
    notes.set(key, <>{notes.get(key)}{gapRow(gap, false, false)}</>)
  }

  const kind = reviewed ? (source.old === undefined ? 'This file is new since your review.' : deleted ? 'Deleted since your review. This is the text as you reviewed it.' : 'Compared with the text that you reviewed.') : {
    new: 'New file. There is no old text to compare it with.',
    deleted: 'Deleted file. This is the text as it was.',
    renamed: `Was ${file.oldPath}.`,
    changed: '',
  }[file.kind]
  const top = (
    <>
      {together?.top}
      <TopReasons
        reasons={why.top}
        beside={why.beside.map((b, i) => ({ name: lineName(b.start, b.end), level: b.reason.level, go: () => diff.current?.show(`[data-reason="${i}"]`, { side: 'new', line: b.start }) }))}
      />
      {kind && <p className="muted small kind">{kind}</p>}
      <UnseenCard path={path} lines={unseen} go={(line) => diff.current?.go({ side: 'new', line })} />
      {(above.length > 0 || lost.length > 0) && (
        <section className="above" aria-label="Comments without a line in this diff">
          <h2>Comments without a line in this diff</h2>
          {lost.map((d) => composer(d, !d.start ? undefined : reviewed && d.side === 'old' ? `You wrote this on ${nameLines(d.side, d.start, d.end!)}. Choose All changes to see it there.` : `The lines of this comment changed after you wrote it (${nameLines(d.side!, d.start!, d.end!)}). Your text is safe. GitLab will place it on the version you read then.`))}
          {above.map((p) => (
            <div className="outdated" key={p.thread.id}>
              <ThreadCard thread={p.thread} where={p.top === 'file' ? 'On the whole file' : p.top === 'old-text' ? `On ${nameLines(p.side, p.start, p.end)}. Choose All changes to see it there` : `Outdated thread${p.start ? `, ${nameLines(p.side, p.start, p.end)} of the version it was written on` : ''}`} />
            </div>
          ))}
        </section>
      )}
      {gaps.length > 1 && gaps[0] && gapRow(gaps[0], true, false)}
      {reasonsAbove.has(1) && <div className="line-notes">{reasonsAbove.get(1)}</div>}
    </>
  )
  const end = gaps[gaps.length - 1]
  // The other view has other old lines. There the nearest new line counts.
  const keepPlace = (p: ReadingPlace) => onPlace(p.side === 'old' ? { ...p, near: nearNew(changes, p.startLine) } : p)

  return (
    <div
      ref={box}
      className="code-page"
      data-testid="page"
      role="region"
      aria-label={together ? `${together.name}, shown in ${path}` : path}
      onFocus={(event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>('[data-draft]')?.dataset.draft
        if (id) writing.current = id
      }}
      onPointerDown={(event) => {
        if (!event.shiftKey && !(event.target as HTMLElement).closest('[data-draft]')) writing.current = undefined
      }}
    >
      <div className="sheet-head">
        <BarTools value={{
          extra: !single && <>
            <div className="choice" role="group" aria-label="Layout">
              <button className="btn-small" aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>Side by side</button>
              <button className="btn-small" aria-pressed={layout === 'unified'} onClick={() => setLayout('unified')}>Inline</button>
            </div>
            {changes.length > 0 && <button className="btn-small" onClick={() => diff.current?.nextChange()}>Next change</button>}
          </>,
          keys: <button className="btn-small keys-button" popoverTarget="keys">Keys</button>,
        }}>{bar}</BarTools>
      </div>
      {rows.length ? (
        <NearContext value={near}><CodeDiff
          ref={diff}
          {...{ path, before, after, hunks, rows, layout, notes, marked, pointed, top }}
          digits={String(Math.max(texts.old.length, texts.new.length)).length}
          onPlace={keepPlace}
          bottom={<>{end && gapRow(end, false, true)}{together?.bottom}</>}
          place={target ? undefined : start?.place}
          scroll={scroll}
          onComment={comment}
          onExtend={extend}
        /></NearContext>
      ) : (
        <div className="doc empty">
          {top}
          <p className="muted">{before || after ? 'The text of this file is the same.' : 'This file is empty.'}</p>
          {end && before && after && <button className="btn" onClick={() => show([1, texts.new.length])}>Show the text</button>}
        </div>
      )}
      <div className="said" role="status">{said}</div>
    </div>
  )
}
