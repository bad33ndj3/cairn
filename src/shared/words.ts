/** The three words that differ between services. Every other word of cairn is the same for all of them. */
export type Words = {
  /** The name of the service. */
  name: string
  /** What is reviewed, in the middle of a sentence. With an "s" it is more than one. */
  thing: string
  /** The sign before its number. */
  sign: string
}

/** The words by service. A text takes them from here, and scripts/ratchet.mjs counts the texts that do not. */
export const wordsOf = {
  gitlab: { name: 'GitLab', thing: 'merge request', sign: '!' },
} satisfies Record<string, Words>

/** For the start of a sentence, a heading or a button. */
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
