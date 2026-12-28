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
    ['that end a line for some programs, and not for Git', [0xd, 0x2028, 0x2029]],
    ['that choose how the letter before it looks', [0xfe00, 0xfe0e, 0xfe0f]],
  ])('%s', (_, codes) => {
    expect(codes.filter((code) => !hasUnseen(`is${at(code)}Paid`)).map((code) => code.toString(16))).toEqual([])
  })
  test.each([
    ['alone in a string', "name === '\u200d'"],
    ['alone in a string, for a variant', "name === '\ufe0f'"],
    ['after the last letter of a name', 'const café\u200c = 1'],
    ['after a letter of another script', 'const цена\u200d = 1'],
    ['between two letters that never join', 'Auf\u200clage'],
    ['twice', 'می\u200c\u200c\u200cخواهم'],
    ['after a digit', 'const row1\ufe0f = 1'],
  ])('a joiner or a variant %s', (_, line) => expect(hasUnseen(line)).toBe(true))
  test.each([
    ['spaces and accents', 'Café\t“één”\u00a0– 3\u202f000 €\r'],
    ['an emoji of more parts', '👩‍👩‍👧 ❤️ 👍🏽 🏴󠁧󠁢󠁥󠁮󠁧󠁿 🇳🇱 1️⃣'],
    ['Arabic and Hebrew, with their marks', 'שלום\u200f (מחיר) می\u200cخواهم'],
    ['Hindi and Thai, with their joiners', 'क्\u200dष ภาษา\u200bไทย'],
    ['a Japanese letter with a variant', '葛\u{e0100}'],
    ['more emoji, and signs with a variant', '❤️\u200d🔥 👁️\u200d🗨️ 🏳️\u200d🌈 👨🏽\u200d💻 🐈\u200d⬛ 🏃🏽\u200d♀️\u200d➡️ ✌🏽 ©\ufe0e ↔\ufe0e →\ufe0e #️⃣ *️⃣'],
  ])('nothing to say about %s', (_, line) => expect(hasUnseen(line)).toBe(false))
  // Words that people write each day. In these languages a joiner or a place to end the line is part of the spelling.
  test.each([
    ['Persian', 'کتاب\u200cهای خوبی می\u200cخوانم. فایل PDF\u200cها از سال\u200c1400، «خانه»\u200cها و ۱۰\u200cتا.'],
    ['Urdu', 'یہ کتاب آپ\u200cکے لیے ہے۔'],
    ['Thai', 'วันนี้\u200bอากาศ\u200bดี\u200bมาก ใช้ React\u200bได้ และ\u200bมี 5\u200bคน (ทดสอบ)'],
    ['Lao', 'ຂ້ອຍ\u200bຮຽນ\u200bພາສາ\u200bລາວ'],
    ['Khmer', 'ខ្ញុំ\u200bចូលចិត្ត\u200bអាន\u200bសៀវភៅ។'],
    ['Burmese', 'မြန်မာ\u200bစာ\u200bဖတ်\u200bသည်။'],
    ['Hindi and Nepali', 'पक्\u200cका रास्ता। उसले काम गर्\u200dयो।'],
    ['Bengali', 'কম্পিউটারের র\u200d্যাম কম।'],
    ['Kannada and Telugu', 'ಸಾಫ್ಟ್\u200cವೇರ್ సాఫ్ట్\u200cవేర్'],
    ['Malayalam and Sinhala', 'അവന്\u200d വന്നു. ශ්\u200dරී ලංකාව'],
    ['Hebrew', 'הקובץ README.md\u200f נשמר.'],
  ])('nothing to say about a sentence in %s', (_, line) => expect(hasUnseen(line)).toBe(false))

  test('only lines that changed count, and the mark at the start of a file does not', () => {
    const old = `\ufeffa\nb${at(0x200b)}\nc\nd\n`
    expect(unseenLines(old, old)).toEqual([])
    expect(unseenLines(old, old.replace('c', `c${at(0x202e)}`).replace('d', 'e'))).toEqual([3])
    expect(unseenLines(undefined, `\ufeffa\nb${at(0x200b)}\nc${at(0x2066)}\n`)).toEqual([2, 3])
    expect(unseenLines(old, undefined)).toEqual([])
    // Changes of more lines, a change that only removes, and lines between them that did not change.
    const [a, b, z] = ['a', 'b', 'z'].map((name) => `${name}${at(0x200b)}`)
    expect(unseenLines([z, 'gone', z, 'c', 'c', z, 'd'].join('\n'), [z, z, a, 'x', b, z, a].join('\n'))).toEqual([3, 5, 7])
    // Windows ends a line with two characters.
    expect(unseenLines('', 'a\r\nb\rc\r\nd\r')).toEqual([2])
  })
})
