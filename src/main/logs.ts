import { logSlice, readLog } from '../shared/pipelines'
import type { JobLog, LogLine, MrRef } from '../shared/types'
import type { GitLab } from './gitlab'

/** cairn reads at most the end of a log this large. A runner can write hundreds of megabytes. */
export const logBytes = 20_000_000

/** Once full, overwrite the oldest bytes first. */
export async function readTrace(response: Response) {
  const reader = response.body?.getReader()
  const bytes = Buffer.allocUnsafe(logBytes)
  let size = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = value.subarray(-logBytes)
    size += value.length
    const start = (size - chunk.length) % logBytes
    const first = Math.min(chunk.length, logBytes - start)
    bytes.set(chunk.subarray(0, first), start)
    bytes.set(chunk.subarray(first), 0)
  }
  if (size <= logBytes) return { body: bytes.subarray(0, size) }
  // Rotate the two halves in place so the oldest remaining byte comes first.
  const end = size % logBytes
  bytes.subarray(0, end).reverse()
  bytes.subarray(end).reverse()
  return { body: bytes.reverse(), cut: true }
}

/**
 * The log of a job, a page at a time from the end. The screen never gets all of a large log at once.
 * The first page reads the log again; the pages before it come from the copy of that read.
 */
export function createJobLogs(gitlab: Pick<GitLab, 'trace'>) {
  let last: { key: string; lines: LogLine[]; cut: boolean } | undefined
  return async function jobLog(ref: MrRef, job: number, before?: number): Promise<JobLog> {
    const key = JSON.stringify([ref.host, ref.project, job])
    if (before === undefined || last?.key !== key) {
      const { body, cut = false } = await gitlab.trace(ref, job, readTrace)
      const lines = readLog(body.toString('utf8'))
      // The first line of a cut log is only a part of a line.
      last = { key, lines: cut ? lines.slice(1) : lines, cut }
    }
    const { from, to } = logSlice(last.lines.length, before)
    return { lines: last.lines.slice(from, to), from, total: last.lines.length, ...(last.cut && { cut: true }) }
  }
}
