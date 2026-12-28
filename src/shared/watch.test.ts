import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { carry, createWatch, keepOrder } from './watch'
import type { Problem } from './types'

describe('when cairn looks', () => {
  let visible: boolean
  let looks: number[]
  let answer: () => Promise<Problem | undefined>
  let start: number
  const offline: Problem = { kind: 'offline', message: '' }
  const watch = () => createWatch(() => (looks.push((Date.now() - start) / 1000), answer()), () => visible)
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)
  beforeEach(() => {
    vi.useFakeTimers()
    start = Date.now()
    ;[visible, looks, answer] = [true, [], async () => undefined]
  })
  afterEach(() => vi.useRealTimers())

  test('every 30 seconds while the window can be seen', async () => {
    watch()
    await pass(95)
    expect(looks).toEqual([30, 60, 90])
  })
  test('not while it is hidden, and at once when it comes back', async () => {
    const w = watch()
    await pass(35)
    visible = false
    w.wake()
    await pass(3600)
    expect(looks).toEqual([30])
    visible = true
    w.wake()
    await pass(1)
    expect(looks).toEqual([30, 3635])
    await pass(30)
    expect(looks).toHaveLength(3)
  })
  test('going away and back all the time does not ask more', async () => {
    const w = watch()
    await pass(30)
    for (let i = 0; i < 40; i++) (w.wake(), await pass(0.1))
    expect(looks).toEqual([30])
    await pass(1.5)
    expect(looks).toEqual([30, 35])
  })
  test('longer after every failure, and normal again after an answer', async () => {
    answer = async () => offline
    const w = watch()
    await pass(1200)
    expect(looks).toEqual([30, 90, 210, 450, 750, 1050])
    answer = async () => undefined
    // There is internet again.
    w.wake()
    await pass(31)
    expect(looks.slice(6)).toEqual([1200, 1230])
  })
  test('never before GitLab wants it, also when the window comes back', async () => {
    answer = async () => ({ kind: 'too-many', message: '', wait: 900 })
    const w = watch()
    await pass(31)
    answer = async () => undefined
    w.wake()
    await pass(890)
    expect(looks).toEqual([30])
    await pass(10)
    expect(looks).toEqual([30, 930])
  })
  test('when GitLab asks for a day, cairn still looks after an hour', async () => {
    answer = async () => ({ kind: 'too-many', message: '', wait: 86_400 })
    watch()
    await pass(31)
    answer = async () => undefined
    await pass(3598)
    expect(looks).toEqual([30])
    await pass(2)
    expect(looks).toEqual([30, 3630])
  })
  test('one at a time, and a look of the user counts too', async () => {
    let end = () => {}
    answer = () => new Promise((done) => (end = () => done(undefined)))
    const w = watch()
    await pass(100)
    w.wake()
    await pass(100)
    expect(looks).toEqual([30])
    end()
    await pass(20)
    w.done()
    await pass(29)
    expect(looks).toEqual([30])
    await pass(1)
    expect(looks).toHaveLength(2)
  })
  test('stops for good, and goes on after a mistake', async () => {
    answer = async () => Promise.reject(new Error('mistake'))
    const w = watch()
    await pass(95)
    expect(looks).toEqual([30, 90])
    w.stop()
    w.wake()
    await pass(600)
    expect(looks).toHaveLength(2)
  })
})

describe('what did not change stays the same object', () => {
  const thread = (id: string, body = 'Why?') => ({ id, notes: [{ id: 1, body }] })
  test('everything the same', () => {
    const before = { threads: [thread('a'), thread('b')], refs: { head: 'x' } }
    expect(carry(before, structuredClone(before))).toBe(before)
  })
  test('only the changed thread is new, also when one before it is gone', () => {
    const before = [thread('a'), thread('b'), thread('c')]
    const after = [thread('b'), thread('c', 'Because.'), thread('d')]
    const now = carry(before, after)
    expect(now).toEqual(after)
    expect(now[0]).toBe(before[1])
    expect(now[1]).not.toBe(before[2])
  })
  test('a name that is also a word of JavaScript', () => {
    const next = Object.fromEntries([['__proto__', {}], ['constructor', { a: 1 }]])
    const now = carry<object>({}, next)
    expect(Object.keys(now)).toEqual(['__proto__', 'constructor'])
    expect(Object.values(now)[0]).toBe(Object.values(next)[0])
    expect(carry<object>(next, structuredClone(next))).toBe(next)
  })
  test('a part that is gone, and a part that is new', () => {
    expect(carry({ a: 1, b: undefined } as object, { a: 1 })).toEqual({ a: 1 })
    expect(Object.keys(carry({ a: 1, b: undefined } as object, { a: 1 }))).toEqual(['a'])
    expect(carry<unknown>({ a: [] }, { a: {} })).toEqual({ a: {} })
    expect(carry<unknown>(null, { a: 1 })).toEqual({ a: 1 })
    expect(carry([1, 2, 3], [1, 2])).toEqual([1, 2])
  })
})

test('a list where everything keeps its number', () => {
  expect(keepOrder([], ['a', 'b'])).toEqual(['a', 'b'])
  expect(keepOrder(['b'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c'])
  expect(keepOrder(['a', 'b', 'c'], ['b', 'c', 'd'])).toEqual(['d', 'b', 'c'])
  expect(keepOrder(['a', 'b', 'c'], ['b', 'c'])).toEqual(['c', 'b'])
  expect(keepOrder(['a', 'b', 'c'], ['a'])).toEqual(['a'])
  expect(keepOrder(['a', 'b'], [])).toEqual([])
})
