import { useEffect, useState } from 'react'
import { connection, pendingWords } from '../shared/connection'
import { ago } from '../shared/overview'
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

/** The bar at the bottom of every screen: the connection, the last check, a failed pipeline and pending comments. */
export function StatusBar() {
  const { login, checked, checking, stored, problem, background, refresh, pending = 0, pipelineFailed } = useFrame()
  const [online, setOnline] = useState(navigator.onLine)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    addEventListener('online', change)
    addEventListener('offline', change)
    // "Checked 12 s ago" stays true.
    const clock = setInterval(() => setNow(Date.now()), 10_000)
    return () => {
      removeEventListener('online', change)
      removeEventListener('offline', change)
      clearInterval(clock)
    }
  }, [])
  // A new check is newer than the last tick of the clock.
  useEffect(() => setNow(Date.now()), [checked])
  const { tone, text, announce } = connection({ online, login, problem, background })
  return (
    <footer className="status-bar" aria-label="Status">
      <span className={`sb-item sb-connection ${tone}`}>
        {tone === 'ok' ? <svg viewBox="0 0 24 24" aria-hidden><path d="M5 12l5 5 9-10" /></svg> : <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3 2 21h20ZM12 10v4m0 3v.2" /></svg>}
        {/* Only problems that nothing else on the screen says are said out loud, once. */}
        <span><span role="status">{announce ? text : ''}</span>{!announce && <>{tone === 'ok' && login && 'Signed in to '}{text}</>}</span>
      </span>
      {tone === 'warn' && login && login !== 'out' && <span className="sb-text">Signed in to gitlab.com</span>}
      {!online && !pending && <span className="sb-text">Pending comments stay on this computer.</span>}
      {refresh && (
        <>
          {/* Not a status: a screen reader would say the time again and again. */}
          <span className="sb-text">{stored && checked ? <>Stored, checked <time dateTime={checked}>{ago(checked, now)}</time>.{checking && ' Checking GitLab…'}</> : checking ? 'Checking GitLab…' : checked && <>Checked <time dateTime={checked}>{ago(checked, now)}</time></>}</span>
          <button className="sb-button" disabled={checking} onClick={refresh}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" /></svg>
            Refresh
          </button>
        </>
      )}
      {pipelineFailed && (
        <button className="sb-button pipeline-failed" title="Show the pipelines" onClick={pipelineFailed}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9l6 6m0-6-6 6" /></svg>
          Pipeline failed
        </button>
      )}
      {pending > 0 && <span className="sb-text">{pendingWords(pending)}</span>}
    </footer>
  )
}
