import { describe, expect, test } from 'vitest'
import { asText, bodyFor, choices, goesAlong, placeRefused, reconcile, sameList, toPush, type RemoteDraft, type StoredDraft } from './pending'
import type { Snapshot, Standing, Thread } from './types'

const place = { position_type: 'text', old_path: 'a.ts', new_path: 'a.ts', base_sha: 'b', start_sha: 'b', head_sha: 'h', old_line: null, new_line: 7 }
const local = (more: Partial<StoredDraft> = {}): StoredDraft => ({
  id: 'd1', kind: 'thread', text: 'Why?', path: 'a.ts', side: 'new', start: 7, end: 7, head: 'h', quote: 'const a', state: 'draft', pending: true,
  position: { ...place }, remote: { id: 5, body: '> const a\n\nWhy?', resolve: false }, ...more,
})
const remote = (more: Partial<RemoteDraft> = {}): RemoteDraft => ({ id: 5, body: '> const a\n\nWhy?', resolve: false, placed: true, position: place, ...more })
const files: Snapshot['files'] = [{ oldPath: 'a.ts', newPath: 'a.ts', kind: 'changed', tooLarge: false, noLines: false, diff: '' }]
const same = { put: [], drop: [], erase: [] }

describe('pending comments, here and in GitLab', () => {
  test('nothing changed', () => {
    expect(reconcile([local()], [remote()], files)).toEqual(same)
    expect(toPush(local(), [])).toBeUndefined()
  })
  test('changed in GitLab: the new words are taken over', () => {
    const { put } = reconcile([local()], [remote({ body: '> const a\n\nWhy not b?' })], files)
    expect(put).toEqual([local({ text: 'Why not b?', remote: { id: 5, body: '> const a\n\nWhy not b?', resolve: false } })])
    expect(toPush(put[0], [])).toBeUndefined()
  })
  test('changed in GitLab, without the quote: then the words are exactly those of GitLab', () => {
    const [d] = reconcile([local()], [remote({ body: 'Other words\n/close' })], files).put
    expect(d).toMatchObject({ text: 'Other words\n/close', whole: true })
    expect(d.quote).toBeUndefined()
    expect(toPush(d, [])).toBeUndefined()
    // After the user changes them here, cairn takes the meaning out of commands again.
    expect(bodyFor({ ...d, text: 'Mine\n/close' })).toBe('Mine\n\\/close')
  })
  test('changed in both places: both texts stay', () => {
    const { put, drop, erase } = reconcile([local({ text: 'Mine' })], [remote({ body: 'Theirs' })], files)
    expect([drop, erase]).toEqual([[], []])
    expect(put).toMatchObject([{ id: 'd1', text: 'Mine', pending: true }, { id: 'gitlab-5', text: 'Theirs', pending: true, path: 'a.ts', start: 7, end: 7 }])
    expect(put[0].remote).toBeUndefined()
    expect(toPush(put[0], [])).toBe('create')
  })
  test('deleted or sent in GitLab: it is no longer pending here', () => {
    expect(reconcile([local()], [], files)).toEqual({ ...same, drop: ['d1'] })
  })
  test('deleted in GitLab, but changed here: the words stay', () => {
    const { put, drop } = reconcile([local({ text: 'Mine' })], [], files)
    expect(drop).toEqual([])
    expect(put).toMatchObject([{ id: 'd1', text: 'Mine', pending: true, remote: undefined }])
  })
  test('made in GitLab: it comes into the list, at its place', () => {
    const threadId = 'abc'
    const { put } = reconcile([], [
      remote({ body: '/label ~x' }),
      remote({ id: 6, body: 'An answer', threadId, position: { position_type: 'text' } }),
      remote({ id: 7, body: 'All good', position: { position_type: 'text', new_path: null } }),
      remote({ id: 8, body: 'This file', position: { ...place, position_type: 'file', new_line: undefined } }),
    ], files)
    expect(put).toMatchObject([
      { id: 'gitlab-5', kind: 'thread', path: 'a.ts', side: 'new', start: 7, end: 7, head: 'h', text: '/label ~x' },
      { id: 'gitlab-6', kind: 'reply', threadId, text: 'An answer' },
      { id: 'gitlab-7', kind: 'general', text: 'All good' },
      { id: 'gitlab-8', kind: 'thread', path: 'a.ts', start: 0, end: 0, asFile: true },
    ])
    // cairn never changes what the user wrote in GitLab.
    expect(put.map((d) => toPush(d, []))).toEqual([undefined, undefined, undefined, undefined])
  })
  test('the answer on a new draft got lost: it is found again, also when the words changed since', () => {
    const lost = local({ remote: undefined, tried: '> const a\n\nWhy?' })
    expect(reconcile([lost], [remote()], files).put).toEqual([local({ tried: undefined })])
    const [d, ...more] = reconcile([{ ...lost, text: 'Why now?' }], [remote()], files).put
    expect(more).toEqual([])
    expect(toPush(d, [])).toBe('update')
  })
  test('the same words at another place are another comment', () => {
    const lost = local({ remote: undefined, tried: '> const a\n\nWhy?' })
    expect(reconcile([lost], [remote({ position: { ...place, new_line: 8 } })], files).put).toMatchObject([{ id: 'gitlab-5', start: 8 }])
    expect(toPush(lost, [])).toBe('create')
  })
  test('deleted here without a connection: it is deleted in GitLab later, and does not come back', () => {
    const gone = local({ gone: true })
    expect(reconcile([gone], [remote()], files)).toEqual({ ...same, erase: [{ id: 'd1', remote: 5 }] })
    expect(reconcile([gone], [], files)).toEqual({ ...same, drop: ['d1'] })
  })
  test('text that is not pending is never touched', () => {
    const text = local({ pending: undefined, remote: undefined })
    expect(reconcile([text, local({ id: 'summary', kind: 'summary', pending: undefined, remote: undefined })], [], files)).toEqual(same)
  })
  test('a place that GitLab cannot find is refused before anything is sent', () => {
    expect(reconcile([local()], [remote({ placed: false })], files).put).toMatchObject([{ id: 'd1', refused: placeRefused }])
    // A comment on a whole file never has a line.
    expect(reconcile([], [remote({ placed: false, position: { ...place, position_type: 'file' } })], files).put[0].refused).toBeUndefined()
  })
  test('a pending answer does not open a resolved thread again', () => {
    const thread = (resolved: boolean) => ({ id: 'abc', resolvable: true, resolved, notes: [] }) as Thread
    const reply = local({ kind: 'reply', threadId: 'abc', quote: undefined, remote: { id: 5, body: 'Why?', resolve: false } })
    expect(toPush(reply, [thread(false)])).toBeUndefined()
    expect(toPush(reply, [thread(true)])).toBe('replace')
    expect(toPush({ ...reply, remote: { ...reply.remote!, resolve: true } }, [thread(false)])).toBe('replace')
    // In GitLab itself the user chose to resolve the thread with this answer.
    expect(toPush({ ...reply, whole: true, remote: { ...reply.remote!, resolve: true } }, [thread(false)])).toBeUndefined()
  })
  test('an empty text is not given to GitLab', () => {
    expect(toPush(local({ text: ' ' }), [])).toBeUndefined()
    expect(toPush(local({ text: ' ', remote: undefined }), [])).toBeUndefined()
  })
  test('only the list that the user saw is sent', () => {
    expect(sameList([local()], [{ id: 'd1', text: 'Why?' }])).toBe(true)
    expect(sameList([local({ text: 'Other' })], [{ id: 'd1', text: 'Why?' }])).toBe(false)
    expect(sameList([local(), local({ id: 'gitlab-9' })], [{ id: 'd1', text: 'Why?' }])).toBe(false)
    expect(sameList([], [{ id: 'd1', text: 'Why?' }])).toBe(false)
  })
})

describe('the decision', () => {
  const standing: Standing = { approved: false, mayApprove: true, requested: false, blocks: true }
  const s = (more: Partial<Standing> = {}, own = false) => ({ state: 'opened', me: { id: 1 }, author: { id: own ? 1 : 2 }, standing: { ...standing, ...more } }) as Snapshot
  test('Nothing to send: Comment cannot be chosen, and Approve can', () => {
    expect(choices(s(), 0, ' ')).toEqual({ comment: expect.stringContaining('nothing'), approve: undefined, request: undefined })
    expect(choices(s(), 1, '').comment).toBeUndefined()
    expect(choices(s(), 0, 'Fine').comment).toBeUndefined()
  })
  test('Request changes is only a comment: not available, with the reason', () => {
    expect(choices(s({ mayApprove: false }), 1, '').request).toContain('not allowed')
  })
  test('Own merge request: the author can only choose Comment', () => {
    const c = choices(s({ mayApprove: false }, true), 1, '')
    expect(c).toEqual({ comment: undefined, approve: expect.stringContaining('author'), request: expect.stringContaining('author') })
  })
  test('approved before: Approve has no use, Request changes has', () => {
    expect(choices(s({ approved: true }), 1, '')).toMatchObject({ approve: expect.stringContaining('already'), request: undefined })
  })
  test('merged, or no answer about the rights: only Comment', () => {
    expect(choices({ ...s(), state: 'merged' }, 1, '')).toMatchObject({ comment: undefined, approve: expect.stringContaining('open'), request: expect.stringContaining('open') })
    expect(choices({ ...s(), standing: undefined }, 1, '')).toMatchObject({ comment: undefined, approve: expect.stringContaining('Refresh'), request: expect.stringContaining('Refresh') })
  })
})

describe('words that can be of someone else', () => {
  const summary = local({ id: 'summary', kind: 'summary', pending: undefined, remote: undefined, text: 'All good' })
  test.each([
    ['GitLab has these words already', local(), false],
    ['GitLab has other words', local({ text: 'Why not b?' }), true],
    ['GitLab never got it', local({ remote: undefined }), true],
    ['GitLab did not answer', local({ remote: undefined, tried: '> const a\n\nWhy?' }), true],
    ['deleted here, and GitLab does not know that yet', local({ text: 'Other', gone: true }), false],
    ['a text that is not a part of the review', local({ pending: undefined, remote: undefined }), false],
    ['a summary goes with the decision', summary, true],
    ['an empty summary', { ...summary, text: ' ' }, false],
  ])('%s', (_, d, along) => {
    expect(goesAlong(d)).toBe(along)
    // As a normal text it never does, and the words and the place stay.
    expect(goesAlong(asText(d))).toBe(false)
    expect(asText(d)).toMatchObject({ text: d.text, position: d.position })
    expect(toPush(asText(d), [])).toBeUndefined()
  })
})
