import { lookup } from './table'
import { wordsOf, type Words } from './words'

/** What GitLab says about merging one merge request. It is about the latest commit, whatever version the user reads. */
export type MergeFacts = {
  /** `detailed_merge_status` in the words of GitLab, such as `mergeable`, `need_rebase` or `not_approved`. Empty when GitLab did not say. */
  status: string
  conflict: boolean
  /** False when GitLab blocks the merge on threads that are not resolved. */
  threadsResolved: boolean
  /** Undefined when GitLab did not answer about approvals. */
  approvals?: { required: number; left: number; by: string[] }
  /** `user.can_merge` of GitLab. Undefined in a version that an older cairn stored: then GitLab decides at the merge. */
  canMerge?: boolean
  /** GitLab merges it by itself when the pipeline passes. */
  autoMerge?: boolean
  /** What GitLab proposes for squash and for deleting the source branch. Undefined when GitLab does not say. */
  squash?: boolean
  deleteBranch?: boolean
}

/** Why it cannot be merged. The order decides, as in RULES.md; behind comes right after conflict, because both are about the branch. */
export const blockers = ['pipeline-failed', 'conflict', 'behind', 'approval', 'threads', 'running', 'draft'] as const
export type Blocker = (typeof blockers)[number]

export type Verdict =
  | { kind: 'ready' }
  | { kind: 'blocked'; reason: Blocker }
  /** GitLab is still checking, or said nothing yet. */
  | { kind: 'checking' }
  /** A reason of GitLab that cairn has no own words for. */
  | { kind: 'other'; status: string }

export type About = { merge: MergeFacts; pipeline?: string; draft: boolean }

const running = new Set(['created', 'waiting_for_resource', 'preparing', 'pending', 'running', 'scheduled'])
const checking = new Set(['', 'unchecked', 'checking', 'preparing', 'approvals_syncing'])

/** One verdict: ready, or the first reason in the order of RULES.md. */
export function verdictOf({ merge, pipeline = '', draft }: About): Verdict {
  const { status } = merge
  if (status === 'mergeable') return { kind: 'ready' }
  const fits: Record<Blocker, boolean> = {
    'pipeline-failed': pipeline === 'failed',
    conflict: merge.conflict || status === 'conflict',
    behind: status === 'need_rebase',
    approval: status === 'not_approved' || (!!merge.approvals && merge.approvals.left > 0),
    threads: !merge.threadsResolved || status === 'discussions_not_resolved',
    running: running.has(pipeline) || status === 'ci_still_running',
    draft: draft || status === 'draft_status',
  }
  const reason = blockers.find((b) => fits[b])
  if (reason) return { kind: 'blocked', reason }
  return checking.has(status) ? { kind: 'checking' } : { kind: 'other', status }
}

const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** The words of a reason that GitLab gives, for the ones cairn has no own reason for. */
const otherWords = ({ thing }: Words): Record<string, string> => ({
  requested_changes: 'A reviewer asked for changes.',
  blocked_status: `Another ${thing} must merge first.`,
  ci_must_pass: 'The pipeline must pass first.',
  not_open: 'It is not open.',
  merge_request_blocked: `Another ${thing} must merge first.`,
})

/** The head of the Checks card and its one reason. */
export function summaryOf(verdict: Verdict, { target, openThreads, approvals }: { target: string; openThreads: number; approvals?: MergeFacts['approvals'] }, service: Words = wordsOf.gitlab): { head: string; reason?: string } {
  if (verdict.kind === 'ready') return { head: 'Ready to merge' }
  if (verdict.kind === 'checking') return { head: 'Checking if it can be merged', reason: `${service.name} is still checking.` }
  if (verdict.kind === 'other') return { head: 'Not ready to merge', reason: lookup(otherWords(service), verdict.status) ?? `${service.name} does not allow the merge yet.` }
  const given = approvals ? approvals.required - approvals.left : 0
  const reason: Record<Blocker, string> = {
    'pipeline-failed': 'The pipeline failed.',
    conflict: `There is a conflict with ${target}.`,
    behind: `The branch is behind ${target}. Rebase it first.`,
    approval: approvals && approvals.required > 0 ? `Waiting for approval: ${given} of ${approvals.required}.` : 'Waiting for approval.',
    threads: openThreads > 0 ? `${plural(openThreads, 'open thread')} must be resolved.` : 'Open threads must be resolved.',
    running: 'The pipeline is still running.',
    draft: 'It is a draft.',
  }
  return { head: 'Not ready to merge', reason: reason[verdict.reason] }
}

export type CheckTone = 'success' | 'danger' | 'attention' | 'muted'
export type CheckIcon = 'ok' | 'fail' | 'wait' | 'run' | 'skip'
export type Check = { name: string; tone: CheckTone; icon: CheckIcon; head: string; sub?: string }

const pipelineWords: Record<string, string> = { canceled: 'Pipeline stopped', skipped: 'Pipeline skipped', manual: 'Pipeline waits for a person' }

/** The lines of the open Checks card: pipeline, approvals, threads, the branch, and draft. Each has an icon and a word. */
export function checksOf({ merge, pipeline, draft }: About, { target, openThreads, waitsOnYou }: { target: string; openThreads: number; waitsOnYou: boolean }, service: Words = wordsOf.gitlab): Check[] {
  const list: Check[] = []
  list.push(
    !pipeline ? { name: 'pipeline', tone: 'muted', icon: 'skip', head: 'No pipeline' }
      : pipeline === 'success' ? { name: 'pipeline', tone: 'success', icon: 'ok', head: 'Pipeline passed' }
        : pipeline === 'failed' ? { name: 'pipeline', tone: 'danger', icon: 'fail', head: 'Pipeline failed' }
          : running.has(pipeline) ? { name: 'pipeline', tone: 'muted', icon: 'run', head: 'Pipeline running' }
            : { name: 'pipeline', tone: 'muted', icon: 'skip', head: lookup(pipelineWords, pipeline) ?? `Pipeline ${pipeline}` },
  )
  const a = merge.approvals
  const by = a?.by.length ? `${a.by.join(', ')} approved` : 'Nobody approved yet'
  const sub = waitsOnYou ? `${by}. Waiting on you` : by
  if (a && a.required > 0) {
    const given = a.required - a.left
    list.push(a.left > 0 ? { name: 'approvals', tone: 'attention', icon: 'wait', head: `${given} of ${a.required} approvals`, sub } : { name: 'approvals', tone: 'success', icon: 'ok', head: `${given} of ${a.required} approved`, sub: by })
  } else if (merge.status === 'not_approved') list.push({ name: 'approvals', tone: 'attention', icon: 'wait', head: 'Waiting for approval', ...(a && { sub }) })
  else if (a?.by.length) list.push({ name: 'approvals', tone: 'success', icon: 'ok', head: 'Approved', sub: by })
  else list.push(a ? { name: 'approvals', tone: 'muted', icon: 'skip', head: 'No approval needed' } : { name: 'approvals', tone: 'muted', icon: 'skip', head: 'Approvals not known', sub: `${service.name} did not say` })
  list.push(openThreads > 0 ? { name: 'threads', tone: 'attention', icon: 'wait', head: plural(openThreads, 'open thread') } : { name: 'threads', tone: 'success', icon: 'ok', head: 'No open threads' })
  list.push(
    merge.conflict || merge.status === 'conflict' ? { name: 'branch', tone: 'danger', icon: 'fail', head: `Conflict with ${target}` }
      : merge.status === 'need_rebase' ? { name: 'branch', tone: 'attention', icon: 'wait', head: `Behind ${target}`, sub: 'Rebase it first' }
        : checking.has(merge.status) ? { name: 'branch', tone: 'muted', icon: 'skip', head: 'Conflicts not known', sub: `${service.name} is still checking` }
          : { name: 'branch', tone: 'success', icon: 'ok', head: 'No conflicts' },
  )
  if (draft || merge.status === 'draft_status') list.push({ name: 'draft', tone: 'muted', icon: 'skip', head: 'Draft', sub: `Mark it as ready in ${service.name}` })
  return list
}
