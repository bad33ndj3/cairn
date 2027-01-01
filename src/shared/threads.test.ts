import { describe, expect, test } from 'vitest'
import { readDocument } from './blocks'
import { bodyOf, findArrived, keepPlaces, linesNow, otherVersions, placeOnLines, placeThreads, rowsAt, threadsByFile, toPlace, toThread } from './threads'
import { compareBlocks } from './compare'
import { changesFromTexts } from './lines'
import type { ChangedFile, Draft, FileText, Thread } from './types'

const me = { id: 1, name: 'Robin', username: 'robin' }
let id = 100
const discussion = (position?: object, body = 'Why?', more: object = {}) => ({
  id: `d${++id}`,
  notes: [{ id, body, author: { id: 2, name: 'Sam', username: 'sam' }, created_at: '2026-01-01T00:00:00Z', system: false, resolvable: true, resolved: false, position, ...more }],
})
const at = (p: object) => ({ position_type: 'text', old_path: 'a.md', new_path: 'a.md', head_sha: 'head', old_line: null, new_line: null, ...p })
const file = (path: string, oldPath = path): ChangedFile => ({ oldPath, newPath: path, kind: 'changed', tooLarge: false, noLines: false, diff: '' })

const before = '# T\n\nOne old line here.\n\nGone for ever.\n\nSame.\n'
const after = '# T\n\nOne new line here.\n\nSame.\n\n- a\n- b\n'
const rows = compareBlocks(readDocument(before, 'o').blocks, readDocument(after).blocks)
const since = { older: changesFromTexts('# T\n\nAnother line.\n\nSame.\n', after), unknown: null }
/** The version on screen. */
const version = { head: 'head', base: 'base' }
const words = (ids: string[]) => ids.map((i) => rows.find((r) => r.block.id === i)!.block.text)
const place = (d: object) => placeThreads([toThread(d)!], rows, version, { old: before, new: after, since })[0]

describe('reads discussions', () => {
  test('a range, a removed line and a whole file', () => {
    expect(toThread(discussion(at({ new_line: 8, line_range: { start: { new_line: 7 }, end: { new_line: 8 } } })))!.place).toMatchObject({ side: 'new', start: 7, end: 8 })
    expect(toThread(discussion(at({ old_line: 5 })))!.place).toMatchObject({ side: 'old', start: 5, end: 5 })
    expect(toThread(discussion(at({ position_type: 'file' })))!.place).toMatchObject({ type: 'file' })
    expect(toThread(discussion())!.place).toBeUndefined()
  })
  test('from a removed to an unchanged line: those lines stand together in the old version', () => {
    const range = (start: object, more: object) => toThread(discussion(at({ ...more, line_range: { start, end: more } })))!.place
    expect(range({ old_line: 7, new_line: 7, type: 'old' }, { old_line: 10, new_line: 8, type: 'old' })).toMatchObject({ side: 'old', start: 7, end: 10 })
    expect(range({ old_line: 7, new_line: 7, type: null }, { old_line: 10, new_line: 8, type: null })).toMatchObject({ side: 'new', start: 7, end: 8 })
    expect(range({ old_line: 5, new_line: null }, { old_line: 7, new_line: 6 })).toMatchObject({ side: 'old', start: 5, end: 7 })
    expect(range({ old_line: 5, new_line: 4 }, { old_line: 7, new_line: 6 })).toMatchObject({ side: 'new', start: 4, end: 6 })
    expect(range({ old_line: null, new_line: 4 }, { old_line: 7, new_line: 6 })).toMatchObject({ side: 'new', start: 4, end: 6 })
  })
  test('system notes are not threads', () => expect(toThread({ id: 'x', notes: [{ id: 1, system: true, body: 'added 1 commit' }] })).toBeUndefined())
  test('odd answers do not break it', () => {
    expect(toThread({})).toBeUndefined()
    expect(toThread({ id: 'x', notes: [{ id: 'a', body: null, position: { new_line: -4 } }] })!.place).toMatchObject({ type: 'file' })
  })
})

describe('places threads at lines of code', () => {
  const source = { old: before, new: after, since }
  const onLine = (...list: object[]) => placeOnLines(list.map((d) => toThread(d)!), version, source)
  test('Several threads on the same line: oldest first, each with its own state', () => {
    const [first, second] = [discussion(at({ new_line: 3 }), 'First', { resolved: true }), discussion(at({ new_line: 3 }), 'Second')]
    expect(onLine(second, first).map((p) => [p.thread.notes[0].body, p.thread.resolved, p.start, p.top])).toEqual([['First', true, 3, undefined], ['Second', false, 3, undefined]])
  })
  test('Line no longer exists: above the diff, with the reason', () => {
    expect(onLine(discussion(at({ new_line: 3, head_sha: 'older' })))[0]).toMatchObject({ top: 'other-version', start: 3 })
    expect(onLine(discussion(at({ new_line: 900 })))[0]).toMatchObject({ top: 'lines-changed' })
    expect(onLine(discussion(at({ position_type: 'file' })))[0]).toMatchObject({ top: 'file' })
  })
  test('a line that only moved keeps its thread', () => expect(onLine(discussion(at({ new_line: 5, head_sha: 'older' })))[0]).toMatchObject({ start: 5, end: 5, side: 'new' }))
  test('the marker of cairn, only when the words are still there', () => {
    const send = (quote: string) => onLine(discussion(at({ position_type: 'file' }), `<!-- cairn:lines 3 -->\n\`a.md:3\`\n\n> ${quote}\n\nWhy?`))[0]
    expect(send('One new line here.')).toMatchObject({ start: 3, side: 'new' })
    expect(send('Something else')).toMatchObject({ top: 'lines-changed' })
    // The marker does not say which version it is about. The words do.
    expect(send('One old line here.')).toMatchObject({ start: 3, side: 'old' })
    const longer = { old: 'const a = 1', new: 'export const a = 1 + 2', since: {} }
    const body = '<!-- cairn:lines 1 -->\n`a.md:1`\n\n> const a = 1\n\nWhy?'
    expect(placeOnLines([toThread(discussion(at({ position_type: 'file' }), body))!], version, longer)[0]).toMatchObject({ start: 1, side: 'old' })
  })
})

describe('places threads at blocks', () => {
  test('a changed, an unchanged and a removed block, and two blocks', () => {
    expect(words(place(discussion(at({ new_line: 3 }))).rows)).toEqual(['One new line here.'])
    expect(words(place(discussion(at({ new_line: 5, old_line: 7 }))).rows)).toEqual(['Same.'])
    expect(words(place(discussion(at({ old_line: 5 }))).rows)).toEqual(['Gone for ever.'])
    expect(words(place(discussion(at({ old_line: 3 }))).rows)).toEqual(['One new line here.'])
    expect(words(place(discussion(at({ new_line: 8, line_range: { start: { new_line: 5 } } }))).rows)).toEqual(['Same.', 'a', 'b'])
  })
  test('another version and a line that does not exist stand above the page', () => {
    expect(place(discussion(at({ new_line: 3, head_sha: 'older' })))).toMatchObject({ rows: [], top: 'other-version', start: 3 })
    expect(words(place(discussion(at({ new_line: 5, head_sha: 'older' }))).rows)).toEqual(['Same.'])
    expect(place(discussion(at({ new_line: 5, head_sha: 'unknown' })))).toMatchObject({ top: 'other-version' })
    expect(place(discussion(at({ old_line: 5, head_sha: 'older' })))).toMatchObject({ top: 'other-version' })
    expect(place(discussion(at({ new_line: 900 })))).toMatchObject({ rows: [], top: 'lines-changed' })
  })
  test('the marker of cairn, only when the words are still there', () => {
    const send = (lines: string, quote: string) => place(discussion(at({ position_type: 'file' }), `<!-- cairn:lines ${lines} -->\n\`a.md:${lines}\`\n\n> ${quote}\n\nWhy?`))
    expect(words(send('3', 'One new line').rows)).toEqual(['One new line here.'])
    expect(words(send('5-8', 'Same. a b').rows)).toEqual(['Same.', 'a', 'b'])
    expect(send('3', 'Something else')).toMatchObject({ rows: [], top: 'lines-changed' })
    expect(send('900', 'One new line')).toMatchObject({ rows: [], top: 'lines-changed' })
    expect(place(discussion(at({ position_type: 'file' }), 'Only text'))).toMatchObject({ rows: [], top: 'file' })
  })
})

test('every thread has exactly one home', () => {
  const threads = [discussion(), discussion(at({ new_line: 1 })), discussion(at({ new_path: 'gone.md', old_path: 'gone.md' })), discussion(at({ old_path: 'was.md', new_path: 'was.md' }))].map((d) => toThread(d)!)
  const homes = threadsByFile(threads, [file('a.md'), file('is.md', 'was.md')])
  expect(homes.general).toEqual([threads[0]])
  expect(homes.elsewhere).toEqual([threads[2]])
  expect([...homes.byFile]).toEqual([['a.md', [threads[1]]], ['is.md', [threads[3]]]])
})

describe('finds what arrived', () => {
  const filePosition = { position_type: 'file', old_path: 'a', new_path: 'a', head_sha: '' }
  const draft = { id: 'x', kind: 'thread', text: 'Why?', state: 'sending', sent: { body: 'Why?', afterNote: 500 }, filePosition } as const
  const thread = (noteId: number, author = me, body = 'Why?', placed = true): Thread => ({
    id: 't', resolvable: true, resolved: false, notes: [{ id: noteId, author, body, created: '' }],
    ...(placed && { place: { type: 'file', oldPath: 'a', newPath: 'a', side: 'new', start: 0, end: 0, head: '' } }),
  })
  test('only my new comment with the same text and the same kind', () => {
    expect(findArrived([thread(501)], draft, me)?.id).toBe(501)
    expect(findArrived([thread(500)], draft, me)).toBeUndefined()
    expect(findArrived([thread(501, { ...me, id: 9 })], draft, me)).toBeUndefined()
    expect(findArrived([thread(501, me, 'Other')], draft, me)).toBeUndefined()
    expect(findArrived([thread(501, me, 'Why?', false)], draft, me)).toBeUndefined()
    expect(findArrived([thread(501, me, 'Why?', false)], { ...draft, kind: 'general' }, me)?.id).toBe(501)
    expect(findArrived([thread(501)], { ...draft, kind: 'reply' }, me)).toBeUndefined()
  })
  test('The same words in two threads: an answer only counts in its own thread', () => {
    const talk = { ...thread(400, { ...me, id: 9 }, 'Rename this'), notes: [...thread(400, { ...me, id: 9 }, 'Rename this').notes, ...thread(501).notes] }
    expect(findArrived([talk], { ...draft, kind: 'reply', threadId: 't' }, me)?.id).toBe(501)
    expect(findArrived([talk], { ...draft, kind: 'reply', threadId: 'other' }, me)).toBeUndefined()
  })
  test('The same words on two lines: a comment only counts at its own place', () => {
    const position = (more: object) => ({ position_type: 'text', old_path: 'a', new_path: 'a', base_sha: 'base', head_sha: 'head', ...more })
    // GitLab gives back what it got, or the place in a newer version.
    const found = (sent: object, there: object) => !!findArrived([{ ...thread(501), place: toPlace(there) }], { ...draft, position: sent }, me)
    const line = position({ new_line: 5 })
    expect(found(line, line)).toBe(true)
    expect(found(line, position({ new_line: 6 }))).toBe(false)
    expect(found(line, position({ new_line: 5, old_path: 'b', new_path: 'b' }))).toBe(false)
    // After a push or another target branch the numbers can be others. A new name of the file keeps the old one.
    expect(found(line, position({ new_line: 9, head_sha: 'newer' }))).toBe(true)
    expect(found(line, position({ new_line: 9, base_sha: 'other' }))).toBe(true)
    expect(found(line, position({ new_line: 9, head_sha: 'newer', new_path: 'c' }))).toBe(true)
    expect(found(line, position({ new_line: 5, head_sha: 'newer', old_path: 'b', new_path: 'b' }))).toBe(false)
    // An unchanged line that the user chose in the old text: GitLab gives it back as a line of the new text.
    const unchanged = position({ old_line: 5, new_line: 3 })
    expect(found(unchanged, unchanged)).toBe(true)
    expect(found(unchanged, position({ old_line: 6, new_line: 4 }))).toBe(false)
    const range = (from: number, to: number) => position({ new_line: to, line_range: { start: { new_line: from }, end: { new_line: to } } })
    expect(found(range(3, 5), range(3, 5))).toBe(true)
    expect(found(range(3, 5), range(4, 5))).toBe(false)
    // On the whole file, because GitLab refused the line.
    expect(found(line, position({ position_type: 'file' }))).toBe(true)
    expect(found(line, position({ position_type: 'file', old_path: 'b', new_path: 'b' }))).toBe(false)
    // The user chose more lines after sending. Only the place that was sent counts.
    const since = (there: object) => !!findArrived([{ ...thread(501), place: toPlace(there) }], { ...draft, sent: { ...draft.sent, position: line }, position: range(5, 7) }, me)
    expect([line, range(5, 7), position({ position_type: 'file' })].map(since)).toEqual([true, false, false])
  })
})

test('known threads stay at their lines while an old version is open', () => {
  const [a, b] = [toThread(discussion(at({ new_line: 3 })))!, toThread(discussion(at({ new_line: 9, head_sha: 'newer' })))!]
  const moved = { ...a, resolved: true, place: { ...a.place!, start: 6, end: 6, head: 'newer' } }
  expect(keepPlaces([a], [moved, b])).toEqual([{ ...a, resolved: true }, b])
})

test('GitLab says that the lines of a thread changed', () => {
  const d = discussion(at({ new_line: 3 }))
  const news = (id: number, body: string, system = true) => ({ ...d.notes[0], id, body, system, position: undefined, resolvable: false })
  expect(toThread(d)).not.toHaveProperty('changed')
  const changed = toThread({ ...d, notes: [...d.notes, news(900, 'changed this line in [version 2 of the diff](/diffs?diff_id=5)'), news(901, 'changed this line in version 3 of the diff', false)] })!
  expect(changed.changed).toBe(900)
  // While an older version is on the screen, its lines did not change.
  expect(keepPlaces([toThread(d)!], [changed])[0].changed).toBeUndefined()
})

test('old lines have no place beside the text that the user reviewed', () => {
  const at = { side: 'old' as const, start: 1, end: 1, head: 'h' }
  expect(linesNow({ head: 'h', base: 'b' }, { old: 'a', new: 'b', since: {} }, at)).toEqual({ start: 1, end: 1 })
  expect(linesNow({ head: 'h', base: 'b' }, { old: 'a', new: 'b', since: {}, reviewed: true }, at)).toBe('old-text')
  expect(linesNow({ head: 'h', base: 'b' }, { old: 'a', new: 'b', since: {}, reviewed: true }, { ...at, side: 'new' })).toEqual({ start: 1, end: 1 })
})

describe('after another target branch, an old line', () => {
  const was = 'one\ntwo\nthree\n'
  const at = (start: number, end = start, base = 'before') => ({ side: 'old' as const, start, end, head: 'head', base })
  const now = (old: string, place: Parameters<typeof linesNow>[2] = at(2), since: FileText['since'] = { 'old before': changesFromTexts(was, old) }) => linesNow(version, { old, new: 'new\n', since }, place)
  test('goes along with its text, one line or more', () => {
    expect(now(`zero\n${was}`)).toEqual({ start: 3, end: 3 })
    expect(now(`zero\n${was}`, at(1, 3))).toEqual({ start: 2, end: 4 })
  })
  test('on a page with blocks: at its own block, or above the page', () => {
    const block = (old: string) => {
      const rows = compareBlocks(readDocument(old, 'o').blocks, readDocument(after).blocks)
      const [found] = placeThreads([toThread(discussion({ position_type: 'text', old_path: 'a.md', new_path: 'a.md', head_sha: 'head', base_sha: 'before', old_line: 5 }))!], rows, version, { old, new: after, since: { 'old before': changesFromTexts(before, old) } })
      return [found.top, ...found.rows.map((id) => rows.find((r) => r.block.id === id)!.block.text)]
    }
    expect(block(`Extra.\n\n${before}`)).toEqual([undefined, 'Gone for ever.'])
    expect(block(before.replace('Gone for ever.\n\n', ''))).toEqual(['other-version'])
  })
  test('has no place when its text is gone, changed, split or not known', () => {
    for (const old of ['one\nthree\n', 'one\n2\nthree\n']) expect(now(old)).toBe('other-version')
    expect(now('one\ntwo\nmore\nthree\n', at(1, 3))).toBe('other-version')
    for (const since of [{}, { 'old before': null }] as FileText['since'][]) expect(now(was, at(2), since)).toBe('other-version')
  })
  test('without a base, or with the same one, stays where it is', () => {
    expect(now('other\n'.repeat(3), { ...at(2), base: undefined })).toEqual({ start: 2, end: 2 })
    expect(now('other\n'.repeat(3), at(2, 2, 'base'))).toEqual({ start: 2, end: 2 })
  })
  test('needs its own old text, under the name that the file had there. A new line needs nothing', () => {
    const on = (place: object) => toThread(discussion({ position_type: 'text', old_path: 'was.md', new_path: 'a.md', head_sha: 'head', base_sha: 'before', ...place }))!
    const draft: Draft = { id: 'd', kind: 'thread', text: 'Why?', path: 'a.md', side: 'old', start: 1, end: 1, head: 'head', base: 'drafted', state: 'draft' }
    const ask = (threads: Thread[], drafts: (Draft & { filePosition?: object })[] = []) => [...otherVersions(version, file('a.md'), 'a.md', threads, drafts)]
    expect(ask([on({ old_line: 1 })])).toEqual([['old before', { side: 'old', commit: 'before', path: 'was.md' }]])
    expect(ask([on({ new_line: 1 }), on({ position_type: 'file' })])).toEqual([])
    expect(ask([], [{ ...draft, filePosition: { old_path: 'is.md' } }])).toEqual([['old drafted', { side: 'old', commit: 'drafted', path: 'is.md' }]])
    expect(ask([], [draft])).toEqual([['old drafted', { side: 'old', commit: 'drafted', path: undefined }]])
    expect(ask([], [{ ...draft, base: undefined }, { ...draft, side: 'new' }])).toEqual([])
  })
})

test('the other versions that the comments on a file were written on, with the path of the file there', () => {
  const on = (head_sha: string, path = 'a.md') => toThread(discussion(at({ head_sha, new_line: 1, old_path: path, new_path: path })))!
  const draft = (head: string, path = 'a.md'): Draft => ({ id: head, kind: 'thread', text: 'Why?', path, head, state: 'draft' })
  const threads = [on('head'), on('older'), on('before-rename', 'was.md'), on('other-file', 'b.md'), toThread(discussion())!]
  const drafts = [draft('head'), draft('drafted'), draft('elsewhere', 'b.md'), { id: 'r', kind: 'reply' as const, text: 'Yes.', state: 'draft' as const }]
  expect([...otherVersions(version, file('a.md', 'was.md'), 'a.md', threads, drafts)].map(([name, { path }]) => [name, path])).toEqual([['older', 'a.md'], ['before-rename', 'was.md'], ['drafted', 'a.md']])
})

test('the body of each kind of comment', () => {
  const draft: Draft = { id: 'x', kind: 'thread', text: 'Why?', path: 'a.md', start: 3, end: 4, quote: 'One new', state: 'draft' }
  expect(bodyOf(draft, false)).toBe('> One new\n\nWhy?')
  expect(bodyOf(draft, true)).toMatch(/^<!-- cairn:lines 3-4 -->\n`a.md:3-4`/)
  expect(bodyOf({ ...draft, kind: 'reply' }, false)).toBe('Why?')
})
test('rows of the old side', () => expect(words(rowsAt(rows, 'old', 1, 3))).toEqual(['T', 'One new line here.']))
