import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { changesFromDiff, changesFromTexts, linePairs, moveLines, nearNew, splitLines, textFromDiff, type Change } from './lines'
import { largeTexts } from '../../tests/rule-load'

const folder = mkdtempSync(join(tmpdir(), 'cairn-lines-'))
/** The diff that Git itself makes. GitLab uses the same one. */
function gitDiff(before: string, after: string) {
  writeFileSync(join(folder, 'a'), before)
  writeFileSync(join(folder, 'b'), after)
  const out = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', 'a', 'b'], { cwd: folder, encoding: 'utf8' }).stdout
  return out.slice(out.indexOf('@@'))
}
const doc = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i + 1}\n`)

describe('the new text from the old one and the diff', () => {
  const long = doc(40).join('')
  test.each([
    ['a changed line', long, long.replace('Line 20\n', 'Twenty\nmore\n')],
    ['two far changes, also in the first and last line', long, long.replace('Line 1\n', '').replace('Line 40', 'Last')],
    ['a new file', '', 'One\nTwo\n'],
    ['no line feed at the end', '', 'One\nTwo'],
    ['the line feed at the end goes', 'One\nTwo\n', 'One\nTwo'],
    ['the line feed at the end comes', 'One\nTwo', 'One\nTwo\n'],
    ['the old text has none, far from the change', long + 'End', `New\n${long}End`],
    ['everything goes', 'One\n', ''],
    ['nothing changes', long, long],
  ])('%s', (_, before, after) => {
    expect(textFromDiff(before, before === after ? '' : gitDiff(before, after))).toBe(after)
  })
  test('a diff of another text gives nothing', () => {
    expect(textFromDiff(long.replace('Line 19', 'x'), gitDiff(long, long.replace('Line 20', 'Twenty')))).toBeUndefined()
    expect(textFromDiff('', gitDiff(long, long.replace('Line 20', 'Twenty')))).toBeUndefined()
  })
})

describe('pairs from a diff of Git', () => {
  const before = doc(60)
  const after = [...before]
  after.splice(39, 2) // removes lines 40 and 41
  after.splice(19, 1, 'Twenty\n', 'and more\n') // changes line 20 into two lines
  after.splice(4, 0, 'A new line\n') // before line 5
  const pairs = linePairs(changesFromDiff(gitDiff(before.join(''), after.join(''))))

  test.each([
    ['above', 4, 4, 4],
    ['added', 5, null, 5],
    ['right below the first', 6, 5, 6],
    ['between', 15, 14, 15],
    ['changed', 21, null, 21],
    ['changed, second line', 22, null, 22],
    ['below two changes', 30, 28, 30],
    ['right above the removed lines', 41, 39, 41],
    ['below all', 42, 42, 42],
    ['last', 60, 60, 60],
  ])('%s', (_, line, old, now) => expect(pairs.atNew(line)).toMatchObject({ old, new: now }))

  test('removed and unchanged old lines', () => {
    expect(pairs.atOld(40)).toEqual({ old: 40, new: null, oldPos: 40, newPos: 42 })
    expect(pairs.atOld(20)).toEqual({ old: 20, new: null, oldPos: 20, newPos: 21 })
    expect(pairs.atOld(42)).toMatchObject({ old: 42, new: 42 })
    expect(pairs.atNew(21).oldPos).toBe(21)
  })
})

test('new and empty files', () => {
  expect(changesFromDiff('@@ -0,0 +1,3 @@\n+a\n+b\n+c\n')).toEqual([{ old: 1, oldCount: 0, new: 1, newCount: 3 }])
  expect(changesFromDiff('@@ -1,2 +0,0 @@\n-a\n-b\n')).toEqual([{ old: 1, oldCount: 2, new: 1, newCount: 0 }])
  expect(changesFromTexts('', 'a\nb\n')).toEqual([{ old: 1, oldCount: 0, new: 1, newCount: 2 }])
  expect(changesFromDiff('')).toEqual([])
  expect(linePairs([]).atNew(7)).toMatchObject({ old: 7, new: 7 })
})
test('text that looks like a diff header, and a missing line feed', () => {
  const before = '-- a\n@@ -1 +1 @@\nsame\nend'
  const after = '-- b\n@@ -1 +1 @@\nsame\nend\n'
  expect(changesFromDiff(gitDiff(before, after))).toEqual(changesFromTexts(before, after))
})

test('our own comparison agrees with Git in 60 series of random edits', () => {
  // A small fixed random series, so a failure can be repeated.
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  let [lines, different] = [0, 0]
  for (let round = 0; round < 60; round++) {
    const before: string[] = []
    for (let i = 0; i < 80; i++) before.push(i % 2 ? '\n' : `Paragraph ${i} about parcel ${random(1000)}.\n`)
    const after = [...before]
    for (let i = 0; i < 4; i++) {
      const at = random(after.length / 2) * 2
      const what = random(3)
      if (what === 0) after.splice(at, 0, `Added ${random(1000)}\n`, '\n')
      if (what === 1) after.splice(at, 2)
      if (what === 2) after[at] = `Edited ${random(1000)}\n`
    }
    const [x, y] = [before.join(''), after.join('')]
    const git = linePairs(changesFromDiff(gitDiff(x, y)))
    const own = linePairs(changesFromTexts(x, y))
    const [a, b] = [splitLines(x), splitLines(y)]
    b.forEach((line, i) => {
      const pair = own.atNew(i + 1)
      // A pair is always the same text on both sides.
      if (pair.old !== null) expect(a[pair.old - 1]).toBe(line)
      lines++
      if (line && pair.old !== git.atNew(i + 1).old) different++
    })
  }
  // Two comparisons can both be right. That is why the diff of GitLab goes first when there is one.
  expect(lines).toBeGreaterThan(4000)
  expect(different).toBeLessThanOrEqual(1)
}, 20_000)

test('lines of an older version find their new place, unless they changed', () => {
  const changes = changesFromTexts('a\nb\nc\nd\ne\n', 'new\na\nb\nX\nd\ne\n')
  expect(moveLines(changes, 1, 2)).toEqual({ start: 2, end: 3 })
  expect(moveLines(changes, 3, 3)).toBeUndefined()
  expect(moveLines(changes, 2, 4)).toBeUndefined()
  expect(moveLines(changes, 4, 5)).toEqual({ start: 5, end: 6 })
  expect(moveLines(changesFromTexts('a\nb\n', 'a\nnew\nb\n'), 1, 2)).toBeUndefined()
})

test('the new line nearest to an old one', () => {
  const changes = changesFromTexts('a\nb\nc\nd\ne\nf\n', 'a\nB\nC\ne\n')
  expect([1, 2, 3, 4, 5, 6].map((n) => nearNew(changes, n))).toEqual([1, 2, 3, 3, 4, 5])
})

describe('A very large text', () => {
  const apply = (before: string, after: string, changes: Change[]) => {
    const [a, b] = [splitLines(before), splitLines(after)]
    for (const c of [...changes].reverse()) a.splice(c.old - 1, c.oldCount, ...b.slice(c.new - 1, c.new - 1 + c.newCount))
    return a.join('\n') + '\n'
  }
  test('every change stands at its own place, and together they give the new text', () => {
    // How long it takes: "the rules" in tests/speed.spec.ts.
    const { before, after } = largeTexts()
    const changes = changesFromTexts(before, after)
    // Three places in every 500 lines. Some fall next to lines that repeat, and then Git also makes two parts of one.
    expect(changes.length).toBeGreaterThanOrEqual(180)
    expect(changes.length).toBeLessThan(220)
    expect(apply(before, after, changes)).toBe(after)
  })
  test('nothing in common, moved parts and lines that repeat', () => {
    const all = Array.from({ length: 12_000 }, (_, i) => `line ${i % 7000}`)
    const moved = [...all.slice(6000), ...all.slice(0, 6000)]
    for (const [a, b] of [[all, all.map((l) => `${l}!`)], [all, moved], [moved, all]]) expect(apply(a.join('\n') + '\n', b.join('\n') + '\n', changesFromTexts(a.join('\n') + '\n', b.join('\n') + '\n'))).toBe(b.join('\n') + '\n')
  })
})
