import { describe, expect, test } from 'vitest'
import { changesFromTexts } from './lines'
import { goThrough, lastDecision, needsYou, newCommits, onNewBase, versionAt, whatHappened } from './since'
import type { Draft, Thread } from './types'

const me = { id: 1, name: 'Robin', username: 'robin' }
const sam = { id: 2, name: 'Sam', username: 'sam' }
const text = (...lines: string[]) => lines.join('\n') + '\n'

describe('the last review', () => {
  const note = (id: number, body: string, author: object = me, system = true) => ({ notes: [{ id, body, author, system, created_at: `2026-01-05T10:00:0${id}Z` }] })
  test('the latest decision of the user, made in any program', () => {
    expect(lastDecision([note(1, 'requested changes'), note(3, 'approved this merge request'), note(2, 'left review comments')], me)).toEqual({ note: 3, at: '2026-01-05T10:00:03Z' })
  })
  test('what others did, what the user only wrote, and other news do not count', () => {
    expect(lastDecision([note(1, 'approved this merge request', sam), note(2, 'requested changes', me, false), note(3, 'added 1 commit'), note(4, 'unapproved this merge request'), note(5, 'requested review from @sam')], me)).toBeUndefined()
  })
  test('the version that was there at that moment', () => {
    const versions = [{ created: '2026-01-05T12:00:00Z' }, { created: '2026-01-05T11:00:00.500Z' }, { created: '2026-01-05T10:00:00Z' }]
    expect(versionAt(versions, '2026-01-05T11:30:00Z')).toBe(versions[1])
    expect(versionAt(versions, '2026-01-05T13:00:00Z')).toBe(versions[0])
    expect(versionAt(versions, '2026-01-05T09:00:00Z')).toBeUndefined()
  })
})

describe('new commits', () => {
  const commit = (id: string, written: string, message: string) => ({ id, title: message.split('\n')[0], message, written })
  const [one, two] = [commit('a1', '10:00', 'One'), commit('a2', '11:00', 'Two')]
  test('oldest first, without the ones that were there', () => {
    expect(newCommits([two, one], [commit('a4', '13:00', 'Four'), commit('a3', '12:00', 'Three'), two, one]).map((c) => c.id)).toEqual(['a3', 'a4'])
  })
  test('a rebase gives the same commits another id', () => {
    expect(newCommits([two, one], [commit('b3', '12:00', 'Three'), commit('b2', '11:00', 'Two'), commit('b1', '10:00', 'One')]).map((c) => c.id)).toEqual(['b3'])
  })
})

describe('the reviewed text on the new target branch', () => {
  const base = text('one', 'two', 'three', 'four', 'five', 'six')
  test('changes of the target branch come in, so they are not new', () => {
    expect(onNewBase(base, base.replace('two', 'TWO'), text('zero', 'one', 'two', 'three', 'four', 'FIVE', 'six'))).toBe(text('zero', 'one', 'TWO', 'three', 'four', 'FIVE', 'six'))
  })
  test('lines that both changed stay as the user read them', () => {
    expect(onNewBase(base, base.replace('two', 'TWO'), base.replace('two', '2').replace('six', '6'))).toBe(text('one', 'TWO', 'three', 'four', 'five', '6'))
  })
  test('lines that both added in the same place are added once', () => {
    const both = base.replace('two\n', 'two\nextra\n')
    expect(onNewBase(base, both, both)).toBe(both)
    expect(onNewBase(base, both, both.replace('six', '6'))).toBe(both.replace('six', '6'))
  })
  test('removed and added lines next to a change', () => {
    expect(onNewBase(base, base.replace('two', 'TWO'), base.replace('three\n', ''))).toBe(text('one', 'TWO', 'four', 'five', 'six'))
    expect(onNewBase(base, base.replace('two', 'TWO\nand more'), base.replace('three', 'new\nthree'))).toBe(text('one', 'TWO', 'and more', 'new', 'three', 'four', 'five', 'six'))
  })
  test('the end of the file', () => {
    expect(onNewBase('a\nb', 'A\nb', 'a\nb\n')).toBe('A\nb\n')
    expect(onNewBase('a\nb\n', 'a\nb', 'A\nb\n')).toBe('A\nb')
    expect(onNewBase('', 'own\n', 'theirs\n')).toBe('own\n')
  })
  test('nothing changed on one side', () => {
    expect(onNewBase(base, base, base + 'seven\n')).toBe(base + 'seven\n')
    expect(onNewBase(base, base + 'seven\n', base)).toBe(base + 'seven\n')
  })
})

describe('what happened to lines', () => {
  const before = text('one', 'two', 'three', 'four', 'five')
  const happened = (after: string, start: number, end = start) => whatHappened(changesFromTexts(before, after), start, end)
  test('the same lines, also when they moved', () => {
    expect(happened(before, 2)).toEqual({ kind: 'same', start: 2, end: 2 })
    expect(happened(text('zero') + before, 2, 3)).toEqual({ kind: 'same', start: 3, end: 4 })
  })
  test('changed', () => {
    expect(happened(before.replace('two', 'TWO'), 2)).toEqual({ kind: 'changed', start: 2, end: 2 })
    expect(happened(before.replace('two', 'TWO\nand more'), 2, 4)).toEqual({ kind: 'changed', start: 2, end: 5 })
    expect(happened(before.replace('three', 'in between\nthree'), 2, 3)).toEqual({ kind: 'changed', start: 2, end: 4 })
    expect(happened(before.replace('three\n', ''), 2, 3)).toEqual({ kind: 'changed', start: 2, end: 2 })
  })
  test('removed, with the line that stands there now', () => {
    expect(happened(before.replace('two\nthree\n', ''), 2, 3)).toEqual({ kind: 'removed', start: 2, end: 2 })
    expect(happened(before.replace('two\nthree\n', ''), 3)).toEqual({ kind: 'removed', start: 2, end: 2 })
  })
})

describe('threads that need the user', () => {
  const thread = (id: string, notes: [number, object][], more: Partial<Thread> = {}): Thread => ({ id, resolvable: true, resolved: false, notes: notes.map(([id, author]) => ({ id, author: author as typeof me, body: '', created: '' })), ...more })
  test('a new answer, or changed lines', () => {
    expect(needsYou(thread('a', [[1, me], [2, sam]]), me, [])).toBe(true)
    expect(needsYou(thread('a', [[1, me]], { changed: 2 }), me, [])).toBe(true)
    expect(needsYou(thread('a', [[1, me]]), me, [])).toBe(false)
  })
  test('not after the user answered, also when that still waits for the review', () => {
    expect(needsYou(thread('a', [[1, me], [2, sam], [4, me]], { changed: 3 }), me, [])).toBe(false)
    const answer = (more: object) => [{ id: 'd', kind: 'reply', text: 'Yes', threadId: 'a', state: 'draft', ...more } as Draft]
    expect(needsYou(thread('a', [[1, me], [2, sam]]), me, answer({ pending: true }))).toBe(false)
    expect(needsYou(thread('a', [[1, me], [2, sam]]), me, answer({}))).toBe(true)
  })
  test('not a resolved thread, and not one of somebody else', () => {
    expect(needsYou(thread('a', [[1, me], [2, sam]], { resolved: true }), me, [])).toBe(false)
    expect(needsYou(thread('a', [[1, sam], [2, me], [3, sam]]), me, [])).toBe(false)
  })
  test('in the reading order, then by line, and general threads at the end', () => {
    const at = (newPath: string, start: number) => ({ place: { type: 'text' as const, oldPath: newPath, newPath, side: 'new' as const, start, end: start, head: '' } })
    const list = [thread('general', []), thread('b9', [], at('b', 9)), thread('a1', [], at('a', 1)), thread('b2', [], at('b', 2)), thread('gone', [], at('c', 1))]
    const file = (newPath: string) => ({ oldPath: newPath, newPath, kind: 'changed' as const, tooLarge: false, noLines: false, diff: '' })
    expect(goThrough(list, [file('b'), file('a')]).map((t) => t.id)).toEqual(['b2', 'b9', 'a1', 'gone', 'general'])
  })
})
