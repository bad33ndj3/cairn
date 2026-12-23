import { useEffect, useRef, type ReactNode } from 'react'
import { parseLink } from '../shared/link'

import type { CheckIcon, CheckTone } from '../shared/checks'

/** The icons of the design. Each status pairs one with a word. */
const paths: Record<CheckIcon | 'warn' | 'info', string> = {
  ok: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  fail: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9l6 6m0-6-6 6',
  wait: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  run: 'M21 12a9 9 0 1 1-9-9M10 8l6 4-6 4Z',
  skip: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-9v.2',
  warn: 'M12 3 2 21h20ZM12 10v4m0 3v.2',
}
export const StateIcon = ({ icon, tone }: { icon: CheckIcon | 'warn' | 'info'; tone: CheckTone }) => (
  <svg className={`state-icon ${tone}`} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[icon]} /></svg>
)

/** The card of the States artboard: an icon, what happened, and what the user can do. */
export function StateCard({ icon, tone, head, children, actions, alert, label }: { icon: CheckIcon | 'warn' | 'info'; tone: CheckTone; head: ReactNode; children?: ReactNode; actions?: ReactNode; alert?: boolean; label?: string }) {
  return (
    <div className="state-card" role={alert ? 'alert' : label ? 'status' : undefined} aria-label={label}>
      <StateIcon icon={icon} tone={tone} />
      <div className="state-words">
        <strong>{head}</strong>
        {children}
      </div>
      {actions && <div className="state-actions">{actions}</div>}
    </div>
  )
}

/**
 * A merge request that GitLab does not give: it does not exist, or the account has no access. GitLab says the same 404 for both,
 * so cairn cannot tell them apart. The whole screen says it; Back goes to where the user was.
 */
export function NoAccess({ link, onBack }: { link: string; onBack(): void }) {
  const back = useRef<HTMLButtonElement>(null)
  // After Search anything closes, the focus would go back to the screen behind this one.
  useEffect(() => back.current?.focus(), [])
  const ref = parseLink(link)
  return (
    <main className="state-screen" aria-label="Cannot open the merge request">
      <div role="alert">
        <StateCard icon="fail" tone="danger" head={ref ? `You cannot open !${ref.iid} in ${ref.project}` : 'You cannot open this merge request'} actions={<button ref={back} className="btn" onClick={onBack}>Back</button>}>
          <p>It does not exist, or your account has no access.</p>
        </StateCard>
      </div>
    </main>
  )
}
