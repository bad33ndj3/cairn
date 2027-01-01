import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { behind, behindAfter, nextChange, slept, type Age } from '../shared/behind'
import { checkingWords, connection, gitlab, pendingShort, pendingWords } from '../shared/connection'
import * as map from '../shared/height-map.made'
import { capital } from '../shared/words'
import { useMe, useWords } from './account'
import { AccountName } from './AccountName'
import { useFrame } from './facts'
import { openSearchAnything } from './SearchAnything'

const mac = navigator.platform.startsWith('Mac')

/** The map in the band was made before the build: the app only draws it, and CSS slides it. Three tiles side by side, so the zone is full while one tile slides out. */
const { tile } = map
const tiles = [0, tile, 2 * tile]
const everyTile = (id: string) => tiles.map((x) => <use key={x} href={`#${id}`} x={x} />)

/** The stones mark. One colour: the colour of the text around it. */
export const StonesMark = ({ size = 22 }: { size?: number }) => (
  <svg className="stones" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <path d="M20 6Q29 -2 38 6Q41 13 25 13Q13 13 20 6M8 21Q12 13 30 16Q44 21 32 26Q3 32 8 21M2 39Q8 29 32 29Q49 30 46 41Q43 48 11 46Q-2 46 2 39" />
  </svg>
)

/** Where the user is outside a merge request. */
export type Place = 'start' | 'settings'

/**
 * The band on top of every screen: the mark, the way back or the places, a strip of a hiking map that slides slowly, and the search field.
 * `withTabs`: the experiment is on. Then the places are always there, `children` has the tabs and takes the room of the map, and search is an icon.
 */
export function Band({ place, onPlace, onTools, withTabs, children }: { onTools(node: HTMLDivElement | null): void; place?: Place; onPlace(place: Place): void; withTabs: boolean; children?: ReactNode }) {
  const { review } = useFrame()
  const service = useWords()
  const things = capital(`${service.thing}s`)
  // The map stands still while nobody can see it.
  const [hidden, setHidden] = useState(document.visibilityState === 'hidden')
  useEffect(() => {
    const change = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  const hint = review ? 'Search files and words' : withTabs ? 'Search anything' : 'Search, or paste a link'
  return (
    <header className={`band${hidden ? ' still' : ''}${withTabs ? ' with-tabs' : ''}`}>
      <span className="logo"><StonesMark /><span>cair<span className="logo-n">n</span></span></span>
      {(withTabs || (place && !review)) && (
        <>
          <span className="band-rule" aria-hidden />
          <nav className="band-places" aria-label="Places">
            <button className="band-button" data-word={things} aria-current={place === 'start' ? 'page' : undefined} onClick={() => onPlace('start')}>{things}</button>
            <button className="band-button" data-word="Settings" aria-current={place === 'settings' ? 'page' : undefined} onClick={() => onPlace('settings')}>Settings</button>
          </nav>
        </>
      )}
      {review && !withTabs && (
        <>
          <span className="band-rule" aria-hidden />
          <button className="band-button band-back" onClick={review.back}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M20 12H4m7-7-7 7 7 7" /></svg>
            {things}
          </button>
          <span className="band-path cut" title={review.name}>/ {review.name}</span>
        </>
      )}
      {children || <div className="ridge" aria-hidden>
        <svg className="map" width={3 * tile} height="44" viewBox={`0 0 ${3 * tile} 44`} style={{ animationDuration: `${map.round}s` }}>
          <defs>
            <path id="map-lines" d={map.lines} />
            <path id="map-index" d={map.index} />
            <g id="map-marks">
              <path className="map-trail" d={map.trail} />
              <path className="map-cairns" d={map.stones} />
              <path className="map-peaks" d={map.peaks} />
              <g className="map-heights">{map.summits.map(({ at: [x, y], metres }) => <text key={x} x={x + 6} y={y + 3}>{metres}</text>)}</g>
            </g>
          </defs>
          {/* One opacity for all tiles of a kind: where two tiles overlap, a line is not drawn twice as strong. */}
          <g className="map-lines">{everyTile('map-lines')}</g>
          <g className="map-index">{everyTile('map-index')}</g>
          {everyTile('map-marks')}
        </svg>
      </div>}
      {/* The field opens Search anything. What the user types or pastes goes there. */}
      {place === 'start' && !withTabs ? <div ref={onTools} className="home-tools" /> : <label className="band-search" onClick={() => openSearchAnything()}>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6" /></svg>
        <input
          type="search"
          value=""
          placeholder={hint}
          aria-label={hint}
          aria-haspopup="dialog"
          aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
          spellCheck={false}
          onChange={(event) => openSearchAnything(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== 'ArrowDown') return
            event.preventDefault()
            openSearchAnything()
          }}
        />
        <kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd>
      </label>}
      {review && (
        <button className="band-button band-line" title={withTabs ? `Open in ${service.name}` : undefined} onClick={review.openInGitLab}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></svg>
          Open in {service.name}
        </button>
      )}
      {/* The last one, so it stands at the same place on every screen. */}
      <AccountName choice={!!place && !review} />
    </header>
  )
}

/** The time of a check on the clock, for the tooltip of Refresh: 14:02:10. */
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** Words that come in from just below, and fade out when they leave. The words next to them do not move. */
function Words({ id, children }: { id: string; children: ReactNode }) {
  const last = useRef<ReactNode>(undefined)
  const [leaving, setLeaving] = useState<ReactNode>()
  if (id) last.current = children
  // A layout effect: the old words are back in the page before it is painted without them.
  useLayoutEffect(() => {
    if (id || last.current === undefined) return setLeaving(undefined)
    setLeaving(last.current)
    last.current = undefined
    const timer = setTimeout(() => setLeaving(undefined), 150)
    return () => clearTimeout(timer)
  }, [id])
  if (id) return <span key={id} className="sb-item sb-arrive">{children}</span>
  // A screen reader does not need words that are on their way out.
  return leaving === undefined ? null : <span className="sb-item sb-leave" aria-hidden>{leaving}</span>
}

/**
 * The bar at the bottom of every screen. While the screen is up to date it says nothing about the check: Refresh and the account.
 * Words come only when the screen is behind or has a problem. A failed pipeline and pending comments stand at the right end.
 */
export function StatusBar() {
  const me = useMe()
  const { checked, checking, stored, problem, background, refresh, review, pending = 0, pipelineFailed } = useFrame()
  const [online, setOnline] = useState(navigator.onLine)
  const [now, setNow] = useState(Date.now())
  /** When the window came back, or the computer woke up. */
  const [back, setBack] = useState<number>()
  /** The user pressed Refresh, and that check still runs. */
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    const seen = () => {
      if (document.visibilityState !== 'visible') return
      setBack(Date.now())
      setNow(Date.now())
    }
    addEventListener('online', change)
    addEventListener('offline', change)
    document.addEventListener('visibilitychange', seen)
    return () => {
      removeEventListener('online', change)
      removeEventListener('offline', change)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [])
  // A new check, or its end, is newer than the last look at the clock.
  useEffect(() => setNow(Date.now()), [checked, checking, problem])
  const running = useRef(checking)
  running.current = checking
  useEffect(() => {
    if (!checking) setAsked(false)
  }, [checking])
  const press = () => {
    setAsked(true)
    // During a check the press only shows that cairn is on it: the answer of that check is the newest there is.
    if (!checking) refresh?.()
    // Nothing started: nothing to say.
    setTimeout(() => running.current || setAsked(false), 500)
  }
  const service = { host: me?.host ?? gitlab.host, name: useWords().name }
  const { tone, text, account, announce } = connection({ online, me, problem, background, service })
  const warn = tone === 'warn'
  const age: Age = { checked, now, limit: behindAfter[review ? 'review' : 'list'], back, failed: warn || stored }
  const late = behind(age)
  // No clock that ticks: one timer for the moment that the words can change.
  const wait = nextChange(age)
  useEffect(() => {
    if (wait === undefined) return
    const due = now + wait
    const timer = setTimeout(() => {
      const at = Date.now()
      // Far too late: the computer slept. The check after it gets the same patience as after a hidden window.
      if (at - due > slept) setBack(at)
      setNow(at)
    }, Math.max(0, due - Date.now()))
    return () => clearTimeout(timer)
  }, [now, wait])
  const check = stored ? 'stored' : checking ? 'checking' : problem ? 'failed' : checked ? 'confirmed' : 'none'
  const tip = stored ? `Stored version. ${checkingWords(service)}` : checking ? checkingWords(service) : checked ? `${problem ? 'Last checked' : 'Checked'} at ${clock(checked)}.` : undefined
  const time = late && checked && <time dateTime={checked}>{late}</time>
  // Which words there are next to a problem. The minutes are not part of it: a new number is not a new entrance.
  const words = warn ? (late ? 'age' : '') : stored && checked ? 'stored' : late ? 'behind' : asked && checking ? 'asked' : ''
  return (
    <footer className="status-bar" aria-label="Status">
      {refresh && (
        // The time of the check is a tooltip around the button, not on it: Refresh itself never changes, and a screen reader does not read the time.
        <span className="sb-check" data-check={check} data-checked={checked} title={tip}>
          <button className={`sb-button${checking ? ' turning' : ''}`} onClick={press}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" /></svg>
            Refresh
          </button>
        </span>
      )}
      <span className={`sb-item sb-account${tone === 'out' ? ' warn' : ''}`}>
        {tone === 'out' && <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3 2 21h20ZM12 10v4m0 3v.2" /></svg>}
        {account}
      </span>
      <span className="sb-words">
        {/* Always in the page, and empty while nothing is wrong. Only problems that nothing else on the screen says are said out loud, once. The time is never in here. */}
        <span className={`sb-item sb-problem${warn ? ' warn sb-arrive' : ''}`}>
          {warn && <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3 2 21h20ZM12 10v4m0 3v.2" /></svg>}
          <span role="status">{warn && announce ? text : ''}</span>
          {warn && !announce && text}
        </span>
        <Words id={words}>
          {warn ? time : stored && checked ? (
            <>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2" /></svg>
              <span>Stored version{time && <>, {time}</>}.{checking && ` ${checkingWords(service)}`}</span>
            </>
          ) : time ? (
            <>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2" /></svg>
              {time}
            </>
          ) : checkingWords(service)}
        </Words>
      </span>
      <span className="sb-right">
        {pipelineFailed && (
          <button className="sb-button pipeline-failed" title="Show the pipelines" onClick={pipelineFailed}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9l6 6m0-6-6 6" /></svg>
            Pipeline failed
          </button>
        )}
        {!online && !pending && <span className="sb-text">Pending comments stay on this computer.</span>}
        {pending > 0 && <span className="sb-text" title={pendingWords(pending)}>{online ? pendingShort(pending) : pendingWords(pending)}</span>}
      </span>
    </footer>
  )
}
