import { execFile, spawn } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { delimiter, join } from 'node:path'
import type { Answer, SendRequest } from './gitlab'
import { fail, ProblemError } from './problem'

/** The only file that knows glab. The rest of cairn calls one function: a request goes in, an answer comes out. */

/** Splits what `glab api --include` prints. Undefined when there is no status line. */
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

const usual = () => [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/run/current-system/sw/bin',
  `/etc/profiles/per-user/${userInfo().username}/bin`,
  join(homedir(), '.nix-profile/bin'),
  join(homedir(), '.local/bin'),
  join(homedir(), 'bin'),
  join(homedir(), 'go/bin'),
]

async function inFolders(folders: string[]) {
  for (const folder of folders) {
    const file = join(folder, 'glab')
    if (folder && (await access(file, constants.X_OK).then(() => true, () => false))) return file
  }
}

/** An app that starts from the Finder does not get the PATH of the terminal. So ask the shell once. */
const shellPath = () =>
  new Promise<string>((done) => {
    const shell = process.env.SHELL || '/bin/zsh'
    const child = execFile(shell, ['-ilc', 'printf "<<%s>>" "$PATH"'], { timeout: 5000 }, (_, out) => done(/<<(.*)>>/s.exec(out)?.[1] ?? ''))
    child.stdin?.end()
  })

type Found = { file: string; path: string }

async function find(): Promise<Found | undefined> {
  const path = process.env.PATH ?? ''
  const fixed = process.env.CAIRN_GLAB
  if (fixed !== undefined) return (await access(fixed, constants.X_OK).then(() => true, () => false)) ? { file: fixed, path } : undefined
  const file = await inFolders([...path.split(delimiter), ...usual()])
  if (file) return { file, path }
  const full = await shellPath()
  const late = await inFolders(full.split(delimiter))
  return late ? { file: late, path: full } : undefined
}

const atOnce = 6
const limit = 120_000

export function createGlab(): SendRequest {
  let found: Promise<Found | undefined> | undefined
  let running = 0
  const waiting: (() => void)[] = []

  const run = (tool: Found, args: string[], input?: string) =>
    new Promise<Buffer>((done, stop) => {
      const env: NodeJS.ProcessEnv = { ...process.env, PATH: tool.path, NO_COLOR: '1', NO_PROMPT: '1', GLAB_CHECK_UPDATE: 'false', GLAB_SEND_TELEMETRY: 'false' }
      // With this on, glab prints the token.
      delete env.GLAB_DEBUG_HTTP
      delete env.DEBUG
      const child = spawn(tool.file, args, { cwd: homedir(), env, stdio: ['pipe', 'pipe', 'ignore'] })
      const parts: Buffer[] = []
      const timer = setTimeout(() => child.kill('SIGKILL'), limit)
      child.stdout.on('data', (part) => parts.push(part))
      child.stdin.on('error', () => {})
      child.on('error', (error: NodeJS.ErrnoException) => {
        clearTimeout(timer)
        found = undefined
        stop(new ProblemError({ kind: 'not-installed', message: error.code === 'ENOENT' ? 'cairn cannot find glab.' : 'cairn cannot start glab.' }))
      })
      child.on('close', () => {
        clearTimeout(timer)
        done(Buffer.concat(parts))
      })
      child.stdin.end(input)
    })

  return async (host, method, path, body) => {
    const tool = await (found ??= find())
    if (!tool) {
      found = undefined
      return fail('not-installed', 'cairn cannot find glab.')
    }
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go))
    running++
    try {
      // The method is always set: glab switches to POST by itself when there is a body.
      const args = ['api', '--hostname', host, '--method', method, '--include', path]
      if (body) args.push('--header', 'Content-Type: application/json', '--input', '-')
      const answer = readAnswer(await run(tool, args, body && JSON.stringify(body)))
      return answer ?? fail('offline', 'GitLab did not answer.')
    } finally {
      running--
      waiting.shift()?.()
    }
  }
}
