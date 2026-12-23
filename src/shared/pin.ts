/** The text that a reviewer pins above the code: how much of a page it takes, and where it stands in another version. */
import type { Block } from './blocks'
import type { Pin } from './types'

/** More does not fit in a strip of a few lines, and nobody remembers it as one rule. */
export const pinLimit = 2000

const line = (text: string) => text.replace(/\s+/g, ' ').trim()
const bare = (text: string) => text.replace(/\s+/g, '')
const isHeading = (block: Block | undefined) => block?.node.type === 'heading'
const segments = new Intl.Segmenter('en', { granularity: 'sentence' })

export const sentencesOf = (text: string) => [...segments.segment(line(text))].map((s) => s.segment.trim()).filter(Boolean)

/** The words that the user selected in a block, and what stands before them there. */
export type Picked = { block: number; before: string; words: string }

/** Whole sentences only: half a sentence can lose its "not". When the words on the page are not the words of the block, all of it. */
function chosenSentences(text: string, { before, words }: Picked) {
  const [from, own, all] = [bare(before).length, bare(words), sentencesOf(text)]
  if (!bare(text).startsWith(own, from)) return all
  let end = 0
  return all.filter((sentence) => {
    const start = end
    end += bare(sentence).length
    return end > from && start < from + own.length
  })
}

const headingAt = (blocks: Block[], at: number) => {
  while (at >= 0 && !isHeading(blocks[at])) at--
  return at < 0 ? undefined : at
}
const headingText = (block: Block) => line(block.text).slice(0, 500)
const under = (blocks: Block[], at: number): Pick<Pin, 'under'> => {
  const heading = headingAt(blocks, at)
  return heading === undefined ? {} : { under: { text: headingText(blocks[heading]), line: blocks[heading].start } }
}

/**
 * What the user pins, from `from` to `to` in the shown blocks of a page.
 * A heading takes its own text along, up to the next heading. Every part of a scenario takes the whole scenario: a THEN without its WHEN says little.
 */
export function pinOf(blocks: Block[], from: number, to: number, picked?: Picked[]): Pick<Pin, 'kind' | 'parts' | 'start' | 'end' | 'under'> | undefined {
  let kind: Pin['kind'] = picked ? 'sentences' : 'blocks'
  if (!picked && from === to) {
    const heading = headingAt(blocks, from)
    if (heading !== undefined && (heading === from || /^scenario:/i.test(line(blocks[heading].text)))) {
      kind = 'section'
      from = to = heading
      while (blocks[to + 1] && !isHeading(blocks[to + 1])) to++
    }
  }
  const parts = picked ? picked.flatMap((p) => chosenSentences(blocks[p.block].text, p)) : blocks.slice(from, to + 1).map((b) => line(b.text))
  if (!parts.some(Boolean)) return
  return { kind, parts, start: blocks[from].start, end: blocks[to].end, ...under(blocks, from) }
}

const nearest = <T>(list: T[], far: (one: T) => number) => list.reduce<T | undefined>((best, one) => (best === undefined || far(one) < far(best) ? one : best), undefined)

/** Where the pinned text stands in these blocks, word for word. Undefined when it changed, grew or went away. */
export function findPin(pin: Pin, all: Block[]): Pick<Pin, 'start' | 'end' | 'under'> | undefined {
  const blocks = all.filter((b) => !b.hidden)
  const units = blocks.flatMap((b, at) => (pin.kind === 'sentences' ? sentencesOf(b.text) : [line(b.text)]).map((text) => ({ text, at })))
  // The same words below another heading are another rule, unless only the heading got another name.
  const known = blocks.some((b) => isHeading(b) && headingText(b) === pin.under?.text)
  const found = units.flatMap(({ at }, i) => {
    if (!pin.parts.every((part, n) => units[i + n]?.text === part)) return []
    const last = units[i + pin.parts.length - 1].at
    // One more THEN makes it another scenario.
    if (pin.kind === 'section' && !(isHeading(blocks[at]) && (!blocks[last + 1] || isHeading(blocks[last + 1])))) return []
    const home = under(blocks, at)
    if (known && home.under?.text !== pin.under!.text) return []
    return [{ start: blocks[at].start, end: blocks[last].end, ...home }]
  })
  return nearest(found, (f) => Math.abs(f.start - pin.start))
}

/** The line to go to when the text changed: the same place below its heading. */
export function lineNear(pin: Pin, blocks: Block[]): number {
  const heading = nearest(blocks.filter((b) => isHeading(b) && headingText(b) === pin.under?.text), (b) => Math.abs(b.start - pin.under!.line))
  return heading ? heading.start + pin.start - pin.under!.line : pin.start
}
