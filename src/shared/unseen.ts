import { changesFromTexts, splitLines, type Change } from './lines'

/** Characters that Unicode calls ignorable: they show nothing, and some turn the order of the text around. And the ones that control a terminal. */
const unseen = /[\p{Default_Ignorable_Code_Point}\0-\x08\x0b\x0e-\x1f\x7f-\x9f]/u
/** Where such a character belongs in normal text. */
const normal = new RegExp([
  // The flag of a part of a country: a black flag with its letters as tags.
  '\\u{1f3f4}[\\u{e0030}-\\u{e007a}]{3,6}\\u{e007f}',
  // A place to end a line, in a language that writes no spaces.
  '(?<=[\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}])\\u200b',
  // They join letters or emoji, but never Latin letters.
  '(?<!\\w)[\\u200c\\u200d](?!\\w)',
  // One variant of the character before it.
  '(?<![\\ufe00-\\ufe0f])[\\ufe00-\\ufe0f](?![\\ufe00-\\ufe0f])|(?<=\\p{sc=Han})[\\u{e0100}-\\u{e01ef}]|(?<=\\p{sc=Mongolian})[\\u180b-\\u180e]',
].join('|'), 'gu')
const marks = /[\u061c\u200e\u200f]/g
const rightToLeft = /[\p{sc=Arabic}\p{sc=Hebrew}\p{sc=Syriac}\p{sc=Thaana}]/u

/** Whether a line or a name has characters that a reader cannot see, or that make it read in another order. */
export function hasUnseen(text: string) {
  if (!unseen.test(text)) return false
  const rest = text.replace(normal, '')
  const unmarked = rest.replace(marks, '')
  return unseen.test(rightToLeft.test(unmarked) ? unmarked : rest)
}

/** The changed lines with such characters, as numbers of the new version. */
export function unseenLines(before: string | undefined, after: string | undefined, changes?: Change[]): number[] {
  // A mark at the start of a file only says how the file was written.
  const text = (after ?? '').replace(/^\ufeff/, '')
  // Almost no file has them, and comparing takes time.
  if (!unseen.test(text)) return []
  const found = splitLines(text).flatMap((line, i) => (hasUnseen(line) ? [i + 1] : []))
  if (!found.length) return found
  const changed = changes ?? changesFromTexts(before ?? '', after ?? '')
  return found.filter((line) => changed.some((c) => c.new <= line && line < c.new + c.newCount))
}
