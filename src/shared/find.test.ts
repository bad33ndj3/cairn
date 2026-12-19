import { describe, expect, test } from 'vitest'
import type { Words } from './compare'
import { countUnits, firstFrom, hitsIn, matcher, matchAt, numberOf, partsOf, type Unit } from './find'

const hits = (text: string | Words[], words: string) => hitsIn(text, matcher(words)!).map((h) => [h.view, h.start, h.end])

describe('matches in a text', () => {
  test('upper and lower case are the same, also when a letter gets longer in lower case', () => {
    expect(hits('Retry, retry and RETRY', 'retry')).toEqual([['new', 0, 5], ['new', 7, 12], ['new', 17, 22]])
    // In lower case, this letter is two characters.
    expect(hits('İİ courier', 'COURIER')).toEqual([['new', 3, 10]])
  })
  test('a space also finds a line break', () => {
    expect(hits('the last\n  courier', 'last courier')).toEqual([['new', 4, 18]])
  })
  test('signs are only signs', () => {
    expect(hits('step(1) step[1] a.b axb', 'step(1)')).toEqual([['new', 0, 7]])
    expect(hits('a.b axb', 'a.b')).toEqual([['new', 0, 3]])
    expect(hits('C:\\parcels {x} $1 a/b-c', '\\parcels {x} $1 a/b-c')).toHaveLength(1)
  })
  test('nothing to look for', () => {
    expect(matcher('')).toBeUndefined()
    expect(matcher('  ')).toBeUndefined()
  })
})

describe('old and new words of one block', () => {
  const words: Words[] = [{ text: 'at most ', change: 'same' }, { text: '5', change: 'removed' }, { text: '8', change: 'new' }, { text: ' times a day', change: 'same' }]
  test('both sides are read apart', () => {
    expect(hits(words, '8 times')).toEqual([['new', 8, 15]])
    expect(hits(words, '5 times')).toEqual([['old', 8, 15]])
    expect(hits(words, '58')).toEqual([])
  })
  test('the same text counts once', () => {
    expect(hits(words, 'times')).toEqual([['new', 10, 15]])
  })
  test('a match is cut into the parts it stands on', () => {
    const [old] = hitsIn(words, matcher('most 5 times')!)
    expect(partsOf(words, old)).toEqual([{ index: 0, from: 3, to: 8 }, { index: 1, from: 0, to: 1 }, { index: 3, from: 0, to: 6 }])
  })
})

describe('matches on a page', () => {
  const units: Unit[] = [{ key: 'a', text: 'one two one' }, { key: 'b', text: 'two' }, { key: 'c', text: 'one' }]
  const total = (list: Unit[], words: string) => countUnits(list, matcher(words)!)
  test('the number of a match, and back', () => {
    const find = matcher('one')!
    expect(countUnits(units, find)).toBe(3)
    expect([1, 2, 3].map((n) => matchAt(units, n))).toEqual([{ key: 'a', k: 0 }, { key: 'a', k: 1 }, { key: 'c', k: 0 }])
    expect(matchAt(units, 4)).toBeUndefined()
    expect(numberOf(units, { key: 'c', k: 0 })).toBe(3)
    expect(numberOf(units, { key: 'c', k: 1 })).toBeUndefined()
    expect(numberOf(units, { key: 'gone', k: 0 })).toBeUndefined()
  })
  test('the first match from a place, and around the end', () => {
    const find = matcher('one')!
    countUnits(units, find)
    expect(firstFrom(units, find, { key: 'a', start: 1 })).toBe(2)
    expect(firstFrom(units, find, { key: 'b', start: 0 })).toBe(3)
    expect(firstFrom(units, find, undefined)).toBe(1)
    expect(firstFrom(units.slice(0, 2), find, { key: 'b', start: 0 })).toBe(1)
    expect(firstFrom(units, find, { key: 'gone', start: 0 })).toBe(1)
  })
  test('Refresh while searching: a new unit before it changes only the number', () => {
    expect(total(units, 'one')).toBe(3)
    const more = [{ key: 'new', text: 'one' }, ...units]
    expect(total(more, 'one')).toBe(4)
    expect(numberOf(more, { key: 'c', k: 0 })).toBe(4)
  })
  test('other words are counted again', () => {
    expect(total(units, 'one')).toBe(3)
    expect(total(units, 'two')).toBe(2)
  })
})
