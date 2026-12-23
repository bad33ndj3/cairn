import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { behind, behindAfter, nextChange, slept, type Age } from '../shared/behind'
import { checkingWords, connection, pendingShort, pendingWords } from '../shared/connection'
import { useFrame } from './facts'
import { openSearchAnything } from './SearchAnything'

const mac = navigator.platform.startsWith('Mac')

/** Eight contour lines. They are drawn once; CSS moves them. */
const waves = Array.from({ length: 8 }, (_, j) => {
  const y = 4 + j * 5
  const a = (3 + 2 * Math.sin(j * 0.9)).toFixed(1)
  let d = `M0 ${y} q32.5 ${-a} 65 0`
  for (let x = 65; x < 2080; x += 65) d += ' t65 0'
  return { d, flow: `${26 + j * 5}s`, reverse: j % 2 === 1, breath: `${8 + (j % 3) * 2}s`, delay: `${-j * 1.7}s` }
})

/** The stones mark. One colour: the colour of the text around it. */
export const StonesMark = ({ size = 22 }: { size?: number }) => (
  <svg className="stones" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <path d="M20 6Q29 -2 38 6Q41 13 25 13Q13 13 20 6M8 21Q12 13 30 16Q44 21 32 26Q3 32 8 21M2 39Q8 29 32 29Q49 30 46 41Q43 48 11 46Q-2 46 2 39" />
  </svg>
)

/** Where the user is outside a merge request. */
export type Place = 'start' | 'settings'

/** The band on top of every screen: the mark, the way back or the places, the moving contour lines and the search field. */
export function Band({ place, onPlace, onTools }: { onTools(node: HTMLDivElement | null): void; place?: Place; onPlace(place: Place): void }) {
  const { review } = useFrame()
  // The lines stand still while nobody can see them.
  const [hidden, setHidden] = useState(document.visibilityState === 'hidden')
  useEffect(() => {
    const change = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  const hint = review ? 'Search files and words' : 'Search, or paste a GitLab link'
  return (
    <header className={`band${hidden ? ' still' : ''}`}>
      <span className="logo"><StonesMark /><span>cair<span className="logo-n">n</span></span></span>
      {place && !review && (
        <>
          <span className="band-rule" aria-hidden />
          <nav className="band-places" aria-label="Places">
            <button className="band-button" aria-current={place === 'start' ? 'page' : undefined} onClick={() => onPlace('start')}>Merge requests</button>
            <button className="band-button" aria-current={place === 'settings' ? 'page' : undefined} onClick={() => onPlace('settings')}>Settings</button>
          </nav>
        </>
      )}
      {review && (
        <>
          <span className="band-rule" aria-hidden />
          <button className="band-button band-back" onClick={review.back}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M20 12H4m7-7-7 7 7 7" /></svg>
            Merge requests
          </button>
          <span className="band-path cut" title={review.name}>/ {review.name}</span>
        </>
      )}
      <div className="ridge" aria-hidden>
        <svg width="2080" height="44" viewBox="0 0 2080 44">
          {waves.map((w) => (
            <g key={w.d} className="wave" style={{ animationDuration: w.flow, animationDirection: w.reverse ? 'reverse' : 'normal' }}>
              <path d={w.d} style={{ animationDuration: w.breath, animationDelay: w.delay }} />
            </g>
          ))}
        </svg>
      </div>
      {/* The field opens Search anything. What the user types or pastes goes there. */}
      {place === 'start' ? <div ref={onTools} className="home-tools" /> : <label className="band-search" onClick={() => openSearchAnything()}>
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
        <button className="band-button band-line" onClick={review.openInGitLab}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></svg>
          Open in GitLab
        </button>
      )}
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
  const { login, checked, checking, stored, problem, background, refresh, review, pending = 0, pipelineFailed } = useFrame()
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
  const { tone, text, account, announce } = connection({ online, login, problem, background })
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
  const tip = stored ? `Stored version. ${checkingWords()}` : checking ? checkingWords() : checked ? `${problem ? 'Last checked' : 'Checked'} at ${clock(checked)}.` : undefined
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
              <span>Stored version{time && <>, {time}</>}.{checking && ` ${checkingWords()}`}</span>
            </>
          ) : time ? (
            <>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2" /></svg>
              {time}
            </>
          ) : checkingWords()}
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
