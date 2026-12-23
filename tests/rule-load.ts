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

/** A merge request of 200 files, with 50,000 lines in all. */
export const manyFiles = (): Files => Object.fromEntries(Array.from({ length: 200 }, (_, f) => [
  `src/part${f}/parcel${f}.ts`,
  { new: Array.from({ length: 250 }, (_, i) => `  const parcel${i} = await courier.send({ id: ${f * 1000 + i}, retry: true })\n`).join('') },
]))
