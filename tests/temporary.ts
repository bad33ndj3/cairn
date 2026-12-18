import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** One private parent for all Electron profiles, fake servers and git diffs in this run. */
export default function temporary() {
  const previous = process.env.TMPDIR
  const root = mkdtempSync(join(tmpdir(), 'cairn-tests-'))
  process.env.TMPDIR = root
  const remove = () => rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  process.once('exit', remove)
  return () => {
    process.off('exit', remove)
    if (previous) process.env.TMPDIR = previous
    else delete process.env.TMPDIR
    remove()
  }
}
