import { describe, expect, test } from 'vitest'
import { matcher } from './find'
import { cut, linesWith } from './search'

const find = (text: string, words: string, room = 500) => linesWith(text, matcher(words)!, room)

describe('lines with the words', () => {
  test('each line once, with its number and every match in it', () => {
    const text = 'const courier = 1\nno match\nCourier and courier\n'
    expect(find(text, 'courier')).toEqual({
      count: 2,
      lines: [
        { line: 1, text: 'const courier = 1', marks: [[6, 13]] },
        { line: 3, text: 'Courier and courier', marks: [[0, 7], [12, 19]] },
      ],
    })
  })
  test('words across lines belong to the first line', () => {
    const { lines, count } = find('the last\n  courier comes\nlast\n', 'last courier')
    expect(count).toBe(1)
    expect(lines).toEqual([{ line: 1, text: 'the last', marks: [[4, 8]] }])
  })
  test('the next line can start with a match', () => {
    expect(find('a parcel\nparcel b\n', 'parcel').lines.map((l) => l.line)).toEqual([1, 2])
  })
  test('the same match as the Cmd+F bar: case, signs and spaces', () => {
    expect(find('İİ COURIER\nstep(1)\nstepx1)\n', 'courier').lines[0].marks).toEqual([[3, 10]])
    expect(find('step(1)\nstepx1)\n', 'step(1)').count).toBe(1)
  })
  test('every line is counted, only some come back', () => {
    const text = Array.from({ length: 900 }, (_, i) => `parcel ${i}`).join('\n')
    const { lines, count } = find(text, 'parcel', 500)
    expect(count).toBe(900)
    expect(lines).toHaveLength(500)
    expect(lines[499].line).toBe(500)
  })
  test('a line break of Windows is not a part of the line', () => {
    expect(find('a parcel\r\nb\r\n', 'parcel').lines).toEqual([{ line: 1, text: 'a parcel', marks: [[2, 8]] }])
  })
})

describe('long lines', () => {
  test('a line of a megabyte is cut around its first match', () => {
    const text = `${'x'.repeat(1_000_000)} courier ${'y'.repeat(1_000_000)}\n`
    const [line] = find(text, 'courier').lines
    expect(line.text).toHaveLength(200)
    expect(line).toMatchObject({ cutBefore: true, cutAfter: true })
    expect(line.text.slice(line.marks[0][0], line.marks[0][1])).toBe('courier')
  })
  test('the start and the end of a line are not cut', () => {
    const start = cut({ line: 1, text: `courier ${'y'.repeat(300)}`, marks: [[0, 7]] })
    expect(start).toMatchObject({ marks: [[0, 7]], cutAfter: true })
    expect(start).not.toHaveProperty('cutBefore')
    const end = cut({ line: 1, text: `${'y'.repeat(300)} courier`, marks: [[301, 308]] })
    expect(end).toMatchObject({ cutBefore: true, marks: [[193, 200]] })
    expect(end).not.toHaveProperty('cutAfter')
  })
  test('never half a character', () => {
    const text = `${'😀'.repeat(150)} courier`
    const line = cut({ line: 1, text, marks: [[301, 308]] })
    expect(line.text.startsWith('\uDE00')).toBe(false)
    expect(line.text.slice(line.marks[0][0], line.marks[0][1])).toBe('courier')
  })
})
