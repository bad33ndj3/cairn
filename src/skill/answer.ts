import type { Answer } from '../main/gitlab'

/** Splits what `glab api --include` prints. Undefined when there is no status line. Only the skill uses glab, never the app. */
export function readAnswer(out: Buffer): Answer | undefined {
  if (!/^HTTP\/[\d.]+ \d{3}/.test(out.subarray(0, 20).toString('latin1'))) return
  const [a, b] = [out.indexOf('\r\n\r\n'), out.indexOf('\n\n')]
  const [end, skip] = a >= 0 && (b < 0 || a < b) ? [a, 4] : [b < 0 ? out.length : b, 2]
  const [first, ...lines] = out.subarray(0, end).toString('utf8').split(/\r?\n/)
  const headers = new Map(lines.map((line) => {
    const at = line.indexOf(':')
    return [line.slice(0, at).toLowerCase(), line.slice(at + 1).trim()]
  }))
  return { status: Number(first.split(' ')[1]), headers, body: out.subarray(end + skip) }
}
