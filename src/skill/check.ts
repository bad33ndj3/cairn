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
  level: `"${level}" is not a level. Use high, medium, low or skip.`,
  reason: `there is no reason after \`${path}\`.`,
  'not-changed': `\`${path}\` is not changed in this merge request. Copy the path from \`show\`.`,
  'too-many': `too many steps for \`${path}\`.`,
}[why]}`

/**
 * Says what is wrong with an order. An empty list means that cairn reads every step.
 * `lineCount` gives the number of lines in the new version of a file.
 */
export function problemsOf(text: string, files: ChangedFile[], head: string, lineCount: (path: string) => number): string[] {
  const block = blockOf(text)
  if (!block) return [`The file must have one block: the first line that \`show\` gave, the steps, and then ${endLine}`]
  const order = readingOrder(block, files)
  const problems = order.skipped.map(whySkipped)
  if (order.warnings.includes('version')) problems.push('The first line must start with <!-- cairn:v1')
  if (order.warnings.includes('empty')) problems.push('There is no step.')
  if (order.from === 'description') {
    if (!order.head) problems.push('The first line does not name a commit. Copy that line from `show`.')
    else if (!sameCommit(order.head, head)) problems.push(`The order is for commit ${order.head.slice(0, 8)}, but the latest is ${head.slice(0, 8)}. Read what changed, update the steps, and then take the new first line from \`show\`.`)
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
      if (/(^|[^\w/])@\w/.test(prose)) problems.push(`\`${path}\`: GitLab sends a message to everyone after an @. Write it between backticks, or leave it out.`)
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

/** Puts the block in the description. All other text stays exactly the same. */
export function putBlock(description: string, block: string): string {
  const [old, ...more] = findBlocks(description)
  if (!old) return description.trim() ? `${description}${description.endsWith('\n') ? '\n' : '\n\n'}${block}\n` : `${block}\n`
  if (more.length) throw new Error('The description has more than one reading order. Remove the wrong one in GitLab first.')
  if (!old.finished) throw new Error(`The reading order in the description has no line ${endLine}. Repair that in GitLab first, because it is not clear what belongs to it.`)
  return `${description.slice(0, old.from)}${block}${/\r?\n$/.exec(description.slice(old.from, old.to))?.[0] ?? ''}${description.slice(old.to)}`
}

/** The new lines of a diff, to choose lines from: "12, 32-38". */
export function newLines(diff: string): string {
  const ranges: [number, number][] = []
  let at = 0
  for (const line of diff.split('\n')) {
    const start = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line)
    if (start) at = Number(start[1])
    else if (line[0] === '+') {
      const last = ranges[ranges.length - 1]
      if (last?.[1] === at - 1) last[1] = at
      else ranges.push([at, at])
      at++
    } else if (line[0] === ' ') at++
  }
  const shown = ranges.slice(0, 12).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')
  return ranges.length > 12 ? `${shown}, and ${ranges.length - 12} more` : shown
}
