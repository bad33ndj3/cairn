/** What goes to GitLab when the user sends a review, and when. The expected writes are written out: this is the path that others see. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { Decision } from '../shared/types'
import { createFake, handle, link, sha } from '../../tests/fake-gitlab'
import { openNow, ref } from '../../tests/main-setup'
import { createGitLab } from './gitlab'
import { createReviews } from './reviews'
import { openStore } from './store'

const at = { head: sha('head'), base: sha('base') }
/** Opens a merge request with these pending comments and this summary. From then on, `asked` has every request. `first` runs before GitLab answers one. */
async function opened({ pending = false, summary = false } = {}) {
  const fake = createFake({ 'src/a.ts': { old: 'one\ntwo\n', new: 'one\nthree\n' } })
  const asked: { method: string; path: string; body?: unknown }[] = []
  const hooks = { first: (_method: string, _path: string): number | void => undefined }
  const gitlab = createGitLab(async (_, method, path, body) => {
    const status = hooks.first(method, path)
    asked.push({ method, path, ...(body !== undefined && { body }) })
    const answer = status ? { status, headers: {}, body: '{}' } : handle(fake.folder, method, path, body)!
    return { status: answer.status, headers: new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body as string) }
  })
  const reviews = createReviews(gitlab, openStore(mkdtempSync(join(tmpdir(), 'cairn-store-'))))
  await openNow(reviews, link)
  if (pending) {
    await reviews.saveDraft(ref, { id: 'd1', kind: 'thread', path: 'src/a.ts', side: 'new', start: 2, end: 2, ...at, text: 'Why three?', state: 'draft' })
    await reviews.add(ref, 'd1', false)
    await reviews.saveDraft(ref, { id: 'd2', kind: 'general', text: 'All good.', state: 'draft' })
    await reviews.add(ref, 'd2', false)
  }
  if (summary) await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.\n/merge', state: 'draft' })
  const seen = (await reviews.refresh(ref)).drafts.filter((d) => d.pending).map(({ id, text }) => ({ id, text }))
  const ids = fake.state.drafts.map((d) => d.id)
  asked.length = 0
  return { fake, reviews, asked, hooks, ids, finish: (decision: Decision) => reviews.finish(ref, at, decision, seen, false) }
}
const writes = (asked: { method: string }[]) => asked.filter((a) => !['GET', 'HEAD'].includes(a.method))
const mr = 'projects/4242/merge_requests/12'

describe('Send the review', () => {
  const all = (['comment', 'approve', 'request'] as const).flatMap((decision) => [false, true].flatMap((pending) => [false, true].map((summary) => ({ decision, pending, summary }))))
  test.each(all)('Everything is sent: $decision, pending comments $pending, summary $summary', async ({ decision, pending, summary }) => {
    const { asked, ids, finish } = await opened({ pending, summary })
    const done = await finish(decision)
    const post = (path: string, body: object) => ({ method: 'POST', path: `${mr}/${path}`, body })
    const empty = decision === 'comment' && !pending && !summary
    expect(done).toMatchObject(empty ? { decided: false, problem: { kind: 'not-allowed' } } : { decided: true, drafts: [], refused: [] })
    expect(writes(asked)).toEqual(empty ? [] : [
      ...(pending ? [post('draft_notes/bulk_publish', { ids })] : []),
      ...(decision === 'approve' ? [post('approve', { sha: at.head })] : []),
      ...(decision === 'request' ? [post('draft_notes/bulk_publish', { ids: [], reviewer_state: 'requested_changes' })] : []),
      ...(summary ? [post('notes', { body: 'Fine.\n\\/merge' })] : []),
      ...(decision === 'comment' ? [post('draft_notes/bulk_publish', { ids: [], reviewer_state: 'reviewed' })] : []),
    ])
  })

  test('a pending comment that changes in GitLab while cairn reads the merge request: nothing is sent', async () => {
    for (const change of [
      (s: any) => (s.drafts[1].note = 'Changed on the website'),
      (s: any) => s.drafts.push({ ...s.drafts[1], id: 78, note: 'Not seen' }),
      (s: any) => s.drafts.pop(),
    ]) for (const decision of ['comment', 'approve', 'request'] as const) {
      const { fake, asked, hooks, finish } = await opened({ pending: true, summary: true })
      // The last questions about the merge request itself.
      hooks.first = (_, path) => {
        if (path.endsWith('/approvals')) {
          hooks.first = () => {}
          fake.change(change)
        }
      }
      expect(await finish(decision)).toMatchObject({ decided: false, problem: { kind: 'other-list' } })
      expect(writes(asked)).toEqual([])
    }
  })

  test('the version of GitLab is asked first, once, and only to publish: nothing stands between the look at the pending comments and sending them', async () => {
    const { reviews, asked, finish } = await opened({ pending: true })
    await finish('comment')
    const send = asked.findIndex((a) => a.method === 'POST')
    expect(asked[send - 1]).toMatchObject({ method: 'GET', path: expect.stringContaining('/draft_notes') })
    asked.length = 0
    await reviews.finish(ref, at, 'request', [], false)
    expect(asked.map((a) => a.path)).not.toContain('version')
    const other = await opened()
    await other.finish('approve')
    expect(other.asked.map((a) => a.path)).not.toContain('version')
  })

  test('no answer about the version of GitLab: the same message, and nothing is sent', async () => {
    const { asked, hooks, finish } = await opened({ pending: true, summary: true })
    hooks.first = (_, path) => (path === 'version' ? 500 : undefined)
    expect(await finish('comment')).toMatchObject({ decided: false, problem: { kind: 'unknown-result', message: expect.stringContaining('your comments are not sent') }, drafts: [{ id: 'd1' }, { id: 'd2' }, { id: 'summary' }] })
    expect(writes(asked)).toEqual([])
    // One lost answer does not stop the review.
    let lost = 0
    hooks.first = (_, path) => (path === 'version' && !lost++ ? 500 : undefined)
    expect(await finish('comment')).toMatchObject({ decided: true, drafts: [] })
  })
})
