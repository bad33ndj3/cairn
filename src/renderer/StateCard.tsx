import type { ReactNode } from 'react'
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
