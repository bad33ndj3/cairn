/** Pipelines, jobs and their logs, in the words of the screen. Plain functions, without a window or GitLab. */
import { lookup } from './table'
import type { Job, LogLine } from './types'
import { wordsOf, type Words } from './words'

/** The look of a status: the icon and its colour. */
export type Look = 'passed' | 'failed' | 'warning' | 'running' | 'manual' | 'waiting' | 'skipped'

const looks: Record<string, Look> = {
  success: 'passed',
  failed: 'failed',
  running: 'running',
  pending: 'running',
  preparing: 'running',
  waiting_for_resource: 'running',
  manual: 'manual',
  created: 'waiting',
  scheduled: 'waiting',
  skipped: 'skipped',
  canceled: 'skipped',
  canceling: 'skipped',
}
/** The look of a status of GitLab. A failed job that may fail is a warning. An unknown word waits. */
export const lookOf = (status: string, allowFailure = false): Look => (status === 'failed' && allowFailure ? 'warning' : (lookup(looks, status) ?? 'waiting'))

/** A look in words, for a screen reader. */
export const lookWords: Record<Look, string> = { passed: 'passed', failed: 'failed', warning: 'passed with warnings', running: 'running', manual: 'manual', waiting: 'waiting', skipped: 'skipped' }

const words: Record<string, string> = {
  success: 'Passed',
  failed: 'Failed',
  running: 'Running',
  pending: 'Pending',
  preparing: 'Preparing',
  waiting_for_resource: 'Waiting',
  manual: 'Manual',
  created: 'Created',
  scheduled: 'Scheduled',
  skipped: 'Skipped',
  canceled: 'Canceled',
  canceling: 'Canceling',
}
/** One word for a status, such as "Passed". */
export const statusWord = (status: string) => lookup(words, status) ?? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ')

/** Where a pipeline came from, as the design writes it. */
export function sourceWord(source: string, { thing }: Words = wordsOf.gitlab): string {
  if (source === 'merge_request_event') return thing
  if (source === 'push') return 'branch'
  return source.replace(/_/g, ' ')
}

/** A duration such as "54s", "14m 12s" or "1h 02m". Empty when it is not known. */
export function duration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return ''
  const s = Math.round(seconds)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
}

/** Why a job has no log: it never started. Undefined when it ran, or runs now. */
export function notRun(job: Pick<Job, 'status' | 'started'>): string | undefined {
  if (job.started) return
  switch (job.status) {
    case 'manual':
      return 'This job starts by hand. It has not run yet.'
    case 'skipped':
      return 'This job was skipped. It did not run.'
    case 'canceled':
    case 'canceling':
      return 'This job was canceled before it started.'
    case 'scheduled':
      return 'This job is scheduled. It has not run yet.'
    case 'pending':
    case 'preparing':
      return 'This job waits for a runner. It has not run yet.'
    case 'waiting_for_resource':
      return 'This job waits for a resource. It has not run yet.'
    case 'created':
      return 'This job waits for an earlier stage. It has not run yet.'
    case 'running':
    case 'success':
    case 'failed':
      return
    default:
      return 'This job has not run yet.'
  }
}

export type Stage = { name: string; look: Look; passed: number; jobs: Job[] }

/** The look of a stage, from its jobs: a failure wins, then a job that runs, then passed. */
function stageLook(jobs: Job[]): Look {
  const all = jobs.map((j) => lookOf(j.status, j.allowFailure))
  if (all.includes('failed')) return 'failed'
  if (all.includes('running')) return 'running'
  if (all.some((l) => l === 'passed' || l === 'warning') && all.every((l) => l === 'passed' || l === 'warning' || l === 'skipped')) return all.includes('warning') ? 'warning' : 'passed'
  if (all.includes('manual')) return 'manual'
  if (all.includes('waiting')) return 'waiting'
  return 'skipped'
}

/** The stages of a pipeline in the order of its first job, with the jobs in the order GitLab made them. */
export function stagesOf(jobs: Job[]): Stage[] {
  const stages = new Map<string, Job[]>()
  for (const job of [...jobs].sort((a, b) => a.id - b.id)) stages.set(job.stage, [...(stages.get(job.stage) ?? []), job])
  return [...stages].map(([name, list]) => ({ name, look: stageLook(list), passed: list.filter((j) => j.status === 'success').length, jobs: list }))
}

/** The job to show first: the first that failed, else the first that runs. Undefined when every job passed or waits. */
export function firstJob(stages: Stage[]): Job | undefined {
  const jobs = stages.flatMap((s) => s.jobs)
  return jobs.find((j) => lookOf(j.status, j.allowFailure) === 'failed') ?? jobs.find((j) => lookOf(j.status) === 'running')
}

/** "7 passed · 8 failed", from the statuses of the pipelines. Only the words that have a number. */
export function countLine(statuses: string[]): string {
  const counts = new Map<string, number>()
  // Passed first, then failed, then the rest in the order of `words`.
  const known = Object.keys(words)
  const rank = (s: string) => (known.includes(s) ? known.indexOf(s) : known.length)
  for (const s of [...statuses].sort((a, b) => rank(a) - rank(b))) counts.set(statusWord(s).toLowerCase(), (counts.get(statusWord(s).toLowerCase()) ?? 0) + 1)
  return [...counts].map(([word, n]) => `${n} ${word}`).join(' · ')
}

// GitLab marks the parts of a log with lines like `section_start:1700000000:step_script\r\x1b[0K`.
const section = /section_(?:start|end):\d+:[^\r\n]*?\r(?:\x1b\[0K)?/g
// eslint-disable-next-line no-control-regex
const escape = /\x1b\[[0-9;?]*[A-Za-z]/g
// eslint-disable-next-line no-control-regex
const colours = /\x1b\[([\d;]*)m/g

/** An error line can also have a green word in it, so red wins. */
function toneOf(line: string): LogLine['tone'] {
  let tone: LogLine['tone']
  for (const [, all] of line.matchAll(colours)) {
    const codes = all.split(';')
    if (codes.includes('31') || codes.includes('91')) return 'danger'
    if (codes.includes('32') || codes.includes('92')) tone = 'success'
  }
  return tone
}

/**
 * The lines of a job log as plain text. Colour codes and section marks go; a red or green line keeps that as a tone.
 * A carriage return in a line overwrote what came before it, as in a terminal.
 */
export function readLog(text: string): LogLine[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  const out: LogLine[] = []
  for (const raw of lines) {
    // A section mark ends with a carriage return. After the last one there is nothing to look for, or a long line would be read again and again.
    const last = raw.lastIndexOf('\r') + 1
    const end = raw.startsWith('\x1b[0K', last) ? last + 4 : last
    const marked = raw.slice(0, end).replace(section, '') + raw.slice(end)
    // A line that only marked a section is not a line of the log.
    if (marked === '' && raw !== '') continue
    const shown = marked.slice(marked.lastIndexOf('\r') + 1)
    const tone = toneOf(shown)
    out.push({ text: shown.replace(escape, ''), ...(tone && { tone }) })
  }
  return out
}

/** The number of lines cairn sends to the screen at once. */
export const logPage = 500

/** Which lines to send: the `logPage` lines before `before`, or the last ones. */
export function logSlice(total: number, before?: number): { from: number; to: number } {
  const to = before === undefined ? total : Math.max(0, Math.min(before, total))
  return { from: Math.max(0, to - logPage), to }
}

/** A day heading for a list of commits: "Today", "Yesterday" or the date. */
export function dayOf(iso: string, now = new Date()): string {
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return 'Unknown day'
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(now) - day(then)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
