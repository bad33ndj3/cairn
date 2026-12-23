import { describe, expect, test } from 'vitest'
import { readDocument } from './blocks'
import { findPin, lineNear, pinOf, sentencesOf } from './pin'
import type { Pin } from './types'

const spec = `# Delivery

### Requirement: Attempt limit
The system SHALL offer a parcel at most 8 times. It SHALL
NOT offer a parcel that is lost.

- One item.
- Another item.

#### Scenario: The courier stays down
- **WHEN** attempt 8 fails
- **THEN** the parcel is marked as failed

#### Scenario: The courier is back
- **WHEN** attempt 2 works
- **THEN** the parcel is on its way
`
const blocks = (text = spec) => readDocument(text).blocks
const at = (words: string) => blocks().findIndex((b) => b.text.includes(words))
const pin = (words: string, picked?: { before: string; words: string }): Pin => {
  const i = at(words)
  return { path: 'spec.md', head: 'a', ...pinOf(blocks(), i, i, picked && [{ block: i, ...picked }])! }
}

describe('what a pin takes', () => {
  test('Pin a scenario: each part of it takes the whole scenario', () => {
    const whole = { kind: 'section', start: 10, end: 12, parts: ['Scenario: The courier stays down', 'WHEN attempt 8 fails', 'THEN the parcel is marked as failed'] }
    for (const words of ['stays down', 'attempt 8', 'marked as failed']) expect(pin(words)).toMatchObject(whole)
  })
  test('Pin a requirement: the heading and its text, without the scenarios', () => {
    expect(pin('Attempt limit')).toMatchObject({ kind: 'section', start: 3, end: 8 })
    expect(pin('Attempt limit').parts).toHaveLength(4)
  })
  test('a paragraph or a list item is on its own', () => {
    expect(pin('Another item')).toMatchObject({ kind: 'blocks', parts: ['Another item.'], start: 8, end: 8, under: { text: 'Requirement: Attempt limit', line: 3 } })
  })
  test('Pin a sentence: selected words become whole sentences, so a "not" stays', () => {
    expect(pin('at most 8', { before: 'The system SHALL offer a parcel at most 8 times. It SHALL\nNOT ', words: 'offer a parcel' }).parts).toEqual(['It SHALL NOT offer a parcel that is lost.'])
    expect(pin('at most 8', { before: 'The system ', words: 'SHALL offer' }).parts).toEqual(['The system SHALL offer a parcel at most 8 times.'])
    // The page shows other words than the block, such as old and new words together.
    expect(pin('at most 8', { before: 'x', words: 'times 9' }).parts).toHaveLength(2)
  })
  test('no text gives no pin', () => {
    expect(pinOf(blocks('---\n'), 0, 0)).toBeUndefined()
    expect(sentencesOf(' \n ')).toEqual([])
  })
})

describe('the same text in another version', () => {
  const now = (from: string, to: string) => blocks(spec.replace(from, to))
  const all = [pin('Attempt limit'), pin('stays down'), pin('Another item'), pin('at most 8', { before: '', words: 'The' })]
  test('it moves along', () => {
    for (const p of all) {
      expect(findPin(p, blocks())).toMatchObject({ start: p.start, end: p.end })
      expect(findPin(p, blocks(spec.replace('# Delivery\n', '# Delivery\n\nNew words.\n')))).toMatchObject({ start: p.start + 2, end: p.end + 2 })
    }
  })
  test('line breaks do not count', () => {
    expect(findPin(all[0], now('SHALL\nNOT', 'SHALL NOT'))).toBeDefined()
  })
  test('Another commit changes the text: one word, more words, or one more THEN', () => {
    expect(findPin(all[3], now('8 times', '80 times'))).toBeUndefined()
    expect(findPin(all[3], now('8 times', '8 times a day'))).toBeUndefined()
    expect(findPin(all[2], now('Another item.', 'Another item. But not today.'))).toBeUndefined()
    expect(findPin(all[1], now('marked as failed', 'marked as failed\n- **AND** nobody hears it'))).toBeUndefined()
    // Another sentence of the same paragraph is not the pinned one.
    expect(findPin(all[3], now('that is lost', 'that is late'))).toBeDefined()
  })
  test('the same words below another heading are another rule, but a new name for the heading is fine', () => {
    const twice = (first: string) => blocks(`## A\n\n${first}\n\n## B\n\nWait 5 minutes.\n`)
    const p: Pin = { path: 'spec.md', head: 'a', ...pinOf(twice('Wait 5 minutes.'), 1, 1)! }
    expect(findPin(p, twice('Wait 5 minutes.'))).toMatchObject({ start: 3 })
    expect(findPin(p, twice('Wait 9 minutes.'))).toBeUndefined()
    expect(findPin(all[2], now('Attempt limit', 'Attempts'))).toMatchObject({ start: 8, under: { text: 'Requirement: Attempts' } })
  })
  test('changed text still has a place: the same line below its heading', () => {
    const later = blocks(spec.replace('# Delivery\n', '# Delivery\n\nNew words.\n').replace('8 times', '9 times'))
    expect(lineNear(all[3], later)).toBe(6)
    expect(lineNear(all[3], blocks('Nothing left.\n'))).toBe(4)
  })
})
