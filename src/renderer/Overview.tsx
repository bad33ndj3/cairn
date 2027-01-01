import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { keyOf, linkOf, onlyGitLabCom, parseLink } from '../shared/link'
import {
  ago, arrange, countFilters, filters, fits, inScope, listLine, needsYou, needWordsOf, projectsOf, retryIn, scopeNames, scopes, sectionNames, sections, shortRef, statuses, statusWords, waited,
  type Filter, type Scope, type Section, type Status,
  listEvery,
} from '../shared/overview'
import type { Overview as Answer, OverviewItem, Problem } from '../shared/types'
import type { AccountKey } from '../shared/account'
import { capital } from '../shared/words'
import { askAccounts, callsOf, chosenAccount, useAccount, useCairn, useWords } from './account'
import { StateCard } from './StateCard'
import { Avatar } from './Threads'
import { useScreenFacts } from './facts'
import { addTab, staysHere } from './tabs'

// The last list stays while the user reads a review. With 50 merge requests a check takes seconds, so the start screen shows it at once.
type Kept = {
  last?: Answer
  states: Record<string, Status | null>
  /** `last` comes from this computer, and GitLab did not confirm it since cairn started. */
  stored: boolean
  /** What the user chose in the list. It stays while a review is open, so coming back finds the same place. */
  view: { scope: Scope; filter?: Filter; project: string; folded: Partial<Record<Section, boolean>>; scroll: number }
  /** The list of the time before arrived, or there is none. */
  ready: boolean
  asked: Promise<void>
}
const nothing = () => ({ last: undefined, states: {}, stored: false, view: { scope: 'all' as const, project: '', folded: { bots: true, drafts: true }, scroll: 0 } })
/** Each account has its own, so no list ever shows as the one of someone else. */
const lists = new Map<AccountKey, Kept>()
/** The first time, it asks for the last list of the time before. */
export function listOf(account: AccountKey): Kept {
  const known = lists.get(account)
  if (known) return known
  const own: Kept = { ...nothing(), ready: false, asked: callsOf(account).lastOverview().then((a) => {
    if (a.ok && a.value && !own.last) Object.assign(own, { last: a.value, states: a.value.states ?? {}, stored: true })
  }, () => {}).finally(() => void (own.ready = true)) }
  lists.set(account, own)
  return own
}
// Asked at once, so it is there with the start screen.
listOf(chosenAccount())
/** After signing out, nothing of the list stays. */
export const forgetOverview = (account: AccountKey) => void Object.assign(listOf(account), nothing())
/** For ArrowDown in the field above the list: the first merge request, not the head of its group. */
export const focusFirstRow = () => rowsOnScreen().find((el) => el.classList.contains('mr-row'))?.focus()
const rowsOnScreen = () => [...document.querySelectorAll<HTMLElement>('.overview [data-row]')].filter((el) => el.getClientRects().length > 0)

/** The merge requests that wait for the user. It asks only while the start screen is open. */
export function Overview({ words, busy, onOpen, onClear, onFirst }: {
  /** What the user typed in the field: words to search, or a link. */
  words: string
  busy: string
  onOpen(address: string): void
  onClear(): void
  /** The first merge request that is shown, for Enter in the field. */
  onFirst(address: string | undefined): void
}) {
  const cairn = useCairn()
  const account = useAccount()
  const service = useWords()
  const own = listOf(account)
  const { view } = own
  const [answer, setAnswer] = useState(own.last)
  const [states, setStates] = useState(own.states)
  const [unsure, setUnsure] = useState(own.stored)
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
  /** Where each row stands, and the status that a filter looks at. A status that arrives later moves or hides its row, but not while the list is in use. */
  const places = useRef<Map<string, { section: Section; at: number; status?: Status | null }>>(undefined)
  const [, settle] = useState(0)
  const letGo = () => void setTimeout(() => {
    if (inUse()) return
    if (held.current) take(held.current)
    settle((n) => n + 1)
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
      const asked = cairn.overview()
      // Nothing to show yet: the rows come first, and what GitLab says about each of them later.
      if (!own.last) void cairn.overviewSoon().then((soon) => {
        if (request !== generation || own.last || !soon.ok || !soon.value) return
        take(soon.value)
        setStates(soon.value.states ?? {})
      })
      const answer = await asked
      if (request !== generation) return
      setChecking(false)
      setNow(Date.now())
      let problem: Problem
      if (answer.ok) {
        take((own.last = answer.value))
        setUnsure((own.stored = false))
        // Statuses that came with the list are new. The others stay until the new ones arrive.
        setStates((own.states = { ...own.states, ...answer.value.states }))
        setProblem(undefined)
        // The list does not know the pipeline. Keep the last states until the new ones arrive.
        const found = await cairn.overviewStates()
        if (request !== generation) return
        setAsking(false)
        if (found.ok) {
          fails = 0
          setStates((own.states = found.value))
          if (document.visibilityState === 'visible') cairn.listShown()
          return
        }
        problem = found.problem
      } else problem = answer.problem
      setAsking(false)
      setProblem(problem)
      if (problem.kind === 'sign-in') {
        forgetOverview(account)
        // The start screen asks to sign in, and takes this list away. When a keychain only answered late, the login is still there, and the list tries again.
        void askAccounts()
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
    if (own.last) box.scrollTop = own.view.scroll
    const keep = () => void (own.view.scroll = box.scrollTop)
    box.addEventListener('scroll', keep, { passive: true })
    return () => box.removeEventListener('scroll', keep)
  }, [])

  // The time of the check and Refresh are in the status bar. The words of a problem stay here too, because they are not said out loud.
  useScreenFacts({ checked: answer?.checked, checking, stored: unsure, problem, background: true, refresh: () => void ask.current() })

  const link = parseLink(words)
  const searching = !link && !!words.trim()
  const other = link && link.host !== 'gitlab.com'
  const placed = arrange(answer?.items ?? [], (item) => states[keyOf(item.ref)])
  const fresh = new Map(placed.map(({ item, section }, at) => [keyOf(item.ref), { section, at, status: states[keyOf(item.ref)] }]))
  if (!places.current || !inUse()) places.current = fresh
  const placeOf = (item: OverviewItem) => places.current!.get(keyOf(item.ref)) ?? fresh.get(keyOf(item.ref))!
  const all = placed.map(({ item }) => item).sort((a, b) => placeOf(a).at - placeOf(b).at)
  // What waits for others does not need the user, also when it is their own.
  const needs = all.map((item) => (placeOf(item).section === 'others' ? { ...item, group: 'author' as const } : item))
  const projects = projectsOf(needs)
  const picked = projects.length > 1 && projects.some((p) => p.name === project) ? project : ''
  const statusOf = (item: OverviewItem) => states[keyOf(item.ref)] ?? undefined
  /** GitLab did not say it yet. That is not the same as nothing to say. */
  const waits = (item: OverviewItem) => asking && !(keyOf(item.ref) in states)
  const items = all.filter((item) =>
    (other ? false : link ? item.ref.project === link.project && item.ref.iid === link.iid : !searching || fits(item, words, service))
    && (!picked || item.ref.project === picked) && inScope(scope, item.group),
  )
  const counts = countFilters(items.map(statusOf))
  const counting = items.some(waits)
  const chosen = filters.find((f) => f.id === filter)
  const visible = chosen ? items.filter((item) => (chosen.has as readonly (Status | undefined)[]).includes(placeOf(item).status ?? undefined)) : items
  const checked = visible.filter((item) => item.checking && !item.draft)
  const parts = sections.map((section) => ({ section, items: visible.filter((item) => placeOf(item).section === section && !checked.includes(item)) })).filter((part) => part.items.length)
  const first = parts[0]?.items[0] ?? checked[0]
  useEffect(() => onFirst(first && !link ? linkOf(first.ref) : undefined), [first, link])
  // The same function in every draw, so a row that did not change is not drawn again.
  const opens = useRef(onOpen)
  opens.current = onOpen
  const openRow = useCallback((address: string) => opens.current(address), [])
  const row = (item: OverviewItem) => <Item key={linkOf(item.ref)} item={item} status={statusOf(item)} waits={waits(item)} now={now} busy={busy} onOpen={openRow} />
  const remember = <K extends 'scope' | 'filter' | 'project'>(name: K, value: Kept['view'][K], set: (value: Kept['view'][K]) => void) => {
    own.view[name] = value
    set(value)
  }
  const fold = (group: Section, closed: boolean) => setFolded((own.view.folded = { ...own.view.folded, [group]: closed }))
  const narrowed = scope !== 'all' || !!filter || !!picked
  const line = problem && problem.kind !== 'sign-in' && listLine(problem, answer && ago(answer.checked, now), service)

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
    <section ref={list} aria-label={`${capital(service.thing)}s that need you`} className="overview" onKeyDown={move} onPointerLeave={letGo} onBlur={letGo}>
      {other && <p className="problem">{onlyGitLabCom}</p>}
      {link && !other && !items.length && (
        <ul className="recent">
          <li>
            <button disabled={!!busy} onClick={() => onOpen(words)}>
              <span className="recent-title"><strong>{service.sign}{link.iid} in {link.project}</strong><span>{busy === words ? 'Opening' : 'Open'}</span></span>
              <span className="muted small">This {service.thing} is not in your list.</span>
            </button>
          </li>
        </ul>
      )}
      {!!all.length && !link && (
        <>
          <div className="list-head">
            <h1>{all.some((item) => item.checking) ? `Checking which ${service.thing}s need you` : needWordsOf(service)(needs.filter((item) => (!picked || item.ref.project === picked) && needsYou(item)).length)}</h1>
            {projects.length > 1 && <Picker projects={projects} picked={picked} onPick={(name) => remember('project', name, setProject)} />}
          </div>
          <div className="list-filters">
            <div className="seg" role="group" aria-label={`Whose ${service.thing}s`}>
              {scopes.map((s) => <button key={s} aria-pressed={scope === s} onClick={() => remember('scope', s, setScope)}>{scopeNames[s]}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Status">
              {filters.map((f) => (
                <button key={f.id} aria-pressed={filter === f.id} onClick={() => remember('filter', filter === f.id ? undefined : f.id, setFilter)}>
                  <span className={`mr-count is-${f.has[0]}${counts[f.id] ? '' : ' none'}`}><Mark status={f.has[0]} /></span>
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
        <p className="muted">No {service.thing} has this status. <button className="btn-link" onClick={() => remember('filter', undefined, setFilter)}>Show all</button></p>
      )}
      {!searching && !link && narrowed && !items.length && !!all.length && (
        <p className="muted">No {service.thing} here. <button className="btn-link" onClick={() => {
          remember('scope', 'all', setScope)
          remember('filter', undefined, setFilter)
          remember('project', '', setProject)
        }}>Show all</button></p>
      )}
      {answer && !answer.items.length && !words.trim() && <div className="list-empty"><h1>Nothing waits for you</h1><p className="muted">A {service.thing} that needs you shows up here.</p></div>}
      {parts.map(({ section, items }) => {
        // Drafts and updates from bots wait closed at the bottom. A search or a filter opens them, without changing the fold.
        const quiet = section === 'drafts' || section === 'bots'
        const forced = searching || !!link || (quiet && !!chosen)
        return (
          <section key={section} aria-label={sectionNames[section]} className={`mr-group is-${section}`}>
            <details open={forced || !folded[section]} onToggle={(event) => !forced && fold(section, !event.currentTarget.open)}>
              <summary className="mr-head" data-row>{section === 'drafts' ? `${items.length} ${items.length === 1 ? 'draft' : 'drafts'}` : <>{sectionNames[section]} <span className="count">{items.length}</span><Inside found={items.map(statusOf)} /></>}</summary>
              <ul className="mr-list">{items.map(row)}</ul>
            </details>
          </section>
        )
      })}
      {!!checked.length && (
        <section aria-label="Your reviews" className="mr-group">
          <details open>
            <summary className="mr-head" data-row>Your reviews, cairn checks whose turn it is <span className="count">{checked.length}</span></summary>
            <ul className="mr-list">{checked.map(row)}</ul>
          </details>
        </section>
      )}
      {!!answer?.missing.length && <p className="muted small">{answer.missing.join(', ')} did not answer. Their {service.thing}s can be missing here.</p>}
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

const Mark = ({ status }: { status: Status }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[status]} /></svg>

/** What a closed section holds, so nobody has to open it to know. */
const Inside = ({ found }: { found: (Status | undefined)[] }) => (
  <span className="mr-inside">
    {statuses.map((status) => ({ status, n: found.filter((s) => s === status).length })).filter(({ n }) => n).map(({ status, n }) => (
      <span key={status} className={`mr-count is-${status}`}><Mark status={status} />{n} {statusWords[status].toLowerCase()}</span>
    ))}
  </span>
)

/** `fix(parcels): ` says what kind of change it is. It is quieter, because many titles begin with the same one. */
const kindOf = (title: string) => /^[a-z]+(\([^)]*\))?!?: (?=\S)/.exec(title)?.[0] ?? ''
/** Made once: making it for every row took most of the time of the list. */
const moment = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
const changes = new WeakMap<OverviewItem, string>()
function changedAt(item: OverviewItem) {
  const at = Date.parse(item.updated)
  const text = changes.get(item) ?? (Number.isNaN(at) ? '' : `Last change: ${moment.format(at)}`)
  changes.set(item, text)
  return text
}
/** A step that every new row has says nothing. The row says it to a screen reader and in its tooltip. */
const usual = new Set(['Start reading', 'Open', 'Merge'])

const Item = memo(function Item({ item, status, waits, now, busy, onOpen }: { item: OverviewItem; status?: Status; waits: boolean; now: number; busy: string; onOpen(address: string): void }) {
  const address = linkOf(item.ref)
  const service = useWords()
  const account = useAccount()
  const { viewed, files } = item
  const next = busy === address ? 'Opening' : item.next
  const kind = kindOf(item.title)
  const age = waited(item.updated, now)
  const tab = () => addTab({ account, ref: item.ref, title: item.title })
  return (
    <li>
      <button className="mr-row" data-row disabled={!!busy} title={next} onClick={(event) => (staysHere(event) ? tab() : onOpen(address))} onAuxClick={(event) => staysHere(event) && tab()}>
        <Avatar person={item.author} />
        <span className="mr-main">
          {/* A long title is cut, so the status always stays on the row. The full title is in the tooltip. */}
          <span className="mr-title" title={item.title}>{kind && <span className="muted">{kind}</span>}{item.title.slice(kind.length)}</span>
          <span className="mr-facts">
            <span className="mr-meta" title={`${shortRef(item.ref, service)} · ${item.author.name}`}><span className="mr-ref">{shortRef(item.ref, service)}</span><span className="mr-by"> · {item.author.name}</span></span>
            {item.high !== undefined && (
              <span className="mr-order" title={item.olderOrder ? 'With a reading order, written for an older commit' : 'With a reading order'}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h11M10 12h11M10 18h11M4 4h1v5m-1 0h2M4 14.5c.5-1 2-.5 2 .5 0 1-2 2-2 3.5h2.3" /></svg>
                <span className="sr-only">With a reading order</span>
              </span>
            )}
            {!!item.high && <span className="mr-risk"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h12l-3 4.5 3 4.5H6" /></svg>{item.high} high</span>}
            {files !== undefined && viewed !== undefined && (
              <span className="mr-viewed" title={`${viewed} of ${files} viewed`}>
                <span aria-hidden="true" className="mr-progress">
                  {files <= 10
                    ? <span className="dots">{Array.from({ length: files }, (_, i) => <i key={i} className={i < viewed ? 'on' : undefined} />)}</span>
                    : <span className="track"><span style={{ width: `${Math.round((100 * viewed) / files)}%` }} /></span>}
                </span>
                <span className="sr-only">{viewed} of {files} viewed</span>
              </span>
            )}
            <span className={`mr-next${usual.has(next) ? ' sr-only' : ''}`}>{next}</span>
          </span>
        </span>
        <span className={`mr-status${status ? ` is-${status}` : ''}`}>
          {status && <><Mark status={status} />{statusWords[status]}</>}
          {!status && waits && <span className="muted">Checking…</span>}
        </span>
        <span className={`mr-age${age.long ? ' long' : ''}`} title={changedAt(item)}>{age.text}</span>
      </button>
    </li>
  )
})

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
