import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { at, createFake, discussion, handle, link, people, sha, type Fake, type Files } from '../../tests/fake-gitlab'
import { openNow } from '../../tests/main-setup'
import type { Draft } from '../shared/types'
import { createGitLab, type SendRequest } from './gitlab'
import { fail } from './problem'
import { createReviews } from './reviews'
import { openStore } from './store'

const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const text = (...lines: string[]) => lines.join('\n') + '\n'
const base = { worker: text('start', 'take', 'send', 'wait', 'stop'), guide: text('# Guide', '', 'One.', '', 'Two.') }
const first: Files = {
  'src/worker.ts': { old: base.worker, new: base.worker.replace('send', 'send twice') },
  'docs/guide.md': { old: base.guide, new: base.guide.replace('One', 'First') },
  'logo.png': { old: 'base64:AAAA', new: 'base64:AAAAAAAA' },
  'src/large.ts': { new: 'x\n'.repeat(120_000) },
}
const second: Files = { ...first, 'src/worker.ts': { old: base.worker, new: base.worker.replace('send', 'send once') } }

function setup(fake: Fake, folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))) {
  const send: SendRequest = async (_, method, path, body, read) => {
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    const headers = new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    return { status: answer.status, headers, ...(read && answer.status === 200 ? await read(new Response(Buffer.from(answer.body as string))) : { body: Buffer.from(answer.body as string) }) }
  }
  return { folder, reviews: createReviews(createGitLab(send), openStore(folder)) }
}
const decided = (files = first) => {
  const fake = createFake(files)
  fake.decide('requested changes')
  return fake
}
/** What is new in the latest version. */
const look = async (fake: Fake, folder?: string) => {
  const { reviews } = setup(fake, folder)
  const { snapshot } = await openNow(reviews, link)
  return { reviews, snapshot, since: await reviews.since(ref, snapshot.refs) }
}
const asked = (fake: Fake) => fake.log().map((l) => l.path.replace(/^projects\/[^/]+\//, '').replace(/[?].*/, ''))

describe('what is new since the review', () => {
  test('one commit, and only the files it changed', async () => {
    const fake = decided()
    fake.push('second', second, { title: 'Send once' })
    const { since, reviews } = await look(fake)
    expect(since).toMatchObject({ commits: [{ id: sha('second'), title: 'Send once' }], files: ['src/worker.ts'], gone: [] })
    expect(await reviews.file(ref, at('second'), 'src/worker.ts', true)).toMatchObject({ old: first['src/worker.ts'].new, new: second['src/worker.ts'].new, reviewed: true })
    expect((await reviews.file(ref, at('second'), 'src/worker.ts', false)).old).toBe(base.worker)
  })
  test('a file that is too large to compare counts as new, and the others are still compared', async () => {
    const large = { ...first, 'src/large.ts': { new: 'x\n'.repeat(5_000_001) } }
    const fake = decided(large)
    fake.push('second', { ...large, 'src/worker.ts': second['src/worker.ts'] })
    expect((await look(fake)).since).toMatchObject({ files: ['src/worker.ts', 'src/large.ts'], gone: [] })
  })
  test('never reviewed: cairn does not ask GitLab anything', async () => {
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(discussion(people.robin, 'A loose comment', fake.position('src/worker.ts', { new_line: 3 }))))
    fake.decide('approved this merge request', people.sam)
    const { reviews } = setup(fake)
    await openNow(reviews, link)
    const before = fake.log().length
    expect(await reviews.since(ref, at('head'))).toBeNull()
    expect(fake.log()).toHaveLength(before)
  })
  test('opening asks nothing more than before, and a second look asks nothing at all', async () => {
    const fake = decided()
    fake.push('second', second)
    const { reviews } = setup(fake)
    await openNow(reviews, link)
    expect(asked(fake).filter((p) => /versions|commits|files/.test(p))).toEqual([])
    await reviews.since(ref, at('second'))
    expect(asked(fake).filter((p) => /versions|commits|files/.test(p)).sort()).toEqual(['merge_requests/12/commits', 'merge_requests/12/versions', 'merge_requests/12/versions/700', ...['logo.png', 'logo.png', 'src%2Flarge.ts', 'src%2Flarge.ts'].map((p) => `repository/files/${p}/raw`)])
    const before = fake.log().length
    await reviews.since(ref, at('second'))
    expect(fake.log()).toHaveLength(before)
  })
  test('no new commit', async () => {
    const fake = decided()
    expect((await look(fake)).since).toEqual({ commits: [], files: [], gone: [] })
  })
  test('a review after the push belongs to the new version', async () => {
    const fake = createFake(first)
    fake.push('second', second, { created: new Date(Date.now() - 60 * 60_000).toISOString() })
    fake.decide('left review comments')
    expect((await look(fake)).since).toEqual({ commits: [], files: [], gone: [] })
    fake.push('third', first)
    expect((await look(fake)).since).toMatchObject({ files: ['src/worker.ts'], commits: [{ id: sha('third') }] })
  })
  test('files that came, moved and went, another mode, a picture and a large file', async () => {
    const fake = decided({ ...first, 'run.sh': { old: 'go\n', new: 'go!\n' }, 'was.ts': { old: 'a\n', new: 'b\n' }, 'gone.ts': { new: 'x\n' } })
    fake.push('second', {
      ...first,
      'run.sh': { old: 'go\n', new: 'go!\n', modes: ['100644', '100755'] },
      'is.ts': { old: 'a\n', new: 'b\n', from: 'was.ts' },
      'came.ts': { new: 'x\n' },
      'logo.png': { old: 'base64:AAAA', new: 'base64:BBBB' },
      'src/large.ts': { new: 'x\n'.repeat(120_001) },
    })
    expect((await look(fake)).since).toMatchObject({ files: ['logo.png', 'src/large.ts', 'run.sh', 'is.ts', 'came.ts'], gone: ['gone.ts'] })
  })
  test('the author changed an earlier commit: no new commit, but a new text', async () => {
    const fake = decided()
    const { written } = fake.state.about[sha('head')]
    fake.push('second', second, { squash: true })
    fake.change((s) => (s.about[sha('second')] = { title: 'head', written }))
    expect((await look(fake)).since).toMatchObject({ commits: [], files: ['src/worker.ts'] })
  })
})

describe('after a rebase', () => {
  const target = { worker: base.worker.replace('start', 'begin'), guide: base.guide.replace('Two', 'Second') }
  const moved: Files = {
    ...first,
    'src/worker.ts': { old: target.worker, new: target.worker.replace('send', 'send twice') },
    'docs/guide.md': { old: target.guide, new: target.guide.replace('One', 'First') },
  }
  test('only a rebase: nothing is new', async () => {
    const fake = decided()
    fake.push('moved', moved, { rebase: 'newer main' })
    expect((await look(fake)).since).toEqual({ commits: [], files: [], gone: [] })
  })
  test('a rebase and a commit: only that commit, and no text of the target branch', async () => {
    const fake = decided()
    fake.push('moved', moved, { rebase: 'newer main' })
    const now = target.worker.replace('send', 'send once')
    fake.push('third', { ...moved, 'src/worker.ts': { old: target.worker, new: now } }, { title: 'Send once' })
    const { since, reviews } = await look(fake)
    expect(since).toMatchObject({ commits: [{ title: 'Send once' }], files: ['src/worker.ts'] })
    expect(await reviews.file(ref, at('third', 'newer main'), 'src/worker.ts', true)).toMatchObject({ old: now.replace('once', 'twice'), new: now })
  })
  test('the target branch has a part of the changes now: other lines in the diff, but the same text', async () => {
    const fake = decided({ 'a.ts': { old: text('a', 'b', 'c', 'd', 'e'), new: text('A', 'b', 'c', 'd', 'E') } })
    fake.push('moved', { 'a.ts': { old: text('A', 'b', 'c', 'd', 'e'), new: text('A', 'b', 'c', 'd', 'E') } }, { rebase: 'newer main' })
    expect((await look(fake)).since).toMatchObject({ files: [] })
  })
})

describe('the version of the review', () => {
  test.each([
    ['is not in the list', (fake: Fake) => fake.change((s) => s.versions.pop())],
    ['lost its diffs', (fake: Fake) => fake.change((s) => (s.versions[1].state = 'without_files'))],
    ['cannot be read', (fake: Fake) => fake.change((s) => void s.faults.push({ match: 'versions/700', times: 1, act: 404 }))],
  ])('%s: cairn says it', async (_, work) => {
    const fake = decided()
    fake.push('second', second)
    work(fake)
    const { since, reviews } = await look(fake)
    expect(since).toMatchObject({ files: [], missing: expect.stringContaining('no longer has the version') })
    await expect(reviews.file(ref, at('second'), 'src/worker.ts', true)).rejects.toMatchObject({ problem: { kind: 'other' } })
  })
  test('no answer is a problem, and not a version that is gone', async () => {
    const fake = decided()
    fake.push('second', second)
    const { reviews } = setup(fake)
    await openNow(reviews, link)
    fake.change((s) => void s.faults.push({ match: '/versions', times: 1, act: 'drop' }))
    await expect(reviews.since(ref, at('second'))).rejects.toMatchObject({ problem: { kind: 'offline' } })
    expect(await reviews.since(ref, at('second'))).toMatchObject({ files: ['src/worker.ts'] })
  })
})

describe('a review in cairn', () => {
  test('the version on the screen counts, also when a newer one was there', async () => {
    const fake = createFake(first)
    const { reviews, folder } = setup(fake)
    await openNow(reviews, link)
    fake.push('second', second)
    expect(await reviews.finish(ref, at('head'), 'request', [], false)).toMatchObject({ decided: true })
    // By its time alone, this decision would belong to the second version.
    expect((await look(fake, folder)).since).toMatchObject({ files: ['src/worker.ts'] })
  })
  test('a later review in another program counts again', async () => {
    const fake = createFake(first)
    const { reviews, folder } = setup(fake)
    await openNow(reviews, link)
    await reviews.saveDraft(ref, { id: 'summary', kind: 'summary', text: 'Fine so far.', state: 'draft' })
    expect(await reviews.finish(ref, at('head'), 'comment', [], false)).toMatchObject({ decided: true })
    fake.push('second', second)
    expect((await look(fake, folder)).since).toMatchObject({ files: ['src/worker.ts'] })
    fake.decide('approved this merge request', people.robin, -1)
    expect((await look(fake, folder)).since).toEqual({ commits: [], files: [], gone: [] })
  })
  test('Send now is not a review', async () => {
    const fake = createFake(first)
    const { reviews, folder } = setup(fake)
    await openNow(reviews, link)
    await reviews.saveDraft(ref, { id: 'd1', kind: 'general', text: 'Hello', state: 'draft' })
    await reviews.send(ref, 'd1', false)
    fake.push('second', second)
    expect((await look(fake, folder)).since).toBeNull()
  })
  test('taking back an approval does not change what was read', async () => {
    const fake = createFake(first)
    const { reviews, folder } = setup(fake)
    await openNow(reviews, link)
    await reviews.finish(ref, at('head'), 'approve', [], false)
    await reviews.takeBack(ref)
    fake.push('second', second)
    expect((await look(fake, folder)).since).toMatchObject({ files: ['src/worker.ts'] })
  })
  test('a comment on a line that is only new since the review gets a place that GitLab takes', async () => {
    const fake = decided()
    fake.push('second', { ...first, 'src/worker.ts': { old: base.worker, new: text('start', 'look', 'take', 'send twice', 'rest', 'wait', 'stop') } })
    const { reviews } = await look(fake)
    const own: Draft = { id: 'd1', kind: 'thread', text: 'Why?', path: 'src/worker.ts', side: 'new', start: 4, end: 5, head: sha('second'), state: 'draft' }
    for (const [i, [start, end]] of [[2, 2], [1, 3], [4, 5], [6, 6]].entries()) {
      await reviews.saveDraft(ref, { ...own, id: `d${i}`, start, end })
      expect((await reviews.send(ref, `d${i}`, false)).snapshot.threads.at(-1)!.place).toMatchObject({ side: 'new', start, end })
    }
  })
})

describe('what happened to the lines of a thread', () => {
  const ask = async (line: object, work: (fake: Fake) => void) => {
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Why?', fake.position('src/worker.ts', line))))
    work(fake)
    const { reviews, snapshot } = await look(fake)
    return { thread: snapshot.threads[0], happened: await reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false), fake }
  }
  const worker = (now: string, old = base.worker): Files => ({ ...first, 'src/worker.ts': { old, new: now } })
  test('changed, by the commit that did it and not a later one', async () => {
    const { thread, happened } = await ask({ new_line: 3 }, (fake) => {
      fake.push('second', second, { follow: true, title: 'Send once' })
      fake.push('third', worker(text('zero') + second['src/worker.ts'].new), { follow: true })
    })
    expect(thread).toMatchObject({ changed: expect.any(Number), resolved: false, place: { start: 3, head: sha('head') } })
    expect(happened).toMatchObject({ kind: 'changed', side: 'new', before: { start: 3, end: 3, text: 'send twice' }, now: { start: 4, end: 4, text: 'send once' }, by: { title: 'Send once' } })
  })
  test('removed, with the place where they stood', async () => {
    const { happened } = await ask({ new_line: 3 }, (fake) => fake.push('second', worker(base.worker.replace('send\n', '')), { follow: true, title: 'Do not send' }))
    expect(happened).toMatchObject({ kind: 'removed', before: { text: 'send twice' }, now: { start: 3, text: 'wait' }, by: { title: 'Do not send' } })
  })
  test('the same lines: GitLab moves the thread along, also after a rebase', async () => {
    const { thread, happened } = await ask({ new_line: 3 }, (fake) => {
      const target = text('zero') + base.worker
      fake.push('second', worker(target.replace('send', 'send twice'), target), { follow: true, rebase: 'newer main' })
    })
    expect(thread).not.toHaveProperty('changed')
    expect(thread.place).toMatchObject({ start: 4, head: sha('second') })
    expect(happened).toBeNull()
  })
  test('changed by the target branch', async () => {
    const { happened } = await ask({ old_line: 2, new_line: 2 }, (fake) => {
      const target = base.worker.replace('take', 'grab')
      fake.push('second', worker(target.replace('send', 'send twice'), target), { follow: true, rebase: 'newer main' })
    })
    expect(happened).toMatchObject({ kind: 'changed', before: { text: 'take' }, now: { text: 'grab' }, by: 'target' })
  })
  test('a removed line that is back', async () => {
    const { happened } = await ask({ old_line: 3 }, (fake) => fake.push('second', { ...first, 'src/worker.ts': { old: base.worker, new: base.worker + 'more\n' } }, { follow: true }))
    expect(happened).toMatchObject({ kind: 'back', side: 'old', before: { text: 'send' }, now: { start: 3, text: 'send' } })
  })
  test('a deleted file, and a version that is gone', async () => {
    const deleted = await ask({ new_line: 3 }, (fake) => fake.push('second', { 'src/worker.ts': { old: base.worker } }, { follow: true, title: 'Delete it' }))
    expect(deleted.happened).toMatchObject({ kind: 'removed', before: { text: 'send twice' }, by: { title: 'Delete it' } })
    expect(deleted.happened).not.toHaveProperty('now')
    const gone = await ask({ new_line: 3 }, (fake) => {
      fake.push('second', second, { follow: true })
      fake.change((s) => delete s.texts[sha('head')])
    })
    expect(gone.happened).toBeNull()
  })
  test('a line inside the lines of a thread: GitLab writes nothing, so cairn looks by itself', async () => {
    const range = { new_line: 4, old_line: 4, line_range: { start: { new_line: 2, old_line: 2 }, end: { new_line: 4, old_line: 4 } } }
    const push = (fake: Fake) => fake.push('second', second, { follow: true, title: 'Send once' })
    const { thread, happened, fake } = await ask(range, push)
    expect(thread).not.toHaveProperty('changed')
    expect(thread.place).toMatchObject({ start: 2, end: 4, head: sha('second') })
    expect(happened).toMatchObject({ kind: 'changed', before: { start: 2, end: 4, text: 'take\nsend twice\nwait' }, now: { start: 2, end: 4, text: 'take\nsend once\nwait' }, by: { title: 'Send once' }, unseen: true })
    // After an answer of the user the lines stay there, but it is not news anymore.
    fake.change((s) => s.discussions[0].notes.push({ ...s.discussions[0].notes[0], id: 9000, created_at: new Date(Date.now() + 1000).toISOString(), position: undefined }))
    const { reviews, snapshot } = await look(fake)
    const again = await reviews.happened(ref, snapshot.refs, snapshot.threads[0].id, false)
    expect(again).toMatchObject({ kind: 'changed' })
    expect(again).not.toHaveProperty('unseen')
    const other = await ask(range, (fake) => fake.push('second', worker(first['src/worker.ts'].new + 'more\n'), { follow: true }))
    expect(other.happened).toMatchObject({ kind: 'same' })
  })
})
