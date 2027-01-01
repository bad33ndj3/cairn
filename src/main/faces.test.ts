import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { facePath, facePng, faceUrl } from '../../tests/faces'
import { createFake, discussion, handle, link, other, people } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import { createBudget } from './budget'
import { createFaces, faceLimit, rasterType, uploadOf } from './faces'
import { createGitLab, type Answer, type SendRequest } from './gitlab'
import { createOverview } from './overview'
import { createReviews } from './reviews'
import { openStore } from './store'

const png = facePng([40, 90, 160], [240, 200, 170])
const shown = `data:image/png;base64,${png.toString('base64')}`
const hours = (n: number) => n * 60 * 60_000
const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((done) => setImmediate(done))
}
type Reply = () => Response | Promise<Response>
const fine: Reply = () => new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } })

function setup(reply: Reply = fine, folder = mkdtempSync(join(tmpdir(), 'cairn-store-')), last: <T>(work: () => Promise<T>) => Promise<T> = (work) => work()) {
  const now = { reply }
  const asked: { url: string; options: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => (asked.push({ url, options }), now.reply()))
  const store = openStore(folder)
  const told: [number, string | null][] = []
  const faces = createFaces({ store, last, show: (person, picture) => told.push([person, picture]) })
  return { faces, asked, told, store, folder, now }
}
const sam = { id: 2, avatar_url: faceUrl(2) }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Which address', () => {
  test('an uploaded picture on gitlab.com, without the number that changes', () => {
    expect(uploadOf(faceUrl(2))).toBe(facePath(2))
    // As GraphQL gives it.
    expect(uploadOf(`${facePath(2, 'me%20now.jpg')}?v=1`)).toBe(facePath(2, 'me%20now.jpg'))
  })
  test.each([
    'https://secure.gravatar.com/avatar/abc?s=80&d=identicon',
    'http://gitlab.com/uploads/-/system/user/avatar/2/a.png',
    'https://gitlab.com.example.org/uploads/-/system/user/avatar/2/a.png',
    'https://assets.gitlab.com/uploads/-/system/user/avatar/2/a.png',
    'https://gitlab.com@example.org/uploads/-/system/user/avatar/2/a.png',
    'https://me:secret@gitlab.com/uploads/-/system/user/avatar/2/a.png',
    'https://gitlab.com:8443/uploads/-/system/user/avatar/2/a.png',
    '//example.org/uploads/-/system/user/avatar/2/a.png',
    '\\\\example.org/uploads/-/system/user/avatar/2/a.png',
    'https://gitlab.com/uploads/-/system/user/avatar/2/../../../../../../users/sign_out',
    'https://gitlab.com/uploads/-/system/user/avatar/2/%2e%2e/%2e%2e/3/x/y',
    'https://gitlab.com/api/v4/user', 'data:image/png;base64,AAAA', 'file:///etc/passwd', 'not an address', '', `${faceUrl(2)}${'x'.repeat(1000)}`, null, undefined, 7, {},
  ])('never %s', (address) => expect(uploadOf(address)).toBeUndefined())
  test('Gravatar: nobody is asked, and the letter stays', async () => {
    const { faces, asked, told } = setup()
    faces.hear({ id: 3, avatar_url: 'https://secure.gravatar.com/avatar/abc' })
    expect(faces.picture(3)).toBeNull()
    await settle()
    expect([asked, told]).toEqual([[], []])
  })
})

describe('What counts as a picture', () => {
  test('the first bytes of a PNG, JPEG, GIF or WebP', () => {
    const type = (words: string) => rasterType(Buffer.from(words, 'latin1'))
    expect(type('\x89PNG\r\n\x1a\n...')).toBe('image/png')
    expect(type('\xff\xd8\xff\xe0...')).toBe('image/jpeg')
    expect(type('GIF89a...')).toBe('image/gif')
    expect(type('RIFF1234WEBPVP8 ')).toBe('image/webp')
    for (const words of ['', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<?xml version="1.0"?><svg/>', '<!doctype html>', 'RIFF1234WAVE', 'BM1234']) expect(type(words)).toBeUndefined()
  })
  const typed = (body: string, type: string) => () => new Response(body, { headers: { 'Content-Type': type } })
  const refused: [string, Reply][] = [
    ['an SVG that says it is a PNG', typed('<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/png')],
    ['a page', typed('<!doctype html>', 'text/html')],
    ['nothing', typed('', 'image/png')],
    ['too large', () => new Response(Buffer.concat([png, Buffer.alloc(faceLimit)]))],
    ['a redirect to another host', () => new Response(null, { status: 302, headers: { Location: 'https://example.org/a.png' } })],
    ['not there', () => new Response('', { status: 404 })],
  ]
  test.each(refused)('%s: the letter stays, and it is not asked again today', async (_, reply) => {
    const { faces, asked, told } = setup(reply)
    faces.hear(sam)
    faces.picture(2)
    await settle()
    faces.hear(sam)
    expect(faces.picture(2)).toBeNull()
    await settle()
    expect(asked).toHaveLength(1)
    expect(told).toEqual([])
  })
  test('too large without an end: cairn stops reading', async () => {
    let parts = 0
    const { faces } = setup(() => new Response(new ReadableStream({ pull: (to) => (parts++, to.enqueue(new Uint8Array(64 * 1024))) })))
    faces.hear(sam)
    faces.picture(2)
    await settle()
    expect(faces.picture(2)).toBeNull()
    expect(parts).toBeLessThan(10)
  })
})

describe('Asking', () => {
  test('one small request without a login, however often the person shows, and never for somebody who is not on the screen', async () => {
    const { faces, asked, told } = setup()
    faces.hear(sam)
    faces.hear({ id: 3, avatar_url: faceUrl(3) })
    for (let i = 0; i < 50; i++) (faces.picture(2), faces.hear(sam))
    await settle()
    expect(asked.map((a) => a.url)).toEqual([`https://gitlab.com${facePath(2)}?width=64`])
    expect(asked[0].options).toMatchObject({ credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer' })
    expect(asked[0].options.headers).toBeUndefined()
    expect(told).toEqual([[2, shown]])
    expect(faces.picture(2)).toBe(shown)
  })
  test('the address comes after the screen asked', async () => {
    const { faces, told } = setup()
    expect(faces.picture(2)).toBeNull()
    faces.hear(sam)
    await settle()
    expect(told).toEqual([[2, shown]])
  })
  test('after a restart it is there without a request, and a day later cairn looks again while the old one shows', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
    const first = setup()
    first.faces.hear(sam)
    first.faces.picture(2)
    await settle()
    first.store.close()
    const again = setup(fine, first.folder)
    // The number behind the address does not count.
    again.faces.hear({ id: 2, avatar_url: `https://gitlab.com${facePath(2)}?v=9` })
    expect(again.faces.picture(2)).toBe(shown)
    await settle()
    vi.setSystemTime(Date.now() + hours(23))
    again.faces.picture(2)
    await settle()
    expect(again.asked).toEqual([])
    vi.setSystemTime(Date.now() + hours(2))
    expect(again.faces.picture(2)).toBe(shown)
    await settle()
    expect(again.asked).toHaveLength(1)
    // The same picture draws nothing again.
    expect(again.told).toEqual([])
  })
  test('an address that nobody showed yet is still known after a restart', async () => {
    const first = setup()
    first.faces.hear(sam)
    await settle()
    expect(first.asked).toEqual([])
    first.store.close()
    const again = setup(fine, first.folder)
    again.faces.picture(2)
    await settle()
    expect(again.told).toEqual([[2, shown]])
  })
  test('another picture comes at once, and somebody who took the picture away gets a letter', async () => {
    const { faces, asked, told, now } = setup()
    faces.hear(sam)
    faces.picture(2)
    await settle()
    const next = facePng([0, 0, 0], [255, 255, 255])
    now.reply = () => new Response(new Uint8Array(next))
    faces.hear({ id: 2, avatar_url: faceUrl(2, 'new.png') })
    await settle()
    expect(asked[1].url).toContain('/2/new.png')
    expect(told[1]).toEqual([2, `data:image/png;base64,${next.toString('base64')}`])
    faces.hear({ id: 2, avatar_url: null })
    await settle()
    expect(told[2]).toEqual([2, null])
    expect(faces.picture(2)).toBeNull()
  })
  test.each<[string, Reply, number]>([
    ['too many requests', () => new Response('', { status: 429, headers: { 'Retry-After': '900' } }), 15],
    ['a problem at GitLab', () => new Response('', { status: 503 }), 5],
    ['no connection', () => Promise.reject(new TypeError('fetch failed')), 5],
  ])('%s: no picture is asked until later, and then it comes by itself', async (_, reply, minutes) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    const { faces, asked, told, now } = setup(reply)
    faces.hear(sam)
    faces.picture(2)
    await settle()
    now.reply = fine
    faces.hear({ id: 3, avatar_url: faceUrl(3) })
    faces.picture(3)
    await settle()
    vi.advanceTimersByTime(minutes * 60_000 - 1000)
    await settle()
    expect(asked).toHaveLength(1)
    vi.advanceTimersByTime(2000)
    await settle()
    expect(asked).toHaveLength(3)
    expect(told).toEqual([[2, shown], [3, shown]])
  })
})

describe('Signing out', () => {
  test('all pictures go from the screen and the disk, also one that was on its way, until the next login', async () => {
    const { faces, asked, told, now, folder } = setup()
    faces.hear(sam)
    faces.picture(2)
    await settle()
    let answer!: (r: Response) => void
    now.reply = () => new Promise((done) => (answer = done))
    faces.hear({ id: 3, avatar_url: faceUrl(3) })
    faces.picture(3)
    await settle()
    faces.forget()
    expect(told.at(-1)).toEqual([2, null])
    answer(await fine())
    // An answer about people that was on its way.
    faces.hear(sam)
    await settle()
    expect([faces.picture(2), faces.picture(3)]).toEqual([null, null])
    expect(new DatabaseSync(join(folder, 'cairn.db')).prepare('SELECT * FROM face').all()).toEqual([])
    expect(asked).toHaveLength(2)
    now.reply = fine
    faces.signedIn()
    faces.hear(sam)
    await settle()
    expect(told.at(-1)).toEqual([2, shown])
  })
})

describe('After everything else', () => {
  const answered = (): Answer => ({ status: 200, headers: new Map(), body: Buffer.from('') })
  test('a picture waits for every question, two at once, and a question never waits for a picture', async () => {
    const open: (() => void)[] = []
    const budget = createBudget(() => new Promise((done) => open.push(() => done(answered()))))
    const ask = () => budget.send('gitlab.com', 'GET', 'user')
    const questions = [ask(), ask()]
    const started: number[] = []
    const ends: (() => void)[] = []
    const pictures = [0, 1, 2].map((i) => budget.last(() => (started.push(i), new Promise<void>((done) => ends.push(done)))))
    await settle()
    expect(started).toEqual([])
    open.shift()!()
    await settle()
    expect(started).toEqual([])
    open.shift()!()
    await settle()
    expect(started).toEqual([0, 1])
    // Six questions go out at once, as without pictures.
    questions.push(...Array.from({ length: 6 }, ask))
    await settle()
    expect(open).toHaveLength(6)
    ends[0]()
    await settle()
    expect(started).toEqual([0, 1])
    for (const go of open.splice(0)) go()
    await settle()
    expect(started).toEqual([0, 1, 2])
    for (const end of ends) end()
    await Promise.all([...questions, ...pictures])
  })
  test.each<[string, Partial<Answer>, number]>([
    ['too many requests', { status: 429, headers: new Map([['retry-after', '30']]) }, 30],
    ['little left of this minute', { headers: new Map([['ratelimit-limit', '100'], ['ratelimit-remaining', '10']]) }, 60],
  ])('%s: no picture until it is over', async (_, answer, seconds) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    const budget = createBudget(async () => ({ ...answered(), ...answer }))
    await budget.send('gitlab.com', 'GET', 'user')
    const work = vi.fn(async () => {})
    void budget.last(work)
    await settle()
    vi.advanceTimersByTime(seconds * 1000 - 500)
    await settle()
    expect(work).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    await settle()
    expect(work).toHaveBeenCalledTimes(1)
  })
})

describe('With GitLab', () => {
  function whole(folder?: string) {
    const all = setup(fine, folder)
    const fake = createFake({ 'a.ts': { old: 'a\n', new: 'b\n' } })
    const send: SendRequest = async (_, method, path, body) => {
      const answer = handle(fake.folder, method, path, body)!
      return { status: answer.status, headers: new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body) }
    }
    return { ...all, fake, send }
  }
  const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
  test('everyone in a merge request is known, without another question and without an address in what the screen gets', async () => {
    const { faces, told, fake, send, store } = whole()
    const plain = whole()
    const work = (s: typeof fake.state) => s.discussions.push(discussion({ id: 3, name: 'Kim', username: 'kim' }, 'Hello'))
    plain.fake.change(work)
    fake.change((s) => {
      work(s)
      for (const person of [s.me, s.mr.author, s.discussions[0].notes[0].author]) person.avatar_url = faceUrl(person.id)
    })
    const { snapshot } = await openNow(createReviews(createGitLab(send, faces.hear), store), link)
    await openNow(createReviews(createGitLab(plain.send), plain.store), link)
    expect(fake.log().map((l) => l.path)).toEqual(plain.fake.log().map((l) => l.path))
    expect(JSON.stringify(snapshot)).not.toContain('avatar')
    for (const id of [1, 2, 3]) faces.picture(id)
    await settle()
    expect(told.map(([id]) => id).sort()).toEqual([1, 2, 3])
  })
  test('a version that an older cairn stored opens, and nothing new costs nothing extra: only the author gets a picture', async () => {
    const { faces, fake, send, store, folder } = whole()
    fake.change((s) => void s.discussions.push(discussion(people.sam, 'Hello')))
    await openNow(createReviews(createGitLab(send), store), link)
    // The table was not there.
    new DatabaseSync(join(folder, 'cairn.db')).exec('DROP TABLE face')
    store.close()
    // Closing in the middle of something breaks nothing.
    expect(faces.picture(2)).toBeNull()
    const later = whole(folder)
    const reviews = createReviews(createGitLab(send, later.faces.hear), later.store)
    expect((await reviews.begin(link)).snapshot.author).toEqual(people.sam)
    fake.change((s) => void (s.mr.author.avatar_url = faceUrl(2)))
    later.faces.picture(2)
    const before = fake.log().length
    await reviews.confirm(ref)
    await settle()
    expect(fake.log().length - before).toBe(4)
    expect(later.told).toEqual([[2, shown]])
  })
  test('the list knows the picture of the user', async () => {
    const { faces, told, fake, send, store } = whole()
    fake.change((s) => {
      s.graphql = true
      s.me.avatar_url = faceUrl(1)
      s.others = [other(30, { author: people.robin })]
    })
    faces.picture(1)
    await createOverview(createGitLab(send, faces.hear), store)()
    await settle()
    expect(told).toEqual([[1, shown]])
  })
})
