import { describe, expect, test } from 'vitest'
import type { ChangedFile } from './types'
import { lookup } from './table'
import { changedLines, countViewed, nextUnread, viewState, withMarks } from './viewed'

const refs = (head: string, base = 'base') => ({ head, base, start: base })
const file = (print?: string): ChangedFile => ({ oldPath: 'a', newPath: 'a', kind: 'changed', tooLarge: false, noLines: false, diff: '', print })

describe('the fingerprint of a file', () => {
  const diff = '@@ -10,3 +10,3 @@ func a\n same\n-old\n+new\n same\n'
  test('Rebase without changes: other line numbers and other lines around it', () => {
    expect(changedLines('@@ -90,4 +95,4 @@ func b\n other\n-old\n+new\n same\n text\n')).toBe(changedLines(diff))
  })
  test('a changed line gives another one', () => {
    expect(changedLines(diff.replace('+new', '+newer'))).not.toBe(changedLines(diff))
    expect(changedLines(diff.replace('-old', ' old'))).not.toBe(changedLines(diff))
    expect(changedLines(`${diff}\\ No newline at end of file\n`)).not.toBe(changedLines(diff))
  })
  test('a diff without lines has none', () => {
    for (const none of ['', 'Binary files a/x.png and b/x.png differ\n', '--- a\n+++ b\n']) expect(changedLines(none)).toBe('')
  })
})

describe('Viewed files', () => {
  const mark = { head: 'one', base: 'base', print: 'p' }
  test('Rebase without changes', () => expect(viewState(mark, file('p'), refs('two', 'other'))).toBe('viewed'))
  test('File changed after viewing', () => expect(viewState(mark, file('q'), refs('two'))).toBe('changed'))
  test('a new file that becomes a program after viewing, and a mark that an older cairn made without the mode', () => {
    const now = { ...file('p'), mode: '100755' }
    expect(viewState({ ...mark, mode: '100644' }, now, refs('two'))).toBe('changed')
    expect(viewState({ ...mark, mode: '100755' }, now, refs('two'))).toBe('viewed')
    expect(viewState(mark, now, refs('two'))).toBe('viewed')
    expect(viewState({ ...mark, mode: '100644' }, file('p'), refs('two'))).toBe('viewed')
  })
  test('in the same version no fingerprint is needed, in another version it is', () => {
    expect(viewState({ head: 'one', base: 'base' }, file(), refs('one'))).toBe('viewed')
    expect(viewState({ head: 'one', base: 'base' }, file(), refs('two'))).toBe('changed')
    expect(viewState({ head: 'one', base: 'base' }, file(), refs('one', 'other'))).toBe('changed')
    expect(viewState(undefined, file('p'), refs('one'))).toBeUndefined()
  })
  const next = (viewed: string, current?: string) => nextUnread(['a', 'b', 'c', 'd'], (p) => viewed.includes(p), current)
  test('Viewed and next', () => expect(next('abc', 'b')).toBe('d'))
  test('Earlier file left unread', () => expect(next('bd', 'd')).toBe('a'))
  test('no file is left', () => expect(next('abcd', 'd')).toBeUndefined())
  test('from the conversation, the first one', () => expect(next('a')).toBe('b'))
  test('Reading progress: a mark on a file that changed does not count', () => {
    const files = ['a', 'b', 'c'].map((name) => ({ ...file('p'), oldPath: name, newPath: name }))
    expect(countViewed({ a: { head: 'one', base: 'base' }, b: { head: 'old', base: 'base', print: 'q' }, gone: { head: 'one', base: 'base' } }, files, refs('one'))).toBe(1)
  })
  test('File with the name of a word of JavaScript: it has the marks that the user gave it, and no other', () => {
    const names = ['constructor', 'toString', '__proto__', 'a']
    const files = names.map((name) => ({ ...file(), oldPath: name, newPath: name }))
    for (const name of names) expect(lookup({}, name)).toBeUndefined()
    expect(countViewed({}, files, refs('one'))).toBe(0)
    const all = withMarks({}, names, () => mark)
    expect(Object.keys(all).sort()).toEqual([...names].sort())
    expect(countViewed(all, files, refs('one'))).toBe(4)
    const less = withMarks(all, ['__proto__', 'constructor'], () => undefined)
    expect(Object.keys(less).sort()).toEqual(['a', 'toString'])
    expect(countViewed(less, files, refs('one'))).toBe(2)
    expect(Object.keys(all)).toHaveLength(4)
  })
})
