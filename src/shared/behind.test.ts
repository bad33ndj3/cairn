import { describe, expect, test } from 'vitest'
import { behind, behindAfter, behindWords, nextChange, patience, type Age } from './behind'
import { connection } from './connection'
import { listEvery } from './overview'
import { every, pauseAfter } from './watch'

const start = Date.parse('2026-03-04T10:00:00Z')
const checked = new Date(start).toISOString()
const seconds = 1000
const minutes = 60 * seconds
/** The words `after` this many milliseconds since the last good check. */
const review = (after: number, more: Partial<Age> = {}) => behind({ checked, now: start + after, limit: behindAfter.review, ...more })
const list = (after: number, more: Partial<Age> = {}) => behind({ checked, now: start + after, limit: behindAfter.list, ...more })

describe('Behind in the status bar', () => {
  test('up to date: no words, and no words before the first check', () => {
    expect(review(0)).toBe('')
    expect(review(every)).toBe('')
    expect(behind({ now: start, limit: behindAfter.review })).toBe('')
  })

  test('one missed check in a review stays quiet, two do not', () => {
    // A good check, a miss 30 s later, and the next try after the longer wait.
    const firstMiss = every
    const secondTry = firstMiss + pauseAfter(1)
    const thirdTry = secondTry + pauseAfter(2)
    // Until the second try answers, also when it is slow, there are no words.
    expect(review(firstMiss, { failed: true })).toBe('')
    expect(review(secondTry + 20 * seconds, { failed: true })).toBe('')
    expect(secondTry + 20 * seconds).toBeLessThan(behindAfter.review)
    // The second try missed too: the words are there before the third try.
    expect(behindAfter.review).toBeLessThan(thirdTry)
    expect(review(behindAfter.review, { failed: true })).toBe('2 min behind')
    expect(review(thirdTry, { failed: true })).toBe('3 min behind')
  })

  test('the list between two normal checks stays quiet, also when one answer is slow', () => {
    expect(list(listEvery)).toBe('')
    expect(list(listEvery + 30 * seconds)).toBe('')
    // One missed check of the list, and the try after it.
    expect(list(listEvery + pauseAfter(1) + 30 * seconds, { failed: true })).toBe('')
    expect(2 * listEvery).toBeLessThanOrEqual(behindAfter.list)
    expect(list(behindAfter.list - 1)).toBe('')
    expect(list(behindAfter.list)).toBe('10 min behind')
  })

  test('a wait that the service asks for shows at once, and the age joins it after the limit', () => {
    const problem = { kind: 'too-many' as const, message: 'Too many requests.', wait: 3600 }
    expect(connection({ online: true, login: 'in', problem, background: true })).toMatchObject({ tone: 'warn', text: 'GitLab asks cairn to wait.' })
    expect(review(every, { failed: true })).toBe('')
    expect(review(40 * minutes, { failed: true })).toBe('40 min behind')
  })

  test('whole minutes, then hours, then days: never seconds', () => {
    expect(behindWords(2 * minutes)).toBe('2 min behind')
    expect(behindWords(2 * minutes + 59 * seconds)).toBe('2 min behind')
    expect(behindWords(59 * minutes + 59 * seconds)).toBe('59 min behind')
    expect(behindWords(60 * minutes)).toBe('1 h behind')
    expect(behindWords(3 * 60 * minutes + 59 * minutes)).toBe('3 h behind')
    expect(behindWords(24 * 60 * minutes)).toBe('1 d behind')
    expect(behindWords(49 * 60 * minutes)).toBe('2 d behind')
  })

  test('after a hidden window or sleep: the first check gets 10 seconds, then the words appear', () => {
    const away = 3 * 60 * minutes
    const back = start + away
    expect(review(away, { back })).toBe('')
    expect(review(away + patience - 1, { back })).toBe('')
    expect(review(away + patience, { back })).toBe('3 h behind')
    // That check failed: no reason to wait.
    expect(review(away + 2 * seconds, { back, failed: true })).toBe('3 h behind')
    // It answered: up to date.
    expect(behind({ checked: new Date(back + 400).toISOString(), now: back + 500, limit: behindAfter.review, back })).toBe('')
    // Coming back is no excuse later on: a check after the return that is old again shows.
    const later = new Date(back + 1 * seconds).toISOString()
    expect(behind({ checked: later, now: back + 5 * minutes, limit: behindAfter.review, back })).toBe('4 min behind')
  })

  test('a stored version has nothing to wait for', () => {
    expect(review(12 * minutes, { back: start + 12 * minutes, failed: true })).toBe('12 min behind')
  })

  test('the next moment that the words can change', () => {
    const at = (after: number, more: Partial<Age> = {}) => nextChange({ checked, now: start + after, limit: behindAfter.review, ...more })
    expect(nextChange({ now: start, limit: behindAfter.review })).toBeUndefined()
    expect(at(30 * seconds)).toBe(90 * seconds)
    expect(at(2 * minutes + 20 * seconds)).toBe(40 * seconds)
    expect(at(61 * minutes)).toBe(59 * minutes)
    const back = start + 20 * minutes
    expect(at(20 * minutes + 4 * seconds, { back })).toBe(6 * seconds)
    expect(at(20 * minutes + 10 * seconds, { back })).toBe(50 * seconds)
  })
})
