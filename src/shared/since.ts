/** What is new since the last review of the user. Plain functions, without GitLab and without a window. */
import { changesFromTexts, linePairs, moveLines, splitLines, type Change } from './lines'
import { isOpen, threadsByFile } from './threads'
import { pathOf } from './order'
import type { ChangedFile, Commit, Draft, Person, Reviewed, Thread } from './types'

const decisions = /^(approved this merge request|requested changes|left review comments)\b/

/**
 * The last decision of the user, from the news that GitLab writes between the comments.
 * It is there for every program and every computer. A loose comment is not a decision.
 */
export function lastDecision(discussions: any[], me: Person): Reviewed | undefined {
  let last: Reviewed | undefined
  for (const n of discussions.flatMap((d) => d?.notes ?? [])) if (n.system && n.author?.id === me.id && decisions.test(String(n.body)) && n.id > (last?.note ?? 0)) last = { note: Number(n.id), at: String(n.created_at) }
  return last
}

/** The version that was the latest one at a moment. The list starts with the newest. */
export const versionAt = <T extends { created: string }>(versions: T[], at: string): T | undefined => versions.find((v) => Date.parse(v.created) <= Date.parse(at))

/** The commits that were not there before, oldest first. A rebase gives a commit another id, but it keeps its words and the moment it was written. */
export function newCommits(before: Commit[], now: Commit[]): Commit[] {
  const known = new Set(before.flatMap((c) => [c.id, `${c.written} ${c.message}`]))
  return now.filter((c) => !known.has(c.id) && !known.has(`${c.written} ${c.message}`)).reverse()
}

/**
 * The text as the user reviewed it, with the changes that came from the target branch since.
 * So those changes are not new for the user. Lines that both sides changed stay as the user read them.
 */
export function onNewBase(base: string, reviewed: string, target: string): string {
  if (base === target || reviewed === target) return reviewed
  if (base === reviewed) return target
  const own = changesFromTexts(base, reviewed)
  const pairs = linePairs(own)
  const lines = splitLines(reviewed)
  const theirs = splitLines(target)
  // From the end to the start, so the numbers before it stay right.
  for (const c of changesFromTexts(base, target).reverse()) {
    const end = c.old + c.oldCount
    const meets = own.some((o) => (o.oldCount && c.oldCount ? o.old < end && o.old + o.oldCount > c.old : o.oldCount ? o.old < c.old && c.old < o.old + o.oldCount : c.oldCount ? c.old < o.old && o.old < end : o.old === c.old))
    if (meets) continue
    // Lines that came before this line, right behind a change of the user.
    const after = own.find((o) => o.oldCount && o.old + o.oldCount === c.old)
    const at = after ? after.new + after.newCount : pairs.atOld(c.old).newPos
    lines.splice(at - 1, c.oldCount, ...theirs.slice(c.new - 1, c.new - 1 + c.newCount))
  }
  const ends = (text: string) => text === '' || text.endsWith('\n')
  return lines.join('\n') + (lines.length && (ends(base) === ends(reviewed) ? ends(target) : ends(reviewed)) ? '\n' : '')
}

/** What happened to lines of one version in the other. For removed lines, `start` is the line that stands there now. */
export function whatHappened(changes: Change[], start: number, end: number): { kind: 'same' | 'changed' | 'removed'; start: number; end: number } {
  const same = moveLines(changes, start, end)
  if (same) return { kind: 'same', ...same }
  const pairs = linePairs(changes)
  const on = (line: number) => changes.find((c) => c.old <= line && line < c.old + c.oldCount)
  const first = pairs.atOld(start).new ?? on(start)!.new
  const last = on(end)
  const until = pairs.atOld(end).new ?? last!.new + last!.newCount - 1
  return until < first ? { kind: 'removed', start: first, end: first } : { kind: 'changed', start: first, end: until }
}

/** An open thread of the user with a new answer or changed lines, that the user did not react to yet. */
export function needsYou(thread: Thread, me: Person, drafts: Draft[]): boolean {
  const last = thread.notes[thread.notes.length - 1]
  if (!isOpen(thread) || thread.notes[0].author.id !== me.id) return false
  if (drafts.some((d) => d.threadId === thread.id && d.pending)) return false
  return last.author.id !== me.id || (thread.changed ?? 0) > last.id
}

/** All threads in the order to go through them: as the files are read, then by line. What has no file comes last. */
export function goThrough(threads: Thread[], files: ChangedFile[]): Thread[] {
  const { byFile, elsewhere, general } = threadsByFile(threads, files)
  return [...files.flatMap((f) => [...(byFile.get(pathOf(f)) ?? [])].sort((a, b) => a.place!.start - b.place!.start)), ...elsewhere, ...general]
}
