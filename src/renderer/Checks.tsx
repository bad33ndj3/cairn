import { useState } from 'react'
import { checksOf, summaryOf, verdictOf, type Blocker, type CheckIcon, type CheckTone } from '../shared/checks'
import { linkOf } from '../shared/link'
import { mergeAction } from '../shared/merge'
import { isOpen } from '../shared/threads'
import type { Draft, Snapshot } from '../shared/types'
import { useWords } from './account'

import { StateCard, StateIcon } from './StateCard'

/** The icon of each reason, as on the States artboard: red for what is broken, amber for what waits, grey for what runs or is a draft. */
const looks: Record<Blocker, readonly [CheckIcon | 'warn', CheckTone]> = {
  'pipeline-failed': ['fail', 'danger'],
  conflict: ['fail', 'danger'],
  behind: ['warn', 'attention'],
  approval: ['wait', 'attention'],
  threads: ['wait', 'attention'],
  running: ['run', 'muted'],
  draft: ['skip', 'muted'],
}

/** Remembered while cairn runs, so a look of the watch does not open it again. */
let foldedNow = false

/** Can it be merged? One reason when not, and the checks under it. Under the card: Merge or Merge when ready, which only open the Merge dialog. */
export function ChecksCard({ snapshot, mine, unread = 0 }: {
  snapshot: Snapshot
  mine: boolean
  /** Files the user has not viewed yet. Until it is 0, Merge is the quiet one of the two buttons in this column. */
  unread?: number
}) {
  const [folded, setFolded] = useState(foldedNow)
  const service = useWords()
  const { merge, pipeline, draft, standing, targetBranch: target } = snapshot
  if (!merge || snapshot.state !== 'opened') return
  const about = { merge, pipeline, draft }
  const openThreads = snapshot.threads.filter(isOpen).length
  const verdict = verdictOf(about)
  const { head, reason } = summaryOf(verdict, { target, openThreads, approvals: merge.approvals }, service)
  const checks = checksOf(about, { target, openThreads, waitsOnYou: !mine && !!standing?.mayApprove && !standing.approved }, service)
  const [icon, tone] = verdict.kind === 'ready' ? (['ok', 'success'] as const) : verdict.kind === 'checking' ? (['run', 'muted'] as const) : verdict.kind === 'other' ? (['fail', 'danger'] as const) : looks[verdict.reason]
  const action = mergeAction({ ...about, state: snapshot.state })
  const reason1 = verdict.kind === 'blocked' && verdict.reason
  // D5: only Merge and Merge when ready write to GitLab. The rest opens the merge request there.
  const inGitLab = (name: string) => <button key={name} className="btn" onClick={() => window.cairn.openLink(linkOf(snapshot.ref))}>{name} in {service.name}</button>
  const actions = [
    merge.autoMerge && <p key="auto" className="merge-auto"><StateIcon icon="run" tone="muted" />{service.name} merges it when the pipeline passes.</p>,
    action === 'merge' && <button key="merge" className={unread ? 'btn-merge waits' : 'btn-merge'} title={unread ? `${unread} ${unread === 1 ? 'file' : 'files'} not viewed yet` : undefined} popoverTarget="merge">Merge</button>,
    action === 'when-ready' && <button key="when-ready" className="btn" popoverTarget="merge">Merge when ready</button>,
    reason1 === 'behind' && inGitLab('Rebase'),
    reason1 === 'draft' && mine && inGitLab('Mark as ready'),
  ].filter(Boolean)
  return (
    <section className="checks-section" aria-label="Checks and merging">
      <details
        className="checks-card"
        open={!folded}
        onToggle={(event) => {
          const now = !event.currentTarget.open
          foldedNow = now
          setFolded(now)
        }}
      >
        <summary aria-label={`Checks: ${head}${reason ? `. ${reason}` : ''}`}>
          <StateIcon icon={icon} tone={tone} />
          <span className="state-words">
            <strong className={`checks-head ${tone}`}>{head}</strong>
            {reason && <span className="checks-reason">{reason}</span>}
          </span>
          <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <ul className="checks" aria-label="Checks">
          {checks.map((c) => (
            <li key={c.name} className="check">
              <StateIcon icon={c.icon} tone={c.tone} />
              <span><strong>{c.head}</strong>{c.sub && <span className="muted">{c.sub}</span>}</span>
            </li>
          ))}
        </ul>
      </details>
      {actions.length > 0 && <div className="merge-actions">{actions}</div>}
    </section>
  )
}

/** Pending comments that GitLab did not take. They stay pending, so nothing is lost. */
export function NotSentCard({ refused, name, onOpen }: { refused: Draft[]; name(d: Draft): { name: string; full?: string; open(): void }; onOpen?(): void }) {
  if (!refused.length) return
  const n = refused.length
  return (
    <StateCard
      icon="fail"
      tone="danger"
      head={`${n} ${n === 1 ? 'comment was' : 'comments were'} not sent`}
      actions={<button className="btn" popoverTarget="finish" onClick={onOpen}>Open Finish review</button>}
    >
      {[...new Set(refused.map((d) => d.refused!))].map((r) => <p key={r}>{r}</p>)}
      <p>{n === 1 ? 'It is' : 'They are'} still pending. Send {n === 1 ? 'it' : 'them'} again from Finish review.</p>
      <ul className="not-sent">
        {refused.map((d) => {
          const at = name(d)
          return <li key={d.id}><button className="btn-link" title={at.full} onClick={at.open}>{at.name}</button></li>
        })}
      </ul>
    </StateCard>
  )
}
