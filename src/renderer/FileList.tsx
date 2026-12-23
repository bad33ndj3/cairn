import { useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { fileGroups, largeReviewThreshold, visibleCount } from '../shared/file-groups'
import { cutStart, fileRow, walked } from '../shared/file-row'
import { pathOf, shortName } from '../shared/order'
import type { OrderedFile } from '../shared/reading-order'
import { filesIn, listRows, type SameEdit, type SameEdits } from '../shared/same-edit'
import { Count } from './FileTree'
import { groupTitle } from './SameEdit'

type Tip = { path: string; text: string; left: number; top?: number; bottom?: number }

/** What the list knows about a file besides the reading order. */
export type FileFacts = {
  viewed(path: string): boolean
  /** Viewed on the page of its group, not opened. */
  same(path: string): boolean
  /** Changed since the user viewed it. */
  changed(path: string): boolean
  threads(path: string): number
  comments(path: string): boolean
  pending(path: string): boolean
  notSent(path: string): boolean
}

/**
 * The reading order as a trail of stones. Each group is its own trail.
 * The browser's `title` does not show on keyboard focus, so the list draws its own tooltip.
 */
export function FileList({ files, total, preview, current, together, edits, explained, facts, onOpen }: {
  files: OrderedFile[]
  preview: boolean
  total: number
  /** The path of the open file. */
  current?: string
  /** The page of its group is open, not the file itself. */
  together: boolean
  edits: SameEdits
  /** The order comes from the description, so a file without a reason is not explained. */
  explained: boolean
  facts: FileFacts
  onOpen(path: string, together?: boolean): void
}) {
  const large = total > largeReviewThreshold
  const groups = fileGroups(files, explained, large)
  const active = groups.find((g) => g.files.some((f) => pathOf(f.file) === current)) ?? groups[0]
  const [folds, setFolds] = useState(new Map<string, boolean>())
  const [expanded, setExpanded] = useState(new Set<string>())
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const needle = large ? query.trim().toLowerCase() : ''
  const filters = [
    { name: 'Unviewed', fits: (f: OrderedFile) => !facts.viewed(pathOf(f.file)) },
    { name: 'Comments', fits: (f: OrderedFile) => facts.comments(pathOf(f.file)) },
    { name: 'High risk', fits: (f: OrderedFile) => f.level === 'high' },
  ]
  const selected = large && filters.find((f) => f.name === filter)
  const filtering = !!(needle || selected)
  const matches = (entry: OrderedFile) => (!selected || selected.fits(entry)) && pathOf(entry.file).toLowerCase().includes(needle)
  // Reopen the current step when Viewed, next or a search leads to another file.
  useEffect(() => {
    if (active?.fold && current) setFolds(new Map())
  }, [current])
  const [tip, setTip] = useState<Tip>()
  const id = useId()
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined)
  const own = useRef<HTMLDivElement>(null)

  const show = (row: HTMLElement, text: string) => {
    clearTimeout(leave.current)
    const box = row.getBoundingClientRect()
    // Near the bottom of the window the tooltip stands above the row.
    const above = box.bottom > window.innerHeight - 160
    setTip({ path: row.dataset.path!, text, left: box.left, ...(above ? { bottom: window.innerHeight - box.top } : { top: box.bottom }) })
  }
  const hide = () => {
    clearTimeout(leave.current)
    setTip(undefined)
  }
  // The pointer may move from the row onto the tooltip, to select its text.
  const hideSoon = () => {
    clearTimeout(leave.current)
    leave.current = setTimeout(() => setTip(undefined), 150)
  }
  useEffect(() => () => clearTimeout(leave.current), [])
  // The tooltip stands where the row was. When the list scrolls, it goes.
  useEffect(() => {
    if (!tip) return
    const scroller = preview ? own.current : own.current?.closest('.rail')
    const close = (event: KeyboardEvent) => event.key === 'Escape' && hide()
    scroller?.addEventListener('scroll', hide, { passive: true })
    document.addEventListener('keydown', close, true)
    return () => {
      scroller?.removeEventListener('scroll', hide)
      document.removeEventListener('keydown', close, true)
    }
  }, [tip?.path])

  /** One row for all files with the same edit. */
  const groupRow = (group: SameEdit, entry: OrderedFile, nested: boolean) => {
    const { first, paths, kind, lines } = group
    const done = paths.filter(facts.viewed).length
    const isCurrent = together && first === current
    const threads = paths.reduce((sum, p) => sum + facts.threads(p), 0)
    const changed = lines.filter((line) => line[0] !== '\\').length
    const words = `${groupTitle(group)}\n${paths.slice(0, 3).join('\n')}\nand ${paths.length - 3} more`.replace('\nand 0 more', '')
    const stone = isCurrent ? 'current' : done === paths.length ? 'viewed' : entry.level === 'skip' ? 'skip' : 'plain'
    return (
      <li key={`group ${first}`}>
        <button
          className={`file stone-row same-row${done === paths.length ? ' viewed' : ''}`}
          data-group={first}
          data-path={`group ${first}`}
          aria-current={isCurrent ? 'page' : undefined}
          aria-describedby={tip?.path === `group ${first}` ? id : undefined}
          onClick={() => { hide(); onOpen(first, true) }}
          onFocus={(event) => event.currentTarget.matches(':focus-visible') && show(event.currentTarget, words)}
          onBlur={hide}
          onMouseEnter={(event) => show(event.currentTarget, words)}
          onMouseLeave={hideSoon}
        >
          <span className={`stone stone-${stone}`} aria-hidden />
          <span className={nested ? 'unseen' : 'file-number'}><span className="unseen">{done === paths.length ? 'Viewed, ' : 'Not viewed, '}</span>{entry.number}</span>
          <span className="file-lines">
            <span className="name">{groupTitle(group)}</span>
            {done > 0 && done < paths.length && <span className="second">{done} of {paths.length} viewed</span>}
            {paths.some(facts.changed) && <span className="file-changed">Changed since you viewed it</span>}
          </span>
          <span className="file-end">
            {kind === 'edit' && <span className="muted">{changed} {changed === 1 ? 'line' : 'lines'}</span>}
            {threads > 0 && <Count n={threads} />}
          </span>
        </button>
      </li>
    )
  }

  const row = (entry: OrderedFile, at: number, list: boolean[], nested: boolean, member = false) => {
    const path = pathOf(entry.file)
    const seen = facts.viewed(path)
    const same = seen && facts.same(path)
    const word = edits.beside(path)?.word
    const isCurrent = !together && path === current
    const r = fileRow({ path, level: entry.level, reasons: entry.reasons, viewed: seen, same, current: isCurrent })
    const threads = facts.threads(path)
    const onFocus = (event: FocusEvent<HTMLButtonElement>) => event.currentTarget.matches(':focus-visible') && show(event.currentTarget, r.tip)
    const onEnter = (event: MouseEvent<HTMLButtonElement>) => show(event.currentTarget, r.tip)
    return (
      <li key={path}>
        <button
          className={`file stone-row${seen ? ' viewed' : ''}${walked(list, at) ? ' walked' : ''}${member ? ' member' : ''}`}
          data-path={path}
          aria-current={isCurrent ? 'page' : undefined}
          aria-describedby={tip?.path === path ? id : undefined}
          onClick={() => { hide(); onOpen(path) }}
          onFocus={onFocus}
          onBlur={hide}
          onMouseEnter={onEnter}
          onMouseLeave={hideSoon}
        >
          <span className={`stone stone-${r.stone}`} aria-hidden />
          <span className={nested ? 'unseen' : 'file-number'}>
            <span className="unseen">{seen ? 'Viewed, ' : 'Not viewed, '}</span>
            {entry.number}
          </span>
          <span className="file-lines">
            <span className="name">{r.name}</span>
            {(!nested || (entry.heading && !entry.shared)) && <span className={`second ${r.second.kind}`}>{r.second.text}</span>}
            {explained && !entry.reasons.length && <span className="unseen"> not explained</span>}
            {/* Many of these files can have the same name. */}
            {nested && entry.shared && (word || member) && <span className="second folder">{cutStart(shortName(path).folder || 'repository root')}</span>}
            {same && <span className="second">Viewed as the same edit</span>}
            {facts.changed(path) && <span className="file-changed">Changed since you viewed it</span>}
            {facts.pending(path) && <span className="file-changed">Pending</span>}
            {facts.notSent(path) && <span className="file-changed">Not sent</span>}
          </span>
          <span className="file-end">
            {word && word !== 'apart' && <span className="differs">{word}</span>}
            {/* New files are common; the page says it. Deleted and renamed change what the user reads. */}
            {(entry.file.kind === 'deleted' || entry.file.kind === 'renamed') && <span className="kind">{entry.file.kind}</span>}
            {preview && !r.risk && entry.level && <span className="muted">{entry.level}</span>}
            {r.risk && <span className={`risk risk-${r.risk}`}>{r.risk}</span>}
            {threads > 0 && <Count n={threads} />}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div ref={own} className="file-list">
      {large && (
        <div className="file-filters" role="group" aria-label="Filter files">
          <input type="text" aria-label="Filter by file name" placeholder="Filter files" value={query} onChange={(e) => setQuery(e.target.value)} />
          {filters.map(({ name, fits }) => (
            <button key={name} aria-pressed={name === filter} onClick={() => setFilter(filter === name ? '' : name)}>
              {name} {files.filter(fits).length}
            </button>
          ))}
        </div>
      )}
      {filtering && !files.some(matches) && <p role="status">No files match. <button className="btn-link" onClick={() => { setFilter(''); setQuery('') }}>Clear filters</button></p>}
      {groups.map((group) => {
        const { key, name, files: all, fold, reason } = group
        const hits = filtering ? all.filter(matches) : all
        if (!hits.length) return
        const open = !fold || filtering || (folds.get(key) ?? group === active)
        // A file that needs the eyes of the user is never only a part of a group.
        const rows = listRows(hits, edits, (path) => (!together && path === current) || facts.threads(path) > 0 || facts.pending(path) || facts.notSent(path))
        const limit = !fold || filtering || expanded.has(key) ? rows.length
          : Math.max(visibleCount({ ...group, files: rows.map((r) => r.entry) }, current), rows.findLastIndex((r) => r.member || edits.beside(pathOf(r.entry.file))?.word === 'differs') + 1)
        const list = rows.slice(0, limit)
        const more = filesIn(rows.slice(limit))
        const seen = list.map((r) => (r.group ? r.group.paths.every(facts.viewed) : facts.viewed(pathOf(r.entry.file))))
        const done = all.filter((f) => facts.viewed(pathOf(f.file))).length
        const high = all.filter((f) => f.level === 'high').length
        const skip = all.every((f) => f.level === 'skip')
        const stone = done === all.length ? 'viewed' : group === active ? 'current' : skip ? 'skip' : 'plain'
        return (
          <section key={key} aria-label={preview && key === 'flat' ? 'Files in order' : name} className={fold ? 'file-step' : undefined}>
            {fold ? (
              <h2>
                <button className="step-head" aria-expanded={open} disabled={filtering} onClick={() => setFolds(new Map(folds).set(key, !open))}>
                  <svg className="step-arrow" viewBox="0 0 24 24" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                  <span className={`stone stone-${stone}`} aria-hidden />
                  <span className="step-name">{name}{reason && <span className="step-reason">{reason}</span>}</span>
                  {high ? <span className="risk-high">{high} high</span> : skip && <span className="muted">skip</span>}
                  <span className="muted">{done}/{all.length}</span>
                </button>
              </h2>
            ) : <h2>{name}</h2>}
            {open && (
              <>
                <ul className="trail">{list.map((r, at) => (r.group ? groupRow(r.group, r.entry, !!fold) : row(r.entry, at, seen, !!fold, r.member)))}</ul>
                {more > 0 && (
                  <button className="btn-link more-files" onClick={() => setExpanded(new Set(expanded).add(key))}>
                    Show {more} more {more === 1 ? 'file' : 'files'} in this {reason ? 'step' : 'folder'}
                  </button>
                )}
              </>
            )}
          </section>
        )
      })}
      {/* In the body, outside the root: find on page watches the root, and a tooltip is not text of the page. */}
      {tip && createPortal(
        <div
          id={id}
          role="tooltip"
          className="file-tip"
          style={{ left: tip.left, top: tip.top, bottom: tip.bottom }}
          onMouseEnter={() => clearTimeout(leave.current)}
          onMouseLeave={hideSoon}
        >
          {tip.text}
        </div>,
        document.body,
      )}
    </div>
  )
}
