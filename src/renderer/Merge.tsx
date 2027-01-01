import { useRef, useState } from 'react'
import { mergeAction, mergeSentence, newerCommit } from '../shared/merge'
import { isOpen } from '../shared/threads'
import type { HowToMerge, Problem, Snapshot } from '../shared/types'
import { useNamed, useWords } from './account'
import { StateCard } from './StateCard'

/**
 * The Merge dialog: the only way to merge. Opening it writes nothing; only the confirm button does.
 * `newer`: a newer version waits that the user did not read, so it cannot merge.
 */
export function MergeDialog({ snapshot, newer, onMerge, onNewer }: { snapshot: Snapshot; newer: boolean; onMerge(how: HowToMerge): Promise<Problem | undefined>; onNewer(): void }) {
  const named = useNamed()
  const service = useWords()
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  /** Opened again by cairn to show an answer: then the answer stays. */
  const keep = useRef(false)
  const { merge, ref, targetBranch: target, sourceBranch } = snapshot
  const [squash, setSquash] = useState(merge?.squash ?? true)
  const [deleteBranch, setDeleteBranch] = useState(merge?.deleteBranch ?? true)
  const about = merge && { merge, pipeline: snapshot.pipeline, draft: snapshot.draft }
  const action = about && mergeAction({ ...about, state: snapshot.state })
  const whenReady = action === 'when-ready'
  const stale = newer || problem?.kind === 'newer'

  const go = async () => {
    if (busy || stale || !action || problem?.kind === 'unknown-result') return
    setBusy(true)
    setProblem(undefined)
    const refused = await onMerge({ target, squash, deleteBranch, whenReady })
    setBusy(false)
    if (!refused) return panel.current?.hidePopover()
    setProblem(refused)
    // The user can have closed it while GitLab was busy. A refusal must not fail in silence.
    if (!panel.current?.matches(':popover-open')) {
      keep.current = true
      panel.current?.showPopover()
    }
  }
  return (
    <div
      className="panel finish merge-dialog"
      id="merge"
      popover="auto"
      role="dialog"
      aria-label={`Merge this ${service.thing}`}
      ref={panel}
      onBeforeToggle={(event) => {
        const now = event.newState === 'open'
        if (now && !keep.current && !busy) {
          setProblem(undefined)
          setSquash(merge?.squash ?? true)
          setDeleteBranch(merge?.deleteBranch ?? true)
        }
        keep.current = false
        setOpen(now)
      }}
    >
      {open && about && (
        <>
          <div className="finish-head">
            <h2>Merge {service.sign}{ref.iid} into {target}{whenReady ? ' when the pipeline passes' : ''}?</h2>
            <button className="btn-small" popoverTarget="merge" popoverTargetAction="hide" disabled={busy}>Close</button>
          </div>
          <p>{mergeSentence(snapshot.title, about, { target, openThreads: snapshot.threads.filter(isOpen).length }, service)}</p>
          <label className="merge-option">
            <input type="checkbox" checked={squash} disabled={busy} onChange={(event) => setSquash(event.target.checked)} />
            Squash the commits into one
          </label>
          <label className="merge-option">
            <input type="checkbox" checked={deleteBranch} disabled={busy} onChange={(event) => setDeleteBranch(event.target.checked)} />
            <span>Delete the branch <code className="branch">{sourceBranch}</code></span>
          </label>
          <p className="muted">This writes to {service.name} and cannot be undone from cairn.</p>
          {stale ? (
            <StateCard
              alert
              icon="warn"
              tone="attention"
              head={newerCommit}
              actions={newer && <button className="btn" onClick={() => (panel.current?.hidePopover(), onNewer())}>Show the newer version</button>}
            >
              <p>Nothing is merged. Someone pushed after the version you read.</p>
            </StateCard>
          ) : problem && (
            <StateCard alert icon="fail" tone="danger" head={problem.kind === 'unknown-result' ? `Check the merge in ${service.name}` : 'Not merged'}>
              <p>{problem.message}</p>
            </StateCard>
          )}
          {named && <p className="sends-as">Merges as <strong>{named}</strong></p>}
          <div className="actions">
            <button className="btn-merge" disabled={busy || stale || !action || problem?.kind === 'unknown-result'} onClick={go}>
              {busy ? 'Merging…' : whenReady ? 'Merge when ready' : 'Merge now'}
            </button>
            <button className="btn" popoverTarget="merge" popoverTargetAction="hide" disabled={busy}>Cancel</button>
          </div>
          {busy && <p className="small" role="status">Merging. Wait for {service.name}.</p>}
        </>
      )}
    </div>
  )
}
