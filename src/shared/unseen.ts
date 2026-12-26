import { changesFromTexts, splitLines, type Change } from './lines'

/**
 * Characters that Unicode calls ignorable: they show nothing, and some turn the order of the text around. The ones that control a terminal.
 * And the ones that end a line for JavaScript or a terminal, but not for Git. So a line of comment can hold code that runs.
 */
const unseen = /[\p{Default_Ignorable_Code_Point}\0-\x08\x0b\x0e-\x1f\x7f-\x9f\u2028\u2029]|\r(?!\n|$)/u
const scripts = (...names: string[]) => names.map((name) => `\\p{scx=${name}}`).join('')
const noSpaces = scripts('Thai', 'Lao', 'Khmer', 'Myanmar')
const joining = scripts('Arabic', 'Syriac', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar', 'Mongolian')
const emoji = '\\p{Extended_Pictographic}\\p{Emoji_Modifier}'
/** Where such a character belongs in normal text. */
const normal = new RegExp([
  // The flag of a part of a country: a black flag with its letters as tags.
  '\\u{1f3f4}[\\u{e0030}-\\u{e007a}]{3,6}\\u{e007f}',
  // A place to end a line, in a language that writes no spaces. The word on one side can be Latin, or a number.
  `(?<=[${noSpaces}])\\u200b|\\u200b(?=[${noSpaces}])`,
  // They choose how a letter joins, in a script where letters join. A Latin word can stand on one side.
  `(?<=[${joining}])[\\u200c\\u200d]|[\\u200c\\u200d](?=[${joining}])`,
  // One emoji of more parts.
  `(?<=[${emoji}\\ufe0f])\\u200d(?=\\p{Extended_Pictographic})`,
  // One variant of the sign before it: an emoji, a digit on a key, an arrow or another sign, or a letter that has variants.
  `(?<=[${emoji}\\u2100-\\u2bff\\p{sc=Han}\\p{sc=Myanmar}])[\\ufe00-\\ufe0f]|(?<=[\\d#*])\\ufe0f(?=\\u20e3)|(?<=\\p{sc=Han})[\\u{e0100}-\\u{e01ef}]|(?<=\\p{sc=Mongolian})[\\u180b-\\u180e]`,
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
  // Both are in the order of the file, so one walk is enough. A large file can have thousands of each.
  let at = 0
  return found.filter((line) => {
    while (at < changed.length && changed[at].new + changed[at].newCount <= line) at++
    return at < changed.length && changed[at].new <= line
  })
}
