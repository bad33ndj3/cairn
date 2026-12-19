import { useEffect, useState } from 'react'
import { lineOf, type Updates } from '../shared/updates'

/** The quiet line about updates, in a corner over the page. It takes no focus and moves nothing. */
export function UpdateLine() {
  const [updates, setUpdates] = useState<Updates>()
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    const stop = window.cairn.onUpdates((next) => {
      setUpdates(next)
      setClosed(false)
    })
    void window.cairn.updates().then((answer) => answer.ok && setUpdates((now) => now ?? answer.value))
    return stop
  }, [])
  const line = updates && lineOf(updates)
  // "Up to date" goes away by itself.
  useEffect(() => {
    if (!line?.fades) return
    const timer = setTimeout(() => setClosed(true), 6000)
    return () => clearTimeout(timer)
  }, [updates, line?.fades])
  const shown = line && !closed
  return (
    <div className="update-line" role="status" aria-label="Updates" hidden={!shown}>
      {shown && (
        <>
          <span>{line.text}</span>
          {line.restart && <button className="btn-small" onClick={() => window.cairn.restartNow()}>Restart now</button>}
          {line.link && <button className="btn-link" onClick={() => window.cairn.openReleases()}>Release page</button>}
          <button className="btn-small close" aria-label="Close" title="Close" onClick={() => setClosed(true)}>
            <svg viewBox="0 0 16 16" aria-hidden><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>
        </>
      )}
    </div>
  )
}
