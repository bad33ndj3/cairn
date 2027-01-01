/** How many answers of GitLab stand between the user and a card or a file. No clock: a test holds all answers and lets them go round by round. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { createFake, discussion, handle, link, people, sha, type Fake } from '../../tests/fake-gitlab'
import { kind, openNow, ref } from '../../tests/main-setup'
import { changesFromTexts } from '../shared/lines'
import { whatHappened } from '../shared/since'
import { createGitLab, type SendRequest } from './gitlab'
import { createReviews } from './reviews'
import { openStore } from './store'

type Held = { path: string; go(status?: number): void }
/** The real parts on the fake GitLab. After `hold`, an answer comes only when the test lets it go. */
function setup(fake: Fake, headers: Record<string, string> = {}) {
  let holding = false
  const held: Held[] = []
  const send: SendRequest = async (_, method, path, body) => {
    const status = holding ? await new Promise<number | undefined>((go) => held.push({ path, go })) : undefined
    const answer = status ? { status, headers: {}, body: '{}' } : handle(fake.folder, method, path, body)!
    return { status: answer.status, headers: new Map(Object.entries({ ...answer.headers, ...(holding && headers) }).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body as string) }
  }
  const gitlab = createGitLab(send)
  const reviews = createReviews(gitlab, openStore(mkdtempSync(join(tmpdir(), 'cairn-store-'))))
  /** Nothing here waits for a disk or a clock, so after a few turns everything that can be asked is asked. */
  const quiet = async () => {
    for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done))
  }
  async function rounds<T>(work: Promise<T>, let_go = (all: Held[]) => all.forEach((h) => h.go())) {
    let busy = true
    const asked: number[] = []
    work.catch(() => {}).finally(() => (busy = false))
    for (await quiet(); busy; await quiet()) {
      expect(held.length, 'it waits for something else than GitLab').toBeGreaterThan(0)
      const now = held.splice(0)
      asked.push(now.length)
      let_go(now)
    }
    return { answer: await work, asked }
  }
  return { gitlab, reviews, held, quiet, rounds, hold: () => void (holding = true) }
}
const opened = async (fake: Fake, headers?: Record<string, string>) => {
  const run = setup(fake, headers)
  const { snapshot } = await openNow(run.reviews, link)
  run.hold()
  return { ...run, snapshot }
}
const lines = (name: string, five = '') => Array.from({ length: 9 }, (_, i) => `${name}(${i + 1})${i === 4 ? five : ''}\n`).join('')
const two = (five: string) => ({ 'src/a.ts': { old: lines('a'), new: lines('a', five) }, 'src/b.ts': { old: lines('b'), new: lines('b', five) } })
/** GitLab allows a few more in this minute. Those are for what the user asks. */
const low = { 'RateLimit-Limit': '100', 'RateLimit-Remaining': '9' }
const textsIn = (all: Held[]) => all.filter((h) => h.path.includes('/files/'))
/** A comment on line 5, and after it `commits` commits. The first of them changed that line. */
function commented(commits: number, position: object = { new_line: 5 }) {
  const fake = createFake(two(' // before'))
  fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/a.ts', position))))
  for (let i = 1; i <= commits; i++) fake.push(`v${i}`, two(' // after'), { title: `Commit ${i}` })
  return fake
}

describe('What happened to the lines of a comment', () => {
  test('10 commits ago: at most 5 rounds, and never more than 4 questions at once', async () => {
    const { reviews, snapshot, rounds } = await opened(commented(10))
    const { answer, asked } = await rounds(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false))
    expect(answer).toMatchObject({ kind: 'changed', by: { title: 'Commit 1' } })
    expect(asked.length, `questions in each round: ${asked}`).toBeLessThanOrEqual(5)
    expect(Math.max(...asked)).toBeLessThanOrEqual(4)
  })

  test('more than 20 commits: 20 are read, and no name', async () => {
    const { reviews, snapshot, rounds } = await opened(commented(30))
    const { answer, asked } = await rounds(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false))
    expect(answer).toMatchObject({ kind: 'changed' })
    expect(answer).not.toHaveProperty('by')
    // The old text and the commits. The newest commit has the text of now.
    expect(asked.reduce((a, b) => a + b)).toBe(2 + 1 + 19)
  })

  test('changed by the newest commit: at most 3 texts too many', async () => {
    const fake = createFake(two(' // before'))
    for (let i = 1; i <= 12; i++) fake.push(`v${i}`, two(' // before'))
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/a.ts', { new_line: 5 }, sha('v12')))))
    fake.push('v13', two(' // after'), { title: 'The last one' })
    const { reviews, snapshot, held, rounds } = await opened(fake)
    const { answer, asked } = await rounds(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false))
    expect(answer).toMatchObject({ by: { title: 'The last one' } })
    // The two texts that it compares, and the commits. It has the texts of the first two commits, and does not wait for the two after them.
    expect(asked).toEqual([2, 1])
    expect(held).toHaveLength(2)
  })

  test('the same answer as one commit after another, in any order of the answers, also when GitLab does not give all of them', async () => {
    let seed = 7
    const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below
    const fake = commented(24)
    const all = fake.state.commits
    const head = all[0]
    const seen = new Set<string>()
    for (let n = 0; n < 60; n++) {
      // Some commits without the file, and some without an answer. Not the newest one, and not the one of the comment: those texts are questions of their own.
      const some = (most: number) => new Set(Array.from({ length: random(most) }, () => all[1 + random(all.length - 2)]))
      const [gone, broken] = [some(4), some(3)]
      fake.change((s) => {
        s.commits = all.slice(0, 1 + random(all.length))
        const back = random(3) > 0
        for (const id of all.slice(0, -1)) s.texts[id]['src/a.ts'] = lines('a', ` // ${['after', 'later', 'before'][random(back ? 3 : 2)]}`)
        for (const id of gone) delete s.texts[id]['src/a.ts']
      })
      const { texts, commits: ids } = fake.state
      const before = texts[sha('head')]['src/a.ts']
      const same = (now: string | undefined) => now !== undefined && whatHappened(changesFromTexts(before, now), 5, 5).kind === 'same'
      /** One after another, as cairn did it before. */
      const plain = () => {
        if (same(texts[head]['src/a.ts'])) return 'same'
        let by: string | undefined
        for (const id of ids.slice(0, 20)) {
          if (broken.has(id)) return 'offline'
          if (same(texts[id]['src/a.ts'])) return by
          by = id
        }
        return ids.length > 20 ? 'no name' : by
      }

      const { reviews, snapshot, rounds } = await opened(fake)
      const work = reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false)
      const got = await rounds(work, (all) => {
        for (const h of all.sort(() => random(3) - 1)) h.go([...broken].some((id) => h.path.includes(id)) ? 500 : undefined)
      }).then(({ answer }) => (answer!.kind === 'same' ? 'same' : answer!.by === undefined ? 'no name' : (answer!.by as { id: string }).id), () => kind(work))
      expect(got, `case ${n}`).toBe(plain())
      seen.add(got.length === 40 ? 'a commit' : got)
    }
    expect([...seen].sort()).toEqual(['a commit', 'no name', 'offline', 'same'])
  })

  test('a click goes first: 12 cards ask, and both texts of the file are asked at once', async () => {
    const fake = commented(10)
    fake.change((s) => {
      for (let i = 0; i < 11; i++) s.discussions.push(discussion(people.robin, `Why ${i}?`, fake.position('src/a.ts', { new_line: 5 })))
    })
    const { reviews, snapshot, held, quiet, rounds } = await opened(fake)
    const cards = snapshot.threads.map((t) => reviews.happened(ref, snapshot.refs, t.id, false))
    await quiet()
    expect(held.length).toBeLessThanOrEqual(4)
    const file = reviews.file(ref, snapshot.refs, 'src/b.ts')
    await quiet()
    expect(held.filter((h) => h.path.includes('src%2Fb.ts'))).toHaveLength(2)
    await rounds(Promise.all([file, ...cards]))
  })

  test('a comment that the user opens goes out at once, also when the cards wait for the next minute or for each other', async () => {
    for (const headers of [low, {}]) {
      const fake = commented(3)
      fake.change((s) => s.discussions.push(...[1, 2].map((i) => discussion(people.robin, `Why ${i}?`, fake.position('src/a.ts', { new_line: 5 })))))
      const { reviews, snapshot: { refs, threads }, held, quiet, rounds } = await opened(fake, headers)
      await rounds(reviews.file(ref, refs, 'src/b.ts'))
      for (const t of threads.slice(0, 2)) void kind(reviews.happened(ref, refs, t.id, false))
      await quiet()
      const before = held.length
      expect(before).toBe(headers === low ? 0 : 4)
      void kind(reviews.happened(ref, refs, threads[2].id, true))
      await quiet()
      expect(held.length - before).toBe(2)
    }
  })

  test('the cards do not wait for the list of merge requests, that goes on beside them, and a click goes before both', async () => {
    const fake = commented(3)
    fake.change((s) => s.discussions.push(...[1, 2].map((i) => discussion(people.robin, `Why ${i}?`, fake.position('src/a.ts', { new_line: 5 })))))
    const { gitlab, reviews, snapshot, held, quiet } = await opened(fake)
    void gitlab.details(() => Promise.all(Array.from({ length: 30 }, (_, i) => kind(gitlab.facts('gitlab.com', 5151, 100 + i)))))
    await quiet()
    // Alone, the list has the 5 places that it always had.
    expect(held).toHaveLength(5)
    for (const t of snapshot.threads) void kind(reviews.happened(ref, snapshot.refs, t.id, false))
    await quiet()
    const places = () => [textsIn(held).length, held.length]
    for (const texts of [1, 2, 3, 4, 4]) {
      expect(places()).toEqual([texts, 6])
      held.shift()!.go()
      await quiet()
    }
    const click = () => held.filter((h) => h.path.includes('src%2Fb.ts')).length
    void kind(reviews.file(ref, snapshot.refs, 'src/b.ts'))
    for (const texts of [0, 1, 2]) {
      await quiet()
      expect(click()).toBe(texts)
      held.shift()!.go()
    }
  })

  test('what cairn looks up by itself stays behind: near the limit it does not ask for the commits', async () => {
    const fake = createFake(two(' // before'))
    const range = { new_line: 6, old_line: 6, line_range: { start: { new_line: 4, old_line: 4 }, end: { new_line: 6, old_line: 6 } } }
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/a.ts', range))))
    const { reviews, hold, quiet, rounds } = setup(fake, low)
    const before = (await openNow(reviews, link)).snapshot.refs
    // cairn cleans up after opening, and must not take the texts that come now.
    await quiet()
    await reviews.file(ref, before, 'src/a.ts')
    fake.push('v1', two(' // after'), { follow: true })
    const { refs } = (await reviews.refresh(ref)).snapshot
    await reviews.file(ref, refs, 'src/a.ts')
    hold()
    await rounds(reviews.file(ref, refs, 'src/b.ts'))
    // It has both texts. Only the commit is missing, and the versions say that the lines can have changed.
    const asked: string[] = []
    const { answer } = await rounds(reviews.unseen(ref, refs), (all) => all.forEach((h) => (asked.push(h.path.replace(/^projects\/[^/]+\/|\?.*/g, '')), h.go())))
    expect({ answer, asked }).toEqual({ answer: [], asked: ['merge_requests/12/versions'] })
  })

  test('a click never waits for a card that waits for a next minute', async () => {
    const lines = { new_line: 5, line_range: { start: { new_line: 4 }, end: { new_line: 5 } } }
    const fake = commented(0, lines)
    fake.decide('left review comments')
    fake.push('v1', two(' // after'))
    fake.change((s) => void Object.assign(s.discussions[0].notes[0].position, s.mr.diff_refs))
    const { reviews, snapshot, held, quiet, rounds } = await opened(fake, low)
    await rounds(reviews.file(ref, snapshot.refs, 'src/b.ts'))
    const card = kind(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false))
    await quiet()
    // Both need the versions of the merge request.
    const { answer } = await rounds(reviews.since(ref, snapshot.refs))
    expect(answer).toMatchObject({ files: ['src/a.ts', 'src/b.ts'] })
    expect(held).toEqual([])
    void card
  })

  test('a click that waits for the commits that cairn looks up by itself: near the limit it asks them again, once', async () => {
    const fake = createFake(two(' // before'))
    const range = { new_line: 6, old_line: 6, line_range: { start: { new_line: 4, old_line: 4 }, end: { new_line: 6, old_line: 6 } } }
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/a.ts', range))))
    fake.decide('requested changes')
    const left = { 'RateLimit-Limit': '100', 'RateLimit-Remaining': '60' }
    const { gitlab, reviews, held, hold, quiet, rounds } = setup(fake, left)
    const before = (await openNow(reviews, link)).snapshot.refs
    await quiet()
    await reviews.file(ref, before, 'src/a.ts')
    fake.push('v1', two(' // after'), { follow: true })
    const { snapshot } = await reviews.refresh(ref)
    const { refs } = snapshot
    await reviews.file(ref, refs, 'src/a.ts')
    hold()
    const answers = async (part: string) => {
      held.splice(held.findIndex((h) => h.path.includes(part)), 1)[0].go()
      await quiet()
    }
    const unseen = reviews.unseen(ref, refs)
    await quiet()
    // The user asks other things and takes all places. So the commits, which come after the versions, stand in the queue.
    const others = (from: number, to: number) => { for (let i = from; i < to; i++) void kind(gitlab.facts('gitlab.com', 5151, i)) }
    others(900, 906)
    await answers('/versions?')
    const clicks = Promise.all([reviews.since(ref, refs), reviews.happened(ref, refs, snapshot.threads[0].id, true)])
    await quiet()
    others(906, 907)
    await answers('/900')
    await answers('/versions/')
    expect(held.map((h) => h.path).filter((path) => !path.includes('/90'))).toEqual([])
    left['RateLimit-Remaining'] = '30'
    const asked: string[] = []
    const { answer } = await rounds(clicks, (all) => all.forEach((h) => (asked.push(h.path), h.go())))
    expect(answer).toMatchObject([{ files: ['src/a.ts', 'src/b.ts'] }, { kind: 'changed' }])
    expect(asked.filter((path) => path.includes('12/commits'))).toHaveLength(1)
    expect(await unseen).toEqual([])
  })

  test('a click that waits for the commits that cairn looks up by itself: without an answer it does not ask them again', async () => {
    const fake = createFake(two(' // before'))
    const range = { new_line: 6, old_line: 6, line_range: { start: { new_line: 4, old_line: 4 }, end: { new_line: 6, old_line: 6 } } }
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/a.ts', range))))
    const { reviews, held, hold, quiet, rounds } = setup(fake)
    const before = (await openNow(reviews, link)).snapshot.refs
    await quiet()
    await reviews.file(ref, before, 'src/a.ts')
    fake.push('v1', two(' // after'), { follow: true })
    const { snapshot } = await reviews.refresh(ref)
    await reviews.file(ref, snapshot.refs, 'src/a.ts')
    hold()
    const unseen = reviews.unseen(ref, snapshot.refs)
    await quiet()
    held.shift()!.go()
    await quiet()
    const click = kind(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, true))
    await quiet()
    expect(held.map((h) => h.path)).toEqual([expect.stringContaining('/commits?')])
    held.shift()!.go(500)
    const { answer, asked } = await rounds(Promise.all([click, unseen]))
    expect([answer, asked]).toEqual([['offline', []], []])
  })

  test('two clicks that wait for the same commits: after "too many requests" cairn does not ask them again', async () => {
    const { reviews, snapshot, rounds } = await opened(commented(3), { 'Retry-After': '120' })
    const click = () => kind(reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, true))
    let commits = 0
    const { answer } = await rounds(Promise.all([click(), click()]), (all) => all.forEach((h) => h.go(h.path.includes('/commits?') ? (commits++, 429) : undefined)))
    expect([answer, commits]).toEqual([['too-many', 'too-many'], 1])
  })
})

describe('A file with comments on other texts', () => {
  const more = (fake: Fake) => fake.change((s) => s.discussions.push(discussion(people.sam, 'Here too', fake.position('src/a.ts', { new_line: 2, old_line: 2 }, sha('head')))))
  test.each([
    ['an older version', () => { const fake = commented(1); more(fake); return fake }, 3],
    ['the same commit with another target branch', () => {
      const fake = createFake(two(' // before'))
      fake.change((s) => s.discussions.push(discussion(people.sam, 'Why?', fake.position('src/a.ts', { old_line: 5 }))))
      fake.retarget('release', { ...two(' // before'), 'src/a.ts': { old: `new\n${lines('a')}`, new: lines('a', ' // before') } })
      return fake
    }, 3],
  ])('%s: everything in one round', async (_, make, questions) => {
    const { reviews, snapshot, rounds } = await opened(make())
    const { answer, asked } = await rounds(reviews.file(ref, snapshot.refs, 'src/a.ts'))
    expect(Object.values(answer.since)).toEqual([expect.any(Array)])
    expect(asked).toEqual([questions])
  })

  test('a deleted file: no question for a text that it does not use', async () => {
    const fake = commented(0)
    fake.push('v1', { 'src/a.ts': { old: lines('a') } })
    const { reviews, snapshot, rounds } = await opened(fake)
    const { answer, asked } = await rounds(reviews.file(ref, snapshot.refs, 'src/a.ts'))
    expect(answer.since).toEqual({ [sha('head')]: null })
    expect(asked).toEqual([1])
  })

  test('an older text that does not come: the file is there, and the comment has no place', async () => {
    const { reviews, snapshot, rounds } = await opened(commented(1))
    const { answer } = await rounds(reviews.file(ref, snapshot.refs, 'src/a.ts'), (all) => all.forEach((h) => h.go(h.path.includes(sha('head')) ? 500 : undefined)))
    expect(answer).toMatchObject({ new: lines('a', ' // after'), since: { [sha('head')]: null } })
  })
})
