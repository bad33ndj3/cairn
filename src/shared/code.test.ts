import { describe, expect, test } from 'vitest'
import { countLines, findLine, hunksOf, linesAround, patchOf, pickLines, rowsOf, showMore, viewOf } from './code'
import { changesFromDiff, changesFromTexts, splitLines } from './lines'
import type { ChangedFile } from './types'

const file = (more: Partial<ChangedFile>): ChangedFile => ({ oldPath: 'a.ts', newPath: 'a.ts', kind: 'changed', tooLarge: false, noLines: false, diff: '@@ -1 +1 @@\n-a\n+b\n', ...more })
/** 100 lines. Line 40 changed, and two lines came in after line 60. */
const before = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`)
const after = [...before.slice(0, 39), 'line forty', ...before.slice(40, 60), 'new a', 'new b', ...before.slice(60)]
const text = (lines: string[]) => lines.join('\n') + '\n'
const changes = changesFromTexts(text(before), text(after))
const hunks = (shown: [number, number][] = []) => hunksOf(changes, before.length, after.length, shown)
const spans = (shown?: [number, number][]) => hunks(shown).hunks.map((h) => [h.new, h.new + h.newCount - 1])
const hidden = (shown?: [number, number][]) => hunks(shown).gaps.map((g) => g && [g.new, g.new + g.count - 1])

describe('what to show for a file', () => {
  test('Binary file', () => expect(viewOf(file({ diff: 'Binary files a/x.png and b/x.png differ\n' }))).toBe('binary'))
  test('Too large', () => expect(viewOf(file({ tooLarge: true, noLines: true, diff: '' }))).toBe('too-large'))
  test('Generated file: marked by GitLab, or a known lock file', () => {
    expect(viewOf(file({ generated: true }))).toBe('generated')
    expect(viewOf(file({ newPath: 'web/package-lock.json' }))).toBe('generated')
    expect(viewOf(file({ newPath: 'go.sum' }))).toBe('generated')
    expect(viewOf(file({ newPath: 'src/block.ts' }))).toBe('lines')
  })
  test('Only moved', () => expect(viewOf(file({ kind: 'renamed', noLines: true, diff: '' }))).toBe('moved'))
  test('only another mode', () => expect(viewOf(file({ diff: '', modes: ['100644', '100755'] }))).toBe('mode'))
  test('a file that GitLab leaves out without saying why is still compared', () => expect(viewOf(file({ diff: '' }))).toBe('lines'))
  test('the number of changed lines', () => expect(countLines(changesFromDiff('@@ -1,3 +1,2 @@\n a\n-b\n-c\n+d\n'))).toEqual({ added: 1, removed: 2 }))
})

describe('which lines are on the page', () => {
  test('three lines around each change', () => {
    expect(spans()).toEqual([[37, 43], [58, 65]])
    expect(hidden()).toEqual([[1, 36], [44, 57], [66, 102]])
  })
  test('Show lines above: ten more lines, and only there', () => {
    expect(showMore(hunks().gaps[0]!, 'above')).toEqual([27, 36])
    expect(spans([[27, 36]])).toEqual([[27, 43], [58, 65]])
    expect(showMore(hunks([[27, 36]]).gaps[0]!, 'above')).toEqual([17, 26])
  })
  test('below a change, and all of it', () => {
    expect(showMore(hunks().gaps[1]!, 'below')).toEqual([44, 53])
    expect(spans([[44, 53]])).toEqual([[37, 53], [58, 65]])
    expect(spans([[44, 57]])).toEqual([[37, 65]])
    expect(spans([[1, 102]])).toEqual([[1, 102]])
    expect(hidden([[1, 102]])).toEqual([undefined, undefined])
  })
  test('a short gap gives what it has', () => expect(showMore({ old: 1, new: 1, count: 4 }, 'above')).toEqual([1, 4]))
  test('lines far from a change stand on their own, with a gap at both sides', () => {
    expect(spans([linesAround(80, 80)])).toEqual([[37, 43], [58, 65], [77, 83]])
    expect(hidden([linesAround(80, 80)])).toEqual([[1, 36], [44, 57], [66, 76], [84, 102]])
  })
  test('lines that already stand around a change never hide the others', () => expect(spans([[39, 39], [42, 42]])).toEqual([[37, 43], [58, 65]]))
  test('one hidden line is not worth a button', () => expect(spans([[44, 56]])).toEqual([[37, 65]]))
  test('a new, a deleted and an empty file', () => {
    expect(hunksOf(changesFromTexts('', 'a\nb\n'), 0, 2, [])).toMatchObject({ hunks: [{ old: 1, oldCount: 0, new: 1, newCount: 2 }], gaps: [undefined, undefined] })
    expect(hunksOf(changesFromTexts('a\nb\n', ''), 2, 0, [])).toMatchObject({ hunks: [{ old: 1, oldCount: 2, newCount: 0 }], gaps: [undefined, undefined] })
    expect(hunksOf([], 0, 0, [])).toEqual({ hunks: [], gaps: [undefined] })
  })
  test('a file without changed lines can still be read', () => {
    expect(hunksOf([], 5, 5, [])).toEqual({ hunks: [], gaps: [{ old: 1, new: 1, count: 5 }] })
    expect(hunksOf([], 5, 5, [[1, 5]]).hunks).toMatchObject([{ new: 1, newCount: 5, old: 1, oldCount: 5 }])
  })
})

describe('rows and the patch for the library', () => {
  const rows = rowsOf(hunks().hunks, before, after)
  test('every row has the numbers of GitLab', () => {
    expect(rows.slice(2, 6)).toEqual([
      { kind: 'same', side: 'new', old: 39, new: 39, text: 'line 39', pair: 2 },
      { kind: 'removed', side: 'old', old: 40, new: null, text: 'line 40', pair: 3 },
      { kind: 'added', side: 'new', old: null, new: 40, text: 'line forty', pair: 3 },
      { kind: 'same', side: 'new', old: 41, new: 41, text: 'line 41', pair: 4 },
    ])
    expect(rows[rows.length - 1]).toMatchObject({ old: 63, new: 65 })
  })
  test('the patch reads back as the same changes', () => {
    const patch = patchOf('a.ts', hunks().hunks, text(before), text(after))
    expect(patch).toContain('--- a/a.ts\n+++ b/a.ts\n@@ -37,7 +37,7 @@\n line 37\n')
    expect(changesFromDiff(patch)).toEqual(changes)
  })
  test('the diff of GitLab goes first, also where we would split it another way', () => {
    // Both are right for these texts. GitLab says that the first `x` is new.
    const own = changesFromDiff('@@ -1,2 +1,3 @@\n+x\n x\n y\n')
    expect(changesFromTexts('x\ny\n', 'x\nx\ny\n')).not.toEqual(own)
    const { hunks } = hunksOf(own, 2, 3, [])
    expect(rowsOf(hunks, ['x', 'y'], ['x', 'x', 'y']).map((r) => [r.kind, r.old, r.new])).toEqual([['added', null, 1], ['same', 1, 2], ['same', 2, 3]])
    expect(changesFromDiff(patchOf('a', hunks, 'x\ny\n', 'x\nx\ny\n'))).toEqual(own)
  })
  test('no line feed at the end', () => {
    const c = changesFromTexts('a\nb', 'a\nb\n')
    const patch = patchOf('a', hunksOf(c, 2, 2, []).hunks, 'a\nb', 'a\nb\n')
    expect(patch).toContain('-b\n\\ No newline at end of file\n+b\n')
    expect(splitLines(patch)).toHaveLength(7)
  })
})

describe('which lines a comment is about', () => {
  const rows = rowsOf(hunks().hunks, before, after)
  const at = (kind: string, line: number) => rows.findIndex((r) => r.kind === kind && (r.new ?? r.old) === line)
  test('Removed line: the old version', () => expect(pickLines(rows, at('removed', 40), at('removed', 40))).toEqual({ side: 'old', start: 40, end: 40 }))
  test('an added and an unchanged line: the new version', () => {
    expect(pickLines(rows, at('added', 40), at('same', 43))).toEqual({ side: 'new', start: 40, end: 43 })
    expect(pickLines(rows, at('same', 42), at('same', 41))).toEqual({ side: 'new', start: 41, end: 42 })
  })
  test('removed lines with unchanged lines around them: the old version', () => expect(pickLines(rows, at('same', 38), at('removed', 40))).toEqual({ side: 'old', start: 38, end: 40 }))
  test('from a removed to an added line: the new version, without the removed line', () => expect(pickLines(rows, at('removed', 40), at('same', 41))).toEqual({ side: 'new', start: 40, end: 41 }))
  test('over a whole change: the new version', () => expect(pickLines(rows, at('same', 39), at('same', 42))).toEqual({ side: 'new', start: 39, end: 42 }))
  test('Side by side: the side where it started', () => {
    expect(pickLines(rows, at('same', 39), at('same', 42), 'old')).toEqual({ side: 'old', start: 39, end: 42 })
    expect(pickLines(rows, at('removed', 40), at('same', 42), 'new')).toEqual({ side: 'new', start: 40, end: 42 })
  })
  test('a comment never covers lines that are not on the page', () => expect(pickLines(rows, at('same', 43), at('same', 59))).toEqual({ side: 'new', start: 58, end: 59 }))
})

describe('the same line in another version', () => {
  const place = { path: 'a', side: 'new' as const, startLine: 2, endLine: 2, textOffset: 1, quote: 'bc', top: 0 }
  test('the same text stays', () => expect(findLine(['x', 'abc', 'y'], place)).toMatchObject({ startLine: 2, textOffset: 1 }))
  test('moved text is found, as near as possible', () => expect(findLine(['abc', 'x', 'y', 'zabc'], place)).toMatchObject({ startLine: 1, textOffset: 1 }))
  test('text that is gone: the same number, or the last line', () => {
    expect(findLine(['x', 'y', 'z'], place)).toMatchObject({ startLine: 2, textOffset: 0 })
    expect(findLine(['x'], place)).toMatchObject({ startLine: 1, textOffset: 0 })
    expect(findLine([], place)).toBeUndefined()
  })
})
