import { describe, expect, test } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { at, createFake, handle, link, people, sha } from '../../tests/fake-gitlab'
import { calm, files, kind, paths, ref, setup } from '../../tests/main-setup'
import { createGitLab, type SendRequest } from './gitlab'
import { createReviews } from './reviews'
import { openStore } from './store'

describe('Reading ahead stays small', () => {
  test('Too many requests while reading ahead: it stops at once, and does not try again', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    own.fake.change((s) => (s.faults = [{ match: '/raw', times: 1, act: 429, wait: 1 }]))
    const before = own.fake.log().length
    own.reviews.readAhead(ref, at('head'), paths.slice(0, 5))
    await calm(own.fake)
    expect(own.fake.log().length - before).toBeLessThanOrEqual(2)
  })
  test('a click still goes when there is not much left, and nothing is read ahead', async () => {
    const own = setup({ rate: { limit: 100, seconds: 60 } })
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    for (let i = 0; own.fake.log().length < 70; i++) await own.gitlab.commits(ref)
    const before = own.fake.log().length
    own.reviews.readAhead(ref, at('head'), paths.slice(0, 5))
    await calm(own.fake)
    expect(own.fake.log()).toHaveLength(before)
    expect((await own.reviews.file(ref, at('head'), paths[0])).new).toBe('now(0)\n')
  })
  test('reading ahead has a cap for each minute, never more than 4 at once, and a click goes first', async () => {
    const own = setup({}, 20)
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    const before = own.fake.log().length
    for (const path of paths.slice(0, 50)) own.reviews.readAhead(ref, at('head'), [path])
    await own.reviews.file(ref, at('head'), paths[59])
    // No clock: a slow computer is not a slow app. The fake answers in the order of asking, so its log shows who went first.
    // Reading ahead has at most 4 questions under way, and only those may be answered before the click.
    const asked = own.fake.log().slice(before).map((l) => l.path.includes('file-59'))
    expect(asked.filter(Boolean)).toHaveLength(2)
    expect(asked.lastIndexOf(true)).toBeLessThanOrEqual(4 + 1)
    await calm(own.fake)
    expect(own.fake.log().length - before).toBeLessThanOrEqual(42)
    expect(own.most()).toBeLessThanOrEqual(6)
  })
  test('what was read ahead is not read again', async () => {
    const own = setup({ others: [], reviewers: [{ user: people.robin, state: 'unreviewed' }], graphql: true })
    await own.overview()
    own.reviews.visitAhead(own.overview.top())
    await calm(own.fake)
    expect(await own.asked(async () => (await own.overview(), own.reviews.visitAhead(own.overview.top()), await calm(own.fake)))).toHaveLength(2)
    expect(await own.asked(() => own.reviews.begin(link))).toEqual([])
  })
})

describe('Fetched ahead stays in memory', () => {
  test('the disk only has the files that the user opened, and signing out forgets the rest', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    own.reviews.readAhead(ref, at('head'), paths.slice(0, 2))
    await calm(own.fake)
    expect(own.store.file('gitlab.com/parcels/api!12', sha('head'), paths[0])).toBeUndefined()
    expect(await own.asked(() => own.reviews.file(ref, at('head'), paths[0]))).toEqual([])
    expect(own.store.file('gitlab.com/parcels/api!12', sha('head'), paths[0])).toBe('now(0)\n')
    own.reviews.forgetAhead()
    expect(await own.asked(() => own.reviews.file(ref, at('head'), paths[1]))).toHaveLength(2)
    expect(own.fake.writes()).toEqual([])
  })
  test('without a connection, what was read ahead is there, and a file that was not says so', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    own.reviews.readAhead(ref, at('head'), paths.slice(0, 1))
    await calm(own.fake)
    own.fake.change((s) => (s.cut = true))
    expect((await own.reviews.file(ref, at('head'), paths[0])).new).toBe('now(0)\n')
    expect(await kind(own.reviews.file(ref, at('head'), paths[5]))).toBe('offline')
  })
})

describe('Open first, then ask GitLab', () => {
  test('a stored merge request opens without a request, and nothing new costs four small ones', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    const again = setup({}, 0, own.fake, own.folder)
    let found: any
    expect(await again.asked(async () => (found = await again.reviews.begin(link)))).toEqual([])
    expect(found).toMatchObject({ unsure: 'stored', snapshot: { title: 'Send failed parcels again' } })
    const asked = await again.asked(() => again.reviews.confirm(ref))
    expect(asked).toHaveLength(4)
    expect(asked.filter((p) => /diffs|discussions/.test(p))).toEqual([])
  })
  test('one new comment: the threads are read again, and the files are not', async () => {
    const own = setup()
    await own.reviews.begin(link)
    const { snapshot } = await own.reviews.confirm(ref)
    own.fake.change((s) => s.discussions.push({ id: sha('d'), individual_note: true, notes: [{ id: 1, body: 'New', author: people.sam, created_at: new Date().toISOString(), system: false, resolvable: false }] }))
    let looked: any
    const asked = await own.asked(async () => (looked = await own.reviews.look(ref)))
    expect(asked.filter((p) => p.includes('/diffs'))).toEqual([])
    expect(looked.snapshot.threads).toHaveLength(1)
    expect(looked.snapshot.files).toEqual(snapshot.files)
  })
  test('a push while cairn opens it: one version, never half of each', async () => {
    const fake = createFake(files)
    let pushed = false
    const send: SendRequest = async (_, method, path, body) => {
      const answer = handle(fake.folder, method, path, body)!
      if (path.includes('/diffs') && !pushed) {
        pushed = true
        fake.push('second', { 'src/other.ts': { new: 'x\n' } })
      }
      return { status: answer.status, headers: new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body as string) }
    }
    const reviews = createReviews(createGitLab(send), openStore(mkdtempSync(join(tmpdir(), 'cairn-store-'))))
    const { snapshot } = await reviews.begin(link)
    expect(snapshot.refs.head).toBe(sha('second'))
    expect(snapshot.files.map((f) => f.newPath)).toEqual(['src/other.ts'])
  })
  test('without a connection, the stored version stays, and the reason comes after it', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    own.fake.change((s) => (s.cut = true))
    const again = setup({}, 0, own.fake, own.folder)
    expect((await again.reviews.begin(link)).snapshot.title).toBe('Send failed parcels again')
    expect(await kind(again.reviews.confirm(ref))).toBe('offline')
  })
  test('without a connection and without a stored version, it says that the merge request is not here', async () => {
    const words = '!12 is not on this computer. You can open it when GitLab answers again.'
    const own = setup()
    own.fake.change((s) => (s.cut = true))
    await expect(own.reviews.begin(link)).rejects.toMatchObject({ problem: { kind: 'offline', message: `GitLab did not answer. ${words}` } })
    own.fake.change((s) => {
      s.cut = false
      s.faults = [{ match: 'merge_requests/12', times: 100, act: 503 }]
    })
    await expect(own.reviews.begin(link)).rejects.toMatchObject({ problem: { kind: 'offline', message: `GitLab has a problem (HTTP 503). ${words}` } })
    own.fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 100, act: 404 }]))
    await expect(own.reviews.begin(link)).rejects.toMatchObject({ problem: { kind: 'no-access', message: 'It does not exist, or your account has no access to it.' } })
  })
  test('a pending comment that GitLab does not have goes there once, after opening', async () => {
    const own = setup()
    await own.reviews.begin(link)
    await own.reviews.confirm(ref)
    own.fake.change((s) => (s.faults = [{ method: 'POST', match: 'draft_notes', times: 1, act: 'drop' }]))
    await own.reviews.saveDraft(ref, { id: 'd1', kind: 'general', text: 'Mine', state: 'draft' })
    await own.reviews.add(ref, 'd1', false)
    const again = setup({}, 0, own.fake, own.folder)
    expect((await again.reviews.begin(link)).drafts).toMatchObject([{ id: 'd1', here: true }])
    await again.reviews.confirm(ref)
    await again.reviews.confirm(ref)
    expect(own.fake.state.drafts.map((d) => d.note)).toEqual(['Mine'])
  })
})
