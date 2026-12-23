import { useEffect, useState } from 'react'
import { useLive } from './review-context'

/** How long the check mark stays, in milliseconds. */
const shown = 1300

/**
 * Copies one thing. When it really is on the clipboard, the icon is a check mark for a moment, and `copy` says `said` out loud.
 * `label`: words on the button. `copy`: outside a review, where nothing else says it.
 */
export function CopyButton({ text, name, said, label, className = 'btn-small', copy }: {
  text: string
  name: string
  said: string
  label?: string
  className?: string
  copy?(text: string, said: string): Promise<boolean>
}) {
  const live = useLive()
  /** Goes up with every copy, so the time starts again. 0: no check mark. */
  const [copied, setCopied] = useState(0)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(0), shown)
    return () => clearTimeout(timer)
  }, [copied])
  const press = async () => {
    const ok = await (copy ?? live.now().copy)(text, said)
    setCopied((n) => (ok ? n + 1 : 0))
  }
  return (
    <button className={`${className} copy-button${copied ? ' copied' : ''}`} aria-label={name} title={name} onClick={press}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path className="copy-shape" d="M9 9h11v11H9zM5 15H4V4h11v1" />
        <path className="copy-tick" pathLength={1} d="M5 12.5 10 17.5 19 7" />
      </svg>
      {label && <span className="copy-label">{label}</span>}
    </button>
  )
}
