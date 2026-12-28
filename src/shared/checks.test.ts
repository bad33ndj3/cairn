import { describe, expect, test } from 'vitest'
import { checksOf, summaryOf, verdictOf, type About, type MergeFacts } from './checks'

const clean: MergeFacts = { status: 'mergeable', conflict: false, threadsResolved: true, approvals: { required: 1, left: 0, by: ['Sam'] } }
const about = (merge: Partial<MergeFacts>, more: Partial<About> = {}): About => ({ merge: { ...clean, ...merge }, pipeline: 'success', draft: false, ...more })
const words = { target: 'main', openThreads: 0 }

describe('can it be merged', () => {
  test('mergeable is ready, whatever else is known', () => {
    expect(verdictOf(about({}))).toEqual({ kind: 'ready' })
    expect(summaryOf({ kind: 'ready' }, words)).toEqual({ head: 'Ready to merge' })
  })

  test('Not mergeable: one reason, in the order of RULES.md, with behind right after conflict', () => {
    // Everything is wrong at once. Each time the first reason goes away, the next one shows.
    const all: About = { merge: { status: 'not_approved', conflict: true, threadsResolved: false, approvals: { required: 2, left: 1, by: ['Sam'] } }, pipeline: 'failed', draft: true }
    const seen: string[] = []
    const fix: ((a: About) => About)[] = [
      (a) => ({ ...a, pipeline: 'running' }),
      (a) => ({ ...a, merge: { ...a.merge, conflict: false, status: 'need_rebase' } }),
      (a) => ({ ...a, merge: { ...a.merge, status: 'not_approved' } }),
      (a) => ({ ...a, merge: { ...a.merge, status: 'discussions_not_resolved', approvals: { required: 2, left: 0, by: ['Sam', 'Kim'] } } }),
      (a) => ({ ...a, merge: { ...a.merge, status: 'ci_still_running', threadsResolved: true } }),
      (a) => ({ ...a, pipeline: 'success', merge: { ...a.merge, status: 'draft_status' } }),
    ]
    let now = all
    for (const step of [...fix, (a: About) => a]) {
      const v = verdictOf(now)
      seen.push(v.kind === 'blocked' ? v.reason : v.kind)
      now = step(now)
    }
    expect(seen).toEqual(['pipeline-failed', 'conflict', 'behind', 'approval', 'threads', 'running', 'draft'])
  })

  test('each reason in words: draft, behind, conflict, pipeline running, approvals missing', () => {
    const reason = (a: About, openThreads = 0) => summaryOf(verdictOf(a), { target: 'main', openThreads, approvals: a.merge.approvals })
    expect(reason(about({ status: 'draft_status' }, { draft: true }))).toEqual({ head: 'Not ready to merge', reason: 'It is a draft.' })
    expect(reason(about({ status: 'need_rebase' }))).toEqual({ head: 'Not ready to merge', reason: 'The branch is behind main. Rebase it first.' })
    expect(reason(about({ status: 'conflict', conflict: true }))).toEqual({ head: 'Not ready to merge', reason: 'There is a conflict with main.' })
    expect(reason(about({ status: 'ci_still_running' }, { pipeline: 'running' }))).toEqual({ head: 'Not ready to merge', reason: 'The pipeline is still running.' })
    expect(reason(about({ status: 'not_approved', approvals: { required: 2, left: 1, by: ['Sam'] } }))).toEqual({ head: 'Not ready to merge', reason: 'Waiting for approval: 1 of 2.' })
    expect(reason(about({ status: 'not_approved', approvals: undefined }))).toEqual({ head: 'Not ready to merge', reason: 'Waiting for approval.' })
    expect(reason(about({ status: 'discussions_not_resolved', threadsResolved: false }), 2)).toEqual({ head: 'Not ready to merge', reason: '2 open threads must be resolved.' })
    expect(reason(about({ status: 'ci_must_pass' }, { pipeline: 'failed' }))).toEqual({ head: 'Not ready to merge', reason: 'The pipeline failed.' })
  })

  test('GitLab is still checking, or gives a reason that cairn has no words for', () => {
    expect(verdictOf(about({ status: 'checking' }))).toEqual({ kind: 'checking' })
    expect(verdictOf(about({ status: '' }))).toEqual({ kind: 'checking' })
    expect(verdictOf(about({ status: 'requested_changes' }))).toEqual({ kind: 'other', status: 'requested_changes' })
    expect(summaryOf({ kind: 'other', status: 'requested_changes' }, words).reason).toBe('A reviewer asked for changes.')
    for (const status of ['jira_association_missing', 'constructor']) expect(summaryOf({ kind: 'other', status }, words).reason).toBe('GitLab does not allow the merge yet.')
  })
})

describe('the lines of the Checks card', () => {
  const heads = (a: About, more: Partial<Parameters<typeof checksOf>[1]> = {}) => checksOf(a, { target: 'main', openThreads: 0, waitsOnYou: false, ...more }).map((c) => `${c.icon} ${c.head}${c.sub ? ` · ${c.sub}` : ''}`)

  test('all is well: each line passes', () => {
    expect(heads(about({}))).toEqual(['ok Pipeline passed', 'ok 1 of 1 approved · Sam approved', 'ok No open threads', 'ok No conflicts'])
  })

  test('nothing is well: failed, waiting, conflict and draft', () => {
    const a = about({ status: 'not_approved', conflict: true, approvals: { required: 2, left: 1, by: ['Sam'] } }, { pipeline: 'failed', draft: true })
    expect(heads(a, { openThreads: 1, waitsOnYou: true })).toEqual([
      'fail Pipeline failed',
      'wait 1 of 2 approvals · Sam approved. Waiting on you',
      'wait 1 open thread',
      'fail Conflict with main',
      'skip Draft · Mark it as ready in GitLab',
    ])
  })

  test('no pipeline, no rules for approval, behind the target, a pipeline that runs', () => {
    expect(heads(about({ status: 'need_rebase', approvals: { required: 0, left: 0, by: [] } }, { pipeline: undefined }))).toEqual(['skip No pipeline', 'skip No approval needed', 'ok No open threads', 'wait Behind main · Rebase it first'])
    expect(heads(about({ approvals: { required: 0, left: 0, by: ['Kim'] } }, { pipeline: 'pending' }))[0]).toBe('run Pipeline running')
    expect(heads(about({ approvals: { required: 0, left: 0, by: ['Kim'] } }))[1]).toBe('ok Approved · Kim approved')
    expect(heads(about({ status: 'not_approved', approvals: undefined }))[1]).toBe('wait Waiting for approval')
  })

  test('What GitLab did not say is not known, and never a check that passed', () => {
    expect(heads(about({ approvals: undefined }))[1]).toBe('skip Approvals not known · GitLab did not say')
    for (const status of ['', 'unchecked', 'checking', 'preparing', 'approvals_syncing']) {
      expect(heads(about({ status }))[3], status).toBe('skip Conflicts not known · GitLab is still checking')
      expect(heads(about({ status, conflict: true }))[3], status).toBe('fail Conflict with main')
    }
    expect(heads(about({ status: 'draft_status' }))[3]).toBe('ok No conflicts')
  })
})
