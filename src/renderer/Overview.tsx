import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { keyOf, linkOf, onlyGitLabCom, parseLink } from '../shared/link'
import {
  age, ago, arrange, changesOf, countFilters, filters, fits, groupNames, inScope, isBot, kindOf, listLine, needWords, places, placeWords, projectsOf, retryIn, scopeNames, scopes, shortRef, statusWords, workWords,
  type Filter, type Place, type Scope, type Slot, type Status,
  listEvery,
} from '../shared/overview'
import type { Overview as Answer, OverviewItem, Problem } from '../shared/types'
import { StateCard } from './StateCard'
import { useScreenFacts } from './facts'
import { Avatar } from './Threads'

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
/** The user turned a project on or off: the next list is a new one, so its rows take their places at once. */
let askedAnew = false
export const nextListIsNew = () => void (askedAnew = true)
/** What the user chose in the list. It stays while a review is open, so coming back finds the same place. */
const view: { scope: Scope; filter?: Filter; project: string; folded: Partial<Record<Place, boolean>>; scroll: number } = {
  scope: 'all', project: '', folded: { drafts: true, bots: true }, scroll: 0,
}
/** After signing out, the next login can be someone else. */
export const forgetOverview = () => {
  last = undefined
  lastStates = {}
  stored = false
  Object.assign(view, { scope: 'all', filter: undefined, project: '', folded: { drafts: true, bots: true }, scroll: 0 })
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
  /**
   * The rows in the order of the screen. It is a state of its own: a row that moves while the user looks for it is worse than a row in an old place.
   * What a row says is always the newest. Where it stands changes only when the user asks, comes back or looks at another window.
   */
  const [order, setOrder] = useState<Slot[]>(() => arrange(last?.items ?? [], lastStates, true))
  const newest = useRef({ order, free: false })
  const inUse = () => !!list.current?.querySelector('.mr-group:hover, .mr-group:focus-within')
  const settle = () => {
    const { order: next, free } = newest.current
    if (inUse()) return
    const keys = new Set(next.map((slot) => slot.key))
    setOrder((now) => (free || !now.length || !document.hasFocus() ? next : now.filter((slot) => keys.has(slot.key))))
  }
  /** `free`: the user asked for this list, or saw no list of today yet. Then the rows take their new places. */
  const show = (next: Answer, states: Record<string, Status | null>, settled: boolean, free: boolean) => {
    newest.current = { order: arrange(next.items, states, settled), free }
    setAnswer(next)
    setStates(states)
    if (inUse()) setOrder((now) => (now.length ? now : newest.current.order))
    else settle()
  }
  const showNewOrder = () => setOrder(newest.current.order)
  const letGo = () => void setTimeout(settle)
  const ask = useRef<(byUser?: boolean) => Promise<void>>(async () => {})
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    let generation = 0
    let fails = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    ask.current = async (byUser = false) => {
      const request = ++generation
      const free = byUser || !last || stored || askedAnew
      askedAnew = false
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
        show(soon.value, soon.value.states ?? {}, false, true)
      })
      const answer = await asked
      if (request !== generation) return
      setChecking(false)
      setNow(Date.now())
      let problem: Problem
      if (answer.ok) {
        last = answer.value
        setUnsure((stored = false))
        // Statuses that came with the list are new. The others stay until the new ones arrive.
        lastStates = { ...lastStates, ...answer.value.states }
        show(last, lastStates, false, free)
        setProblem(undefined)
        // The list does not know the pipeline. Keep the last states until the new ones arrive.
        const found = await window.cairn.overviewStates()
        if (request !== generation) return
        setAsking(false)
        if (found.ok) {
          fails = 0
          show(last, (lastStates = found.value), true, free)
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
    // What the user did in the review changes the place of its row. This computer knows that, so it needs no answer of GitLab.
    if (last && !stored) void window.cairn.lastOverview().then((a) => {
      if (!a.ok || !a.value || !last || a.value.checked !== last.checked) return
      last = a.value
      show(last, lastStates, true, true)
    }, () => {})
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
    if (last) box.scrollTop = view.scroll
    const keep = () => void (view.scroll = box.scrollTop)
    box.addEventListener('scroll', keep, { passive: true })
    return () => box.removeEventListener('scroll', keep)
  }, [])

  // The time of the check and Refresh are in the status bar. The words of a problem stay here too, because they are not said out loud.
  useScreenFacts({ checked: answer?.checked, checking, stored: unsure, problem, background: true, refresh: () => void ask.current(true) })

  const link = parseLink(words)
  const searching = !link && !!words.trim()
  const other = link && link.host !== 'gitlab.com'
  const latest = new Map((answer?.items ?? []).map((item) => [keyOf(item.ref), item]))
  const slots = order.map((slot) => ({ ...slot, item: latest.get(slot.key) ?? slot.item }))
  const all = slots.map((slot) => slot.item)
  const placeOf = new Map(slots.map((slot) => [slot.item, slot.place]))
  const needs = (item: OverviewItem) => !['wait', 'drafts'].includes(placeOf.get(item)!)
  const changes = changesOf(order, newest.current.order)
  const projects = projectsOf(all, needs)
  const picked = projects.length > 1 && projects.some((p) => p.name === project) ? project : ''
  const statusOf = (item: OverviewItem) => states[keyOf(item.ref)] ?? undefined
  /** GitLab did not say it yet. That is not the same as nothing to say. */
  const waits = (item: OverviewItem) => asking && !(keyOf(item.ref) in states)
  const here = all.filter((item) => !picked || item.ref.project === picked)
  const waiting = here.filter((item) => placeOf.get(item) === 'wait').length
  const items = all.filter((item) =>
    (other ? false : link ? item.ref.project === link.project && item.ref.iid === link.iid : !searching || fits(item, words))
    && (!picked || item.ref.project === picked) && inScope(scope, item.group),
  )
  const counts = countFilters(items.map(statusOf))
  const counting = items.some(waits)
  const chosen = filters.find((f) => f.id === filter)
  const visible = chosen ? items.filter((item) => (chosen.has as readonly (Status | undefined)[]).includes(statusOf(item))) : items
  const inPlace = (place: Place) => visible.filter((item) => placeOf.get(item) === place)
  const first = visible.find((item) => needs(item) && placeOf.get(item) !== 'bots') ?? visible[0]
  /** The colleague who waits longest for the user, as far as cairn knows: the last change is the longest ago. With a few rows the user sees that alone. */
  const people = visible.filter((item) => needs(item) && item.group === 'review' && !isBot(item.author))
  const oldest = people.length > 3 ? people.reduce((a, b) => (b.updated < a.updated ? b : a)) : undefined
  useEffect(() => onFirst(first && !link ? linkOf(first.ref) : undefined), [first, link])
  const row = (item: OverviewItem) => <Item key={linkOf(item.ref)} item={item} place={placeOf.get(item)!} first={item === first && needs(item)} oldest={item === oldest} status={statusOf(item)} waits={waits(item)} now={now} busy={busy} onOpen={onOpen} />
  const remember = <K extends 'scope' | 'filter' | 'project'>(name: K, value: (typeof view)[K], set: (value: (typeof view)[K]) => void) => {
    view[name] = value
    set(value)
    showNewOrder()
  }
  const fold = (group: Place, closed: boolean) => setFolded((view.folded = { ...view.folded, [group]: closed }))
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
    <section ref={list} aria-label="Merge requests that need you" className="overview" onKeyDown={move} onPointerLeave={letGo} onBlur={letGo}>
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
            <h1>{all.some((item) => item.checking) ? 'Checking which merge requests need you' : needWords(here.filter(needs).length)}</h1>
            {!!waiting && <span className="muted">{waiting} {waiting === 1 ? 'waits' : 'wait'} for someone else</span>}
            <span role="status" className="new-order">
              {!!(changes.moved + changes.added) && (
                <button className="btn-small" title="Show the new order. The rows stay in their place until you ask." onClick={showNewOrder}>
                  {[changes.moved && `${changes.moved} moved`, changes.added && `${changes.added} new`].filter(Boolean).join(', ')}. Show
                </button>
              )}
            </span>
            {projects.length > 1 && <Picker projects={projects} picked={picked} onPick={(name) => remember('project', name, setProject)} />}
          </div>
          <div className="list-filters">
            <div className="seg" role="group" aria-label="Whose merge requests">
              {scopes.map((s) => <button key={s} aria-pressed={scope === s} onClick={() => remember('scope', s, setScope)}>{scopeNames[s]}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Status">
              {filters.map((f) => (
                <button key={f.id} aria-pressed={filter === f.id} onClick={() => remember('filter', filter === f.id ? undefined : f.id, setFilter)}>
                  {f.name} <span className="count">{counting ? '…' : counts[f.id]}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {line && (problem?.kind === 'too-many' ? (
        <StateCard icon="wait" tone="attention" head="Too many requests" actions={<button className="btn" disabled={checking} onClick={() => void ask.current(true)}>Retry</button>}>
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
      {places.map((place) => {
        const inside = inPlace(place)
        if (!inside.length) return null
        const { name, why } = placeWords[place]
        // A search and a filter show everything they found, also what is closed. The fold itself stays as it was.
        const forced = searching || !!link || (!!filter && (place === 'bots' || place === 'drafts'))
        const machines = place === 'bots' ? [...new Set(inside.map((item) => item.author.name))].join(', ') : ''
        return (
          <section key={place} aria-label={name} className={`mr-group in-${place}`}>
            <details open={forced || !folded[place]} onToggle={(event) => !forced && fold(place, !event.currentTarget.open)}>
              <summary className="mr-head" data-row>
                {place === 'bots' ? `${inside.length === 1 ? 'Update' : 'Updates'} from ${machines}` : name} <span className="count">{inside.length}</span>
                <span className="mr-why">{place === 'merge' && <StatusMark status="ready" words={`${statusWords.ready}.`} />}{why}</span>
                {/* A closed line still says what is wrong inside, and what can be merged. */}
                {place === 'bots' && <Exceptions found={inside.map(statusOf)} />}
              </summary>
              <ul className="mr-list">{inside.map(row)}</ul>
            </details>
          </section>
        )
      })}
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

const StatusMark = ({ status, words }: { status: Status; words: string }) => (
  <span className={`mr-status is-${status}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[status]} /></svg>{words}</span>
)

/** Only what differs: waiting for approval is what every update does. */
function Exceptions({ found }: { found: (Status | undefined)[] }) {
  const some = (['ready', 'pipeline-failed', 'conflict', 'threads', 'running'] as const).map((status) => ({ status, n: found.filter((s) => s === status).length })).filter(({ n }) => n)
  return <span className="mr-exceptions">{some.map(({ status, n }) => <StatusMark key={status} status={status} words={`${n} ${statusWords[status].toLowerCase()}`} />)}</span>
}

/** The normal state of a group has no words on the screen: its name says it. A screen reader still hears it. */
const isNormal = (status: Status, place: Place) => (status === 'approval' && place !== 'wait') || (status === 'ready' && place === 'merge') || status === 'draft'

function Item({ item, place, first, oldest, status, waits, now, busy, onOpen }: { item: OverviewItem; place: Place; first: boolean; oldest: boolean; status?: Status; waits: boolean; now: number; busy: string; onOpen(address: string): void }) {
  const address = linkOf(item.ref)
  const { viewed, files } = item
  const kind = kindOf(item.title)
  const by = item.group === 'yours' ? 'You' : item.author.name
  const work = workWords(item)
  const old = now - Date.parse(item.updated) > 7 * 86_400_000
  const read = files !== undefined && !!viewed
  return (
    <li className={[status === 'ready' && place === 'merge' && 'ready', first && 'first'].filter(Boolean).join(' ') || undefined}>
      <button className="mr-row" data-row disabled={!!busy} onClick={() => onOpen(address)}>
        <span className="mr-face" title={item.author.name}><Avatar person={item.author} /></span>
        {/* The title gets the room: it is how the user knows the work. The full title is in the tooltip. */}
        <span className="mr-title" title={item.title}>{kind && <span className="muted">{kind}</span>}{item.title.slice(kind.length)}</span>
        <span className="mr-ref muted" title={`${shortRef(item.ref)} · ${item.author.name}`}>{shortRef(item.ref)}</span>
        <span className="mr-by muted"><span className="sr-only"> · </span>{by}</span>
        <span className="mr-notes">
          <span className="mr-state">
            {status && (isNormal(status, place) ? <span className="sr-only">{statusWords[status]}</span> : <StatusMark status={status} words={statusWords[status]} />)}
            {item.group === 'author' && (!status || status === 'approval') && <span className="muted">{groupNames.author}</span>}
            {!status && waits && <span className="muted">Checking…</span>}
          </span>
          <span className="mr-work" title={files !== undefined && viewed !== undefined ? `${viewed} of ${files} viewed` : undefined}>
            {busy === address ? 'Opening' : work && <span className={read || item.newCommits ? 'mr-next' : 'muted'}>{work}</span>}
            {read && <><span aria-hidden="true" className="track"><span style={{ width: `${Math.round((100 * viewed) / files)}%` }} /></span><span className="sr-only">{viewed} of {files} viewed</span></>}
            {!!item.high && <span className="mr-risk">{item.high} high risk</span>}
          </span>
        </span>
        <span className={oldest ? 'mr-age oldest' : old ? 'mr-age old' : 'mr-age muted'} title={`${oldest ? 'Waits longest for you. ' : ''}Last change: ${ago(item.updated, now)}`}>
          {oldest && <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons.approval} /></svg><span className="sr-only">Waits longest for you: </span></>}
          {age(item.updated, now)}
        </span>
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
