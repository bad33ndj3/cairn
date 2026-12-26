import { describe, expect, test } from 'vitest'
import { hasUnseen, unseenLines } from './unseen'

const at = (code: number) => String.fromCodePoint(code)
describe('Characters that do not read as they are', () => {
  test.each([
    ['that turn the order around', [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]],
    ['that mark a direction', [0x200e, 0x200f, 0x61c]],
    ['without a width', [0xad, 0x34f, 0x180e, 0x200b, 0x200c, 0x200d, 0x2060, 0x2063, 0xfeff]],
    ['that are empty letters', [0x115f, 0x1160, 0x3164, 0xffa0]],
    ['that are tags or choose a variant', [0xe0001, 0xe0061, 0xe0101]],
    ['that control a terminal', [0x0, 0x8, 0x1b, 0x7f, 0x9b]],
  ])('%s', (_, codes) => {
    expect(codes.filter((code) => !hasUnseen(`is${at(code)}Paid`)).map((code) => code.toString(16))).toEqual([])
  })
  test.each([
    ['spaces and accents', 'Café\t“één”\u00a0– 3\u202f000 €\r'],
    ['an emoji of more parts', '👩‍👩‍👧 ❤️ 👍🏽 🏴󠁧󠁢󠁥󠁮󠁧󠁿 🇳🇱 1️⃣'],
    ['Arabic and Hebrew, with their marks', 'שלום\u200f (מחיר) می\u200cخواهم'],
    ['Hindi and Thai, with their joiners', 'क्\u200dष ภาษา\u200bไทย'],
    ['a Japanese letter with a variant', '葛\u{e0100}'],
  ])('nothing to say about %s', (_, line) => expect(hasUnseen(line)).toBe(false))

  test('only lines that changed count, and the mark at the start of a file does not', () => {
    const old = `\ufeffa\nb${at(0x200b)}\nc\nd\n`
    expect(unseenLines(old, old)).toEqual([])
    expect(unseenLines(old, old.replace('c', `c${at(0x202e)}`).replace('d', 'e'))).toEqual([3])
    expect(unseenLines(undefined, `\ufeffa\nb${at(0x200b)}\nc${at(0x2066)}\n`)).toEqual([2, 3])
    expect(unseenLines(old, undefined)).toEqual([])
  })
})
