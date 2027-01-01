import { describe, expect, test } from 'vitest'
import { handle, link, other, people } from '../../tests/fake-gitlab'
import { files, kind, paths, questions, ref, setup, seventy, openNow } from '../../tests/main-setup'

describe('The list in two questions', () => {
  test('70 merge requests with all statuses: 2 requests, and the same list as one by one', async () => {
    const quick = setup({ graphql: true, others: seventy })
    let list: any
    const asked = await quick.asked(async () => (list = [await quick.overview(), await quick.overview.states()]))
    expect(asked).toHaveLength(2)
    expect(questions(asked)).toHaveLength(2)
    const slow = setup({ others: seventy })
    const same = [await slow.overview(), await slow.overview.states()] as any
    const brief = (o: any) => o.items.map((i: any) => [i.ref.iid, i.group, i.next, i.title, i.author.name, i.updated]).sort()
    expect(brief(list[0])).toEqual(brief(same[0]))
    expect(list[1]).toEqual(same[1])
    expect(quick.fake.writes()).toEqual([])
  })
  test('one question costs far less than GitLab allows, and its address is short', async () => {
    const { overview, asked, fake } = setup({ graphql: true, others: seventy })
    const all = questions(await asked(() => overview()))
    for (const path of all) expect(path.length).toBeLessThan(2000)
    for (const path of all) {
      const { data } = JSON.parse(String(handle(fake.folder, 'GET', path)!.body))
      expect(data.queryComplexity.score).toBeLessThan(0.4 * data.queryComplexity.limit)
    }
  })
  test('more than 100: every page is read', async () => {
    const { overview, asked } = setup({ graphql: true, others: Array.from({ length: 230 }, (_, i) => other(100 + i, { author: people.robin, mergeable: true })) })
    let list: any
    expect(questions(await asked(async () => (list = await overview())))).toHaveLength(4)
    expect(list.items).toHaveLength(230)
  })
  test('too heavy: smaller once, then one by one, and it remembers that, also after a restart', async () => {
    const own = setup({ graphql: true, others: seventy, points: 20 })
    let list: any
    expect(questions(await own.asked(async () => (list = await own.overview())))).toHaveLength(4)
    expect(list.items).toHaveLength(70)
    expect(questions(await own.asked(() => own.overview()))).toEqual([])
    const again = setup({}, 0, own.fake, own.folder)
    expect(questions(await again.asked(() => again.overview()))).toEqual([])
  })
  test('a time limit with a part of the answer is never the list: a smaller question gives all', async () => {
    const own = setup({ graphql: true, others: seventy, slowAbove: 30 })
    const list = await own.overview()
    expect(list.items).toHaveLength(70)
    expect(new Set(list.items.map((i) => i.ref.iid)).size).toBe(70)
    // The size that works stays.
    expect(questions(await own.asked(() => own.overview()))).toHaveLength(3)
  })
  test('without that address: the lists answer, and it does not ask again', async () => {
    const own = setup({ others: seventy.slice(0, 3) })
    expect((await own.overview()).items).toHaveLength(3)
    expect(questions(own.fake.log().map((l) => l.path)).length).toBeGreaterThan(0)
    expect(questions(await own.asked(() => own.overview()))).toEqual([])
  })
  test('GitLab does not know yet if it can be merged: only that one is asked', async () => {
    const { overview, asked } = setup({ graphql: true, others: [other(30, { author: people.robin, merge: 'unchecked' }), other(31, { author: people.robin, mergeable: true })] })
    expect((await asked(async () => (await overview(), await overview.states()))).filter((p) => !p.startsWith('graphql'))).toEqual(['projects/5151/merge_requests/30'])
  })
})

describe('Never more than GitLab allows', () => {
  test('Free allows 100 a minute: one by one, the list waits for more room, and 429 does not come', async () => {
    const own = setup({ others: seventy, rate: { limit: 100, seconds: 3 } })
    const list = await own.overview()
    expect(list.items).toHaveLength(70)
    expect(list.missing).toEqual([])
    const states = await own.overview.states()
    expect(Object.keys(states)).toHaveLength(70)
  }, 30_000)
  test('429 with Retry-After during a check of the list: everyone waits together, and nothing is asked in between', async () => {
    const own = setup({ others: seventy, faults: [{ match: '/reviewers', times: 1, act: 429, wait: 1 }] }, 20)
    const from = Date.now()
    const list = await own.overview()
    expect(list.items).toHaveLength(70)
    expect(list.missing).toEqual([])
    expect(Date.now() - from).toBeGreaterThan(1000)
  })
})

describe('The last list', () => {
  const some = () => setup({ graphql: true, reviewers: [{ user: people.robin, state: 'unreviewed' }], others: seventy.slice(45, 55) })
  test('it is there after a restart, with its statuses and the time, and without a request', async () => {
    const own = some()
    expect(own.overview.last()).toBeNull()
    const list = await own.overview()
    const states = await own.overview.states()
    const again = setup({}, 0, own.fake, own.folder)
    let last: any
    expect(await again.asked(async () => (last = again.overview.last()))).toEqual([])
    expect(last).toMatchObject({ checked: list.checked, states })
    expect(last.items).toEqual(list.items)
  })
  test('it knows what the user read since', async () => {
    const own = some()
    await own.overview()
    const { snapshot } = await openNow(own.reviews, link)
    await own.reviews.mark(ref, snapshot.refs, [paths[0]], true)
    expect(own.overview.last()!.items.find((i) => i.ref.iid === 12)).toMatchObject({ viewed: 1, files: 60, next: 'Continue, 59 files left' })
  })
  test('a project that is turned off is not in it, and signing out or an ended login takes it away', async () => {
    const own = some()
    await own.overview()
    own.store.putProjects({ ...own.store.projects(), off: ['parcels/web'] })
    expect(own.overview.last()!.items.every((i) => i.ref.project !== 'parcels/web')).toBe(true)
    own.overview.forget()
    expect(own.overview.last()).toBeNull()
    await own.overview()
    own.fake.change((s) => (s.faults = [{ match: 'graphql', times: 1, act: 401 }]))
    expect(await kind(own.overview())).toBe('sign-in')
    expect(own.overview.last()).toBeNull()
  })
  test('one by one: the rows come before their details, and say what is not known yet', async () => {
    const own = setup({ others: seventy }, 30)
    const all = own.overview()
    const soon = (await own.overview.soon())!
    // The first question that does not exist here, the user and two lists. Only the first details are on their way.
    expect(own.fake.log().length).toBeLessThanOrEqual(4 + 5)
    expect(soon.items).toHaveLength(70)
    expect(soon.items.filter((i) => i.checking)).toHaveLength(50)
    expect(new Set(soon.items.map((i) => i.next))).toEqual(new Set(['Checking…']))
    expect(soon.states).toEqual({})
    expect((await all).items.some((i) => i.checking || i.next === 'Checking…')).toBe(false)
  })
})
