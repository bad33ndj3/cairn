/**
 * The heaviest inputs of the rule tests. A rule test checks what comes out of them, on any computer, also a slow or busy one.
 * How long the work takes is a promise about time: `speed.spec.ts` holds it, on a computer that does nothing else.
 */
import type { Files } from './fake-gitlab'
import type { ChangedFile } from '../src/shared/types'

/** A text of 6,000 blocks. Another word gives a text with nothing in common. */
export const manyBlocks = (word: string) => Array.from({ length: 6000 }, (_, i) => `${word} ${i} ${word} ${i * 7}`).join('\n\n')

/** A text of 30,000 lines, and the same text with three changes in every 500 lines. */
export const largeText = (change: (i: number) => string[]) => Array.from({ length: 30_000 }, (_, i) => change(i)).flat().join('\n') + '\n'
export const largeLine = (i: number) => (i % 3 ? `const row_${i} = ${i}` : i % 2 ? '}' : '')
export const largeTexts = () => ({
  before: largeText((i) => [largeLine(i)]),
  after: largeText((i) => (i % 500 === 100 ? [] : i % 500 === 200 ? [largeLine(i), `added(${i})`, '}'] : i % 500 === 301 ? [`changed(${i})`] : [largeLine(i)])),
})

/** What a fast typist looks for in 200 files and 50 merge requests. */
export const typing = {
  files: Array.from({ length: 200 }, (_, i) => `src/parts/part-${i}/send-${i}.ts`),
  recent: Array.from({ length: 50 }, (_, i) => `Send parcels again, take ${i} !${i + 1} gitlab.com/parcels/api-${i}`),
  typed: 'send part 17',
}

export const orderHead = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
export const orderFiles = ['internal/delivery/worker.go', 'docs/plan.md', 'go.sum'].map((path): ChangedFile => ({ oldPath: path, newPath: path, kind: 'changed', tooLarge: false, noLines: false, diff: '@@ -1 +1 @@\n-a\n+b\n' }))
/** Descriptions that are huge or made to be slow to read. Each is a megabyte, so they are made when asked for. */
export function hostileDescriptions(): [string, string][] {
  const size = 1_000_000 // The most that GitLab accepts.
  const fill = (part: string) => part.repeat(Math.ceil(size / part.length))
  const inBlock = (text: string) => `<!-- cairn:v1 head=${orderHead} -->\n${text}\n<!-- /cairn -->`
  return [
    ['many starts without an end', fill('<!-- cairn:v1 -->\n')],
    ['one start with a very long name', `<!-- cairn:v1 head=${fill('a')} -->`],
    ['one start with many spaces', `<!-- cairn:v1${fill(' ')}`],
    ['many fences that never close', fill('```js\n')],
    ['many fences of another length', Array.from({ length: 1400 }, (_, i) => '`'.repeat(1400 - i)).join('a\n')],
    ['only spaces', fill(' ')],
    ['many ends', fill('<!-- /cairn -->\n')],
    ['a step that is one long line of stars', inBlock(`1. ${fill('*')}`)],
    ['a step that is one long line of backticks', inBlock(`1. **high** ${fill('`')}`)],
    ['a step with spaces where the colon should be', inBlock(`1. **high** \`go.sum\`${fill(' \t')}x`)],
    ['a step with very many lines', inBlock(`1. **high** \`go.sum:${fill('1,')}1\`: A.`)],
    ['a step with a very long number', inBlock(`1. **high** \`go.sum:${fill('1')}\`: A.`)],
    ['a path of only colons', inBlock(`1. **high** \`${fill(':')}\`: A.`)],
    ['a very long reason', inBlock(`1. **high** \`go.sum\`: ${fill('a')}`)],
    ['very many steps on one file', inBlock(fill('1. **high** `go.sum:1,2,3`: A.\n'))],
    ['very many steps that cannot be read', inBlock(fill('1.\n'))],
  ]
}

/** Markdown that is too deep, or has too many signs in one sentence, to lay out in full. */
export const oddMarkdown = (): [string, string][] => [
  ['quotes in quotes', '>'.repeat(150) + ' a'],
  ['lists in lists', '- '.repeat(150) + 'a'],
  ['lists in lists, each on a line of its own', Array.from({ length: 300 }, (_, i) => `${'  '.repeat(i)}- a`).join('\n')],
  ['bold in bold', '**a '.repeat(150) + 'a**'.repeat(150)],
  ['signs that open and never close', '*a_ '.repeat(4000)],
  ['the same in a table', `| a |\n| - |\n| ${'*a_ '.repeat(4000)} |`],
  ['brackets', ']'.repeat(8000)],
  ['one paragraph of very many lines', 'some words\n'.repeat(8000).trim()],
]
/** The parser goes through the whole text again for each of these headings, quotes and lists. */
export const manyParts: [string, string][] = [
  ['underlined headings', 'Head\n===\n'.repeat(4000)],
  ['short quotes', '> a\n\n'.repeat(5500)],
  ['short lists in lists', '- a\n  - b\n'.repeat(3600)],
  ['short lists in one item', '- - a\n'.repeat(7500)],
  ['short lists with a line between them', '1. a\n\nb\n\n'.repeat(3600)],
]

/** A line of a megabyte, or a megabyte of short ones, that the rules read with patterns. */
export function longText(size = 1_000_000) {
  const fill = (part: string) => part.repeat(Math.ceil(size / part.length))
  const spaces = fill(' ')
  return {
    logs: [
      ['starts of a section that never end', fill('section_start:1:a')],
      ['one colour with very many codes, that never ends', `\x1b[${fill('31;')}`],
    ],
    specs: [
      ['a heading with many spaces in it', `## a${spaces}b`],
      ['a heading with another sign for a new line', `## ${spaces}a\u2028b`],
      ['a requirement with another sign for a new line', `## ADDED Requirements\n### Requirement:${spaces}a\u2028b`],
      ['a requirement with many spaces in its name', `## ADDED Requirements\n### Requirement: a${spaces}b`],
      ['only spaces below RENAMED', `## RENAMED Requirements\n${spaces}x`],
      ['a new name with many spaces in it', `## RENAMED Requirements\nFROM: ### Requirement: a${spaces}b`],
      ['a removed name with many spaces in it', `## REMOVED Requirements\n- ### Requirement: a${spaces}b`],
    ],
    settings: `title:${spaces}a\u2028b`,
    fences: fill('```a\n'),
  }
}

/** A merge request of 200 files, with 50,000 lines in all. */
export const manyFiles = (): Files => Object.fromEntries(Array.from({ length: 200 }, (_, f) => [
  `src/part${f}/parcel${f}.ts`,
  { new: Array.from({ length: 250 }, (_, i) => `  const parcel${i} = await courier.send({ id: ${f * 1000 + i}, retry: true })\n`).join('') },
]))
