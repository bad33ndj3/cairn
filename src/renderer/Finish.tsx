import { useReducer, useRef, useState } from 'react'
import { linkOf } from '../shared/link'
import { pathOf, shortName } from '../shared/order'
import { choices } from '../shared/pending'
import { lookup } from '../shared/table'
import { isOpen } from '../shared/threads'
import type { Decision, Draft, Problem, Snapshot } from '../shared/types'
import { useNamed, useWords } from './account'
import { StateCard, StateIcon } from './StateCard'
import { ofVersion, useReview } from './review-context'
import { Composer } from './Threads'

const decisions: [Decision, string][] = [['approve', 'Approve'], ['request', 'Request changes'], ['comment', 'Comment']]
const comments = (n: number) => `${n} ${n === 1 ? 'comment' : 'comments'}`

/** `worker.go:36-44`. The word "old" says that the lines are in the version before. After another target branch it says of which version. */
export function placeOf(d: Draft, { threads, files, refs }: Snapshot) {
  if (d.kind === 'general') return { name: 'General comment' }
  const thread = threads.find((t) => t.id === d.threadId)
  const at = thread ? thread.place && { ...thread.place, path: thread.place.newPath } : d.path ? { ...d, path: d.path } : undefined
  const file = at && files.find((f) => f.newPath === at.path || f.oldPath === at.path)
  const lines = at?.start ? `:${at.start}${at.end !== at.start ? `-${at.end}` : ''}` : ''
  const old = at?.start && at.side === 'old' && file?.kind !== 'deleted' ? ' (old)' : ''
  const where = at && `${at.path.split('/').pop()}${lines}${old}${at.start ? ofVersion(at, refs) : ''}`
  return {
    name: d.kind !== 'reply' ? where! : thread ? `Answer to ${thread.notes[0].author.name}${where ? `, ${where}` : ''}` : 'Answer in a thread that is gone',
    path: file && pathOf(file),
    full: at?.path,
  }
}

const pipelines: Record<string, string> = { success: 'passed', running: 'is running', pending: 'is waiting', created: 'is waiting', failed: 'failed', canceled: 'was stopped', skipped: 'was skipped', manual: 'waits for a person' }

/** Everything that is pending, and the decision. It stays as it was when the user closes it and comes back. */
export function Finish({ total, viewed, onNewer }: { total: number; viewed: number; onNewer(): void }) {
  const { snapshot, drafts, words, write, finish, openPage } = useReview()
  const named = useNamed()
  const service = useWords()
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  // The review has the words, because it hears first that they arrived. Typing does not draw the review again, so this does.
  const summary = words('summary')
  const [, typed] = useReducer((n: number) => n + 1, 0)
  /** `summary`: GitLab did not say whether the summary arrived. */
  const [problem, setProblem] = useState<Problem & { summary?: boolean }>()
  const waits = drafts.some((d) => d.kind === 'summary' && d.state === 'sending')
  /** What was not sent, and the decision that still waits for it. */
  const [failed, setFailed] = useState<{ decision: Decision; refused: string[]; total: number }>()
  const pending = drafts.filter((d) => d.pending)
  const others = drafts.filter((d) => !d.pending && d.kind !== 'summary' && words(d.id).trim()).length
  const { standing, pipeline } = snapshot
  const why = choices(snapshot, pending.length, summary, service)
  const refused = failed && pending.filter((d) => failed.refused.includes(d.id))
  const threads = snapshot.threads.filter(isOpen).length

  const go = async (decision: Decision, anyway = false) => {
    if (busy) return
    setBusy(true)
    setProblem(undefined)
    const answer = await finish(decision, anyway)
    setBusy(false)
    setFailed(undefined)
    if (!answer.ok) setProblem(answer.problem)
    else if (answer.value.decided) {
      panel.current?.hidePopover()
      return
    } else {
      const { problem, refused, total, drafts } = answer.value
      if (refused.length) setFailed({ decision, refused, total })
      else setProblem(problem && { ...problem, summary: drafts.some((d) => d.kind === 'summary' && d.state === 'sending') })
    }
    // The user can have closed the list while GitLab was busy. It must not fail in silence.
    if (!panel.current?.matches(':popover-open')) panel.current?.showPopover()
  }
  const follow = (d: Draft, path?: string) => {
    panel.current?.hidePopover()
    openPage(path, d.kind === 'reply' && snapshot.threads.some((t) => t.id === d.threadId) ? { thread: d.threadId! } : { draft: d.id })
  }
  // The same reason once, also when it stops two decisions.
  const reasons = [...new Set(decisions.flatMap(([d]) => why[d] ?? []))]
  return (
    <div className="panel finish" id="finish" popover="auto" role="dialog" aria-label="Finish review" ref={panel} onBeforeToggle={(event) => setOpen(event.newState === 'open')}>
      {open && (
        <>
          <div className="finish-head">
            <h2>Finish review</h2>
            <button className="btn-small" popoverTarget="finish" popoverTargetAction="hide">Close</button>
          </div>
          <p className="muted">{pending.length ? `${pending.length} pending ${pending.length === 1 ? 'comment' : 'comments'}, only you can see ${pending.length === 1 ? 'it' : 'them'}` : 'No pending comments'}</p>
          <p className="muted small">
            {[`${viewed} of ${total} viewed`, `${threads} open ${threads === 1 ? 'thread' : 'threads'}`, pipeline ? `Pipeline ${lookup(pipelines, pipeline) ?? pipeline}` : 'No pipeline'].join(' · ')}
          </p>
          {pending.length > 0 && (
            <ul className="pending-list">
              {pending.map((d) => {
                const { name, path, full } = placeOf(d, snapshot)
                return (
                  <li key={d.id}>
                    <Composer draft={d} label={name} inList={<button className="btn-link" title={full} disabled={busy} onClick={() => follow(d, path)}>{name}</button>} />
                  </li>
                )
              })}
            </ul>
          )}
          {others > 0 && <p className="small">You also have {others === 1 ? '1 text that is' : `${others} texts that are`} not added to the review. {others === 1 ? 'It stays' : 'They stay'} here.</p>}
          <label>
            Summary (optional)
            <textarea
              rows={3}
              value={summary}
              readOnly={busy}
              onChange={(event) => {
                const saved = write('summary', event.target.value)
                typed()
                void saved.then((p) => p && setProblem({ ...p, message: `Your summary is not stored on this computer yet. ${p.message}` }))
              }}
            />
          </label>
          {refused && refused.length > 0 && (
            <StateCard
              alert
              icon="fail"
              tone="danger"
              head={`${refused.length} of ${comments(failed.total)} ${refused.length === 1 ? 'was' : 'were'} not sent`}
              actions={
                <>
                  <button className="btn" disabled={busy} onClick={() => go(failed.decision)}>Try again</button>
                  {(failed.decision !== 'comment' || summary.trim()) && (
                    <button className="btn" disabled={busy} onClick={() => go(failed.decision, true)}>{{ approve: 'Approve anyway', request: 'Request changes anyway', comment: 'Send the summary anyway' }[failed.decision]}</button>
                  )}
                </>
              }
            >
              {[...new Set(refused.map((d) => d.refused))].map((r) => <p key={r}>{r}</p>)}
              <p>{refused.length === 1 ? 'It is' : 'They are'} still pending{failed.total > refused.length ? '. The others are sent' : ''}.</p>
              {failed.decision === 'approve' ? <p>Your approval is not sent.</p> : failed.decision === 'request' && <p>Your request for changes is not sent.</p>}
            </StateCard>
          )}
          {problem?.summary && !waits ? <p className="small" role="status">Your summary did arrive.</p> : problem && (
            <div className="banner banner-danger" role="alert">
              <p>{problem.message}</p>
              {problem.kind === 'newer' && <button className="btn-small" onClick={() => (setProblem(undefined), panel.current?.hidePopover(), onNewer())}>Show the newer version</button>}
              {problem.kind === 'only-in-gitlab' && <button className="btn-small" onClick={() => window.cairn.openLink(linkOf(snapshot.ref))}>Open in {service.name}</button>}
            </div>
          )}
          {viewed < total && <p className="unread"><StateIcon icon="warn" tone="attention" />{total - viewed} {total - viewed === 1 ? 'file' : 'files'} not viewed yet</p>}
          {named && <p className="sends-as">Sends as <strong>{named}</strong></p>}
          <div className="actions">
            {decisions.map(([decision, name]) => (
              <button key={decision} className={decision === 'approve' ? 'btn-primary' : 'btn'} disabled={busy || !!why[decision]} aria-describedby={why[decision] && 'finish-why'} onClick={() => go(decision)}>{decision === 'approve' && named ? `${name} as ${named}` : name}</button>
            ))}
          </div>
          {busy && <p className="small" role="status">Sending your review.</p>}
          <div className="notes-small" id="finish-why">
            {reasons.map((r) => <p className="muted small" key={r}>{r}</p>)}
            {!why.request && !standing!.blocks && <p className="muted small">Request changes does not stop the merge in this project.</p>}
            {!why.request && standing!.approved && <p className="muted small">Request changes takes your approval back.</p>}
          </div>
        </>
      )}
    </div>
  )
}
