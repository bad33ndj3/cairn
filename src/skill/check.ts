import { isOpenSpec, pathOf } from '../shared/order'
import { endLine, findBlocks, readingOrder, sameCommit, type SkippedStep } from '../shared/reading-order'
import type { ChangedFile } from '../shared/types'

/** The rules for an order that helps a reviewer. The format itself is in `shared/reading-order.ts`, the same file that cairn uses. */

const longest = 300

/** The block of an order file, without anything before or after it. */
export function blockOf(text: string): string | undefined {
  const [block, ...more] = findBlocks(text)
  return block?.finished && !more.length ? text.slice(block.from, block.to).trim() : undefined
}

const whySkipped = ({ step, why, path, level }: SkippedStep) => `Step ${step}: ${{
  format: 'not in the form: 1. **level** `path:lines`: reason',
  heading: 'there is a heading without files before it. Leave it out.',
  level: `"${level}" is not a level. Use high, medium, low or skip.`,
  reason: `there is no reason after \`${path}\`.`,
  'not-changed': `\`${path}\` is not changed in this diff.`,
  'too-many': `too many steps for \`${path}\`.`,
}[why]}`

/**
 * Says what is wrong with an order. An empty list means that cairn reads every step.
 * `lineCount` gives the number of lines in the new version of a file.
 */
export function problemsOf(text: string, files: ChangedFile[], head: string, lineCount: (path: string) => number): string[] {
  const block = blockOf(text)
  if (!block) return [`The file must have one block: a head commit, the steps, and then ${endLine}`]
  const order = readingOrder(block, files)
  const problems = order.skipped.map(whySkipped)
  if (order.warnings.includes('version')) problems.push('The first line must start with <!-- cairn:v1 or <!-- cairn:v2')
  if (order.warnings.includes('empty')) problems.push('There is no step.')
  if (order.from === 'description') {
    if (!order.head) problems.push('The first line does not name a commit. Use the current head SHA.')
    else if (!sameCommit(order.head, head)) problems.push(`The order is for commit ${order.head.slice(0, 8)}, but the latest is ${head.slice(0, 8)}. Update the steps and head SHA.`)
  }
  for (const heading of new Set(order.files.map((f) => f.heading))) {
    if (!heading) continue
    const text = `${heading.name}: ${heading.reason}`
    if (text.length > longest) problems.push(`Heading ${heading.number} is too long. Use at most ${longest} characters.`)
    if (/(^|[^\w/])@\w/.test(text)) problems.push(`Heading ${heading.number}: Names after an @ may notify people. Leave it out.`)
  }
  const listed = order.files.filter((f) => f.reasons.length)
  for (const { file, reasons } of order.files) {
    const path = pathOf(file)
    if (path.includes('`')) continue // The format cannot name this file.
    if (!reasons.length) problems.push(`\`${path}\` has no step.`)
    if (reasons.length > 1) problems.push(`\`${path}\` has ${reasons.length} steps. Make it one. It can name more lines: \`path:12,32-38\`.`)
    for (const reason of reasons) {
      const prose = reason.text.replace(/`[^`]*`/g, '')
      if (reason.text.length > longest) problems.push(`\`${path}\`: the reason has ${reason.text.length} characters. Use at most ${longest}.`)
      if (/(^|[^\w/])@\w/.test(prose)) problems.push(`\`${path}\`: Names after an @ may notify people. Write it between backticks, or leave it out.`)
      if (file.kind === 'deleted' && reason.lines.length) problems.push(`\`${path}\` is deleted, so it has no new lines. Leave the lines out.`)
      else if (reason.lines.some((l) => l.end > lineCount(path))) problems.push(`\`${path}\` has ${lineCount(path)} lines in the new version. The step names a line after that.`)
    }
  }
  const toRead = listed.filter((f) => f.level !== 'skip')
  const high = toRead.filter((f) => f.level === 'high').length
  if (toRead.length > 3 && high * 2 > toRead.length) problems.push(`${high} of ${toRead.length} files have level high. Then the level does not help. Choose: at most half.`)
  const code = toRead.findIndex((f) => !isOpenSpec(f.file))
  const late = code < 0 ? undefined : toRead.slice(code).find((f) => isOpenSpec(f.file) && /\/proposal\.md$|\/specs\//.test(pathOf(f.file)))
  if (late) problems.push(`\`${pathOf(late.file)}\` says what should happen. Put it before \`${pathOf(toRead[code].file)}\`.`)
  return problems
}
