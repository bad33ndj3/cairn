import { describe, expect, test, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFake, fifty, handle, link, other, people, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import { keyOf } from '../shared/link'
import { arrange } from '../shared/overview'
import { createGitLab, type SendRequest } from './gitlab'
import { createOverview } from './overview'
import { fail } from './problem'
import { choose, projectChoices } from '../shared/settings'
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
    if (answer.status === 401) fail('sign-in', 'Sign in again.')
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
  test('The plain lists: who the user is, then both lists, and one row for a merge request that is in both', async () => {
    const { fake, store, overview } = setup()
    const order = `<!-- cairn:v1 head=${sha('x')} -->\n1. **high** \`src/a.ts\`: Look.\n<!-- /cairn -->\n`
    fake.change((s) => (s.others = [
      other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }], description: order, head: sha('now'), updated: '2026-01-07T10:00:00Z' }),
      other(31, { author: people.robin, reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-01-06T10:00:00Z' }),
      other(32, { author: people.robin, updated: '2026-01-05T10:00:00Z' }),
    ]))
    await overview()
    const asked = fake.log().map((l) => `${l.method} ${l.path}`).filter((l) => !l.includes('graphql'))
    expect(asked.slice(0, 3)).toEqual([
      'GET user',
      `GET merge_requests?state=opened&scope=all&reviewer_id=${people.robin.id}&per_page=100&page=1`,
      'GET merge_requests?state=opened&scope=created_by_me&per_page=100&page=1',
    ])
    expect(asked.filter((l) => l.startsWith('GET merge_requests'))).toHaveLength(2)
    const row = (iid: number, more: object) => ({ ref: { host: 'gitlab.com', project: web.path, iid }, projectId: web.id, title: `Change number ${iid}`, draft: false, asked: true, ...more })
    const person = ({ id, name, username }: typeof people.robin) => ({ id, name, username })
    expect(store.overview()!.rows).toEqual([
      row(30, { author: person(people.sam), updated: '2026-01-07T10:00:00Z', head: sha('now'), high: 1, orderHead: sha('x'), reviewer: true, mine: false, state: 'unreviewed' }),
      row(31, { author: person(people.robin), updated: '2026-01-06T10:00:00Z', head: expect.any(String), reviewer: true, mine: true, state: 'unreviewed' }),
      row(32, { author: person(people.robin), updated: '2026-01-05T10:00:00Z', head: expect.any(String), reviewer: false, mine: true, mergeable: expect.any(Boolean) }),
    ])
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
    const { snapshot } = await openNow(reviews, link)
    await reviews.mark(ref, snapshot.refs, ['src/a.ts'], true)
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
  test.each([true, false])('an order for another commit is known without a request, and also from the stored list (in one question: %s)', async (graphql) => {
    const { fake, overview } = setup()
    const order = (name: string) => `<!-- cairn:v2 head=${sha(name).slice(0, 12)} -->\n### Before: Why.\n1. **low** \`src/a.ts\`\n<!-- /cairn -->\n`
    fake.change((s) => Object.assign(s, { graphql, others: [other(30, { author: people.robin, description: order('now'), head: sha('now') }), other(31, { author: people.robin, description: order('before'), head: sha('now') }), other(32, { author: people.robin })] }))
    await overview()
    const found = overview.last()!.items.map((i) => [i.ref.iid, i.high, i.olderOrder]).sort()
    expect(found).toEqual([[30, 0, undefined], [31, 0, true], [32, undefined, undefined]])
    expect(fake.log().filter((l) => /commits|versions/.test(l.path))).toEqual([])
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

test('50 to review and 20 of your own: at most 6 requests at once, and within 2 seconds with 100 ms per request', async () => {
  const { fake, overview, most } = setup(createFake(files), 100)
  fake.change((s) => (s.others = [
    ...Array.from({ length: 50 }, (_, i) => other(100 + i, { reviewers: [{ user: people.robin, state: 'unreviewed' }] })),
    ...Array.from({ length: 20 }, (_, i) => other(200 + i, { author: people.robin })),
  ]))
  // The clock of the test, not of the computer. Only the waits for GitLab count: 100 ms for each round of requests.
  // So a slow computer gives the same number, and more rounds or one request at a time still fail.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  try {
    const from = Date.now()
    let ended = false
    const list = overview().finally(() => (ended = true))
    list.catch(() => {})
    while (!ended) await vi.advanceTimersToNextTimerAsync()
    const took = Date.now() - from
    expect((await list).items).toHaveLength(70)
    console.log(`overview of 70 merge requests: ${took} ms of waiting for GitLab`)
    expect(most()).toBeLessThanOrEqual(6)
    expect(took).toBeLessThan(2000)
  } finally {
    vi.useRealTimers()
  }
})

describe('One status per row', () => {
  test('each merge request of the last list asked on its own, read only', async () => {
    const { fake, overview } = setup()
    fake.change((s) => (s.others = [
      other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }], pipeline: 'failed', conflict: true, merge: 'ci_must_pass', updated: '2026-01-07T10:00:00Z' }),
      other(31, { author: people.robin, mergeable: true, pipeline: 'success', updated: '2026-01-06T10:00:00Z' }),
      other(32, { author: people.robin, threads: true, pipeline: 'running', merge: 'discussions_not_resolved', updated: '2026-01-05T10:00:00Z' }),
      other(33, { author: people.robin, merge: 'checking', updated: '2026-01-04T10:00:00Z' }),
    ]))
    expect(await overview.states()).toEqual({})
    await overview()
    expect(await overview.states()).toEqual({
      'gitlab.com/parcels/web!30': 'pipeline-failed',
      'gitlab.com/parcels/web!31': 'ready',
      'gitlab.com/parcels/web!32': 'threads',
      'gitlab.com/parcels/web!33': null,
    })
    expect(fake.writes()).toEqual([])
  })
  test.each([[401, 'sign-in'], [429, 'too-many']] as const)('a status request reports HTTP %i to the list', async (act, kind) => {
    const { fake, overview } = setup()
    fake.change((s) => (s.others = [other(30, { author: people.robin })]))
    await overview()
    fake.change((s) => (s.faults = [{ match: 'projects/5151/merge_requests/30', times: 4, act, wait: 90 }]))
    await expect(overview.states()).rejects.toMatchObject({ problem: { kind } })
  })

  test('a merge request that does not answer has no status, and the rest do', async () => {
    const { fake, overview } = setup()
    fake.change((s) => {
      s.others = [other(30, { author: people.robin, pipeline: 'failed' }), other(31, { author: people.robin, conflict: true })]
      s.faults = [{ match: 'projects/5151/merge_requests/30', times: 99, act: 500 }]
    })
    expect((await overview()).items).toHaveLength(2)
    const states = await overview.states()
    expect(states['gitlab.com/parcels/web!31']).toBe('conflict')
    expect(states['gitlab.com/parcels/web!30'] ?? null).toBeNull()
  })
  test('50 merge requests in 14 projects: at most 6 requests at once', async () => {
    const { fake, overview, most } = setup(createFake(files), 100)
    fake.change((s) => (s.others = fifty()))
    expect((await overview()).items).toHaveLength(50)
    const from = performance.now()
    const states = await overview.states()
    console.log(`states of 50 merge requests: ${Math.round(performance.now() - from)} ms`)
    expect(Object.keys(states)).toHaveLength(50)
    expect(Object.values(states)).toEqual(expect.arrayContaining(['pipeline-failed', 'conflict', 'approval', 'threads', 'running', 'ready']))
    expect(most()).toBeLessThanOrEqual(6)
  })
})

describe('Projects', () => {
  test('Turn off a project: its merge requests leave the next list, it stays in the settings list, and comes back when turned on', async () => {
    const { fake, store, overview } = setup()
    fake.change((s) => (s.others = fifty()))
    expect(store.projects()).toEqual({ open: {}, off: [] })
    expect((await overview()).items).toHaveLength(50)
    expect(Object.keys(store.projects().open)).toHaveLength(14)
    expect(store.projects().open['parcels/api']).toBe(4)
    store.putProjects(choose(store.projects(), 'parcels/api', false))
    const asked = fake.log().length
    const without = (await overview()).items
    expect(without).toHaveLength(46)
    expect(without.some((i) => i.ref.project === 'parcels/api')).toBe(false)
    // Nothing more is asked about a merge request of a project that is off.
    const later = fake.log().slice(asked)
    expect(later.filter((l) => l.path.startsWith('projects/6001/')).length).toBeGreaterThan(0)
    expect(later.filter((l) => l.path.startsWith('projects/6000/'))).toEqual([])
    expect(projectChoices(store.projects()).find((p) => p.name === 'parcels/api')).toEqual({ name: 'parcels/api', open: 4, on: false })
    store.putProjects(choose(store.projects(), 'parcels/api', true))
    expect((await overview()).items).toHaveLength(50)
  })
})

describe('Read ahead', () => {
  const mine = [{ user: people.robin, state: 'unreviewed' }]
  const others = [
    other(30, { reviewers: mine, updated: '2026-01-09T10:00:00Z' }), other(31, { reviewers: mine, updated: '2026-01-02T10:00:00Z', pipeline: 'failed' }), other(32, { reviewers: mine, updated: '2026-01-07T10:00:00Z' }),
    other(33, { author: people.robin, mergeable: true }), other(34, { author: people.robin, draft: true, merge: 'draft_status' }),
  ]
  test.each([true, false])('the first review, and then what stands on top of the list (in one question: %s)', async (graphql) => {
    const { fake, overview } = setup()
    fake.change((s) => Object.assign(s, { graphql, others }))
    const { items } = await overview()
    const states = await overview.states()
    const top = overview.top().map((t) => t.ref.iid)
    // Number 33 can be merged, so it stands above the first review.
    expect(arrange(items.filter((i) => !i.draft), (i) => states[keyOf(i.ref)]).map(({ item }) => item.ref.iid)).toEqual([33, 32, 30, 31])
    expect(top).toEqual([32, 33, 30, 31])
    overview.forget()
    expect(overview.top()).toEqual([])
  })
})
