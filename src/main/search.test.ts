import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { at, createFake, handle, link, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import { manyFiles } from '../../tests/rule-load'
import type { TextSearch } from '../shared/types'
import { ref as checkRef, id as checkId, words as checkWords } from './check'
import { createGitLab, type SendRequest } from './gitlab'
import { fail } from './problem'
import { createReviews } from './reviews'
import { createTextSearch } from './search'
import { openStore } from './store'

const files: Files = {
  'docs/plan.md': { old: 'Parcels wait.\n', new: 'Parcels wait.\nThe courier comes at nine.\nThe last\ncourier goes home.\n' },
  'src/send.ts': { old: 'send()\n', new: 'export const courier = 1\nsend(courier)\n' },
  'src/old.ts': { old: 'const courier = "gone"\n' },
  'logo.png': { new: 'base64:AAAA' },
}
const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const head = at('head')

/** Holds the requests for files until the test lets them go. */
type Gate = { held: (() => void)[]; most: number; now: number }

function setup(fake: Fake = createFake(files), folder = mkdtempSync(join(tmpdir(), 'cairn-store-')), more: { gate?: Gate; signedOut?: () => boolean } = {}) {
  const send: SendRequest = async (_, method, path, body, read) => {
    const file = path.includes('/raw?')
    if (file && more.signedOut?.()) fail('sign-in', 'GitLab no longer accepts your login. Sign in again.')
    const { gate } = more
    if (file && gate) {
      gate.most = Math.max(gate.most, ++gate.now)
      await new Promise<void>((go) => gate.held.push(go))
      gate.now--
    }
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    const headers = new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    const bytes = Buffer.from(answer.body as string)
    return { status: answer.status, headers, ...(read ? await read(new Response(bytes)) : { body: bytes }) }
  }
  const store = openStore(folder)
  return { fake, folder, store, reviews: createReviews(createGitLab(send), store) }
}
type Setup = ReturnType<typeof setup>
/** The paths of the files that were asked from GitLab. */
const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/raw?')).map((l) => decodeURIComponent(l.path.split('/files/')[1].split('/raw')[0]))
/** Asks again, as the window does, until all files are read. */
async function done({ reviews }: Setup, words: string): Promise<TextSearch> {
  let answer = reviews.searchText(ref, head, words)
  await vi.waitFor(() => {
    answer = reviews.searchText(ref, head, words)
    expect(answer.reading).toBe(false)
  }, { timeout: 20_000 })
  return answer
}
const kind = (work: () => unknown) => {
  try {
    work()
    return 'fine'
  } catch (error: any) {
    return error.problem?.kind ?? 'refused'
  }
}

afterEach(() => void vi.useRealTimers())

describe('Text in all files', () => {
  test('Find a line: path, number, line and the words', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    const answer = await done(run, 'COURIER comes')
    expect(answer).toMatchObject({ total: 1, searched: 3, files: 4, offline: 0, reading: false })
    expect(answer.lines).toEqual([{ path: 'docs/plan.md', line: 2, text: 'The courier comes at nine.', marks: [[4, 17]] }])
    expect(answer).not.toHaveProperty('problem')
  })
  test('Words across lines: the first of those lines', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    expect((await done(run, 'last courier')).lines).toEqual([{ path: 'docs/plan.md', line: 3, text: 'The last', marks: [[4, 8]] }])
  })
  test('Deleted file: its old text, and it says so', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    const { lines } = await done(run, 'courier')
    expect(lines.map((l) => [l.path, l.line, l.deleted])).toEqual([
      ['docs/plan.md', 2, undefined],
      ['docs/plan.md', 4, undefined],
      ['src/old.ts', 1, true],
      ['src/send.ts', 1, undefined],
      ['src/send.ts', 2, undefined],
    ])
  })
  test('Many matches: the first 500 lines, and the number of all lines', async () => {
    const many = Array.from({ length: 300 }, (_, i) => `parcel ${i}\n`).join('')
    const run = setup(createFake({ 'a.txt': { new: many }, 'b.txt': { new: many }, 'c.txt': { new: many } }))
    await openNow(run.reviews, link)
    const answer = await done(run, 'parcel')
    expect(answer.total).toBe(900)
    expect(answer.lines).toHaveLength(500)
    expect(answer.lines.at(-1)).toMatchObject({ path: 'b.txt', line: 200 })
  })
  test('File that cannot be searched: not text, too large, or not there', async () => {
    const large = 'courier\n'.repeat(260_000)
    const run = setup(createFake({ ...files, 'data/large.txt': { new: large } }))
    await openNow(run.reviews, link)
    run.fake.change((s) => delete s.texts[head.head]['src/send.ts'])
    const answer = await done(run, 'courier')
    expect(answer.skipped).toEqual([
      { path: 'data/large.txt', reason: 'It is larger than cairn reads.' },
      { path: 'logo.png', reason: 'It is not text.' },
      { path: 'src/send.ts', reason: 'GitLab does not have it, or your account has no access to it.' },
    ])
    expect(answer).toMatchObject({ searched: 2, files: 5, total: 3 })
    // A file that is not text is known from its diff, so cairn does not ask for it.
    expect(asked(run.fake)).not.toContain('logo.png')
    // The answer of GitLab stays the same for this version.
    const before = asked(run.fake).length
    await done(run, 'parcel')
    expect(asked(run.fake)).toHaveLength(before)
  })
  test('a wrong merge request, version or words are refused', async () => {
    const run = setup()
    expect(kind(() => run.reviews.searchText(ref, head, 'courier'))).toBe('other')
    await openNow(run.reviews, link)
    expect(kind(() => run.reviews.searchText(ref, at('other'), 'courier'))).toBe('other')
    expect(kind(() => run.reviews.searchText({ ...ref, iid: 13 }, head, 'courier'))).toBe('other')
    expect(kind(() => checkWords('a'.repeat(1001)))).toBe('refused')
    expect(kind(() => checkWords(['courier']))).toBe('refused')
    expect(kind(() => checkWords('a'.repeat(1000)))).toBe('fine')
    expect(kind(() => checkId('../head'))).toBe('refused')
    expect(kind(() => checkRef({ host: 'gitlab.com', project: 'parcels/api', iid: 0 }))).toBe('refused')
  })
})

describe('Reading files only when needed', () => {
  test('Open without typing: no file text', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    const before = asked(run.fake).length
    expect(run.reviews.searchText(ref, head, '')).toMatchObject({ lines: [], total: 0, searched: 0, reading: false })
    expect(run.reviews.searchText(ref, head, '   ')).toMatchObject({ lines: [] })
    await new Promise((go) => setTimeout(go, 50))
    expect(asked(run.fake)).toHaveLength(before)
  })
  test('four files at a time, in the reading order', async () => {
    const many: Files = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src/f${i}.ts`, { new: `courier ${i}\n` }]))
    const gate: Gate = { held: [], most: 0, now: 0 }
    const run = setup(createFake({ ...many, 'openspec/changes/send/proposal.md': { new: 'courier\n' } }), undefined, { gate })
    await openNow(run.reviews, link)
    expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 0, files: 11, reading: true })
    await vi.waitFor(() => expect(gate.now).toBe(4))
    expect(asked(run.fake)).toEqual([])
    // No fixed wait: on a slow computer the next four are not there yet after 10 ms.
    for (;;) {
      await vi.waitFor(() => expect(gate.held.length > 0 || asked(run.fake).length === 11).toBe(true))
      if (!gate.held.length) break
      gate.held.splice(0).forEach((go) => go())
    }
    expect(gate.most).toBe(4)
    expect(asked(run.fake)).toEqual(['openspec/changes/send/proposal.md', ...Object.keys(many)])
    expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 11, total: 11, reading: false })
  })
  test('Close while reading: no further files', async () => {
    const many: Files = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src/f${i}.ts`, { new: `courier ${i}\n` }]))
    const gate: Gate = { held: [], most: 0, now: 0 }
    const run = setup(createFake(many), undefined, { gate })
    await openNow(run.reviews, link)
    run.reviews.searchText(ref, head, 'courier')
    await vi.waitFor(() => expect(gate.now).toBe(4))
    run.reviews.stopSearch(ref)
    gate.held.splice(0).forEach((go) => go())
    await new Promise((go) => setTimeout(go, 50))
    expect(gate.held).toEqual([])
    expect(asked(run.fake)).toHaveLength(4)
    expect(run.reviews.searchText(ref, head, '')).toMatchObject({ searched: 4, files: 10 })
  })
  test('Read before, also in an earlier session: no request', async () => {
    const first = setup()
    await openNow(first.reviews, link)
    await done(first, 'courier')
    const again = setup(first.fake, first.folder)
    await openNow(again.reviews, link)
    const before = asked(first.fake).length
    // Complete in the first answer, so the window does not wait for another question.
    expect(again.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 3, files: 4, total: 5, reading: false })
    expect(asked(first.fake)).toHaveLength(before)
  })
})

describe('Never more than GitLab allows', () => {
  test('429 with Retry-After: no file is asked before that, and then all are there', async () => {
    const many: Files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/f${i}.ts`, { new: `courier ${i}\n` }]))
    const run = setup(createFake(many))
    await openNow(run.reviews, link)
    run.fake.change((s) => (s.faults = [{ match: '/raw', times: 1, act: 429, wait: 1 }]))
    // The clock of the test: the second of Retry-After is over when the test says so, however slow the computer is.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    run.reviews.searchText(ref, head, 'courier')
    await vi.advanceTimersByTimeAsync(900)
    const before = asked(run.fake).length
    // Four at once were on their way.
    expect(before).toBeGreaterThan(0)
    expect(before).toBeLessThanOrEqual(4)
    run.reviews.searchText(ref, head, 'courier')
    await vi.advanceTimersByTimeAsync(90)
    expect(asked(run.fake)).toHaveLength(before)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 12, total: 12, reading: false }), 5000)
  }, 10_000)
  test('a click goes before the files of a search', async () => {
    const many: Files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/f${String(i).padStart(2, '0')}.ts`, { old: `parcel ${i}\n`, new: `courier ${i}\n` }]))
    const gate: Gate = { held: [], most: 0, now: 0 }
    const run = setup(createFake(many), undefined, { gate })
    await openNow(run.reviews, link)
    run.reviews.searchText(ref, head, 'courier')
    await vi.waitFor(() => expect(gate.now).toBe(4))
    const opened = run.reviews.file(ref, head, 'src/f11.ts')
    await vi.waitFor(() => expect(gate.now).toBe(6))
    gate.held.splice(4).forEach((go) => go())
    expect(await opened).toMatchObject({ new: 'courier 11\n' })
    run.reviews.stopSearch(ref)
    gate.held.splice(0).forEach((go) => go())
  })
})

describe('Honest about the result', () => {
  test('Loss of connection: stored files are searched, the others when the connection is back', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    await run.reviews.file(ref, head, 'docs/plan.md')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    run.fake.change((s) => (s.faults = [{ match: '/raw', times: 99, act: 'drop' }]))
    run.reviews.searchText(ref, head, 'courier')
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier').offline).toBe(2))
    expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 1, total: 2, reading: true, lines: [{ path: 'docs/plan.md' }, { path: 'docs/plan.md' }] })
    // cairn waits before it tries again.
    const tried = asked(run.fake).length
    await vi.advanceTimersByTimeAsync(1000)
    expect(asked(run.fake)).toHaveLength(tried)
    run.fake.change((s) => (s.faults = []))
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ searched: 3, offline: 0, total: 5, reading: false }))
  })
  test('Login ended: it says so, and reads again after a sign-in', async () => {
    let out = false
    const run = setup(undefined, undefined, { signedOut: () => out })
    await openNow(run.reviews, link)
    await run.reviews.file(ref, head, 'docs/plan.md')
    out = true
    const answer = await done(run, 'courier')
    expect(answer).toMatchObject({ problem: { kind: 'sign-in' }, searched: 1, total: 2, reading: false })
    // Asking again does not ask GitLab again and again.
    const tried = asked(run.fake).length
    expect(run.reviews.searchText(ref, head, 'courier').reading).toBe(false)
    expect(asked(run.fake)).toHaveLength(tried)
    out = false
    run.reviews.signedIn()
    const after = await done(run, 'courier')
    expect(after).toMatchObject({ searched: 3, total: 5 })
    expect(after).not.toHaveProperty('problem')
  })
})

describe('One count for each file, and one merge request at a time', () => {
  test('a file that lost its connection and then is not there counts only as not searched', async () => {
    const run = setup()
    await openNow(run.reviews, link)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    run.fake.change((s) => (s.faults = [{ match: 'src%2Fsend.ts/raw', times: 1, act: 'drop' }]))
    run.reviews.searchText(ref, head, 'courier')
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier').offline).toBe(1))
    run.fake.change((s) => (s.faults = [{ match: 'src%2Fsend.ts/raw', times: 99, act: 404 }]))
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier').reading).toBe(false))
    const answer = run.reviews.searchText(ref, head, 'courier')
    expect(answer).toMatchObject({ offline: 0, searched: 2, files: 4 })
    expect(answer.skipped.map((s) => s.path).sort()).toEqual(['logo.png', 'src/send.ts'])
  })
  test('a search in a second merge request drops the first', async () => {
    const run = setup()
    const { snapshot } = await openNow(run.reviews, link)
    const other = { ...snapshot, ref: { ...ref, iid: 13 } }
    const looked: number[] = []
    const search = createTextSearch({ stored: (r) => void looked.push(r.iid), read: () => new Promise(() => {}) })
    search.ask(snapshot, 'courier')
    expect(looked.filter((iid) => iid === 12)).toHaveLength(3)
    search.ask(snapshot, 'courier')
    expect(looked.filter((iid) => iid === 12)).toHaveLength(3)
    search.ask(other, 'courier')
    // The first one starts again from the store: its texts were gone.
    search.ask(snapshot, 'courier')
    expect(looked.filter((iid) => iid === 12)).toHaveLength(6)
  })
})

describe('The same words again', () => {
  test('letter by letter, and while files come in: the same as a new search', async () => {
    const many: Files = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`src/f${i}.ts`, { new: Array.from({ length: 150 }, (_, n) => (n % (i + 1) ? `step ${n}` : `Courier  one ${i}`)).join('\n') }]))
    const run = setup(createFake(many))
    const { snapshot } = await openNow(run.reviews, link)
    const texts = (path: string) => many[path].new!
    let late: (() => void)[] = []
    const search = createTextSearch({ stored: (_, path) => (/[1357]/.test(path) ? undefined : texts(path)), read: (_, path) => new Promise((go) => late.push(() => go(texts(path)))) })
    const fresh = (words: string, there: number) => createTextSearch({ stored: (_, path) => (/[1357]/.test(path) && !there ? undefined : texts(path)), read: () => new Promise(() => {}) }).ask(snapshot, words)
    for (const words of ['s', 'st', 'c', 'co', 'courier', 'courier ', 'courier one', 'courier one 4', 'courier one 4x', 'courier one 4']) {
      const [{ lines, total }, right] = [search.ask(snapshot, words), fresh(words, 0)]
      expect({ words, lines, total }).toEqual({ words, lines: right.lines, total: right.total })
    }
    search.ask(snapshot, 'e')
    late.splice(0).forEach((go) => go())
    await new Promise((go) => setTimeout(go))
    const [{ lines, total, searched }, right] = [search.ask(snapshot, 'e'), fresh('e', 9)]
    expect({ lines, total, searched }).toEqual({ lines: right.lines, total: right.total, searched: 9 })
  })
})

// How long it takes: "the rules" in tests/speed.spec.ts.
describe('Large merge request', () => {
  test('200 stored files of 50,000 lines in all: every line is found, without a question to GitLab', { timeout: 60_000 }, async () => {
    const first = setup(createFake(manyFiles()))
    await openNow(first.reviews, link)
    await done(first, 'parcel')
    const again = setup(first.fake, first.folder)
    await openNow(again.reviews, link)
    const before = asked(again.fake).length
    expect(again.reviews.searchText(ref, head, 'await courier.send')).toMatchObject({ total: 50_000, searched: 200, reading: false })
    expect(again.reviews.searchText(ref, head, 'id: 199249')).toMatchObject({ total: 1, searched: 200, reading: false })
    expect(asked(again.fake)).toHaveLength(before)
  })
})

describe('Many files with one question', () => {
  const questions = (fake: Fake) => fake.log().filter((l) => l.path.startsWith('graphql?')).length
  /** A GitLab that also answers the question for many texts. */
  const withQuestions = (files: Files, more: (s: Parameters<Parameters<Fake['change']>[0]>[0]) => void = () => {}) => {
    const fake = createFake(files)
    fake.change((s) => (more(s), void (s.graphql = true)))
    return setup(fake)
  }
  const numbered = (count: number): Files => Object.fromEntries(Array.from({ length: count }, (_, i) => [`src/f${String(i).padStart(3, '0')}.ts`, { new: `courier ${i}\n` }]))

  test('Files of a text search: 250 files are three questions, and no request for a file', async () => {
    const run = withQuestions(numbered(250))
    await openNow(run.reviews, link)
    const answer = await done(run, 'courier')
    expect(answer).toMatchObject({ total: 250, searched: 250, files: 250, skipped: [], offline: 0 })
    expect(answer.lines.slice(0, 2).map((l) => l.path)).toEqual(['src/f000.ts', 'src/f001.ts'])
    expect(questions(run.fake)).toBe(3)
    expect(asked(run.fake)).toEqual([])
  })
  test('the answer is the same as one by one, also for files that are not text, too large, deleted or not there', async () => {
    const all = { ...files, 'data/large.txt': { new: 'courier\n'.repeat(260_000) }, 'data/mark.txt': { new: '\ufeffcourier with a mark\n' } }
    const answers: TextSearch[] = []
    const bulk = withQuestions(all)
    for (const run of [setup(createFake(all)), bulk]) {
      await openNow(run.reviews, link)
      run.fake.change((s) => delete s.texts[head.head]['src/send.ts'])
      answers.push(await done(run, 'courier'))
      // What is stored is the same too: the next session searches it without a request.
      const next = setup(run.fake, run.folder)
      await openNow(next.reviews, link)
      answers.push(await done(next, 'courier'))
      if (run !== bulk) continue
      // The deleted file is the only one of its commit. The large file is not asked alone anymore: its size came with the question.
      expect([questions(run.fake), [...new Set(asked(run.fake))].sort()]).toEqual([2, ['src/old.ts', 'src/send.ts']])
    }
    expect(answers[1]).toEqual(answers[0])
    expect(answers[2]).toEqual(answers[0])
    expect(answers[3]).toEqual(answers[0])
    expect(answers[0].skipped.map((s) => s.path)).toEqual(['data/large.txt', 'logo.png', 'src/send.ts'])
  })
  test('one file to read: asked as before', async () => {
    const run = withQuestions({ 'a.txt': { new: 'courier\n' } })
    await openNow(run.reviews, link)
    await done(run, 'courier')
    expect([questions(run.fake), asked(run.fake)]).toEqual([0, ['a.txt']])
  })
  test('Question too heavy for GitLab: the same files in smaller questions', async () => {
    const run = withQuestions(numbered(60), (s) => (s.points = 100))
    await openNow(run.reviews, link)
    expect(await done(run, 'courier')).toMatchObject({ total: 60, searched: 60 })
    expect([questions(run.fake), asked(run.fake)]).toEqual([3, []])
  })
  test('Question for files refused: one by one, and cairn asks it once', async () => {
    const run = setup(createFake(numbered(250)))
    await openNow(run.reviews, link)
    expect(await done(run, 'courier')).toMatchObject({ total: 250, searched: 250 })
    expect([questions(run.fake), asked(run.fake).length]).toEqual([1, 250])
  })
  test('the list already found that GitLab answers no questions: no question', async () => {
    const run = setup(createFake(numbered(10)))
    run.store.putOnlyListsUntil(Date.now() + 60_000)
    await openNow(run.reviews, link)
    await done(run, 'courier')
    expect([questions(run.fake), asked(run.fake).length]).toEqual([0, 10])
  })
  test('Too many requests: the question waits as long as GitLab says, and then all files are there', async () => {
    const run = withQuestions(numbered(20), (s) => (s.faults = [{ match: 'graphql', times: 1, act: 429, wait: 1 }]))
    await openNow(run.reviews, link)
    run.reviews.searchText(ref, head, 'courier')
    await vi.waitFor(() => expect(run.reviews.searchText(ref, head, 'courier')).toMatchObject({ total: 20, searched: 20, reading: false }), { timeout: 5000 })
    expect([questions(run.fake), asked(run.fake)]).toEqual([2, []])
  })
  test('a text that is not the file byte for byte is not used', async () => {
    const answer = (nodes: object[]) => ({ status: 200, headers: new Map<string, string>(), body: Buffer.from(JSON.stringify({ data: { project: { repository: { blobs: { nodes } } } } })) })
    const send: SendRequest = async () => answer([
      { path: 'same.txt', size: 8, rawTextBlob: 'courier\n' },
      { path: 'mark.txt', size: 11, rawTextBlob: '\ufeffcourier\n' },
      // GitLab made readable text of bytes that are not UTF-8: one byte became two.
      { path: 'latin.txt', size: 5, rawTextBlob: 'café\n' },
      { path: 'broken.txt', size: 4, rawTextBlob: '\ufffd\n' },
      { path: 'binary.png', size: 4, rawTextBlob: null },
      { path: 'other.txt', size: 2, rawTextBlob: 'x\n' },
    ])
    const found = await createGitLab(send).texts(ref, head.head, ['same.txt', 'mark.txt', 'latin.txt', 'broken.txt', 'binary.png', 'gone.txt', '../up.txt'])
    expect([...found!.found]).toEqual([['same.txt', { size: 8, text: 'courier\n' }], ['mark.txt', { size: 11, text: 'courier\n' }]])
    expect(found!.later).toEqual([])
  })
  test('paths that do not fit in one address: the rest later, and all are read', async () => {
    const long = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`src/${'folder/'.repeat(40)}f${i}.ts`, { new: `courier ${i}\n` }]))
    const run = withQuestions(long)
    await openNow(run.reviews, link)
    expect(await done(run, 'courier')).toMatchObject({ total: 40, searched: 40 })
    expect(asked(run.fake)).toEqual([])
    expect(run.fake.log().filter((l) => l.path.startsWith('graphql?')).every((l) => l.path.length <= 6000)).toBe(true)
  })
})
