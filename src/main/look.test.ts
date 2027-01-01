import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFake, discussion, handle, link, people, sha, type State } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import { createWatch } from '../shared/watch'
import type { Draft } from '../shared/types'
import { createGitLab, type SendRequest } from './gitlab'
import { fail } from './problem'
import { createReviews } from './reviews'
import { openStore } from './store'

const files = { 'a.ts': { old: 'a\n', new: 'b\n' } }
const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const general = (id: string, text: string): Draft => ({ id, kind: 'general', text, state: 'draft' })
function setup(fake = createFake(files)) {
  let between: (() => void) | undefined
  const send: SendRequest = async (_, method, path, body) => {
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    // Like the OAuth client: a 401 on a GET ends the login. Only a POST such as approve gets the 401 itself.
    if (answer.status === 401 && method === 'GET') fail('sign-in', 'Your login on gitlab.com has ended. Sign in again.')
    if (path.includes('/notes?order_by')) between?.()
    return { status: answer.status, headers: new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body as string) }
  }
  const reviews = createReviews(createGitLab(send), openStore(mkdtempSync(join(tmpdir(), 'cairn-store-'))))
  const asked = async (work: () => Promise<unknown>) => {
    const before = fake.log().length
    await work()
    return fake.log().slice(before).map((l) => l.path.replace(/^projects\/[^/]+\/merge_requests\/12/, ''))
  }
  return { fake, reviews, asked, onMark: (work: () => void) => (between = () => ((between = undefined), work())) }
}
const kind = (work: Promise<unknown>) => work.then(() => 'fine', (error) => error.problem ?? String(error))

describe('looking in the background', () => {
  const opened = async () => {
    const all = setup()
    all.fake.change((s) => s.discussions.push(discussion(people.sam, 'First'), discussion(people.sam, 'Second', all.fake.position('a.ts', { new_line: 1 }))))
    await openNow(all.reviews, link)
    return all
  }
  test('nothing new costs two small requests, and gives the moment', async () => {
    const { reviews, asked } = await opened()
    let answer: unknown
    expect(await asked(async () => (answer = await reviews.look(ref)))).toEqual(['', '/notes?order_by=updated_at&sort=desc&per_page=1'])
    expect(answer).toEqual({ fetched: expect.any(String) })
  })
  const news: [string, (s: State) => void][] = [
    ['a comment', (s) => s.discussions.push(discussion(people.sam, 'New'))],
    ['an answer', (s) => s.discussions[0].notes.push(discussion(people.sam, 'Answer').notes[0])],
    ['changed words', (s) => (s.discussions[0].notes[0].body = 'Changed')],
    ['a resolved thread', (s) => (s.discussions[1].notes[0].resolved = true)],
    ['a deleted comment', (s) => s.discussions.shift()],
    ['the pipeline', (s) => (s.mr.head_pipeline = { status: 'failed' })],
    ['the title', (s) => (s.mr.title = 'Other')],
    ['auto merge', (s) => (s.mr.merge_when_pipeline_succeeds = true)],
    ['the merge permission', (s) => (s.mr.user = { can_merge: false })],
    ['the state', (s) => (s.mr.state = 'merged')],
  ]
  for (const [name, work] of news)
    test(`sees ${name}, once`, async () => {
      const { fake, reviews, asked } = await opened()
      fake.change(work)
      expect((await reviews.look(ref)).snapshot).toBeDefined()
      expect(await asked(() => reviews.look(ref))).toHaveLength(2)
      expect(fake.writes()).toEqual([])
    })
  test('sees mergeability and conflicts change without a new timestamp', async () => {
    const { fake, reviews } = await opened()
    const updated = fake.state.mr.updated_at
    fake.change((s) => (s.mr.detailed_merge_status = 'mergeable'))
    expect((await reviews.look(ref)).snapshot?.merge?.status).toBe('mergeable')
    fake.change((s) => (s.mr.has_conflicts = true))
    expect((await reviews.look(ref)).snapshot?.merge?.conflict).toBe(true)
    expect(fake.state.mr.updated_at).toBe(updated)
    expect((await reviews.look(ref)).snapshot).toBeUndefined()
  })

  test('sees an approval of the user in another program, and a new commit', async () => {
    const { fake, reviews } = await opened()
    fake.change((s) => s.approvals.by.push(people.robin))
    fake.decide('approved this merge request')
    expect((await reviews.look(ref)).snapshot).toMatchObject({ standing: { approved: true } })
    fake.push('newer', { 'a.ts': { old: 'a\n', new: 'c\n' } })
    expect((await reviews.look(ref)).snapshot).toMatchObject({ refs: { head: sha('newer') } })
  })
  test('writes nothing, also when a comment waits for GitLab. Refresh does that', async () => {
    const { fake, reviews } = await opened()
    fake.change((s) => (s.faults = [{ method: 'POST', match: 'draft_notes', times: 1, act: 'drop' }]))
    await reviews.saveDraft(ref, general('d1', 'Mine'))
    expect(await reviews.add(ref, 'd1', false)).toMatchObject({ drafts: [{ here: true }] })
    const before = fake.writes().length
    fake.change((s) => s.discussions.push(discussion(people.sam, 'New')))
    expect(await reviews.look(ref)).toMatchObject({ drafts: [{ id: 'd1', pending: true, here: true }] })
    expect(fake.writes()).toHaveLength(before)
    await reviews.refresh(ref)
    expect(fake.state.drafts).toMatchObject([{ note: 'Mine' }])
  })
  test('stays away while the user sends, and throws its answer away when the user was faster', async () => {
    const { fake, reviews, asked, onMark } = await opened()
    await reviews.saveDraft(ref, general('d1', 'Mine'))
    const sent = reviews.send(ref, 'd1', false)
    expect(await reviews.look(ref)).toEqual({})
    await sent
    await reviews.look(ref)
    await reviews.saveDraft(ref, general('d2', 'Also mine'))
    fake.change((s) => s.discussions.push(discussion(people.sam, 'New')))
    let second: Promise<unknown> | undefined
    onMark(() => (second = reviews.send(ref, 'd2', false)))
    expect(await reviews.look(ref)).toEqual({})
    await second
    expect(fake.writes().map((w) => w.body.body)).toEqual(['Mine', 'Also mine'])
    expect((await reviews.look(ref)).snapshot!.threads.map((t) => t.notes[0].body)).toEqual(['First', 'Second', 'Mine', 'New', 'Also mine'])
    expect(await asked(() => reviews.look(ref))).toHaveLength(2)
  })
  test('a comment without an answer is found, and is not sent again', async () => {
    const { fake, reviews } = await opened()
    await reviews.saveDraft(ref, general('d1', 'Did it arrive?'))
    fake.change((s) => (s.faults = [{ method: 'POST', match: '/notes', times: 1, act: 'lose' }, { match: '/discussions', times: 1, act: 'drop' }]))
    expect(await kind(reviews.send(ref, 'd1', false))).toMatchObject({ kind: 'unknown-result' })
    expect(await reviews.look(ref)).toMatchObject({ drafts: [] })
    expect(fake.writes()).toHaveLength(1)
  })
  test('too many requests: no second try, and the time that GitLab asks for', async () => {
    const { fake, reviews, asked } = await opened()
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 2, act: 429, wait: 300 }]))
    expect(await asked(async () => expect(await kind(reviews.look(ref))).toMatchObject({ kind: 'too-many', wait: 300 }))).toHaveLength(2)
  })
  test('an ended login is the reason, and not "it does not exist"', async () => {
    const { fake, reviews } = await opened()
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 2, act: 404 }, { match: 'user', times: 1, act: 401 }]))
    expect(await kind(reviews.look(ref))).toMatchObject({ kind: 'sign-in' })
  })
})

describe('one hour on the screen', () => {
  afterEach(() => vi.useRealTimers())
  const hour = async (more: (fake: ReturnType<typeof createFake>) => void) => {
    vi.useFakeTimers()
    const { fake, reviews } = setup()
    await openNow(reviews, link)
    const before = fake.log().length
    const watch = createWatch(() => reviews.look(ref).then(() => undefined, (error) => error.problem), () => true)
    more(fake)
    await vi.advanceTimersByTimeAsync(3_600_000)
    watch.stop()
    expect(fake.writes()).toEqual([])
    return fake.log().length - before
  }
  test('without news it costs 240 small requests', async () => expect(await hour(() => {})).toBe(240))
  test('ten new comments cost less than 100 more', async () => {
    const count = await hour((fake) => {
      for (let i = 1; i <= 10; i++) setTimeout(() => fake.change((s) => s.discussions.push(discussion(people.sam, `New ${i}`))), i * 300_000)
    })
    expect(count).toBeLessThan(340)
  })
})
