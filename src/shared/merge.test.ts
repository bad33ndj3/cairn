import { describe, expect, test } from 'vitest'
import type { About, MergeFacts } from './checks'
import { mergeAction, mergeSentence } from './merge'

const clean: MergeFacts = { status: 'mergeable', conflict: false, threadsResolved: true, approvals: { required: 1, left: 0, by: ['Sam'] } }
const about = (merge: Partial<MergeFacts> = {}, more: Partial<About & { state: string }> = {}) => ({ merge: { ...clean, ...merge }, pipeline: 'success', draft: false, state: 'opened', ...more })

describe('the action of the Checks card', () => {
  test('ready: Merge', () => {
    expect(mergeAction(about())).toBe('merge')
    // An older stored version does not say whether the user may merge. GitLab decides then.
    expect(mergeAction(about({ canMerge: undefined }))).toBe('merge')
  })
  test('only the pipeline still runs: Merge when ready', () => {
    expect(mergeAction(about({ status: 'ci_still_running' }, { pipeline: 'running' }))).toBe('when-ready')
    expect(mergeAction(about({ status: 'unchecked' }, { pipeline: 'pending' }))).toBe('when-ready')
  })
  test('another reason first: no action, the card says why', () => {
    expect(mergeAction(about({ status: 'ci_still_running', conflict: true }, { pipeline: 'running' }))).toBeUndefined()
    expect(mergeAction(about({ status: 'not_approved', approvals: { required: 2, left: 1, by: [] } }))).toBeUndefined()
    expect(mergeAction(about({ status: 'ci_still_running' }, { pipeline: 'running', draft: true }))).toBeUndefined()
    expect(mergeAction(about({ status: 'draft_status' }, { draft: true }))).toBeUndefined()
    expect(mergeAction(about({ status: 'need_rebase' }))).toBeUndefined()
    expect(mergeAction(about({ status: 'checking' }))).toBeUndefined()
    expect(mergeAction(about({ status: 'requested_changes' }))).toBeUndefined()
  })
  test('Merged or closed: no Merge', () => {
    expect(mergeAction(about({}, { state: 'merged' }))).toBeUndefined()
    expect(mergeAction(about({}, { state: 'closed' }))).toBeUndefined()
    expect(mergeAction(about({}, { state: 'locked' }))).toBeUndefined()
  })
  test('not allowed, or GitLab merges it by itself already: no action', () => {
    expect(mergeAction(about({ canMerge: false }))).toBeUndefined()
    expect(mergeAction(about({ status: 'ci_still_running', autoMerge: true }, { pipeline: 'running' }))).toBeUndefined()
  })
})

describe('the sentence of the Merge dialog', () => {
  test('the title, then the checks in one sentence', () => {
    expect(mergeSentence('Send failed parcels again', about(), { target: 'main', openThreads: 0 })).toBe('Send failed parcels again. Pipeline passed, 1 of 1 approved, no open threads, no conflicts.')
    expect(mergeSentence('Is this done?', about({ approvals: undefined }, { pipeline: 'running' }), { target: 'main', openThreads: 2 })).toBe('Is this done? Pipeline running, approvals not known, 2 open threads, no conflicts.')
  })
})
