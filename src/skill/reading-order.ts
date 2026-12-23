import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { ChangedFile } from '../shared/types'
import { problemsOf } from './check'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

function check(base: string, description: string) {
  const head = git('rev-parse', 'HEAD').trim()
  const target = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`).trim()
  const fields = git('diff', '--name-status', '-z', '--find-renames', `${target}...${head}`, '--').split('\0')
  const files: ChangedFile[] = []
  for (let i = 0; i < fields.length - 1;) {
    const status = fields[i++]
    const old = fields[i++]
    const renamed = status.startsWith('R')
    files.push({
      oldPath: old, newPath: renamed ? fields[i++] : old,
      kind: renamed ? 'renamed' : status === 'A' ? 'new' : status === 'D' ? 'deleted' : 'changed',
      diff: '', tooLarge: false, noLines: false,
    })
  }
  const lines = new Map<string, number>()
  return problemsOf(readFileSync(description, 'utf8'), files, head, (path) => {
    if (!lines.has(path)) {
      const text = git('cat-file', 'blob', `${head}:${path}`)
      lines.set(path, text ? text.replace(/\n$/, '').split('\n').length : 0)
    }
    return lines.get(path)!
  })
}

try {
  const [base, description] = process.argv.slice(2)
  if (process.argv.length !== 4) throw new Error('Usage: node reading-order.mjs <base-ref> <description.md>')
  const problems = check(base, description)
  if (problems.length) throw new Error(problems.join('\n'))
  console.log('cairn can read every step.')
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
