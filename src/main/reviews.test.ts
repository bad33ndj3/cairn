import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { at, createFake, discussion, handle, link, people, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import { keyOf } from '../shared/link'
import { modeWords } from '../shared/files'
import { pathOf } from '../shared/order'
import { linesNow, placeOnLines } from '../shared/threads'
import { countViewed, viewState } from '../shared/viewed'
import type { Draft, Snapshot } from '../shared/types'
import { draft as checkDraft, ref as checkRef, version as checkVersion, website } from './check'
import { createGitLab, type SendRequest } from './gitlab'
import { fail } from './problem'
import { createReviews } from './reviews'
import { openStore } from './store'
import viewedBefore from './viewed-before-modes.json'

const lines = (n: number, word = 'Parcel') => Array.from({ length: n }, (_, i) => `${word} ${i + 1} is on its way.\n\n`)
const before = lines(60)
const after = [...before]
after[9] = 'Parcel 10 is lost.\n\n'
after.splice(29, 1)
after.splice(44, 0, 'A new parcel.\n\n')
const files: Files = {
  'docs/plan.md': { old: before.join(''), new: after.join('') },
  'docs/large.md': { new: lines(9000).join('') },
  'docs/moved.md': { old: 'Same text.\n', new: 'Same text.\n', from: 'docs/was.md' },
  'src/a.ts': { old: 'a\n', new: 'b\n' },
}

function setup(fake: Fake = createFake(files), folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))) {
  /** What happens while GitLab is busy with a request. */
  const during: { request?: (method: string, path: string) => Promise<unknown>; refuse?: (method: string) => { status: number; body: string } | undefined } = {}
  const send: SendRequest = async (_, method, path, body, read) => {
    await during.request?.(method, path)
    const answer: ReturnType<typeof handle> = during.refuse?.(method) ?? handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    // Like the OAuth client: a 401 on a GET ends the login. Only a POST such as approve gets the 401 itself.
    if (answer.status === 401 && method === 'GET') fail('sign-in', 'Your login on gitlab.com has ended. Sign in again.')
    const headers = new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    const bytes = Buffer.from(answer.body as string)
    return { status: answer.status, headers, ...(read ? await read(new Response(bytes)) : { body: bytes }) }
  }
  const store = openStore(folder)
  return { fake, folder, store, during, reviews: createReviews(createGitLab(send), store) }
}
const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const draft = (more: Partial<Draft> = {}): Draft => ({ id: 'd1', kind: 'thread', text: 'Why?', path: 'docs/plan.md', side: 'new', start: 19, end: 19, head: sha('head'), quote: 'Parcel 10', state: 'draft', ...more })
const kind = (work: Promise<unknown>) => work.then(() => 'fine', (error) => error.problem?.kind ?? String(error))

describe('Another commit changes the text: what this computer knows of a file', () => {
  test('from the diff or from what the user read, and never from GitLab', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    const know = (path: string, head = 'head') => {
      const asked = fake.log().length
      const text = reviews.knownText(ref, at(head), path)
      expect(fake.log()).toHaveLength(asked)
      return text
    }
    // The old text is not here, or GitLab left the diff out.
    for (const path of ['docs/plan.md', 'docs/large.md', 'docs/other.md']) expect(know(path)).toBeNull()
    await reviews.file(ref, at('head'), 'docs/plan.md')
    expect(know('docs/plan.md')).toBe(files['docs/plan.md'].new)
    const later = files['docs/plan.md'].new!.replace('is lost', 'is found')
    fake.push('second', { ...files, 'docs/plan.md': { ...files['docs/plan.md'], new: later }, 'docs/new.md': { new: 'New.\n' } })
    await reviews.refresh(ref)
    expect(know('docs/plan.md', 'second')).toBe(later)
    expect(know('docs/new.md', 'second')).toBe('New.\n')
  })
})

describe('the fake GitLab takes a draft at any place, and publishes it only where GitLab can', () => {
  const drafts = 'projects/4242/merge_requests/12/draft_notes'
  const old = { base_sha: sha('base'), start_sha: sha('base'), head_sha: sha('head') }
  test.each([
    ['a line of an earlier version', {}, true],
    ['a line that the earlier version does not have', { new_line: 20 }, false],
    ['the head of an earlier version with the base of the newest one', { base_sha: sha('newbase'), start_sha: sha('newbase') }, false],
    ['commits that are in no version', { base_sha: sha('gone'), start_sha: sha('gone'), head_sha: sha('gone') }, false],
  ])('%s', (_, more, known) => {
    const fake = createFake(files)
    fake.push('second', files, { rebase: 'newbase' })
    const position = { position_type: 'text', old_path: 'docs/plan.md', new_path: 'docs/plan.md', ...old, new_line: 19, ...more }
    const made = handle(fake.folder, 'POST', drafts, { note: 'Why?', position })!
    const { id, line_code } = JSON.parse(made.body as string)
    expect([made.status, line_code]).toEqual([201, known ? 'abc_1_1' : null])
    expect(handle(fake.folder, 'PUT', `${drafts}/${id}/publish`)!.status).toBe(known ? 204 : 500)
  })
})

describe('a picture from another website', () => {
  afterEach(() => vi.unstubAllGlobals())
  const picture = 'https://pictures.example.net/cat.png'
  /** A website for each address. What is not here, does not answer. */
  const answers = (all: Record<string, () => Response>) => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      expect(options).toMatchObject({ credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer' })
      asked.push(url)
      return all[url]?.() ?? Promise.reject(new TypeError('fetch failed'))
    })
    return asked
  }
  const to = (location: string) => () => new Response(null, { status: 302, headers: { location } })
  const png = (size = 3) => () => new Response(new Uint8Array(size), { headers: { 'content-type': 'image/png' } })
  const load = (url = picture) => setup().reviews.outsideImage(url)

  test('Picture that is at another website: that one is not asked, and the user gets its address', async () => {
    const asked = answers({ [picture]: to('https://other.example.org/dog.png?a=1'), 'https://other.example.org/dog.png?a=1': png() })
    expect(await load()).toBe('https://other.example.org/dog.png?a=1')
    expect(asked).toEqual([picture])
    expect(await load('https://other.example.org/dog.png?a=1')).toBe('data:image/png;base64,AAAA')
  })
  test('another address on the same website is followed, but not without end and not without https', async () => {
    const asked = answers({ [picture]: to('/new/cat.png'), 'https://pictures.example.net/new/cat.png': png() })
    expect(await load()).toMatch(/^data:image\/png/)
    expect(asked).toHaveLength(2)
    const round = answers({ [picture]: to(picture) })
    await expect(load()).rejects.toThrow('This picture did not load.')
    expect(round.length).toBeLessThan(10)
    for (const place of ['http://pictures.example.net/cat.png', 'http://other.example.org/', 'file:///etc/hosts', 'https://name:word@other.example.org/', 'https://']) {
      const once = answers({ [picture]: to(place) })
      await expect(load(), place).rejects.toThrow('This picture did not load.')
      expect(once, place).toEqual([picture])
    }
  })
  test('a picture that is too large stops halfway, also when the website gave no size', async () => {
    let given = 0
    const body = new ReadableStream({ pull: (c) => (given++ < 100 ? c.enqueue(new Uint8Array(1_000_000)) : c.close()) })
    answers({ [picture]: () => new Response(body, { headers: { 'content-type': 'image/png' } }) })
    await expect(load()).rejects.toThrow('This picture is too large.')
    expect(given).toBeLessThan(20)
  })
})

describe('Large file in the repository', () => {
  const delta = 'openspec/changes/x/specs/parcels/spec.md'
  const changed: Files = { ...files, 'src/changed.ts': { old: 'a\n', new: 'b\n' }, 'data.bin': { new: 'base64:AAAA' }, [delta]: { new: '# Spec Delta\n\n## MODIFIED Requirements\n\n### Requirement: A\nThe system SHALL a.\n\n#### Scenario: B\n- **WHEN** a\n- **THEN** b\n' } }
  const repo = createFake(changed, '', { 'docs/pictures/map.png': 'base64:AAAA', 'film.txt': 'x', 'src/used.ts': 'x', 'openspec/specs/parcels/spec.md': 'x' })
  const part = 100_000
  /** GitLab gives these files in small parts, and counts what went out. */
  async function withFile(size: number, name = '') {
    const count = { bytes: 0, stopped: false }
    const send: SendRequest = async (_, method, path, body, read) => {
      const answer = handle(repo.folder, method, path, body)!
      const headers = new Map(Object.entries(answer.headers ?? {}))
      if (!path.includes('/raw')) return { status: answer.status, headers, body: Buffer.from(answer.body as string) }
      if (!path.includes(encodeURIComponent(name))) return { status: 200, headers, ...(read ? await read(new Response(answer.body as string)) : { body: Buffer.from(answer.body as string) }) }
      const stream = new ReadableStream({
        pull(c) {
          if (count.bytes >= size) return c.close()
          const next = Math.min(part, size - count.bytes)
          count.bytes += next
          c.enqueue(new Uint8Array(next).fill(65))
        },
        cancel: () => void (count.stopped = true),
      })
      const response = new Response(stream)
      return { status: 200, headers, ...(read ? await read(response) : { body: Buffer.from(await response.arrayBuffer()) }) }
    }
    const reviews = createReviews(createGitLab(send), openStore(mkdtempSync(join(tmpdir(), 'cairn-store-'))))
    await openNow(reviews, link)
    return { reviews, count }
  }
  const picture = (reviews: Awaited<ReturnType<typeof withFile>>['reviews']) => reviews.image(ref, at('head'), 'docs/plan.md', 'new', 'pictures/map.png')

  test('Picture: cairn stops reading at the limit, and one of exactly that size still shows', async () => {
    const large = await withFile(40_000_000)
    await expect(picture(large.reviews)).rejects.toThrow('This picture is too large.')
    expect(large.count.stopped).toBe(true)
    // One part ahead can be on its way.
    expect(large.count.bytes).toBeLessThanOrEqual(10_000_000 + 2 * part)
    const fits = await withFile(10_000_000)
    expect((await picture(fits.reviews)).length).toBeGreaterThan(13_000_000)
    expect(fits.count).toEqual({ bytes: 10_000_000, stopped: false })
  })
  test('Text: the same for a file that the merge request does not change', async () => {
    const large = await withFile(20_000_000)
    expect(await large.reviews.file(ref, at('head'), 'film.txt')).toEqual({ since: {} })
    expect(large.count.stopped).toBe(true)
    expect(large.count.bytes).toBeLessThanOrEqual(2_000_000 + 2 * part)
    const fits = await withFile(2_000_000)
    expect((await fits.reviews.file(ref, at('head'), 'src/used.ts')).new).toHaveLength(2_000_000)
  })
  test.each([['src/changed.ts', 10_000_000], ['docs/plan.md', 2_000_000]])('Changed text, %s: one of the limit opens, and above it cairn stops and names GitLab', async (path, limit) => {
    const large = await withFile(40_000_000, path)
    await expect(large.reviews.file(ref, at('head'), path)).rejects.toMatchObject({ problem: { kind: 'only-in-gitlab', message: 'This file is larger than cairn reads. Open it in GitLab to see all of it.' } })
    // The old and the new one.
    expect(large.count.bytes).toBeLessThanOrEqual(2 * (limit + 2 * part))
    // The old and the new one share the counter, so each has a part of the limit.
    const fits = await withFile(limit, path)
    const { old, new: now } = await fits.reviews.file(ref, at('head'), path)
    expect(old!.length + now!.length).toBe(limit)
  })
  test('Current spec larger than the limit: the changed spec shows, and says why nothing is compared', async () => {
    const large = await withFile(20_000_000, 'openspec/specs/parcels/spec.md')
    const { current, ...text } = await large.reviews.file(ref, at('head'), delta)
    expect(text.new).toContain('# Spec Delta')
    expect(current).toMatchObject({ path: 'openspec/specs/parcels/spec.md', problem: { message: 'This file is larger than cairn reads. Open it in GitLab to see all of it.' } })
    expect(large.count.bytes).toBeLessThanOrEqual(2_000_000 + 2 * part)
  })
  test('Binary file larger than the limit: the mark stays without a fingerprint, and one below it has one', async () => {
    const large = await withFile(40_000_000, 'data.bin')
    const { print, ...mark } = (await large.reviews.mark(ref, at('head'), ['data.bin'], true))['data.bin']
    expect([print, mark.head]).toEqual([undefined, sha('head')])
    expect(large.count.bytes).toBeLessThanOrEqual(10_000_000 + 2 * part)
    const fits = await withFile(9_000_000, 'data.bin')
    expect((await fits.reviews.mark(ref, at('head'), ['data.bin'], true))['data.bin'].print).toBeTruthy()
  })
})

describe('open', () => {
  test('gives the files, threads and person, with only GET', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Hello')))
    const { snapshot } = await openNow(reviews, `${link}#note_1001`)
    expect(snapshot).toMatchObject({ projectId: 4242, title: 'Send failed parcels again', me: people.robin, refs: { head: sha('head') } })
    expect(snapshot.files.map((f) => [f.newPath, f.kind, f.tooLarge, f.noLines])).toEqual([
      ['docs/plan.md', 'changed', false, false],
      ['docs/large.md', 'new', true, true],
      ['docs/moved.md', 'renamed', false, true],
      ['src/a.ts', 'changed', false, false],
    ])
    expect(snapshot.threads).toHaveLength(1)
    expect(fake.writes()).toEqual([])
  })
  test('fetches all pages, and fails when one page fails', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => {
      s.pageSize = 2
      for (let i = 0; i < 5; i++) s.discussions.push(discussion(people.sam, `Note ${i}`))
    })
    expect((await openNow(reviews, link)).snapshot).toMatchObject({ threads: { length: 5 }, files: { length: 4 } })
    fake.change((s) => (s.faults = [{ match: 'discussions?per_page=100&page=2', times: 1, act: 500 }]))
    expect(await kind(reviews.refresh(ref))).toBe('offline')
    expect((await reviews.refresh(ref)).snapshot.threads).toHaveLength(5)
  })
  test('waits when GitLab asks for it', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => (s.faults = [{ match: '/diffs', times: 1, act: 429 }]))
    expect((await openNow(reviews, link)).snapshot.files).toHaveLength(4)
  })
  test('the reason of a failure', async () => {
    const { reviews, fake } = setup()
    expect(await kind(openNow(reviews, 'hello'))).toBe('bad-link')
    expect(await kind(openNow(reviews, link.replace('12', '13')))).toBe('no-access')
    fake.change((s) => (s.faults = [{ match: 'user', times: 1, act: 401 }, { match: 'merge_requests', times: 9, act: 404 }]))
    expect(await kind(openNow(reviews, link))).toBe('sign-in')
  })
  test('another server: no request, and its stored pending comments stay as they are', async () => {
    const { reviews, store, fake } = setup()
    const s = (await openNow(reviews, link)).snapshot
    const other = { ...ref, host: 'gitlab.example.com' }
    const key = keyOf(other)
    store.putSnapshot(key, { ...s, ref: other })
    store.putDraft(key, { ...draft(), state: 'draft' })
    store.putDraft(key, draft({ id: 'd2', text: 'Never sent.', pending: true }))
    const before = store.drafts(key)
    const asked = fake.log().length
    for (const address of [link.replace('gitlab.com', 'gitlab.example.com'), `https://gitlab.example.com/parcels/api/-/merge_requests/12#note_1`]) {
      expect(await openNow(reviews, address).catch((error) => error.problem)).toMatchObject({ kind: 'other-server', host: 'gitlab.example.com', message: expect.stringContaining('gitlab.com only for now') })
    }
    expect(fake.log()).toHaveLength(asked)
    expect(store.drafts(key)).toEqual(before)
    expect(store.snapshot(key)).toMatchObject({ ref: other })
  })
  test('without a connection, the last version stays readable', async () => {
    const { reviews, fake, folder } = setup()
    await openNow(reviews, link)
    await reviews.file(ref, at('head'), 'docs/plan.md')
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const again = setup(fake, folder).reviews
    expect(await again.begin(link)).toMatchObject({ unsure: 'stored', snapshot: { title: 'Send failed parcels again' } })
    expect(await kind(again.confirm(ref))).toBe('offline')
    expect((await again.file(ref, at('head'), 'docs/plan.md')).new).toBe(after.join(''))
    expect(await kind(again.file(ref, at('head'), 'docs/large.md'))).toBe('offline')
  })
})

describe('code files', () => {
  const code: Files = {
    'src/a.ts': { old: 'a\nb\n', new: 'a\nB\n' },
    'run.sh': { old: 'go\n', new: 'go\n', modes: ['100644', '100755'] },
    'go.sum': { old: 'x\n', new: 'y\n', generated: true },
    'logo.png': { old: 'base64:AAAA', new: 'base64:AAAAAAAA' },
    'new.bin': { new: 'base64:AAAA' },
  }
  test('the mode, generated and binary, as GitLab says it', async () => {
    const { reviews } = setup(createFake(code))
    const { files } = (await openNow(reviews, link)).snapshot
    expect(files[0]).not.toHaveProperty('modes')
    expect(files.slice(1).map((f) => [f.modes, f.generated, f.diff.slice(0, 12)])).toEqual([
      [['100644', '100755'], undefined, ''],
      [undefined, true, '@@ -1 +1 @@\n'],
      [undefined, undefined, 'Binary files'],
      [undefined, undefined, 'Binary files'],
    ])
  })
  test('the old and the new size, without reading the file', async () => {
    const { reviews, fake } = setup(createFake(code))
    await openNow(reviews, link)
    expect(await reviews.sizes(ref, at('head'), 'logo.png')).toEqual({ old: 3, new: 6 })
    expect(await reviews.sizes(ref, at('head'), 'new.bin')).toEqual({ old: undefined, new: 3 })
    expect(await kind(reviews.sizes(ref, at('head'), 'secret.txt'))).toBe('other')
    expect(fake.log().filter((l) => l.path.includes('/files/')).map((l) => l.method)).toEqual(['HEAD', 'HEAD', 'HEAD'])
  })
  test('lines from a removed to an unchanged line', async () => {
    const { reviews, fake } = setup(createFake({ 'src/a.ts': { old: 'a\nb\nc\n', new: 'a\nc\n' } }))
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft({ path: 'src/a.ts', side: 'old', start: 2, end: 3, quote: undefined }))
    const { snapshot } = await reviews.send(ref, 'd1', false)
    expect(fake.state.discussions[0].notes[0].position).toMatchObject({ old_line: 3, new_line: 2, line_range: { start: { old_line: 2, type: 'old' }, end: { old_line: 3, new_line: 2 } } })
    expect(snapshot.threads[0].place).toMatchObject({ side: 'old', start: 2, end: 3 })
  })
})

describe('send a comment', () => {
  test.each([
    ['above all changes', 'new', 3, 3, { old_line: 3, new_line: 3 }],
    ['a changed line', 'new', 19, 19, { old_line: null, new_line: 19 }],
    ['between', 'new', 41, 41, { old_line: 41, new_line: 41 }],
    ['after removed lines', 'new', 61, 61, { old_line: 63, new_line: 61 }],
    ['a new line', 'new', 89, 89, { old_line: null, new_line: 89 }],
    ['below all changes', 'new', 101, 101, { old_line: 101, new_line: 101 }],
    ['a removed line', 'old', 59, 59, { old_line: 59, new_line: null }],
  ] as const)('%s', async (_, side, start, end, numbers) => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft({ side, start, end }))
    const { drafts, snapshot } = await reviews.send(ref, 'd1', false)
    expect(drafts).toEqual([])
    expect(snapshot.threads[0].place).toMatchObject({ side, start, end })
    expect(fake.state.discussions[0].notes[0]).toMatchObject({ body: '> Parcel 10\n\nWhy?', position: numbers })
  })
  test('several lines', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft({ start: 17, end: 21 }))
    await reviews.send(ref, 'd1', false)
    const name = sha('docs/plan.md')
    expect(fake.state.discussions[0].notes[0].position.line_range).toEqual({
      start: { line_code: `${name}_17_17`, type: null, old_line: 17, new_line: 17 },
      end: { line_code: `${name}_21_21`, type: null, old_line: 21, new_line: 21 },
    })
  })
  test('a file that is too large or only moved: first the answer that it cannot, then on the file', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft({ path: 'docs/large.md', start: 101, end: 103, quote: 'Parcel 51' }))
    await reviews.saveDraft(ref, draft({ id: 'd2', path: 'docs/moved.md', start: 1, end: 1, quote: 'Same' }))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('refused-line')
    expect(await kind(reviews.send(ref, 'd2', false))).toBe('refused-line')
    expect(fake.writes()).toEqual([])
    await reviews.send(ref, 'd1', true)
    await reviews.send(ref, 'd2', true)
    expect(fake.state.discussions.map((d) => d.notes[0])).toMatchObject([
      { body: '<!-- cairn:lines 101-103 -->\n`docs/large.md:101-103`\n\n> Parcel 51\n\nWhy?', position: { position_type: 'file' } },
      { position: { position_type: 'file', old_path: 'docs/was.md', new_path: 'docs/moved.md' } },
    ])
  })
  test('a line that GitLab refuses by surprise keeps the text', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.diffs[0].too_large = true))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('refused-line')
    expect(fake.state.discussions).toEqual([])
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ text: 'Why?', state: 'draft' }])
  })
  test('a general comment, an answer, resolve and reopen', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Look', fake.position('docs/plan.md', { new_line: 19 }))))
    const { snapshot } = await openNow(reviews, link)
    const threadId = snapshot.threads[0].id
    await reviews.saveDraft(ref, { id: 'g', kind: 'general', text: '/close', state: 'draft' })
    await reviews.saveDraft(ref, { id: 'r', kind: 'reply', threadId, text: 'Yes', state: 'draft' })
    expect((await reviews.send(ref, 'g', false)).snapshot.threads.map((t) => t.notes[0].body)).toEqual(['Look', '\\/close'])
    expect((await reviews.send(ref, 'r', false)).snapshot.threads[0].notes.map((n) => n.body)).toEqual(['Look', 'Yes'])
    expect((await reviews.resolve(ref, threadId, true)).threads[0].resolved).toBe(true)
    expect((await reviews.resolve(ref, threadId, false)).threads[0].resolved).toBe(false)
    expect(await kind(reviews.resolve(ref, 'unknown', true))).toBe('other')
    fake.change((s) => (s.faults = [{ method: 'PUT', match: '', times: 1, act: 403 }]))
    expect(await kind(reviews.resolve(ref, threadId, true))).toBe('not-allowed')
  })
})

describe('What goes to GitLab, letter for letter', () => {
  const mr = 'projects/4242/merge_requests/12'
  const line = `{"position_type":"text","base_sha":"${sha('base')}","start_sha":"${sha('base')}","head_sha":"${sha('head')}","old_path":"docs/plan.md","new_path":"docs/plan.md","new_line":19}`
  const whole = `{"position_type":"file","base_sha":"${sha('base')}","start_sha":"${sha('base')}","head_sha":"${sha('head')}","old_path":"docs/plan.md","new_path":"docs/plan.md"}`
  const onFile = '"<!-- cairn:lines 19 -->\\n`docs/plan.md:19`\\n\\n> Parcel 10\\n\\nWhy?"'
  const sent = (fake: Fake) => fake.writes().map(({ method, path, body }) => `${method} ${path} ${JSON.stringify(body)}`)
  const withThread = () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Look', fake.position('docs/plan.md', { new_line: 19 }))))
    return { fake, threadId: String(fake.state.discussions[0].id) }
  }

  test('Send now: on a line, on the whole file, an answer and a general comment', async () => {
    const { fake, threadId } = withThread()
    const { reviews, store } = setup(fake)
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    // The place is also on the disk of the user.
    expect([store.draft(keyOf(ref), 'd1')!.position, store.draft(keyOf(ref), 'd1')!.filePosition].map((p) => JSON.stringify(p))).toEqual([line, whole])
    await reviews.saveDraft(ref, draft({ id: 'd2' }))
    await reviews.saveDraft(ref, { id: 'r', kind: 'reply', threadId, text: 'Yes', state: 'draft' })
    await reviews.saveDraft(ref, { id: 'g', kind: 'general', text: 'All good.', state: 'draft' })
    await reviews.send(ref, 'd1', false)
    await reviews.send(ref, 'd2', true)
    const { snapshot: answered } = await reviews.send(ref, 'r', false)
    const note = fake.state.discussions[0].notes[1]
    expect(answered.threads.find((t) => t.id === threadId)).toMatchObject({ resolvable: true, notes: [{ body: 'Look' }, { id: note.id, author: { id: people.robin.id, name: people.robin.name, username: 'robin' }, body: 'Yes', created: note.created_at }] })
    await reviews.send(ref, 'g', false)
    await reviews.resolve(ref, threadId, true)
    expect(sent(fake)).toEqual([
      `POST ${mr}/discussions {"body":"> Parcel 10\\n\\nWhy?","position":${line}}`,
      `POST ${mr}/discussions {"body":${onFile},"position":${whole}}`,
      `POST ${mr}/discussions/${threadId}/notes {"body":"Yes"}`,
      `POST ${mr}/notes {"body":"All good."}`,
      `PUT ${mr}/discussions/${threadId} {"resolved":true}`,
    ])
  })
  test('Add to review: on a line, on the whole file, a general comment, and an answer in an open and in a resolved thread', async () => {
    const { fake, threadId } = withThread()
    const { reviews } = setup(fake)
    await openNow(reviews, link)
    const add = async (d: Draft, asFile = false) => (await reviews.saveDraft(ref, d), reviews.add(ref, d.id, asFile))
    await add(draft())
    await add(draft({ id: 'd2' }), true)
    await add({ id: 'g', kind: 'general', text: 'All good.', state: 'draft' })
    await add({ id: 'r', kind: 'reply', threadId, text: 'Yes', state: 'draft' })
    await reviews.resolve(ref, threadId, true)
    await add({ id: 'r2', kind: 'reply', threadId, text: 'Done', state: 'draft' })
    await add(draft({ text: 'Why now?' }))
    const writes = sent(fake).map((write) => write.replace(/(?<=(?:DELETE|PUT) \S+draft_notes\/)\d+/, '(id)'))
    expect(writes).toEqual([
      `POST ${mr}/draft_notes {"note":"> Parcel 10\\n\\nWhy?","position":${line}}`,
      `POST ${mr}/draft_notes {"note":${onFile},"position":${whole}}`,
      `POST ${mr}/draft_notes {"note":"All good."}`,
      `POST ${mr}/draft_notes {"note":"Yes","in_reply_to_discussion_id":"${threadId}"}`,
      `PUT ${mr}/discussions/${threadId} {"resolved":true}`,
      // The answer that waits must not open the thread again.
      `DELETE ${mr}/draft_notes/(id) undefined`,
      `POST ${mr}/draft_notes {"note":"Yes","in_reply_to_discussion_id":"${threadId}","resolve_discussion":true}`,
      `POST ${mr}/draft_notes {"note":"Done","in_reply_to_discussion_id":"${threadId}","resolve_discussion":true}`,
      `PUT ${mr}/draft_notes/(id) {"note":"> Parcel 10\\n\\nWhy now?"}`,
    ])
  })
  test('a general comment shows without its thread, when cairn cannot read the list after it', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, { id: 'g', kind: 'general', text: 'All good.', state: 'draft' })
    fake.change((s) => (s.faults = [{ match: 'discussions', times: 1, act: 'drop' }]))
    const { snapshot, drafts } = await reviews.send(ref, 'g', false)
    const note = fake.state.discussions[0].notes[0]
    expect(snapshot.threads).toEqual([{ id: `note-${note.id}`, resolvable: false, resolved: false, notes: [{ id: note.id, author: { id: people.robin.id, name: people.robin.name, username: 'robin' }, body: 'All good.', created: note.created_at }] }])
    expect(drafts).toEqual([])
  })

  const words = '{"message":"400 Bad request - Note {:line_code=>[\\"must be a valid line code\\"], :position=>[\\"is incomplete\\"]}"}'
  test.each([
    ['a line', draft(), false, 400, 'refused-line'],
    ['a line, refused for another reason', draft(), false, 422, 'refused'],
    ['the whole file', draft(), true, 400, 'refused'],
    ['a general comment', { id: 'd1', kind: 'general', text: 'Why?', state: 'draft' } as Draft, false, 400, 'refused'],
  ])('GitLab refuses %s: nothing is placed, and the text can be sent again', async (_, text, asFile, status, problem) => {
    const { reviews, fake, during } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, text)
    const body = status === 400 ? words : '{"message":"Too many comments"}'
    during.refuse = (method) => (method === 'POST' ? { status, body } : undefined)
    const error = await reviews.send(ref, 'd1', asFile).catch((error) => error)
    expect(error.problem).toEqual(problem === 'refused-line'
      ? { kind: 'refused-line', message: 'GitLab cannot place a comment on these lines.' }
      : { kind: 'refused', message: `GitLab refused this: ${JSON.parse(body).message}`, host: 'gitlab.com' })
    during.refuse = undefined
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ id: 'd1', text: 'Why?', state: 'draft' }])
    expect((await reviews.send(ref, 'd1', asFile)).drafts).toEqual([])
    expect(fake.state.discussions).toHaveLength(1)
  })
  test.each(['reply', 'general'] as const)('the answer on a %s is lost: cairn finds it, also after a restart, and sends it once', async (what) => {
    for (const restart of [false, true]) {
      const { fake, threadId } = withThread()
      const { reviews, folder } = setup(fake)
      await openNow(reviews, link)
      await reviews.saveDraft(ref, { id: 'd1', kind: what, ...(what === 'reply' && { threadId }), text: 'Done.', state: 'draft' })
      fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: restart ? 'cut' : 'lose' }]))
      if (restart) {
        expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
        fake.change((s) => (s.cut = false))
        expect((await openNow(setup(fake, folder).reviews, link)).drafts).toEqual([])
      } else expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
      expect(fake.writes()).toHaveLength(1)
      expect(fake.state.discussions.flatMap((d) => d.notes.map((n: any) => n.body))).toEqual(['Look', 'Done.'])
    }
  })
})

describe('never twice, never lost', () => {
  const posts = (fake: Fake) => fake.writes().length
  test('the answer is lost, but the comment arrived', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }]))
    expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
    expect([posts(fake), fake.state.discussions.length]).toEqual([1, 1])
  })
  test('the comment did not arrive', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'drop' }]))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
    expect(posts(fake)).toBe(1)
    await reviews.send(ref, 'd1', false)
    expect(fake.state.discussions).toHaveLength(1)
  })
  test('no answer at all: it arrived, and cairn finds it later, also after a restart', async () => {
    for (const restart of [false, true]) {
      const { reviews, fake, folder } = setup()
      await openNow(reviews, link)
      await reviews.saveDraft(ref, draft())
      fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: restart ? 1 : 2, act: 'drop' }]))
      expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
      if (restart) {
        const again = setup(fake, folder).reviews
        expect((await openNow(again, link)).drafts).toEqual([])
      } else {
        expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
        expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
      }
      expect([posts(fake), fake.state.discussions.length]).toEqual([1, 1])
    }
  })
  test('text typed after a lost answer is not thrown away', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: 1, act: 'drop' }]))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
    await reviews.saveDraft(ref, draft({ text: 'Why? And more.' }))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('other')
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ text: 'Why? And more.', state: 'draft' }])
    expect(fake.state.discussions).toHaveLength(1)
  })
  test.each([[false, 'Parcel 10'], [false, 'Parcel 10 and 11'], [true, 'Parcel 10']])('More lines after a lost answer: the comment is in GitLab once. On the whole file: %s, quote: %s', async (asFile, quote) => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '/discussions', times: 1, act: 'cut' }]))
    expect(await kind(reviews.send(ref, 'd1', asFile))).toBe('unknown-result')
    // Shift and a click on another line number. The words stay the same.
    await reviews.saveDraft(ref, draft({ end: 21, quote }))
    fake.change((s) => (s.cut = false))
    expect(await kind(reviews.send(ref, 'd1', asFile))).toBe('fine')
    expect((await reviews.refresh(ref)).drafts).toEqual([])
    expect(fake.state.discussions).toHaveLength(1)
  })
  test('More lines while a comment goes to the review: it stays one pending comment, at the place where it went', async () => {
    const { reviews, fake, during } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    during.request = async (method) => {
      if (method !== 'POST') return
      during.request = undefined
      await reviews.saveDraft(ref, draft({ text: 'Why? And more.', end: 21, quote: 'Parcel 10 and 11' }))
    }
    await reviews.add(ref, 'd1', false)
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ id: 'd1', text: 'Why? And more.', start: 19, end: 19, pending: true }])
    expect(fake.state.drafts).toMatchObject([{ note: '> Parcel 10\n\nWhy? And more.', position: { new_line: 19 } }])
  })
  test('The same words in two threads, or on two lines: only the one that arrived is done', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(...['Rename this', 'And this'].map((body) => discussion(people.sam, body, fake.position('docs/plan.md', { new_line: 19 })))))
    const { reviews } = setup(fake)
    const { snapshot } = await openNow(reviews, link)
    const [a, b] = snapshot.threads.map((t) => t.id)
    const drop = (match: string) => fake.change((s) => (s.faults = [...s.faults, { method: 'POST', match, times: 1, act: 'drop' }]))
    await reviews.saveDraft(ref, { id: 'ra', kind: 'reply', threadId: a, text: 'Done.', state: 'draft' })
    await reviews.saveDraft(ref, { id: 'rb', kind: 'reply', threadId: b, text: 'Done.', state: 'draft' })
    drop(a)
    expect(await kind(reviews.send(ref, 'ra', false))).toBe('unknown-result')
    expect((await reviews.send(ref, 'rb', false)).drafts.map((d) => d.id)).toEqual(['ra'])
    await reviews.saveDraft(ref, draft())
    await reviews.saveDraft(ref, draft({ id: 'd2', path: 'src/a.ts', start: 1, end: 1, quote: 'Parcel 10' }))
    drop('discussions')
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
    expect((await reviews.send(ref, 'd2', false)).drafts.map((d) => d.id)).toEqual(['ra', 'd1'])
    // Then the others can still go, and each comment is there once.
    await reviews.send(ref, 'ra', false)
    expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
    expect(fake.state.discussions.map((d) => d.notes.map((n: any) => n.body).at(-1))).toEqual(['Done.', 'Done.', '> Parcel 10\n\nWhy?', '> Parcel 10\n\nWhy?'])
  })
  test('Typing while a comment is on its way: the new words stay, and only a deleted text goes', async () => {
    for (const next of ['Why? And one more thing.', 'Why?', undefined]) {
      const { reviews, fake, during } = setup()
      await openNow(reviews, link)
      await reviews.saveDraft(ref, draft())
      during.request = async (method) => {
        if (method !== 'POST') return
        if (next === undefined) reviews.deleteDraft(ref, 'd1')
        else await reviews.saveDraft(ref, draft({ text: next }))
      }
      const { drafts } = await reviews.send(ref, 'd1', false)
      expect(fake.state.discussions.map((d) => d.notes[0].body)).toEqual(['> Parcel 10\n\nWhy?'])
      expect(drafts.map((d) => [d.text, d.state])).toEqual(next?.includes('more') ? [[next, 'draft']] : [])
    }
  })
  test('the same words twice on purpose, and two clicks on one button', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    await reviews.send(ref, 'd1', false)
    await reviews.saveDraft(ref, draft({ id: 'd2' }))
    const both = await Promise.all([kind(reviews.send(ref, 'd2', false)), kind(reviews.send(ref, 'd2', false))])
    expect(both.sort()).toEqual(['fine', 'other'])
    expect(fake.state.discussions).toHaveLength(2)
  })
  test('a draft survives a restart, and goes to the version it was written on', async () => {
    const { reviews, fake, folder } = setup()
    await openNow(reviews, link)
    await reviews.saveDraft(ref, draft())
    fake.push('newer', { ...files, 'docs/plan.md': { old: before.join(''), new: `First.\n\n${after.join('')}` } })
    const again = setup(fake, folder).reviews
    const { drafts, snapshot } = await openNow(again, link)
    expect(snapshot.refs.head).toBe(sha('newer'))
    expect(drafts).toMatchObject([{ text: 'Why?', head: sha('head') }])
    expect((await again.file(ref, at('newer'), 'docs/plan.md')).since[sha('head')]).toEqual([{ old: 1, oldCount: 0, new: 1, newCount: 2 }])
    await again.saveDraft(ref, draft({ text: 'Why not?' }))
    await again.send(ref, 'd1', false).catch(() => {})
    expect(fake.writes()[0].body).toMatchObject({ body: '> Parcel 10\n\nWhy not?', position: { head_sha: sha('head'), new_line: 19 } })
  })
})

describe('Viewed files', () => {
  const state = async (reviews: ReturnType<typeof setup>['reviews'], path: string) => {
    const { snapshot, marks } = await openNow(reviews, link)
    return viewState(marks[path], snapshot.files.find((f) => f.newPath === path)!, snapshot.refs)
  }
  const picture = (letter: string) => `base64:${Buffer.from(`\0${letter}`).toString('base64')}`

  test('Continue later: the marks survive a restart, and can be taken away', async () => {
    const { reviews, fake, folder } = setup()
    await openNow(reviews, link)
    await reviews.mark(ref, at('head'), ['docs/plan.md'], true)
    const again = setup(fake, folder).reviews
    expect(await state(again, 'docs/plan.md')).toBe('viewed')
    expect(await state(again, 'src/a.ts')).toBeUndefined()
    expect(await again.mark(ref, at('head'), ['docs/plan.md'], false)).toEqual({})
    expect(await state(again, 'docs/plan.md')).toBeUndefined()
    expect(fake.writes()).toEqual([])
  })
  test('File changed after viewing, and Rebase without changes', async () => {
    const more: Files = { ...files, 'a.png': { old: picture('a'), new: picture('b') }, 'b.png': { old: picture('a'), new: picture('b') } }
    const { reviews, fake } = setup(createFake(more))
    await openNow(reviews, link)
    const all = Object.keys(more)
    for (const path of all) await reviews.mark(ref, at('head'), [path], true)
    // Text above the change moves it. The change itself is the same.
    fake.push('rebased', { ...more, 'docs/plan.md': { old: `First.\n\n${before.join('')}`, new: `First.\n\n${after.join('')}` } })
    for (const path of all) expect([path, await state(reviews, path)]).toEqual([path, 'viewed'])
    fake.push('changed', { ...more, 'docs/large.md': { new: lines(9001).join('') }, 'src/a.ts': { old: 'a\n', new: 'c\n' }, 'a.png': { old: picture('a'), new: picture('c') } })
    for (const path of all) expect([path, await state(reviews, path)]).toEqual([path, ['docs/large.md', 'src/a.ts', 'a.png'].includes(path) ? 'changed' : 'viewed'])
  })
  test('File with the name of a word of JavaScript: nobody viewed it, until the user does', async () => {
    const { reviews } = setup(createFake({ constructor: { old: 'a\n', new: 'b\n' }, 'src/a.ts': files['src/a.ts'] }))
    const first = await openNow(reviews, link)
    expect(countViewed(first.marks, first.snapshot.files, first.snapshot.refs)).toBe(0)
    expect(Object.keys(await reviews.mark(ref, at('head'), ['constructor'], true))).toEqual(['constructor'])
    const { marks, snapshot } = await openNow(reviews, link)
    expect(countViewed(marks, snapshot.files, snapshot.refs)).toBe(1)
    await expect(reviews.image(ref, at('head'), '', 'new', '/a.constructor')).rejects.toMatchObject({ problem: { message: 'This is not a picture that cairn can show.' } })
  })
  test('a file that cannot be read counts as changed in the next version', async () => {
    const { reviews, fake } = setup()
    await openNow(reviews, link)
    fake.change((s) => (s.faults = [{ match: 'repository', times: 2, act: 'drop' }]))
    expect(await reviews.mark(ref, at('head'), ['docs/large.md'], true)).toEqual({ 'docs/large.md': { head: sha('head'), base: sha('base'), mode: '100644' } })
    // The second fault is still there. It meets the next look at GitLab.
    expect(await kind(openNow(reviews, link))).toBe('offline')
    expect(await state(reviews, 'docs/large.md')).toBe('viewed')
    fake.push('newer', files)
    expect(await state(reviews, 'docs/large.md')).toBe('changed')
  })
  test('After a push: only the file with other changed lines loses the mark that it got from its group', async () => {
    const run = { old: 'send\n', new: 'offer\n' }
    const was = { old: 'Same.\n', new: 'Same.\n' }
    const group: Files = { 'a.ts': run, 'b.ts': run, 'c.ts': run, 'x/d.ts': { ...was, from: 'd.ts' }, 'x/e.ts': { ...was, from: 'e.ts' }, 'x/f.ts': { ...was, from: 'f.ts' } }
    const { reviews, fake, folder } = setup(createFake(group))
    await openNow(reviews, link)
    const marks = await reviews.mark(ref, at('head'), Object.keys(group), true, 'a.ts')
    expect(Object.values(marks).map((m) => [m.as, !!m.print])).toEqual(Object.keys(group).map(() => ['a.ts', true]))
    fake.push('second', { ...group, 'b.ts': { ...run, new: 'offer \n' }, 'c.ts': { old: `more\n${run.old}`, new: `more\n${run.new}` }, 'x/e.ts': { from: 'e.ts', old: 'Same.\n', new: 'Other.\n' } })
    const again = setup(fake, folder).reviews
    for (const path of Object.keys(group)) expect([path, await state(again, path)]).toEqual([path, ['b.ts', 'x/e.ts'].includes(path) ? 'changed' : 'viewed'])
    // Undo for one file, and then for the rest.
    await again.mark(ref, at('second'), ['a.ts'], false)
    expect([await state(again, 'a.ts'), await state(again, 'c.ts')]).toEqual([undefined, 'viewed'])
    await again.mark(ref, at('second'), Object.keys(group), false)
    expect((await openNow(again, link)).marks).toEqual({})
    expect(fake.writes()).toEqual([])
  })
  test('one wrong path marks nothing', async () => {
    const { reviews } = setup()
    await openNow(reviews, link)
    expect(await kind(reviews.mark(ref, at('head'), ['src/a.ts', 'other.md'], true))).not.toBe('fine')
    expect(await state(reviews, 'src/a.ts')).toBeUndefined()
  })
  test('only files of this merge request, in a version that was opened', async () => {
    const { reviews } = setup()
    await openNow(reviews, link)
    expect(await kind(reviews.mark(ref, at('head'), ['other.md'], true))).not.toBe('fine')
    expect(await kind(reviews.mark(ref, at('other'), ['src/a.ts'], true))).not.toBe('fine')
  })
  test('a database of an older cairn gets the new table', () => {
    const { store, folder } = setup()
    store.close()
    const db = new DatabaseSync(join(folder, 'cairn.db'))
    db.exec('DROP TABLE viewed')
    db.close()
    expect(openStore(folder).marks('x')).toEqual({})
  })
})

describe('Outdated order', () => {
  const order = (head: string) => `Why.\n\n<!-- cairn:v1 head=${head} -->\n1. **high** \`src/a.ts\`: Look.\n<!-- /cairn -->`
  test('the commits are only asked when the order is for another commit', async () => {
    const { reviews, fake } = setup(createFake(files, order(sha('head'))))
    expect((await openNow(reviews, link)).snapshot.commits).toBeUndefined()
    expect(fake.log().some((l) => l.path.includes('/commits'))).toBe(false)
    fake.push('second', files)
    fake.push('third', files)
    expect((await reviews.refresh(ref)).snapshot.commits).toEqual([sha('third'), sha('second'), sha('head')])
  })
  test('after another target branch the commits are asked again, and without one they are not', async () => {
    const { reviews, fake } = setup(createFake(files, order(sha('gone'))))
    fake.push('second', files)
    expect((await openNow(reviews, link)).snapshot.commits).toEqual([sha('second'), sha('head')])
    const asked = () => fake.log().filter((l) => l.path.includes('/commits')).length
    const before = asked()
    fake.change((s) => void (s.mr.title = 'Another title'))
    expect((await reviews.refresh(ref)).snapshot.commits).toHaveLength(2)
    expect(asked()).toBe(before)
    // The new target branch has the first commit already.
    fake.retarget('release', files)
    fake.change((s) => void s.commits.pop())
    expect((await reviews.refresh(ref)).snapshot.commits).toEqual([sha('second')])
  })
  test('without an answer about the commits, the merge request still opens', async () => {
    const { reviews, fake } = setup(createFake(files, order(sha('gone'))))
    fake.change((s) => (s.faults = [{ match: '/commits', times: 9, act: 404 }]))
    expect((await openNow(reviews, link)).snapshot).toMatchObject({ files: { length: 4 } })
  })
})

test('the files on disk are only for the user', () => {
  const { folder } = setup()
  expect(statSync(folder).mode & 0o777).toBe(0o700)
  expect(statSync(join(folder, 'cairn.db')).mode & 0o777).toBe(0o600)
})
test('only the test project, when the run says so', async () => {
  const { reviews, fake } = setup()
  await openNow(reviews, link)
  await reviews.saveDraft(ref, draft())
  process.env.CAIRN_WRITE_PROJECT = '1'
  expect(await kind(reviews.send(ref, 'd1', false))).toBe('not-allowed')
  delete process.env.CAIRN_WRITE_PROJECT
  expect(fake.writes()).toEqual([])
})
test('messages from a screen are checked', () => {
  expect(() => checkRef({ host: 'a', project: 'b', iid: '1/../2' })).toThrow()
  expect(() => checkDraft({ ...draft(), start: 5, end: 2 })).toThrow()
  expect(() => checkDraft({ ...draft(), kind: 'reply', threadId: '../../x' })).toThrow()
  expect(checkDraft({ ...draft(), state: 'sending', sent: { body: 'x' } })).not.toHaveProperty('sent')
  // Without the base, a comment could go to other lines after another target branch.
  expect(checkDraft(draft(at('head')))).toMatchObject(at('head'))
  expect(() => checkDraft(draft({ base: '../x' }))).toThrow()
  expect(() => checkVersion({ head: sha('head') })).toThrow()
  expect(() => checkVersion({ head: '../x', base: sha('base') })).toThrow()
  expect(() => website('file:///etc/passwd')).toThrow()
  expect(() => website('javascript:alert(1)')).toThrow()
})
test('at most six requests at once', async () => {
  let [now, most] = [0, 0]
  const gitlab = createGitLab(async () => {
    most = Math.max(most, ++now)
    await new Promise((done) => setTimeout(done, 5))
    now--
    return { status: 200, headers: new Map(), body: Buffer.from('text') }
  })
  await Promise.all(Array.from({ length: 20 }, (_, i) => gitlab.text(ref, `${i}.md`, sha('head'))))
  expect([now, most]).toEqual([0, 6])
})

const change = 'openspec/changes/limit'
const delta = '## MODIFIED Requirements\n\n### Requirement: Limit\nAt most 8.\n\n## REMOVED Requirements\n\n### Requirement: Old\n'
const currentSpec = '## Requirements\n\n### Requirement: Limit\nAt most 1.\n\n### Requirement: Old\nGone soon.\n'
const repository = { 'openspec/specs/parcels/spec.md': currentSpec, 'docs/RULES.md': '# Rules\n', 'src/deep/down/b.ts': 'b\n', 'film.mp4': 'a\0b', Makefile: 'all:\n' }
const changed: Files = {
  [`${change}/specs/parcels/spec.md`]: { new: delta },
  [`${change}/specs/labels/spec.md`]: { new: '## ADDED Requirements\n\n### Requirement: Label\nPrint it.\n' },
  [`${change}/specs/plain/spec.md`]: { new: '# Not a delta\n' },
  'docs/plan.md': { old: 'a\n', new: 'b\n' },
}

describe('Compare an OpenSpec change', () => {
  const specs = () => setup(createFake(changed, '', repository))
  test('What it is compared with: the target branch as it is now, not as it was when the branch was made', async () => {
    const { reviews, fake } = specs()
    fake.change((s) => (s.texts[sha('target')]['openspec/specs/parcels/spec.md'] = currentSpec.replace('most 1', 'most 2')))
    expect((await openNow(reviews, link)).snapshot.target).toBe(sha('target'))
    const file = await reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)
    expect(file.current).toEqual({ path: 'openspec/specs/parcels/spec.md', text: currentSpec.replace('most 1', 'most 2') })
    expect((await reviews.file(ref, at('head'), `${change}/specs/plain/spec.md`)).current).toBeUndefined()
    expect((await reviews.file(ref, at('head'), 'docs/plan.md')).current).toBeUndefined()
  })
  test('No current spec: the file is not there, which is not the same as no answer', async () => {
    const { reviews, fake } = specs()
    await openNow(reviews, link)
    expect((await reviews.file(ref, at('head'), `${change}/specs/labels/spec.md`)).current).toEqual({ path: 'openspec/specs/labels/spec.md' })
    fake.change((s) => (s.faults = [{ match: encodeURIComponent('openspec/specs/parcels'), times: 1, act: 'drop' }]))
    expect((await reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ problem: { kind: 'offline' } })
    expect((await reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
  })
  test('the current spec stays readable without a connection, and a merged request uses the version of then', async () => {
    const { reviews, fake, folder } = specs()
    await openNow(reviews, link)
    await reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const again = setup(fake, folder)
    // Twice: first from the disk, then from memory.
    for (let i = 0; i < 2; i++) {
      await again.reviews.begin(link)
      expect(await kind(again.reviews.confirm(ref))).toBe('offline')
    }
    expect((await again.reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
    const merged = specs()
    merged.fake.change((s) => (s.mr.state = 'merged'))
    expect((await openNow(merged.reviews, link)).snapshot.target).toBeUndefined()
    expect((await merged.reviews.file(ref, at('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
  })
})

describe('Follow paths', () => {
  const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/tree')).map((l) => new URL(l.path, 'https://x').searchParams.get('path'))
  test('finds files and folders with one listing for each folder that exists', async () => {
    const { reviews, fake, folder } = setup(createFake(changed, '', repository))
    fake.change((s) => (s.pageSize = 2))
    await openNow(reviews, link)
    const paths = ['docs/RULES.md', 'docs/nothing.md', 'docs/plan.md', 'Makefile', 'src/deep', 'src/deep/down/b.ts', 'src/a/b/c.ts', 'and/or', '../x', 'a//b', '']
    const found = { 'docs/RULES.md': 'file', 'docs/plan.md': 'file', Makefile: 'file', 'src/deep': 'folder', 'src/deep/down/b.ts': 'file' }
    expect(await reviews.find(ref, at('head'), paths)).toEqual(found)
    expect([...new Set(asked(fake))].sort()).toEqual(['', 'docs', 'src', 'src/deep', 'src/deep/down'])
    const before = asked(fake).length
    fake.change((s) => (s.faults = [{ match: 'tree', times: 99, act: 'drop' }]))
    expect(await reviews.find(ref, at('head'), paths)).toEqual(found)
    const again = setup(fake, folder)
    await openNow(again.reviews, link)
    expect(await again.reviews.find(ref, at('head'), paths)).toEqual(found)
    expect(asked(fake)).toHaveLength(before)
  })
  test('no answer is a problem, not an empty folder', async () => {
    const { reviews, fake } = setup(createFake(changed, '', repository))
    await openNow(reviews, link)
    fake.change((s) => (s.faults = [{ match: 'tree', times: 1, act: 'drop' }]))
    expect(await kind(reviews.find(ref, at('head'), ['Makefile']))).toBe('offline')
    expect(await reviews.find(ref, at('head'), ['Makefile'])).toEqual({ Makefile: 'file' })
  })
  test('File that is not changed: only its text, and no comment can be on it', async () => {
    const { reviews } = setup(createFake(changed, '', repository))
    await openNow(reviews, link)
    expect(await reviews.file(ref, at('head'), 'docs/RULES.md')).toEqual({ new: '# Rules\n', since: {} })
    expect(await reviews.file(ref, at('head'), 'film.mp4')).toEqual({ since: {} })
    expect(await kind(reviews.file(ref, at('head'), 'docs/nothing.md'))).toBe('no-access')
    expect(await kind(reviews.file(ref, at('head'), '../secret'))).toBe('other')
    expect(await kind(reviews.saveDraft(ref, draft({ path: 'docs/RULES.md', start: 1, end: 1 })))).toBe('other')
  })
})

test('a viewed file that gets another mode is changed, and other files keep the fingerprint they had', async () => {
  const run = { old: 'go\n', new: 'go\nstop\n' }
  const { reviews, fake } = setup(createFake({ 'run.sh': run, 'a.sh': run }))
  const prints = async () => Object.fromEntries((await openNow(reviews, link)).snapshot.files.map((f) => [f.newPath, f.print]))
  const before = await prints()
  fake.push('second', { 'run.sh': { ...run, modes: ['100644', '100755'] }, 'a.sh': run })
  const after = await prints()
  expect(after['a.sh']).toBe(before['a.sh'])
  expect(after['run.sh']).not.toBe(before['run.sh'])
})

describe('Viewed files of an older cairn', () => {
  type Row = { mr: string; name?: string; path?: string; value: string; opened?: number }
  const normal = ['0', '100644'] as [string, string]
  const was: Files = {
    'a.ts': { old: 'a\n', new: 'b\n' }, 'new.txt': { new: 'go\n' }, link: { new: '../secret', modes: ['0', '120000'] }, 'new.sh': { new: 'go\n', modes: ['0', '100755'] },
    'run.sh': { old: 'go\n', new: 'stop\n', modes: ['100644', '100755'] }, 'mode.sh': { old: 'go\n', new: 'go\n', modes: ['100644', '100755'] },
    'moved.ts': { old: 'a\n', new: 'a\n', from: 'was.ts' }, 'new.bin': { new: 'base64:AAAA' }, 'large.txt': { new: Array.from({ length: 9000 }, (_, i) => `row ${i} of a very large table`).join('\n') + '\n' },
  }
  // What the real code of 0.3.2, and the code right before the modes, stored of these files. The user viewed all of them.
  test.each(Object.entries(viewedBefore))('%s: the labels are there, and no file comes back, also after a push', async (_, rows) => {
    const folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
    openStore(folder).close()
    const db = new DatabaseSync(join(folder, 'cairn.db'))
    for (const r of rows.content as Row[]) db.prepare('INSERT INTO content VALUES (?, ?, ?)').run(r.mr, r.name!, r.value)
    for (const r of rows.viewed as Row[]) db.prepare('INSERT INTO viewed VALUES (?, ?, ?)').run(r.mr, r.path!, r.value)
    for (const r of rows.recent as Row[]) db.prepare('INSERT INTO recent VALUES (?, ?, ?)').run(r.mr, r.value, r.opened!)
    db.close()
    const fake = createFake(was)
    const { reviews, store } = setup(fake, folder)
    const all = Object.keys(was)
    const viewedIn = (s: Snapshot) => s.files.filter((f) => viewState(store.marks(keyOf(ref))[pathOf(f)], f, s.refs) === 'viewed').map(pathOf)
    const { snapshot: stored } = await reviews.begin(link)
    expect(viewedIn(stored)).toEqual(all)
    const { snapshot } = await reviews.confirm(ref)
    expect(Object.fromEntries(snapshot.files.map((f) => [pathOf(f), modeWords(f)]))).toMatchObject({ link: 'A link to another place', 'new.sh': 'A program', 'run.sh': 'Now a program, mode 100644 to 100755', 'new.txt': undefined })
    expect(viewedIn(snapshot)).toEqual(all)
    // The list of files is read once more, and not again at the next look.
    const asked = () => fake.log().filter((l) => l.path.includes('/diffs')).length
    expect(asked()).toBe(1)
    await reviews.begin(link)
    await reviews.confirm(ref)
    expect(asked()).toBe(1)
    fake.push('second', was)
    const { snapshot: next } = await reviews.refresh(ref)
    expect(viewedIn(next)).toEqual(all)
    expect(reviews.recent()).toMatchObject([{ viewed: all.length, files: all.length }])
  })
  test('a new file that was viewed and becomes a program is changed, here and in the list', async () => {
    const { reviews, fake, store } = setup(createFake({ 'new.sh': { new: 'go\n', modes: normal } }))
    await openNow(reviews, link)
    await reviews.mark(ref, at('head'), ['new.sh'], true)
    fake.push('second', { 'new.sh': { new: 'go\n', modes: ['0', '100755'] } })
    const { snapshot } = await reviews.refresh(ref)
    expect(viewState(store.marks(keyOf(ref))['new.sh'], snapshot.files[0], snapshot.refs)).toBe('changed')
    expect(reviews.recent()).toMatchObject([{ viewed: 0 }])
  })
})

test('the target branch, the commits and the fingerprints survive a comment, a refresh and a restart', async () => {
  const all: Files = { ...changed, 'docs/moved.md': { old: 'Same.\n', new: 'Same.\n', from: 'docs/was.md' } }
  const { reviews, fake, folder } = setup(createFake(all, `<!-- cairn:v1 head=${sha('head')} -->\n1. **high** \`docs/plan.md\`: Look.\n<!-- /cairn -->`, repository))
  await openNow(reviews, link)
  await reviews.mark(ref, at('head'), ['docs/moved.md'], true)
  fake.push('second', all)
  const { snapshot, marks } = await openNow(reviews, link)
  const { target, commits, files: list } = snapshot
  expect({ target, commits }).toEqual({ target: sha('target'), commits: [sha('second'), sha('head')] })
  expect(list.find((f) => f.newPath === 'docs/moved.md')!.print).toBe(marks['docs/moved.md'].print)
  expect(list.filter((f) => f.print)).toHaveLength(5)
  const same = { target, commits, files: list }
  await reviews.saveDraft(ref, draft({ start: 1, end: 1, head: sha('second'), quote: 'b' }))
  expect((await reviews.send(ref, 'd1', false)).snapshot).toMatchObject({ ...same, threads: { length: 1 } })
  expect((await reviews.refresh(ref)).snapshot).toMatchObject(same)
  fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
  const again = setup(fake, folder).reviews
  expect(await again.begin(link)).toMatchObject({ unsure: 'stored', snapshot: same, marks })
  expect(await kind(again.confirm(ref))).toBe('offline')
})

describe('a review', () => {
  const general = (id: string, text: string): Draft => ({ id, kind: 'general', text, state: 'draft' })
  const seen = (drafts: Draft[]) => drafts.filter((d) => d.pending).map(({ id, text }) => ({ id, text }))
  /** What people wrote, without the news of GitLab. */
  const bodies = (fake: Fake) => fake.state.discussions.flatMap((d) => d.notes.filter((n: any) => !n.system).map((n: any) => n.body))
  const offline = (times = 99) => [{ match: '', times, act: 'drop' as const }, ...['POST', 'PUT', 'DELETE'].map((method) => ({ method, match: '', times, act: 'drop' as const }))]
  /** Faults leave a mark in the folder, so a second one needs another number. */
  const faults = (fake: Fake, list: Fake['state']['faults']) => fake.change((s) => (s.faults = [...s.faults.map((f) => ({ ...f, times: 0 })), ...list]))

  async function opened(drafts: Draft[] = [draft(), general('d2', 'All good.')], fake = createFake(files)) {
    const run = setup(fake)
    await openNow(run.reviews, link)
    for (const d of drafts) {
      await run.reviews.saveDraft(ref, d)
      await run.reviews.add(ref, d.id, false)
    }
    return { ...run, now: async () => (await run.reviews.refresh(ref)).drafts }
  }

  test('Only reading: opening and refreshing writes nothing, also with pending comments', async () => {
    const { fake, reviews, now } = await opened()
    await reviews.saveDraft(ref, draft({ id: 'd3', text: 'Half a thou' }))
    const before = fake.writes().length
    await now()
    expect(fake.writes()).toHaveLength(before)
    expect(fake.state.drafts).toHaveLength(2)
  })
  test('Add to review: a private draft in GitLab, and no comment', async () => {
    const { fake, now } = await opened()
    expect(fake.state.drafts.map((d) => [d.note, d.position.new_line ?? null])).toEqual([['> Parcel 10\n\nWhy?', 19], ['All good.', null]])
    expect(fake.state.discussions).toEqual([])
    expect(await now()).toMatchObject([{ id: 'd1', pending: true }, { id: 'd2', pending: true }])
    expect((await now())[0]).not.toHaveProperty('here')
    expect((await now())[0]).not.toHaveProperty('remote')
  })
  test('Somebody pushes while the user writes: Add to review keeps the place in the version that was read', async () => {
    const { fake, reviews } = await opened([])
    const read = draft({ base: sha('base') })
    // One text is stored before cairn knows of the push, the other one after it.
    await reviews.saveDraft(ref, read)
    const top = 'First.\n\n'
    fake.push('second', { ...files, 'docs/plan.md': { old: top + before.join(''), new: top + after.join('') } }, { rebase: 'newbase' })
    await reviews.refresh(ref)
    await reviews.saveDraft(ref, { ...read, id: 'd2' })
    for (const id of ['d1', 'd2']) await reviews.add(ref, id, false)
    const place = { position_type: 'text', base_sha: sha('base'), start_sha: sha('base'), head_sha: sha('head'), old_path: 'docs/plan.md', new_path: 'docs/plan.md', old_line: null, new_line: 19 }
    expect(fake.state.drafts.map((d) => d.position)).toEqual([place, place])
  })
  test('Send now sends only that one comment', async () => {
    const { fake, reviews } = await opened()
    await reviews.saveDraft(ref, general('d3', 'Now.'))
    const { drafts } = await reviews.send(ref, 'd3', false)
    expect(bodies(fake)).toEqual(['Now.'])
    expect(drafts.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(fake.state.drafts).toHaveLength(2)
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('other')
  })
  test('change and delete a pending comment: no comment is made', async () => {
    const { fake, reviews, now } = await opened()
    await reviews.saveDraft(ref, draft({ text: 'Why now?' }))
    // Typing stays here until the user saves it.
    expect(fake.state.drafts[0].note).toContain('Why?')
    expect(await reviews.add(ref, 'd1', false)).toMatchObject({ drafts: [{ text: 'Why now?', pending: true }, {}] })
    reviews.deleteDraft(ref, 'd2')
    expect(await now()).toHaveLength(1)
    expect(fake.state.drafts.map((d) => d.note)).toEqual(['> Parcel 10\n\nWhy now?'])
    expect(fake.state.discussions).toEqual([])
  })
  test('a file without lines: the pending comment goes on the whole file', async () => {
    const { fake, reviews } = await opened([])
    await reviews.saveDraft(ref, draft({ path: 'docs/large.md', quote: 'Parcel 10' }))
    expect(await kind(reviews.add(ref, 'd1', false))).toBe('refused-line')
    expect((await reviews.add(ref, 'd1', true)).problem).toBeUndefined()
    expect(fake.state.drafts).toMatchObject([{ position: { position_type: 'file' }, note: expect.stringContaining('docs/large.md:19') }])
  })
  test('a place that GitLab refuses: pending, with the reason, and it can go on the whole file', async () => {
    const { fake, reviews } = await opened([])
    await reviews.saveDraft(ref, draft())
    // Another version of the diff than cairn knows.
    fake.change((s) => (s.diffs[0].diff = '@@ -1 +1 @@\n-a\n+b\n'))
    expect((await reviews.add(ref, 'd1', false)).drafts).toMatchObject([{ pending: true, refused: expect.stringContaining('these lines') }])
    expect((await reviews.add(ref, 'd1', true)).drafts).toEqual([expect.not.objectContaining({ refused: expect.anything() })])
    expect(fake.state.drafts).toMatchObject([{ position: { position_type: 'file' } }])
  })

  test('Offline: pending here, and in GitLab when the connection is back', async () => {
    const { fake, reviews, now } = await opened([draft()])
    faults(fake, offline())
    await reviews.saveDraft(ref, general('d2', 'Offline.'))
    expect(await reviews.add(ref, 'd2', false)).toMatchObject({ problem: { kind: 'offline' }, drafts: [{ id: 'd1' }, { id: 'd2', pending: true, here: true }] })
    await reviews.saveDraft(ref, draft({ text: 'Changed offline' }))
    expect((await reviews.add(ref, 'd1', false)).drafts[0]).toMatchObject({ here: true })
    faults(fake, [])
    expect((await now()).map((d) => d.here)).toEqual([undefined, undefined])
    expect(fake.state.drafts.map((d) => d.note)).toEqual(['> Parcel 10\n\nChanged offline', 'Offline.'])
  })
  test('deleted offline: it does not come back', async () => {
    const { fake, reviews, now } = await opened([draft()])
    faults(fake, offline())
    reviews.deleteDraft(ref, 'd1')
    await reviews.refresh(ref).catch(() => {})
    faults(fake, [])
    expect(await now()).toEqual([])
    expect(fake.state.drafts).toEqual([])
  })
  test('the answer on a new draft got lost: there is still one', async () => {
    const { fake, reviews, now } = await opened([])
    await reviews.saveDraft(ref, draft())
    faults(fake, [{ method: 'POST', match: 'draft_notes', times: 1, act: 'lose' }])
    expect(await reviews.add(ref, 'd1', false)).toMatchObject({ problem: { kind: 'offline' }, drafts: [{ here: true }] })
    expect(await now()).toEqual([expect.not.objectContaining({ here: true })])
    expect(fake.state.drafts).toHaveLength(1)
  })
  test('changed, deleted and made in GitLab itself', async () => {
    const { fake, now } = await opened()
    fake.change((s) => {
      s.drafts[0].note = '> Parcel 10\n\nChanged in GitLab'
      s.drafts[1] = { ...s.drafts[1], id: 77, note: 'Made in GitLab' }
    })
    expect(await now()).toMatchObject([{ id: 'd1', text: 'Changed in GitLab', quote: 'Parcel 10' }, { id: 'gitlab-77', kind: 'general', text: 'Made in GitLab', pending: true }])
  })
  test('pending comments come back on another computer, at their place', async () => {
    const { fake } = await opened([draft()])
    const { drafts } = await openNow(setup(fake).reviews, link)
    expect(drafts).toMatchObject([{ kind: 'thread', path: 'docs/plan.md', start: 19, end: 19, side: 'new', pending: true, text: '> Parcel 10\n\nWhy?' }])
    expect(fake.writes()).toHaveLength(1)
  })
  test('text from before there were pending comments stays here, and is not added by itself', async () => {
    const { fake, store, now } = await opened([])
    store.putDraft(keyOf(ref), draft())
    expect(await now()).toEqual([draft()])
    expect(fake.state.drafts).toEqual([])
  })

  test('Everything is sent', async () => {
    const { fake, reviews } = await opened()
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.\n/merge', state: 'draft' })
    const before = await reviews.refresh(ref)
    const done = await reviews.finish(ref, at('head'), 'approve', seen(before.drafts), false)
    expect(done).toMatchObject({ decided: true, refused: [], drafts: [], snapshot: { standing: { approved: true } } })
    expect(bodies(fake)).toEqual(['> Parcel 10\n\nWhy?', 'All good.', 'Fine.\n\\/merge'])
    expect(fake.writes().find((w) => w.path.endsWith('/approve'))?.body).toEqual({ sha: sha('head') })
  })
  test('Request changes and Comment', async () => {
    const { fake, reviews } = await opened()
    expect(await reviews.finish(ref, at('head'), 'request', seen((await reviews.refresh(ref)).drafts), false)).toMatchObject({ decided: true, snapshot: { standing: { requested: true } } })
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'One more thing.', state: 'draft' })
    expect(await reviews.finish(ref, at('head'), 'comment', [], false)).toMatchObject({ decided: true })
    // A comment must not take back that the user asked for changes.
    expect(fake.state.reviewers).toMatchObject([{ state: 'requested_changes' }])
  })
  test('only what the user sees in the list is sent', async () => {
    const { fake, reviews } = await opened()
    const list = seen((await reviews.refresh(ref)).drafts)
    fake.change((s) => s.drafts.push({ ...s.drafts[1], id: 78, note: 'Not seen' }))
    expect(await reviews.finish(ref, at('head'), 'comment', list, false)).toMatchObject({ problem: { kind: 'other-list' }, drafts: [{}, {}, { text: 'Not seen' }] })
    expect(bodies(fake)).toEqual([])
    fake.change((s) => (s.version = '19.6.2'))
    const old = setup(fake).reviews
    const all = seen((await openNow(old, link)).drafts)
    expect(await old.finish(ref, at('head'), 'comment', all, false)).toMatchObject({ problem: { kind: 'not-allowed', message: expect.stringContaining('19.7') }, drafts: { length: 3 } })
    expect(bodies(fake)).toEqual([])
  })
  test('New commit just before approving, and Comments with an old version', async () => {
    const { fake, reviews } = await opened()
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.', state: 'draft' })
    const list = seen((await reviews.refresh(ref)).drafts)
    fake.push('second', { ...files, 'src/a.ts': { old: 'a\n', new: 'c\n' } })
    const done = await reviews.finish(ref, at('head'), 'approve', list, false)
    expect(done).toMatchObject({ decided: false, problem: { kind: 'newer' }, snapshot: { refs: { head: sha('second') } } })
    expect(done.drafts.map((d) => d.id)).toEqual(['d1', 'd2', 'summary'])
    expect(bodies(fake)).toEqual([])
    expect(fake.state.approvals.by).toEqual([])
  })
  test('a commit that comes in between the comments and the approval: GitLab refuses the old commit', async () => {
    const { fake, reviews, during } = await opened()
    const list = seen((await reviews.refresh(ref)).drafts)
    during.request = async (method, path) => void (method === 'POST' && path.endsWith('/approve') && fake.push('second', files))
    expect(await reviews.finish(ref, at('head'), 'approve', list, false)).toMatchObject({ decided: false, drafts: [], problem: { kind: 'newer', message: expect.stringContaining('but your comments are') }, snapshot: { refs: at('second') } })
    expect(fake.state.approvals.by).toEqual([])
  })
  test('Approval that GitLab refuses until the next push: the user did read the newest version, and hears what to do', async () => {
    for (const list of [[], undefined]) {
      const { fake, reviews } = await opened(list)
      await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.', state: 'draft' })
      const other: Files = { 'docs/plan.md': files['docs/plan.md'], 'src/a.ts': { old: 'other\n', new: files['src/a.ts'].new } }
      fake.retarget('release', other)
      const { drafts } = await reviews.refresh(ref)
      const done = await reviews.finish(ref, at('head', 'release'), 'approve', seen(drafts), false)
      expect(done).toMatchObject({ decided: false, drafts: [{ id: 'summary', text: 'Fine.' }], problem: { kind: 'only-in-gitlab', message: expect.stringContaining('on the website of GitLab') } })
      expect(done.problem!.message.includes('but your comments are')).toBe(!list)
      expect(done.problem!.message).not.toContain('newer version')
      expect(fake.state.approvals.by).toEqual([])
      // A push ends it.
      fake.push('second', other)
      await reviews.refresh(ref)
      expect(await reviews.finish(ref, at('second', 'release'), 'approve', [], false)).toMatchObject({ decided: true, drafts: [] })
    }
  })
  test('Another target branch just before approving: the same head commit, and changes that nobody read', async () => {
    for (const version of ['19.6.2', '19.8.0']) {
      for (const list of [[], undefined]) {
        const { fake, reviews } = await opened(list)
        const { drafts } = await reviews.refresh(ref)
        fake.change((s) => (s.version = version))
        fake.retarget('release', { 'src/a.ts': { old: 'other\n', new: files['src/a.ts'].new } })
        // The look in the background already knows it. The user still reads the version before.
        expect((await reviews.look(ref)).snapshot?.refs).toMatchObject(at('head', 'release'))
        const done = await reviews.finish(ref, at('head'), 'approve', seen(drafts), false)
        expect(done).toMatchObject({ decided: false, problem: { kind: 'newer', message: expect.stringContaining('Nothing is sent') } })
        expect(done.drafts).toHaveLength(drafts.length)
        expect([fake.state.approvals.by, bodies(fake)]).toEqual([[], []])
      }
    }
  })
  test('One comment is refused, and the decision is Approve', async () => {
    const { fake, reviews } = await opened()
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.', state: 'draft' })
    fake.change((s) => (s.refuse = 'Why'))
    const list = seen((await reviews.refresh(ref)).drafts)
    const first = await reviews.finish(ref, at('head'), 'approve', list, false)
    expect(first).toMatchObject({ total: 2, refused: ['d1'], decided: false, drafts: [{ id: 'd1', pending: true, refused: expect.stringContaining('no reason') }, { id: 'summary' }] })
    expect(fake.state.approvals.by).toEqual([])
    expect(bodies(fake)).toEqual(['All good.'])
    const anyway = await reviews.finish(ref, at('head'), 'approve', seen(first.drafts), true)
    expect(anyway).toMatchObject({ decided: true, drafts: [{ id: 'd1', pending: true }], snapshot: { standing: { approved: true } } })
    expect(bodies(fake)).toEqual(['All good.', 'Fine.'])
    // Try again, when GitLab takes it.
    fake.change((s) => (s.refuse = undefined))
    expect(await reviews.finish(ref, at('head'), 'comment', seen(anyway.drafts), false)).toMatchObject({ decided: true, drafts: [] })
  })
  test('Answer from GitLab is missing: cairn looks first, and nothing is sent twice', async () => {
    for (const match of ['bulk_publish', '/approve', '/notes']) {
      const { fake, reviews } = await opened()
      await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.', state: 'draft' })
      const list = seen((await reviews.refresh(ref)).drafts)
      faults(fake, [{ method: 'POST', match, times: 1, act: 'lose' }])
      expect(await reviews.finish(ref, at('head'), 'approve', list, false), match).toMatchObject({ decided: true, drafts: [] })
      expect(bodies(fake), match).toEqual(['> Parcel 10\n\nWhy?', 'All good.', 'Fine.'])
      expect(fake.state.approvals.by).toHaveLength(1)
    }
  })
  test('the connection stops while sending, and cairn closes: nothing is lost or sent twice', async () => {
    const { fake, folder, reviews } = await opened()
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine.', state: 'draft' })
    const list = seen((await reviews.refresh(ref)).drafts)
    faults(fake, [{ method: 'POST', match: 'bulk_publish', times: 1, act: 'cut' }])
    expect(await reviews.finish(ref, at('head'), 'approve', list, false)).toMatchObject({ decided: false, problem: { kind: 'unknown-result' }, drafts: [{ id: 'd1' }, { id: 'd2' }, { id: 'summary' }] })
    const again = setup(fake, folder).reviews
    expect((await again.begin(link)).drafts).toHaveLength(3)
    expect(await kind(again.confirm(ref))).toBe('offline')
    fake.change((s) => (s.cut = false))
    expect((await again.refresh(ref)).drafts.map((d) => d.id)).toEqual(['summary'])
    expect(await again.finish(ref, at('head'), 'approve', [], false)).toMatchObject({ decided: true, drafts: [] })
    expect(bodies(fake)).toEqual(['> Parcel 10\n\nWhy?', 'All good.', 'Fine.'])
  })
  test('nothing arrived: everything is still pending', async () => {
    const { fake, reviews } = await opened()
    const list = seen((await reviews.refresh(ref)).drafts)
    faults(fake, [{ method: 'POST', match: 'bulk_publish', times: 1, act: 'drop' }])
    expect(await reviews.finish(ref, at('head'), 'approve', list, false)).toMatchObject({ decided: false, problem: { kind: 'unknown-result' }, drafts: [{ pending: true }, { pending: true }] })
    expect(fake.state.approvals.by).toEqual([])
  })
  test('Pending answer: it waits, and does not open a resolved thread again', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Hello', fake.position('docs/plan.md', { new_line: 19 }))))
    const id = fake.state.discussions[0].id
    const { reviews } = await opened([{ id: 'r1', kind: 'reply', threadId: id, text: 'Yes.', state: 'draft' }], fake)
    expect(bodies(fake)).toEqual(['Hello'])
    await reviews.resolve(ref, id, true)
    const { drafts } = await reviews.refresh(ref)
    expect(fake.state.drafts).toMatchObject([{ resolve_discussion: true }])
    const { snapshot } = await reviews.finish(ref, at('head'), 'comment', seen(drafts), false)
    expect(snapshot.threads).toMatchObject([{ resolved: true, notes: [{}, { body: 'Yes.' }] }])
  })
  test('Take back an approval', async () => {
    const { fake, reviews } = await opened([])
    await reviews.finish(ref, at('head'), 'approve', [], false)
    expect((await reviews.takeBack(ref)).snapshot.standing).toMatchObject({ approved: false })
    expect(fake.state.approvals.by).toEqual([])
    expect((await reviews.takeBack(ref)).snapshot.standing).toMatchObject({ approved: false })
  })
  test('GitLab does not let the user approve: that is not an expired login', async () => {
    const { fake, reviews } = await opened([])
    faults(fake, [{ method: 'POST', match: '/approve', times: 1, act: 401 }])
    expect(await reviews.finish(ref, at('head'), 'approve', [], false)).toMatchObject({ problem: { kind: 'not-allowed', message: 'GitLab does not let you approve this merge request.' } })
  })
  test('on GitLab Free the author can approve, and Request changes does not block', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      s.approvals = { rules: false, can: false, by: [] }
      s.mr.author = s.me
      s.mr.head_pipeline = { status: 'failed' }
    })
    expect((await openNow(setup(fake).reviews, link)).snapshot).toMatchObject({ pipeline: 'failed', standing: { mayApprove: true, blocks: false } })
  })
  test('a login that can only read: the comment stays here, with what is needed', async () => {
    const { fake, reviews } = await opened([])
    faults(fake, [{ method: 'POST', match: 'draft_notes', times: 9, act: 403 }])
    await reviews.saveDraft(ref, draft())
    expect(await reviews.add(ref, 'd1', false)).toMatchObject({ problem: { kind: 'not-allowed' }, drafts: [{ pending: true, here: true }] })
  })
})

describe('Another target branch without a push: the same head commit, and other changes', () => {
  const ten = (word: string) => Array.from({ length: 10 }, (_, i) => `${word}(${i + 1})\n`).join('')
  const two: Files = { 'src/a.ts': { old: ten('a'), new: ten('a').replace('a(5)', 'b(5)') }, 'src/b.ts': { old: ten('b'), new: ten('b').replace('b(5)', 'c(5)') } }
  /** `b.ts` is not in the changes anymore, and the old `a.ts` has two more lines. */
  const retarget = (fake: Fake) => fake.retarget('release', { 'src/a.ts': { old: `extra\nextra\n${ten('a')}`, new: two['src/a.ts'].new } })
  const old = (more: Partial<Draft> = {}) => draft({ path: 'src/a.ts', side: 'old', start: 5, end: 5, base: sha('base'), quote: 'a(5)', ...more })

  test('Comment on the version before: it stands at the lines that the user read', async () => {
    const { reviews, fake } = setup(createFake(two))
    await openNow(reviews, link)
    retarget(fake)
    // In the background, without a click of the user.
    expect((await reviews.look(ref)).snapshot?.refs).toMatchObject(at('head', 'release'))
    await reviews.saveDraft(ref, old())
    await reviews.add(ref, 'd1', false)
    const p = fake.state.drafts[0].position
    expect(p).toMatchObject({ base_sha: sha('base'), head_sha: sha('head'), old_line: 5 })
    expect(p.new_line ?? null).toBeNull()
    // The screens hear which version it belongs to.
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ id: 'd1', ...at('head') }])
  })
  test.each([[false, 5, 'a(5)', 5], [false, 4, 'a(4)', 4], [true, 5, 'a(5)', undefined]])('Send now on the version before: it goes to that version. On the whole file: %s, old line: %s', async (asFile, line, quote, old_line) => {
    const { reviews, fake } = setup(createFake(two))
    await openNow(reviews, link)
    retarget(fake)
    await reviews.refresh(ref)
    await reviews.saveDraft(ref, old({ start: line, end: line, quote }))
    expect(await kind(reviews.send(ref, 'd1', asFile))).toBe('fine')
    expect((await reviews.refresh(ref)).drafts).toEqual([])
    expect(fake.state.discussions).toHaveLength(1)
    const { position } = fake.state.discussions[0].notes[0]
    expect(position).toMatchObject({ position_type: asFile ? 'file' : 'text', base_sha: sha('base'), head_sha: sha('head'), ...(old_line && { old_line }) })
  })
  test('Comment on a file that left the merge request: the words are stored', async () => {
    const { reviews, fake, folder } = setup(createFake(two))
    await openNow(reviews, link)
    retarget(fake)
    await reviews.refresh(ref)
    await reviews.saveDraft(ref, old({ path: 'src/b.ts', quote: 'b(5)', text: 'A long thought' }))
    const again = setup(fake, folder).reviews
    expect((await openNow(again, link)).drafts).toMatchObject([{ text: 'A long thought', path: 'src/b.ts', ...at('head') }])
    await again.saveDraft(ref, old({ path: 'src/b.ts', quote: 'b(5)', text: 'A longer thought' }))
    expect((await again.refresh(ref)).drafts).toMatchObject([{ text: 'A longer thought' }])
  })
  test('Words on a version that cairn does not have are stored, also when it cannot find the place', async () => {
    const { reviews, store } = setup(createFake(two))
    await openNow(reviews, link)
    expect(await kind(reviews.saveDraft(ref, old({ base: sha('gone') })))).toBe('other')
    expect(store.drafts(keyOf(ref)).map((d) => d.text)).toEqual(['Why?'])
  })
  test('Viewed on the version before: the new changes still have to be read', async () => {
    const { reviews, fake } = setup(createFake(two))
    const { snapshot: before } = await openNow(reviews, link)
    retarget(fake)
    const { snapshot: now } = await reviews.refresh(ref)
    const mark = (await reviews.mark(ref, at('head'), ['src/a.ts'], true))['src/a.ts']
    const state = (s: typeof now) => viewState(mark, s.files[0], s.refs)
    expect([state(before), state(now)]).toEqual(['viewed', 'changed'])
  })
  test('Each version has its own old text and its own files', async () => {
    const { reviews, fake } = setup(createFake(two))
    await openNow(reviews, link)
    retarget(fake)
    await reviews.refresh(ref)
    expect((await reviews.file(ref, at('head'), 'src/a.ts')).old).toBe(ten('a'))
    expect((await reviews.file(ref, at('head', 'release'), 'src/a.ts')).old).toBe(`extra\nextra\n${ten('a')}`)
    expect((await reviews.file(ref, at('head'), 'src/b.ts')).old).toBe(ten('b'))
    expect((await reviews.file(ref, at('head', 'release'), 'src/b.ts')).old).toBeUndefined()
  })
  /** Somebody commented on the removed line `a(5)`, and then the merge request went to another target branch. */
  async function onRemoved(next: (fake: Fake) => void, position: object = { old_line: 5 }, body = 'Why?') {
    const run = setup(createFake(two))
    run.fake.change((s) => s.discussions.push(discussion(people.sam, body, run.fake.position('src/a.ts', position))))
    next(run.fake)
    const { snapshot } = await openNow(run.reviews, link)
    const asked = async <T>(work: () => Promise<T>) => {
      const before = run.fake.log().length
      const answer = await work()
      return { answer, files: run.fake.log().slice(before).filter((l) => l.path.includes('/files/')).map((l) => l.path.split('ref=')[1]) }
    }
    return { ...run, snapshot, asked, happened: () => run.reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false) }
  }
  const without5 = (fake: Fake) => fake.retarget('release', { 'src/a.ts': { old: ten('a').replace('a(5)\n', ''), new: two['src/a.ts'].new } })

  test('Comment on a removed line: cairn finds the line in the new old text, and asks GitLab for one more text', async () => {
    const { asked, reviews, snapshot, happened } = await onRemoved(retarget)
    const first = await asked(() => reviews.file(ref, snapshot.refs, 'src/a.ts'))
    expect(placeOnLines(snapshot.threads, snapshot.refs, first.answer)).toMatchObject([{ start: 7, end: 7, side: 'old' }])
    expect(first.files.sort()).toEqual([sha('base'), sha('head'), sha('release')].sort())
    const again = await asked(happened)
    expect(again).toEqual({ files: [], answer: { kind: 'same', side: 'old', before: { start: 5, end: 5, text: 'a(5)' }, old: { start: 7, end: 7 } } })
  })
  test('The card of the conversation alone asks for the two old texts', async () => {
    const { asked, happened } = await onRemoved(retarget)
    const { answer, files } = await asked(happened)
    expect(answer).toMatchObject({ kind: 'same', old: { start: 7, end: 7 } })
    expect(files.sort()).toEqual([sha('base'), sha('release')].sort())
  })
  test('Removed line that the new target branch does not have: no line, and the words that it was about', async () => {
    const { reviews, snapshot, happened } = await onRemoved(without5)
    expect(placeOnLines(snapshot.threads, snapshot.refs, await reviews.file(ref, snapshot.refs, 'src/a.ts'))).toMatchObject([{ top: 'other-version' }])
    expect(await happened()).toEqual({ kind: 'gone', side: 'old', before: { start: 5, end: 5, text: 'a(5)' } })
  })
  test('Old text that GitLab does not have anymore: cairn does not guess', async () => {
    const { reviews, snapshot, happened } = await onRemoved((fake) => (retarget(fake), fake.change((s) => void delete s.texts[sha('base')])))
    expect(placeOnLines(snapshot.threads, snapshot.refs, await reviews.file(ref, snapshot.refs, 'src/a.ts'))).toMatchObject([{ top: 'other-version' }])
    expect(await happened()).toBeNull()
  })
  test('The same base, a new line, an unchanged line and a whole file: no extra question, and the same line', async () => {
    const other: [(fake: Fake) => void, object, object][] = [
      [() => {}, { old_line: 5 }, { side: 'old', start: 5 }],
      [retarget, { new_line: 5 }, { side: 'new', start: 5 }],
      [retarget, { new_line: 4, old_line: 4 }, { side: 'new', start: 4 }],
      [retarget, { position_type: 'file' }, { top: 'file' }],
    ]
    for (const [next, position, place] of other) {
      const { asked, reviews, snapshot, happened } = await onRemoved(next, position)
      const { answer, files } = await asked(() => reviews.file(ref, snapshot.refs, 'src/a.ts'))
      expect(files).toHaveLength(2)
      expect(placeOnLines(snapshot.threads, snapshot.refs, answer)).toMatchObject([place])
      expect(await asked(happened)).toEqual({ answer: null, files: [] })
    }
  })
  test('Comment that GitLab moved to the new target branch itself: it stays at the line of GitLab', async () => {
    const { asked, reviews, snapshot } = await onRemoved((fake) => (retarget(fake), fake.change((s) => void Object.assign(s.discussions[0].notes[0].position, { base_sha: sha('release'), start_sha: sha('release'), old_line: 7 }))))
    const { answer, files } = await asked(() => reviews.file(ref, snapshot.refs, 'src/a.ts'))
    expect(placeOnLines(snapshot.threads, snapshot.refs, answer)).toMatchObject([{ side: 'old', start: 7 }])
    expect(files).toHaveLength(2)
  })
  test('Comment of cairn on a whole file, about a removed line: it goes along too', async () => {
    const body = '<!-- cairn:lines 5 -->\n`src/a.ts:5`\n\n> a(5)\n\nWhy?'
    const { reviews, snapshot } = await onRemoved(retarget, { position_type: 'file' }, body)
    expect(placeOnLines(snapshot.threads, snapshot.refs, await reviews.file(ref, snapshot.refs, 'src/a.ts'))).toMatchObject([{ side: 'old', start: 7, end: 7 }])
  })
  test('File with another name on each target branch: the old text comes from its own old name', async () => {
    const run = setup(createFake({ 'src/new.ts': { old: ten('a'), new: two['src/a.ts'].new, from: 'src/was.ts' } }))
    await openNow(run.reviews, link)
    await run.reviews.saveDraft(ref, old({ path: 'src/new.ts' }))
    run.fake.retarget('release', { 'src/new.ts': { old: `extra\nextra\n${ten('a')}`, new: two['src/a.ts'].new } })
    const { snapshot, drafts: [d] } = await run.reviews.refresh(ref)
    const source = await run.reviews.file(ref, snapshot.refs, 'src/new.ts')
    expect(linesNow(snapshot.refs, source, { side: d.side!, start: d.start!, end: d.end!, head: d.head!, base: d.base })).toEqual({ start: 7, end: 7 })
  })
  test.each([['send', 'old', 5, 'a(5)'], ['add', 'old', 5, 'a(5)'], ['send', 'new', 5, 'b(5)'], ['add', 'new', 5, 'b(5)']] as const)('%s on the whole file without a quote, %s line: cairn takes the words of the version that the user read', async (how, side, line, words) => {
    const { reviews, fake } = setup(createFake(two))
    await openNow(reviews, link)
    await reviews.saveDraft(ref, old({ side, start: line, end: line, quote: undefined }))
    // Another old text, and after that a push with another new text.
    retarget(fake)
    fake.push('second', { 'src/a.ts': { old: `extra\nextra\n${ten('a')}`, new: `more\n${two['src/a.ts'].new}` } })
    await reviews.refresh(ref)
    await reviews[how](ref, 'd1', true)
    const [note] = how === 'send' ? fake.state.discussions[0].notes.map((n: any) => ({ ...n, note: n.body })) : fake.state.drafts
    expect(note.note).toBe(`<!-- cairn:lines 5 -->\n\`src/a.ts:5\`\n\n> ${words}\n\nWhy?`)
    expect(note.position).toMatchObject({ position_type: 'file', base_sha: sha('base'), head_sha: sha('head') })
  })
  test('Without the text of that version, nothing goes out and the words stay', async () => {
    const { reviews, fake } = setup(createFake(two))
    await openNow(reviews, link)
    await reviews.saveDraft(ref, old({ quote: undefined }))
    fake.change((s) => void delete s.texts[sha('base')])
    for (const how of ['send', 'add'] as const) expect(await kind(reviews[how](ref, 'd1', true))).toBe('no-access')
    expect(fake.writes()).toEqual([])
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ text: 'Why?', state: 'draft' }])
  })
  test.each((['send', 'add'] as const).flatMap((how) => ([['other lines', { start: 6, end: 6 }], ['another side', { side: 'new' }], ['another version', { base: sha('release') }]] as const).map(([what, more]) => [how, what, more] as const)))('%s, and the text gets %s while cairn reads the quote: nothing goes out and the words stay', async (how, _, more) => {
    const { reviews, fake, during } = setup(createFake(two))
    await openNow(reviews, link)
    await reviews.saveDraft(ref, old({ quote: undefined }))
    retarget(fake)
    await reviews.refresh(ref)
    let changed = false
    during.request = async (_, path) => {
      if (changed || !path.includes('/files/')) return
      changed = true
      await reviews.saveDraft(ref, old({ quote: undefined, ...more }))
    }
    expect(await kind(reviews[how](ref, 'd1', true))).toBe('other')
    expect(changed).toBe(true)
    expect(fake.writes()).toEqual([])
    const { drafts } = await reviews.refresh(ref)
    expect(drafts).toMatchObject([{ text: 'Why?', state: 'draft', ...more }])
    expect(drafts[0].pending).toBeUndefined()
  })

  test('While cairn reads the merge request: it never mixes two versions', async () => {
    const { reviews, fake, during } = setup(createFake(two))
    let changed = false
    during.request = async (_, path) => {
      if (changed || !path.includes('/diffs')) return
      changed = true
      // The merge request itself is read by then, with the old base.
      await expect.poll(() => fake.log().some((l) => l.path.endsWith('/merge_requests/12'))).toBe(true)
      retarget(fake)
    }
    const { snapshot } = await openNow(reviews, link)
    expect(changed).toBe(true)
    expect([snapshot.refs, snapshot.files.map((f) => f.newPath)]).toMatchObject([at('head', 'release'), ['src/a.ts']])
  })

  describe('What a cairn from before this stored', () => {
    const own = at('head')
    /** The rows are a copy of what version 0.3.2 wrote for `two`: a version, a text, a pending comment, a summary and a mark. No text has a `base`. */
    function before() {
      const folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
      openStore(folder)
      const db = new DatabaseSync(join(folder, 'cairn.db'))
      const rows: Record<string, Record<string, string | number>[]> = JSON.parse(readFileSync(new URL('rows-of-0.3.2.json', import.meta.url), 'utf8'))
      for (const [table, list] of Object.entries(rows)) for (const row of list) db.prepare(`INSERT INTO ${table} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row))
      db.close()
      const fake = createFake(two)
      const { remote, position } = JSON.parse(String(rows.draft[1].value))
      fake.change((s) => s.drafts.push({ id: remote.id, author_id: s.me.id, note: remote.body, resolve_discussion: false, discussion_id: null, position: { old_line: null, new_line: null, ...position } }))
      return { fake, folder }
    }
    const texts = [{ id: 'd1', text: 'Why?', side: 'old', start: 5, ...own }, { id: 'd2', text: 'Pending', pending: true, ...own }, { id: 'summary', text: 'Nearly done.' }]
    test.each([false, true])('stays readable, without a connection and with one. Another target branch: %s', async (moved) => {
      const { fake, folder } = before()
      fake.change((s) => (s.cut = true))
      const offline = setup(fake, folder).reviews
      const stored = await offline.begin(link)
      expect(await kind(offline.confirm(ref))).toBe('offline')
      expect(stored).toMatchObject({ unsure: 'stored', drafts: texts, marks: { 'src/a.ts': own } })
      expect(viewState(stored.marks['src/a.ts'], stored.snapshot.files[0], stored.snapshot.refs)).toBe('viewed')
      expect(offline.recent()).toMatchObject([{ viewed: 1, files: 2 }])
      fake.change((s) => (s.cut = false))
      if (moved) retarget(fake)
      const { reviews } = setup(fake, folder)
      const now = await openNow(reviews, link)
      expect(now.drafts).toMatchObject(texts)
      expect(now.drafts).toHaveLength(3)
      expect(viewState(now.marks['src/a.ts'], now.snapshot.files[0], now.snapshot.refs)).toBe(moved ? 'changed' : 'viewed')
      expect(reviews.recent()).toMatchObject([moved ? { viewed: 0, files: 1 } : { viewed: 1, files: 2 }])
    })
    test('a text on a removed line goes along with its line: its place in the words of GitLab has the base', async () => {
      const { fake, folder } = before()
      retarget(fake)
      const { reviews } = setup(fake, folder)
      const { snapshot, drafts: [d] } = await openNow(reviews, link)
      expect(linesNow(snapshot.refs, await reviews.file(ref, snapshot.refs, 'src/a.ts'), { side: d.side!, start: d.start!, end: d.end!, head: d.head!, base: d.base })).toEqual({ start: 7, end: 7 })
    })
    test('typing on keeps its place, with and without the base of the new cairn', async () => {
      const { fake, folder } = before()
      retarget(fake)
      const { reviews } = setup(fake, folder)
      const { drafts } = await openNow(reviews, link)
      const { base, ...without } = drafts[0]
      for (const [d, text] of [[drafts[0], 'Why? One'], [without, 'Why? Two']] as const) {
        await reviews.saveDraft(ref, { ...d, text })
        expect((await reviews.refresh(ref)).drafts[0]).toMatchObject({ text, ...own })
      }
      await reviews.add(ref, 'd1', false)
      expect(fake.state.drafts.at(-1).position).toMatchObject({ base_sha: own.base, old_line: 5 })
    })
  })
})
