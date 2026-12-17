import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, test } from 'vitest'
import { createFake, discussion, handle, link, people, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { viewState } from '../shared/viewed'
import type { Draft } from '../shared/types'
import { draft as checkDraft, ref as checkRef, website } from './check'
import { createGitLab, type SendRequest } from './gitlab'
import { readAnswer } from './glab'
import { fail } from './problem'
import { createReviews } from './reviews'
import { openStore } from './store'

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
  const send: SendRequest = async (_, method, path, body) => {
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    const headers = new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    return { status: answer.status, headers, body: Buffer.from(answer.body as string) }
  }
  const store = openStore(folder)
  return { fake, folder, store, reviews: createReviews(createGitLab(send), store) }
}
const ref = { host: 'gitlab.example.com', project: 'parcels/api', iid: 12 }
const draft = (more: Partial<Draft> = {}): Draft => ({ id: 'd1', kind: 'thread', text: 'Why?', path: 'docs/plan.md', side: 'new', start: 19, end: 19, head: sha('head'), quote: 'Parcel 10', state: 'draft', ...more })
const kind = (work: Promise<unknown>) => work.then(() => 'fine', (error) => error.problem?.kind ?? String(error))

describe('open', () => {
  test('gives the files, threads and person, with only GET', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Hello')))
    const { snapshot } = await reviews.open(`${link}#note_1001`)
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
    expect((await reviews.open(link)).snapshot).toMatchObject({ threads: { length: 5 }, files: { length: 4 } })
    fake.change((s) => (s.faults = [{ match: 'discussions?per_page=100&page=2', times: 1, act: 500 }]))
    expect(await kind(reviews.refresh(ref))).toBe('offline')
    expect((await reviews.refresh(ref)).snapshot.threads).toHaveLength(5)
  })
  test('waits when GitLab asks for it', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => (s.faults = [{ match: '/diffs', times: 1, act: 429 }]))
    expect((await reviews.open(link)).snapshot.files).toHaveLength(4)
  })
  test('the reason of a failure', async () => {
    const { reviews, fake } = setup()
    expect(await kind(reviews.open('hello'))).toBe('bad-link')
    expect(await kind(reviews.open(link.replace('12', '13')))).toBe('no-access')
    fake.change((s) => (s.faults = [{ match: 'user', times: 1, act: 401 }, { match: 'merge_requests', times: 9, act: 404 }]))
    expect(await kind(reviews.open(link))).toBe('no-login')
  })
  test('without a connection, the last version stays readable', async () => {
    const { reviews, fake, folder } = setup()
    await reviews.open(link)
    await reviews.file(ref, sha('head'), 'docs/plan.md')
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const again = setup(fake, folder).reviews
    expect(await again.open(link)).toMatchObject({ stale: { kind: 'offline' }, snapshot: { title: 'Send failed parcels again' } })
    expect((await again.file(ref, sha('head'), 'docs/plan.md')).new).toBe(after.join(''))
    expect(await kind(again.file(ref, sha('head'), 'docs/large.md'))).toBe('offline')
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
    const { files } = (await reviews.open(link)).snapshot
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
    await reviews.open(link)
    expect(await reviews.sizes(ref, sha('head'), 'logo.png')).toEqual({ old: 3, new: 6 })
    expect(await reviews.sizes(ref, sha('head'), 'new.bin')).toEqual({ old: undefined, new: 3 })
    expect(await kind(reviews.sizes(ref, sha('head'), 'secret.txt'))).toBe('other')
    expect(fake.log().filter((l) => l.path.includes('/files/')).map((l) => l.method)).toEqual(['HEAD', 'HEAD', 'HEAD'])
  })
  test('a comment on another version comes with the lines it was written on', async () => {
    const fake = createFake(code)
    const { reviews } = setup(fake)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Why?', fake.position('src/a.ts', { new_line: 2 }))))
    fake.push('newer', { ...code, 'src/a.ts': { old: 'a\nb\n', new: 'a\nC\n' } })
    const { snapshot } = await reviews.open(link)
    expect((await reviews.file(ref, sha('newer'), 'src/a.ts')).was).toEqual({ [snapshot.threads[0].id]: 'B' })
  })
  test('lines from a removed to an unchanged line', async () => {
    const { reviews, fake } = setup(createFake({ 'src/a.ts': { old: 'a\nb\nc\n', new: 'a\nc\n' } }))
    await reviews.open(link)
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
    await reviews.open(link)
    await reviews.saveDraft(ref, draft({ side, start, end }))
    const { drafts, snapshot } = await reviews.send(ref, 'd1', false)
    expect(drafts).toEqual([])
    expect(snapshot.threads[0].place).toMatchObject({ side, start, end })
    expect(fake.state.discussions[0].notes[0]).toMatchObject({ body: '> Parcel 10\n\nWhy?', position: numbers })
  })
  test('several lines', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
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
    await reviews.open(link)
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
    await reviews.open(link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.diffs[0].too_large = true))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('refused-line')
    expect(fake.state.discussions).toEqual([])
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ text: 'Why?', state: 'draft' }])
  })
  test('a general comment, an answer, resolve and reopen', async () => {
    const { reviews, fake } = setup()
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Look', fake.position('docs/plan.md', { new_line: 19 }))))
    const { snapshot } = await reviews.open(link)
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

describe('never twice, never lost', () => {
  const posts = (fake: Fake) => fake.writes().length
  test('the answer is lost, but the comment arrived', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }]))
    expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
    expect([posts(fake), fake.state.discussions.length]).toEqual([1, 1])
  })
  test('the comment did not arrive', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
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
      await reviews.open(link)
      await reviews.saveDraft(ref, draft())
      fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: restart ? 1 : 2, act: 'drop' }]))
      expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
      if (restart) {
        const again = setup(fake, folder).reviews
        expect((await again.open(link)).drafts).toEqual([])
      } else {
        expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
        expect((await reviews.send(ref, 'd1', false)).drafts).toEqual([])
      }
      expect([posts(fake), fake.state.discussions.length]).toEqual([1, 1])
    }
  })
  test('text typed after a lost answer is not thrown away', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
    await reviews.saveDraft(ref, draft())
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: 1, act: 'drop' }]))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('unknown-result')
    await reviews.saveDraft(ref, draft({ text: 'Why? And more.' }))
    expect(await kind(reviews.send(ref, 'd1', false))).toBe('other')
    expect((await reviews.refresh(ref)).drafts).toMatchObject([{ text: 'Why? And more.', state: 'draft' }])
    expect(fake.state.discussions).toHaveLength(1)
  })
  test('the same words twice on purpose, and two clicks on one button', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
    await reviews.saveDraft(ref, draft())
    await reviews.send(ref, 'd1', false)
    await reviews.saveDraft(ref, draft({ id: 'd2' }))
    const both = await Promise.all([kind(reviews.send(ref, 'd2', false)), kind(reviews.send(ref, 'd2', false))])
    expect(both.sort()).toEqual(['fine', 'other'])
    expect(fake.state.discussions).toHaveLength(2)
  })
  test('a draft survives a restart, and goes to the version it was written on', async () => {
    const { reviews, fake, folder } = setup()
    await reviews.open(link)
    await reviews.saveDraft(ref, draft())
    fake.push('newer', { ...files, 'docs/plan.md': { old: before.join(''), new: `First.\n\n${after.join('')}` } })
    const again = setup(fake, folder).reviews
    const { drafts, snapshot } = await again.open(link)
    expect(snapshot.refs.head).toBe(sha('newer'))
    expect(drafts).toMatchObject([{ text: 'Why?', head: sha('head') }])
    expect((await again.file(ref, sha('newer'), 'docs/plan.md')).since[sha('head')]).toEqual([{ old: 1, oldCount: 0, new: 1, newCount: 2 }])
    await again.saveDraft(ref, draft({ text: 'Why not?' }))
    await again.send(ref, 'd1', false).catch(() => {})
    expect(fake.writes()[0].body).toMatchObject({ body: '> Parcel 10\n\nWhy not?', position: { head_sha: sha('head'), new_line: 19 } })
  })
})

describe('Viewed files', () => {
  const state = async (reviews: ReturnType<typeof setup>['reviews'], path: string) => {
    const { snapshot, marks } = await reviews.open(link)
    return viewState(marks[path], snapshot.files.find((f) => f.newPath === path)!, snapshot.refs)
  }
  const picture = (letter: string) => `base64:${Buffer.from(`\0${letter}`).toString('base64')}`

  test('Continue later: the marks survive a restart, and can be taken away', async () => {
    const { reviews, fake, folder } = setup()
    await reviews.open(link)
    await reviews.mark(ref, sha('head'), 'docs/plan.md', true)
    const again = setup(fake, folder).reviews
    expect(await state(again, 'docs/plan.md')).toBe('viewed')
    expect(await state(again, 'src/a.ts')).toBeUndefined()
    expect(await again.mark(ref, sha('head'), 'docs/plan.md', false)).toBeNull()
    expect(await state(again, 'docs/plan.md')).toBeUndefined()
    expect(fake.writes()).toEqual([])
  })
  test('File changed after viewing, and Rebase without changes', async () => {
    const more: Files = { ...files, 'a.png': { old: picture('a'), new: picture('b') }, 'b.png': { old: picture('a'), new: picture('b') } }
    const { reviews, fake } = setup(createFake(more))
    await reviews.open(link)
    const all = Object.keys(more)
    for (const path of all) await reviews.mark(ref, sha('head'), path, true)
    // Text above the change moves it. The change itself is the same.
    fake.push('rebased', { ...more, 'docs/plan.md': { old: `First.\n\n${before.join('')}`, new: `First.\n\n${after.join('')}` } })
    for (const path of all) expect([path, await state(reviews, path)]).toEqual([path, 'viewed'])
    fake.push('changed', { ...more, 'docs/large.md': { new: lines(9001).join('') }, 'src/a.ts': { old: 'a\n', new: 'c\n' }, 'a.png': { old: picture('a'), new: picture('c') } })
    for (const path of all) expect([path, await state(reviews, path)]).toEqual([path, ['docs/large.md', 'src/a.ts', 'a.png'].includes(path) ? 'changed' : 'viewed'])
  })
  test('a file that cannot be read counts as changed in the next version', async () => {
    const { reviews, fake } = setup()
    await reviews.open(link)
    fake.change((s) => (s.faults = [{ match: 'repository', times: 2, act: 'drop' }]))
    expect(await reviews.mark(ref, sha('head'), 'docs/large.md', true)).toEqual({ head: sha('head'), base: sha('base') })
    expect(await state(reviews, 'docs/large.md')).toBe('viewed')
    fake.push('newer', files)
    expect(await state(reviews, 'docs/large.md')).toBe('changed')
  })
  test('only files of this merge request, in a version that was opened', async () => {
    const { reviews } = setup()
    await reviews.open(link)
    expect(await kind(reviews.mark(ref, sha('head'), 'other.md', true))).not.toBe('fine')
    expect(await kind(reviews.mark(ref, sha('other'), 'src/a.ts', true))).not.toBe('fine')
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
    expect((await reviews.open(link)).snapshot.commits).toBeUndefined()
    expect(fake.log().some((l) => l.path.includes('/commits'))).toBe(false)
    fake.push('second', files)
    fake.push('third', files)
    expect((await reviews.refresh(ref)).snapshot.commits).toEqual([sha('third'), sha('second'), sha('head')])
  })
  test('without an answer about the commits, the merge request still opens', async () => {
    const { reviews, fake } = setup(createFake(files, order(sha('gone'))))
    fake.change((s) => (s.faults = [{ match: '/commits', times: 9, act: 404 }]))
    expect((await reviews.open(link)).snapshot).toMatchObject({ files: { length: 4 } })
  })
})

test('the files on disk are only for the user', () => {
  const { folder } = setup()
  expect(statSync(folder).mode & 0o777).toBe(0o700)
  expect(statSync(join(folder, 'cairn.db')).mode & 0o777).toBe(0o600)
})
test('only the test project, when the run says so', async () => {
  const { reviews, fake } = setup()
  await reviews.open(link)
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
test('reads what glab prints', () => {
  const answer = readAnswer(Buffer.from('HTTP/2.0 404 Not Found\nX-Next-Page: \nLink: <https://a:b>\n\n{"a":\n\n1}'))!
  expect([answer.status, answer.headers.get('link'), answer.headers.get('x-next-page'), answer.body.toString()]).toEqual([404, '<https://a:b>', '', '{"a":\n\n1}'])
  expect(readAnswer(Buffer.from('HTTP/1.1 200 OK\r\nA: b\r\n\r\nx\n\ny'))!.body.toString()).toBe('x\n\ny')
  expect(readAnswer(Buffer.from('ERROR: no such host'))).toBeUndefined()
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
    expect((await reviews.open(link)).snapshot.target).toBe(sha('target'))
    const file = await reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)
    expect(file.current).toEqual({ path: 'openspec/specs/parcels/spec.md', text: currentSpec.replace('most 1', 'most 2') })
    expect((await reviews.file(ref, sha('head'), `${change}/specs/plain/spec.md`)).current).toBeUndefined()
    expect((await reviews.file(ref, sha('head'), 'docs/plan.md')).current).toBeUndefined()
  })
  test('No current spec: the file is not there, which is not the same as no answer', async () => {
    const { reviews, fake } = specs()
    await reviews.open(link)
    expect((await reviews.file(ref, sha('head'), `${change}/specs/labels/spec.md`)).current).toEqual({ path: 'openspec/specs/labels/spec.md' })
    fake.change((s) => (s.faults = [{ match: encodeURIComponent('openspec/specs/parcels'), times: 1, act: 'drop' }]))
    expect((await reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ problem: { kind: 'offline' } })
    expect((await reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
  })
  test('the current spec stays readable without a connection, and a merged request uses the version of then', async () => {
    const { reviews, fake, folder } = specs()
    await reviews.open(link)
    await reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const again = setup(fake, folder)
    await again.reviews.open(link)
    await again.reviews.open(link)
    expect((await again.reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
    const merged = specs()
    merged.fake.change((s) => (s.mr.state = 'merged'))
    expect((await merged.reviews.open(link)).snapshot.target).toBeUndefined()
    expect((await merged.reviews.file(ref, sha('head'), `${change}/specs/parcels/spec.md`)).current).toMatchObject({ text: currentSpec })
  })
})

describe('Follow paths', () => {
  const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/tree')).map((l) => new URL(l.path, 'https://x').searchParams.get('path'))
  test('finds files and folders with one listing for each folder that exists', async () => {
    const { reviews, fake, folder } = setup(createFake(changed, '', repository))
    fake.change((s) => (s.pageSize = 2))
    await reviews.open(link)
    const paths = ['docs/RULES.md', 'docs/nothing.md', 'docs/plan.md', 'Makefile', 'src/deep', 'src/deep/down/b.ts', 'src/a/b/c.ts', 'and/or', '../x', 'a//b', '']
    const found = { 'docs/RULES.md': 'file', 'docs/plan.md': 'file', Makefile: 'file', 'src/deep': 'folder', 'src/deep/down/b.ts': 'file' }
    expect(await reviews.find(ref, sha('head'), paths)).toEqual(found)
    expect([...new Set(asked(fake))].sort()).toEqual(['', 'docs', 'src', 'src/deep', 'src/deep/down'])
    const before = asked(fake).length
    fake.change((s) => (s.faults = [{ match: 'tree', times: 99, act: 'drop' }]))
    expect(await reviews.find(ref, sha('head'), paths)).toEqual(found)
    const again = setup(fake, folder)
    await again.reviews.open(link)
    expect(await again.reviews.find(ref, sha('head'), paths)).toEqual(found)
    expect(asked(fake)).toHaveLength(before)
  })
  test('no answer is a problem, not an empty folder', async () => {
    const { reviews, fake } = setup(createFake(changed, '', repository))
    await reviews.open(link)
    fake.change((s) => (s.faults = [{ match: 'tree', times: 1, act: 'drop' }]))
    expect(await kind(reviews.find(ref, sha('head'), ['Makefile']))).toBe('offline')
    expect(await reviews.find(ref, sha('head'), ['Makefile'])).toEqual({ Makefile: 'file' })
  })
  test('File that is not changed: only its text, and no comment can be on it', async () => {
    const { reviews } = setup(createFake(changed, '', repository))
    await reviews.open(link)
    expect(await reviews.file(ref, sha('head'), 'docs/RULES.md')).toEqual({ new: '# Rules\n', since: {} })
    expect(await reviews.file(ref, sha('head'), 'film.mp4')).toEqual({ since: {} })
    expect(await kind(reviews.file(ref, sha('head'), 'docs/nothing.md'))).toBe('no-access')
    expect(await kind(reviews.file(ref, sha('head'), '../secret'))).toBe('other')
    expect(await kind(reviews.saveDraft(ref, draft({ path: 'docs/RULES.md', start: 1, end: 1 })))).toBe('other')
  })
})

test('a viewed file that gets another mode is changed, and other files keep the fingerprint they had', async () => {
  const run = { old: 'go\n', new: 'go\nstop\n' }
  const { reviews, fake } = setup(createFake({ 'run.sh': run, 'a.sh': run }))
  const prints = async () => Object.fromEntries((await reviews.open(link)).snapshot.files.map((f) => [f.newPath, f.print]))
  const before = await prints()
  fake.push('second', { 'run.sh': { ...run, modes: ['100644', '100755'] }, 'a.sh': run })
  const after = await prints()
  expect(after['a.sh']).toBe(before['a.sh'])
  expect(after['run.sh']).not.toBe(before['run.sh'])
})

test('the target branch, the commits and the fingerprints survive a comment, a refresh and a restart', async () => {
  const all: Files = { ...changed, 'docs/moved.md': { old: 'Same.\n', new: 'Same.\n', from: 'docs/was.md' } }
  const { reviews, fake, folder } = setup(createFake(all, `<!-- cairn:v1 head=${sha('head')} -->\n1. **high** \`docs/plan.md\`: Look.\n<!-- /cairn -->`, repository))
  await reviews.open(link)
  await reviews.mark(ref, sha('head'), 'docs/moved.md', true)
  fake.push('second', all)
  const { snapshot, marks } = await reviews.open(link)
  const { target, commits, files: list } = snapshot
  expect({ target, commits }).toEqual({ target: sha('target'), commits: [sha('second'), sha('head')] })
  expect(list.find((f) => f.newPath === 'docs/moved.md')!.print).toBe(marks['docs/moved.md'].print)
  expect(list.filter((f) => f.print)).toHaveLength(5)
  const same = { target, commits, files: list }
  await reviews.saveDraft(ref, draft({ start: 1, end: 1, head: sha('second'), quote: 'b' }))
  expect((await reviews.send(ref, 'd1', false)).snapshot).toMatchObject({ ...same, threads: { length: 1 } })
  expect((await reviews.refresh(ref)).snapshot).toMatchObject(same)
  fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
  expect(await setup(fake, folder).reviews.open(link)).toMatchObject({ stale: { kind: 'offline' }, snapshot: same, marks })
})
