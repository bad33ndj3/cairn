import { describe, expect, test } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFake, handle, link, other, people, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { keyOf } from '../shared/link'
import { createGitLab, type SendRequest } from './gitlab'
import { createOverview } from './overview'
import { fail } from './problem'
import { createReviews } from './reviews'
import { openStore } from './store'

const files: Files = {
  'docs/plan.md': { old: '# Plan\n', new: '# Plan\n\nSend again.\n' },
  'src/a.ts': { old: 'a\n', new: 'b\n' },
  'src/b.ts': { old: 'c\n', new: 'd\n' },
}
const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const web = { id: 5151, path: 'parcels/web' }

function setup(fake: Fake = createFake(files), wait = 0) {
  let now = 0
  let most = 0
  const send: SendRequest = async (_, method, path, body) => {
    most = Math.max(most, ++now)
    await new Promise((done) => setTimeout(done, wait))
    now--
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    const headers = new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    return { status: answer.status, headers, body: Buffer.from(answer.body as string) }
  }
  const store = openStore(mkdtempSync(join(tmpdir(), 'cairn-store-')))
  const gitlab = createGitLab(send)
  return { fake, store, reviews: createReviews(gitlab, store), overview: createOverview(gitlab, store), most: () => most }
}
const brief = (items: { ref: { iid: number }; group: string; next: string }[]) => items.map((i) => [i.ref.iid, i.group, i.next])

describe('Groups by who has to act', () => {
  test('your review, your own merge requests, and nothing that is done or not yours', async () => {
    const { fake, overview } = setup()
    fake.change((s) => (s.others = [
      other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-01-07T10:00:00Z' }),
      other(31, { author: people.robin, mergeable: true, updated: '2026-01-06T10:00:00Z' }),
      other(32, { reviewers: [{ user: people.robin, state: 'approved' }] }),
      other(33, { reviewers: [{ user: people.sam, state: 'unreviewed' }] }),
    ]))
    const answer = await overview()
    expect(brief(answer.items)).toEqual([[30, 'review', 'Start reading'], [31, 'yours', 'Merge']])
    expect(answer.items[0]).toMatchObject({ ref: { host: 'gitlab.com', project: 'parcels/web', iid: 30 }, title: 'Change number 30', author: { username: 'sam' } })
    expect(answer.missing).toEqual([])
    expect(fake.writes()).toEqual([])
  })
  test('Nothing waits: an empty list, with the time of the check', async () => {
    const { overview } = setup()
    const answer = await overview()
    expect(answer.items).toEqual([])
    expect(Date.parse(answer.checked)).toBeGreaterThan(Date.now() - 60_000)
  })
})

describe('Next step in words', () => {
  test('Halfway: what cairn stored counts the viewed files', async () => {
    const { fake, reviews, overview } = setup()
    fake.change((s) => (s.reviewers = [{ user: people.robin, state: 'unreviewed' }]))
    const { snapshot } = await reviews.open(link)
    await reviews.mark(ref, snapshot.refs.head, 'src/a.ts', true)
    expect(brief((await overview()).items)).toEqual([[12, 'review', 'Continue, 2 files left']])
    expect((await overview()).items[0]).toMatchObject({ viewed: 1, files: 3 })
  })
  test('New commits since the review in cairn', async () => {
    const { fake, store, overview } = setup()
    fake.change((s) => (s.reviewers = [{ user: people.robin, state: 'reviewed' }]))
    fake.push('second', { ...files, 'src/a.ts': { old: 'a\n', new: 'e\n' } })
    store.putReview(keyOf(ref), { refs: { base: sha('base'), start: sha('base'), head: sha('head') }, after: 0 })
    expect(brief((await overview()).items)).toEqual([[12, 'review', 'Look at 1 new commit']])
  })
  test('the reading order gives the risk, and without one there is none', async () => {
    const { fake, overview } = setup()
    const order = `Why.\n\n<!-- cairn:v1 head=${sha('x')} -->\n1. **high** \`src/a.ts\`: Look.\n<!-- /cairn -->\n`
    fake.change((s) => (s.others = [other(30, { author: people.robin, description: order, updated: '2026-01-07T10:00:00Z' }), other(31, { author: people.robin })]))
    const [one, two] = (await overview()).items
    expect([one.high, two.high]).toEqual([1, undefined])
  })
})

describe('Part cannot be fetched', () => {
  test('a project that does not answer is named, and its merge request still shows', async () => {
    const { fake, overview } = setup()
    fake.change((s) => {
      s.others = [other(30, { reviewers: [{ user: people.robin, state: 'reviewed' }] }), other(40, { project: { id: 6161, path: 'parcels/app' }, author: people.robin })]
      s.faults = [{ match: `projects/${web.id}/merge_requests/30/reviewers`, times: 9, act: 500 }]
    })
    const answer = await overview()
    expect(brief(answer.items).map(([iid, group]) => [iid, group])).toEqual(expect.arrayContaining([[30, 'review'], [40, 'yours']]))
    expect(answer.missing).toEqual(['parcels/web'])
  })
  test('without a connection, the overview fails as a whole', async () => {
    const { fake, overview } = setup()
    fake.change((s) => void (s.cut = true))
    await expect(overview()).rejects.toMatchObject({ problem: { kind: 'offline' } })
  })
})

test('30 merge requests: at most 6 requests at once, and within 2 seconds with 100 ms per request', async () => {
  const { fake, overview, most } = setup(createFake(files), 100)
  fake.change((s) => (s.others = Array.from({ length: 30 }, (_, i) => other(100 + i, { reviewers: [{ user: people.robin, state: 'unreviewed' }] }))))
  const from = performance.now()
  expect((await overview()).items).toHaveLength(30)
  const took = performance.now() - from
  console.log(`overview of 30 merge requests: ${Math.round(took)} ms`)
  expect(most()).toBeLessThanOrEqual(6)
  expect(took).toBeLessThan(2000)
})
