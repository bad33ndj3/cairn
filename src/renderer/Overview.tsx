import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { keyOf, linkOf, onlyGitLabCom, parseLink } from '../shared/link'
import {
  ago, countFilters, filters, fits, groupNames, inScope, listLine, needsYou, needWords, projectsOf, retryIn, scopeNames, scopes, shortRef, statusWords,
  type Filter, type Group, type Scope, type Status,
  listEvery,
} from '../shared/overview'
import { blocksOf, inBlocks, isOld, since, splitTitle, type Block, type Row } from '../shared/list-rows'
import type { Overview as Answer, OverviewItem, Problem } from '../shared/types'
import { StateCard } from './StateCard'
import { Avatar } from './Threads'
import { useScreenFacts } from './facts'

const shown: Group[] = ['review', 'yours', 'author']
// The last list stays while the user reads a review. With 50 merge requests a check takes seconds, so the start screen shows it at once.
let last: Answer | undefined
let lastStates: Record<string, Status | null> = {}
/** `last` comes from this computer, and GitLab did not confirm it since cairn started. */
let stored = false
/** The last list of the time before. It is asked at once, so it is there with the start screen. */
export const storedList = window.cairn.lastOverview().then((a) => {
  if (!a.ok || !a.value || last) return
  last = a.value
  lastStates = a.value.states ?? {}
  stored = true
}, () => {})
export const hasList = () => !!last
/** What the user chose in the list. It stays while a review is open, so coming back finds the same place. */
const view: { scope: Scope; filter?: Filter; project: string; folded: Partial<Record<Group | 'drafts', boolean>>; scroll: number } = {
  scope: 'all', project: '', folded: { drafts: true }, scroll: 0,
}
/** After signing out, the next login can be someone else. */
export const forgetOverview = () => {
  last = undefined
  lastStates = {}
  stored = false
  Object.assign(view, { scope: 'all', filter: undefined, project: '', folded: { drafts: true }, scroll: 0 })
}
/** For ArrowDown in the field above the list: the first merge request, not the head of its group. */
export const focusFirstRow = () => rowsOnScreen().find((el) => el.classList.contains('mr-row'))?.focus()
const rowsOnScreen = () => [...document.querySelectorAll<HTMLElement>('.overview [data-row]')].filter((el) => el.getClientRects().length > 0)

/** The merge requests that wait for the user. It asks only while the start screen is open. */
export function Overview({ words, busy, onOpen, onClear, onFirst, onSignedOut }: {
  /** What the user typed in the field: words to search, or a link. */
  words: string
  busy: string
  onOpen(address: string): void
  onClear(): void
  /** The first merge request that is shown, for Enter in the field. */
  onFirst(address: string | undefined): void
  onSignedOut(): void
}) {
  const [answer, setAnswer] = useState<Answer | undefined>(last)
  const [states, setStates] = useState(lastStates)
  const [unsure, setUnsure] = useState(stored)
  const [problem, setProblem] = useState<Problem>()
  const [checking, setChecking] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [scope, setScope] = useState(view.scope)
  const [filter, setFilter] = useState(view.filter)
  const [project, setProject] = useState(view.project)
  const [folded, setFolded] = useState(view.folded)
  /** The statuses of this check are not all there. */
  const [asking, setAsking] = useState(true)
  /** The newest list, while the user points at the list or walks through it. The rows stand still until the user lets go. */
  const held = useRef<Answer>(undefined)
  const inUse = () => !!list.current?.querySelector('.mr-group:hover, .mr-group:focus-within')
  const take = (next: Answer) => {
    if (!inUse()) {
      held.current = undefined
      return setAnswer(next)
    }
    held.current = next
    setAnswer((now) => now && { ...next, items: now.items.map((item) => {
      const found = next.items.find((i) => keyOf(i.ref) === keyOf(item.ref))
      return found ? { ...found, group: item.group, draft: item.draft, checking: item.checking } : item
    }) })
  }
  const letGo = () => void setTimeout(() => {
    if (held.current && !inUse()) take(held.current)
  })
  const ask = useRef<() => Promise<void>>(async () => {})
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    let generation = 0
    let fails = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    ask.current = async () => {
      const request = ++generation
      clearTimeout(retry)
      // The next check by itself comes a while after this one, whoever asked for it.
      clearInterval(timer)
      timer = setInterval(again, listEvery)
      setChecking(true)
      setAsking(true)
      const asked = window.cairn.overview()
      // Nothing to show yet: the rows come first, and what GitLab says about each of them later.
      if (!last) void window.cairn.overviewSoon().then((soon) => {
        if (request !== generation || last || !soon.ok || !soon.value) return
        take(soon.value)
        setStates(soon.value.states ?? {})
      })
      const answer = await asked
      if (request !== generation) return
      setChecking(false)
      setNow(Date.now())
      let problem: Problem
      if (answer.ok) {
        take((last = answer.value))
        setUnsure((stored = false))
        // Statuses that came with the list are new. The others stay until the new ones arrive.
        setStates((lastStates = { ...lastStates, ...answer.value.states }))
        setProblem(undefined)
        // The list does not know the pipeline. Keep the last states until the new ones arrive.
        const found = await window.cairn.overviewStates()
        if (request !== generation) return
        setAsking(false)
        if (found.ok) {
          fails = 0
          setStates((lastStates = found.value))
          if (document.visibilityState === 'visible') window.cairn.listShown()
          return
        }
        problem = found.problem
      } else problem = answer.problem
      setAsking(false)
      setProblem(problem)
      if (problem.kind === 'sign-in') {
        forgetOverview()
        onSignedOut()
        return
      }
      retry = setTimeout(again, retryIn(fails++, problem))
    }
    const again = () => void ask.current()
    again()
    // "12 s ago" stays true.
    const clock = setInterval(() => setNow(Date.now()), 10_000)
    window.addEventListener('focus', again)
    return () => {
      generation++
      clearTimeout(retry)
      clearInterval(timer)
      clearInterval(clock)
      window.removeEventListener('focus', again)
    }
  }, [])

  // The place in the list stays when the user opens a merge request and comes back.
  useLayoutEffect(() => {
    const box = list.current?.closest<HTMLElement>('.start')
    if (!box) return
    // "Recently opened" below the list comes a moment later. Until then the page can be too short for this place.
    const place = last ? view.scroll : 0
    const taller = new ResizeObserver(() => {
      box.scrollTop = place
      if (box.scrollTop >= place) taller.disconnect()
    })
    const stop = () => taller.disconnect()
    if (last) box.scrollTop = place
    if (box.scrollTop < place) for (const part of box.children) taller.observe(part)
    box.addEventListener('wheel', stop, { passive: true })
    box.addEventListener('keydown', stop)
    const keep = () => void (view.scroll = box.scrollTop)
    box.addEventListener('scroll', keep, { passive: true })
    return () => {
      stop()
      box.removeEventListener('wheel', stop)
      box.removeEventListener('keydown', stop)
      box.removeEventListener('scroll', keep)
    }
  }, [])

  // The time of the check and Refresh are in the status bar. The words of a problem stay here too, because they are not said out loud.
  useScreenFacts({ checked: answer?.checked, checking, stored: unsure, problem, background: true, refresh: () => void ask.current() })

  const link = parseLink(words)
  const searching = !link && !!words.trim()
  const other = link && link.host !== 'gitlab.com'
  const all = answer?.items ?? []
  const projects = projectsOf(all)
  const picked = projects.length > 1 && projects.some((p) => p.name === project) ? project : ''
  const statusOf = (item: OverviewItem) => states[keyOf(item.ref)] ?? undefined
  /** GitLab did not say it yet. That is not the same as nothing to say. */
  const waits = (item: OverviewItem) => asking && !(keyOf(item.ref) in states)
  const items = all.filter((item) =>
    (other ? false : link ? item.ref.project === link.project && item.ref.iid === link.iid : !searching || fits(item, words))
    && (!picked || item.ref.project === picked) && inScope(scope, item.group),
  )
  const counts = countFilters(items.map(statusOf))
  const counting = items.some(waits)
  const chosen = filters.find((f) => f.id === filter)
  const visible = chosen ? items.filter((item) => (chosen.has as readonly (Status | undefined)[]).includes(statusOf(item))) : items
  const ready = visible.filter((item) => !item.draft)
  const drafts = visible.filter((item) => item.draft)
  const checked = ready.filter((item) => item.checking)
  const inGroupOf = (group: Group) => ready.filter((item) => item.group === group && !item.checking)
  const first = [...shown.map(inGroupOf), checked, drafts].flatMap(inBlocks)[0]
  useEffect(() => onFirst(first && !link ? linkOf(first.ref) : undefined), [first, link])
  const blocks = (of: OverviewItem[]) => blocksOf(of).map((block) => (
    <Together key={block.author.id} block={block}>
      {block.rows.map((row) => <Item key={linkOf(row.item.ref)} row={row} status={statusOf(row.item)} waits={waits(row.item)} now={now} busy={busy} onOpen={onOpen} />)}
    </Together>
  ))
  const columns = widths(visible)
  const remember = <K extends 'scope' | 'filter' | 'project'>(name: K, value: (typeof view)[K], set: (value: (typeof view)[K]) => void) => {
    view[name] = value
    set(value)
  }
  const fold = (group: Group | 'drafts', closed: boolean) => setFolded((view.folded = { ...view.folded, [group]: closed }))
  const narrowed = scope !== 'all' || !!filter || !!picked
  const line = problem && problem.kind !== 'sign-in' && listLine(problem, answer && ago(answer.checked, now))

  // Up and down go from row to row, also over the group heads. Enter opens, as on any button.
  const move = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = rowsOnScreen()
    const at = rows.indexOf(event.target as HTMLElement)
    if (at < 0) return
    event.preventDefault()
    rows[Math.min(rows.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))].focus()
  }

  return (
    <section ref={list} aria-label="Merge requests that need you" className="overview" style={columns} onKeyDown={move} onPointerLeave={letGo} onBlur={letGo}>
      {other && <p className="problem">{onlyGitLabCom}</p>}
      {link && !other && !items.length && (
        <ul className="recent">
          <li>
            <button disabled={!!busy} onClick={() => onOpen(words)}>
              <span className="recent-title"><strong>!{link.iid} in {link.project}</strong><span>{busy === words ? 'Opening' : 'Open'}</span></span>
              <span className="muted small">This merge request is not in your list.</span>
            </button>
          </li>
        </ul>
      )}
      {!!all.length && !link && (
        <>
          <div className="list-head">
            <h1>{all.some((item) => item.checking) ? 'Checking which merge requests need you' : needWords(all.filter((item) => (!picked || item.ref.project === picked) && needsYou(item)).length)}</h1>
            {projects.length > 1 && <Picker projects={projects} picked={picked} onPick={(name) => remember('project', name, setProject)} />}
          </div>
          <div className="list-filters">
            <div className="seg" role="group" aria-label="Whose merge requests">
              {scopes.map((s) => <button key={s} aria-pressed={scope === s} onClick={() => remember('scope', s, setScope)}>{scopeNames[s]}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Status">
              {filters.map((f) => (
                <button key={f.id} aria-pressed={filter === f.id} onClick={() => remember('filter', filter === f.id ? undefined : f.id, setFilter)}>
                  {f.has.map((status) => <Icon key={status} status={status} />)}
                  {f.name} <span className="count">{counting ? '…' : counts[f.id]}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {line && (problem?.kind === 'too-many' ? (
        <StateCard icon="wait" tone="attention" head="Too many requests" actions={<button className="btn" disabled={checking} onClick={() => void ask.current()}>Retry</button>}>
          <p className="list-line">{line.text}</p>
        </StateCard>
      ) : <p className={line.quiet ? 'list-line' : 'problem'}>{line.text}</p>)}
      {searching && answer && !items.length && (
        <p className="muted">Nothing matches “{words.trim()}”. <button className="btn-link" onClick={onClear}>Clear the search</button></p>
      )}
      {!!items.length && !visible.length && (
        <p className="muted">No merge request has this status. <button className="btn-link" onClick={() => remember('filter', undefined, setFilter)}>Show all</button></p>
      )}
      {!searching && !link && narrowed && !items.length && !!all.length && (
        <p className="muted">No merge request here. <button className="btn-link" onClick={() => {
          remember('scope', 'all', setScope)
          remember('filter', undefined, setFilter)
          remember('project', '', setProject)
        }}>Show all</button></p>
      )}
      {answer && !answer.items.length && !words.trim() && <div className="list-empty"><h1>Nothing waits for you</h1><p className="muted">A merge request that needs you shows up here.</p></div>}
      {shown.map((group) => {
        const inGroup = inGroupOf(group)
        if (!inGroup.length) return null
        return (
          <section key={group} aria-label={groupNames[group]} className="mr-group">
            <details open={searching || !!link || !folded[group]} onToggle={(event) => !searching && !link && fold(group, !event.currentTarget.open)}>
              <summary className="mr-head" data-row>{groupNames[group]} <span className="count">{inGroup.length}</span>{labels}</summary>
              <div className="mr-list">{blocks(inGroup)}</div>
            </details>
          </section>
        )
      })}
      {!!checked.length && (
        <section aria-label="Your reviews" className="mr-group">
          <details open>
            <summary className="mr-head" data-row>Your reviews, cairn checks whose turn it is <span className="count">{checked.length}</span>{labels}</summary>
            <div className="mr-list">{blocks(checked)}</div>
          </details>
        </section>
      )}
      {!!drafts.length && (
        // Drafts are not ready yet, so they wait closed at the bottom. A search opens them, without changing the fold.
        <details
          className="mr-group drafts"
          open={searching || !!link || !folded.drafts}
          aria-label="Drafts"
          onToggle={(event) => !searching && !link && fold('drafts', !event.currentTarget.open)}
        >
          <summary className="mr-head" data-row>{drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}</summary>
          <div className="mr-list">{blocks(drafts)}</div>
        </details>
      )}
      {!!answer?.missing.length && <p className="muted small">{answer.missing.join(', ')} did not answer. Their merge requests can be missing here.</p>}
    </section>
  )
}

const icons: Record<Status, string> = {
  ready: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  'pipeline-failed': 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9l6 6m0-6-6 6',
  conflict: 'M12 3 2 21h20ZM12 10v4m0 3v.2',
  approval: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  threads: 'M4 4h16v13H9l-5 4Z',
  running: 'M21 12a9 9 0 1 1-9-9M10 8l6 4-6 4Z',
  draft: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8',
}

const Icon = ({ status }: { status: Status }) => <svg className={`mr-icon is-${status}`} viewBox="0 0 24 24" aria-hidden="true"><path d={icons[status]} /></svg>

/** Every column is as wide as its longest text needs, so the words of the title get the rest. In em: a letter is a little less than half of one. */
function widths(items: OverviewItem[]): CSSProperties {
  const longest = (of: (item: OverviewItem) => string | undefined, most: number, letter = 0.5) => `${Math.min(most, Math.max(0, ...items.map((item) => of(item)?.length ?? 0))) * letter}em`
  return {
    '--kind': longest((item) => splitTitle(item.title).kind, 19, 0.46),
    '--ref': longest((item) => shortRef(item.ref), 18),
    '--risk': items.some((item) => item.high) ? '3em' : '0em',
  } as CSSProperties
}
/** The names of the columns stand in the head of a group, which stays in view. They take no row of their own. */
const labels = <span className="mr-labels" aria-hidden="true"><span className="mr-risk">Risk</span><span>Number</span><span className="mr-age">Changed</span></span>

/** The rows of one person. The face and the name stand once, beside the first row, and stay in view while a long block scrolls. */
function Together({ block: { author, machine, rows }, children }: { block: Block; children: ReactNode }) {
  const mine = rows[0].item.group === 'yours'
  return (
    <div className={`mr-block${machine ? ' machine' : ''}${rows.length > 1 ? ' many' : ''}`}>
      <span className="mr-person" aria-hidden="true" title={author.name}><Avatar person={author} /><span>{mine ? 'You' : author.name}</span></span>
      <ul aria-label={author.name}>{children}</ul>
    </div>
  )
}

/** These words stand on almost every row. The icon says them, and a screen reader and the tooltip have the words. */
const usual = new Set(['Start reading', 'Open', 'Merge'])

function Item({ row: { item, parts, same, together }, status, waits, now, busy, onOpen }: { row: Row; status?: Status; waits: boolean; now: number; busy: string; onOpen(address: string): void }) {
  const address = linkOf(item.ref)
  const { viewed, files } = item
  const begun = files !== undefined && viewed !== undefined && viewed > 0
  const next = busy === address ? 'Opening' : item.next
  // "Continue, 2 files left": the bar says that it goes on, so the number is what the eye needs.
  const [, lead = '', rest] = /^(Continue, |Look at )?(.*)$/.exec(next)!
  const left = begun ? /^(\d+) (files?) left$/.exec(rest) : null
  const words = status ? statusWords[status] : waits ? 'Checking…' : ''
  const [kind, scope] = parts.scope ? parts.kind!.split(/(?<=\()/) : [parts.kind ?? '', '']
  return (
    <li className={same || !together ? undefined : 'mr-first'}>
      <button className="mr-row" data-row disabled={!!busy} onClick={() => onOpen(address)}>
        <span className={`mr-kind${together ? ' together' : ''}`}>
          <span className={same ? 'sr-only' : 'ell'}>{parts.scope ? <>{kind}<b>{parts.scope}</b>{scope.slice(parts.scope.length)}</> : kind}{kind && <span className="sr-only">: </span>}</span>
        </span>
        <span className="mr-sign" title={[words, next].filter(Boolean).join(' · ')}>{status ? <Icon status={status} /> : waits && <span className="muted" aria-hidden="true">…</span>}</span>
        {/* A long title is cut, so what is special about this row always stays on it. The full title is in the tooltip. */}
        <span className="mr-main" title={item.title}>
          <span className="mr-title">{parts.words}</span>
          {parts.ticket && <span className="mr-ticket muted">{parts.ticket}</span>}
          <span className="mr-now">
            <span className="mr-viewed muted">
              {files !== undefined && viewed !== undefined && (
                <>
                  {begun && <span aria-hidden="true" className="mr-progress">
                    {files <= 10
                      ? <span className="dots">{Array.from({ length: files }, (_, i) => <i key={i} className={i < viewed ? 'on' : undefined} />)}</span>
                      : <span className="track"><span style={{ width: `${Math.round((100 * viewed) / files)}%` }} /></span>}
                  </span>}
                  <span className="sr-only">{viewed} of {files} viewed</span>
                </>
              )}
            </span>
            <span className={usual.has(next) ? 'mr-next sr-only' : 'mr-next'}>{lead && <span className="sr-only">{lead}</span>}{left ? <>{left[1]}<span className="mr-files"> {left[2]}</span> left</> : rest}</span>
            <span className={`mr-status${status ? ` is-${status}` : ''}${!status || status === 'approval' ? ' sr-only' : ''}`}>{words}</span>
          </span>
        </span>
        <span className="mr-risk">{item.high ? `${item.high} high` : ''}</span>
        <span className="mr-meta muted" title={`${shortRef(item.ref)} · ${item.author.name}`}><span className="mr-ref">{shortRef(item.ref)}</span><span className="sr-only"> · {item.author.name}</span></span>
        <span className={isOld(item.updated, now) ? 'mr-age old' : 'mr-age muted'} title={`Changed ${ago(item.updated, now)}`}>{since(item.updated, now)}</span>
      </button>
    </li>
  )
}

/** Only with more than one project. The number is how many merge requests need the user there. */
function Picker({ projects, picked, onPick }: { projects: { name: string; need: number }[]; picked: string; onPick(name: string): void }) {
  const [open, setOpen] = useState(false)
  const [find, setFind] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent) => !box.current?.contains(event.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const pick = (name: string) => {
    onPick(name)
    setOpen(false)
    setFind('')
  }
  const fitting = projects.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()))
  return (
    <div className="picker" ref={box} onKeyDown={(event) => event.key === 'Escape' && open && (event.stopPropagation(), setOpen(false))}>
      <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        Projects: <strong>{picked || `All ${projects.length}`}</strong>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="picker-menu" role="group" aria-label="Projects">
          <input type="search" aria-label="Find a project" placeholder="Find a project" autoFocus value={find} onChange={(event) => setFind(event.target.value)} />
          {!find.trim() && <button aria-pressed={!picked} onClick={() => pick('')}><span>All projects</span><span className="count">{projects.reduce((n, p) => n + p.need, 0)}</span></button>}
          {fitting.map((p) => (
            <button key={p.name} aria-pressed={picked === p.name} title={p.name} onClick={() => pick(p.name)}><span className="ell">{p.name}</span><span className="count">{p.need}</span></button>
          ))}
          {!fitting.length && <p className="muted">No project fits.</p>}
          <p className="muted">The number is how many need you.</p>
        </div>
      )}
    </div>
  )
}
