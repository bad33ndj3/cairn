import { expect, test } from 'vitest'
import { mostParts, partsOf } from './diagram'

const part = { name: 'Shop', x: 0.1, y: 0.2, width: 0.3, height: 0.4 }

test('a part keeps its name and its place', () => {
  expect(partsOf([part])).toEqual([part])
})

test('a name is one short line of text', () => {
  expect(partsOf([{ ...part, name: '  Front\n/close\r\n desk ' }])[0].name).toBe('Front /close desk')
  expect(partsOf([{ ...part, name: 'a'.repeat(5000) }])[0].name).toHaveLength(200)
})

test('what is not a name with a place inside the drawing is left out', () => {
  const wrong = [
    null, 'Shop', 7, [], {}, { ...part, name: '' }, { ...part, name: ' \n ' }, { ...part, name: { toString: () => 'Shop' } }, { ...part, name: ['Shop'] },
    { ...part, x: '0.1' }, { ...part, y: NaN }, { ...part, width: Infinity }, { ...part, height: null }, { ...part, width: 0 }, { ...part, height: -1 }, { ...part, x: 1 },
  ]
  expect(partsOf([...wrong, part])).toEqual([part])
})

test('a place never leaves the drawing', () => {
  expect(partsOf([{ name: 'Shop', x: -2, y: 0.5, width: 9, height: 9 }])).toEqual([{ name: 'Shop', x: 0, y: 0.5, width: 1, height: 0.5 }])
})

test('no list, or a list that is too long, gives no parts', () => {
  for (const list of [undefined, null, 'parts', { length: 1, 0: part }, 7]) expect(partsOf(list)).toEqual([])
  expect(partsOf(Array(mostParts).fill(part))).toHaveLength(mostParts)
  expect(partsOf(Array(mostParts + 1).fill(part))).toEqual([])
})
