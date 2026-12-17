import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readAnswer } from '../main/glab'
import { toFile } from '../shared/files'
import { linkOf, parseLink } from '../shared/link'
import { orderFiles, pathOf } from '../shared/order'
import { findBlocks, readingOrder, sameCommit, startLine } from '../shared/reading-order'
import type { ChangedFile, MrRef } from '../shared/types'
import { blockOf, newLines, problemsOf, putBlock } from './check'

/** The script of the skill `reading-order`. It uses the login of glab, and never reads a token. */

const help = `Use:
  node reading-order.mjs show <link>               the changed files, and the first line for your order
  node reading-order.mjs check <link> <order.md>   is the order complete, and can cairn read it?
  node reading-order.mjs save <link> <order.md>    check, and then put it in the description`

class Stop extends Error {}
const stop = (message: string): never => {
  throw new Stop(message)
}

function ask(host: string, method: 'GET' | 'PUT', path: string, body?: object) {
  const args = ['api', '--hostname', host, '--method', method, '--include', path]
  if (body) args.push('--header', 'Content-Type: application/json', '--input', '-')
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1', NO_PROMPT: '1', GLAB_CHECK_UPDATE: 'false' }
  // With this on, glab prints the token.
  delete env.GLAB_DEBUG_HTTP
  delete env.DEBUG
  const run = spawnSync('glab', args, { input: body && JSON.stringify(body), env, maxBuffer: 1e9, timeout: 120_000 })
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') stop('glab is not installed.')
  const answer = readAnswer(run.stdout ?? Buffer.alloc(0))
  if (!answer) return stop(method === 'GET' ? 'GitLab did not answer.' : 'GitLab did not answer. Run `show` to see if the order was saved.')
  if (answer.status === 401) stop(`glab is not signed in. Run: glab auth login --hostname ${host}`)
  if (answer.status >= 300) stop(`GitLab answered ${answer.status} on ${method} ${path.split('?')[0]}.`)
  return answer
}
const json = (answer: { body: Buffer }) => JSON.parse(answer.body.toString('utf8'))

const pathTo = (ref: MrRef) => `projects/${encodeURIComponent(ref.project)}/merge_requests/${ref.iid}`
const readMr = (ref: MrRef) => {
  const mr = json(ask(ref.host, 'GET', pathTo(ref)))
  return { description: String(mr.description ?? ''), head: String(mr.diff_refs?.head_sha ?? mr.sha), projectId: Number(mr.project_id), count: String(mr.changes_count ?? '') }
}
type Mr = ReturnType<typeof readMr>

function readFiles(ref: MrRef): ChangedFile[] {
  const files: ChangedFile[] = []
  for (let page = '1'; page;) {
    const answer = ask(ref.host, 'GET', `${pathTo(ref)}/diffs?per_page=100&page=${page}`)
    files.push(...json(answer).map(toFile))
    const next = answer.headers.get('x-next-page') ?? ''
    page = Number(next) > Number(page) ? next : ''
  }
  return files
}

function read(ref: MrRef): { mr: Mr; files: ChangedFile[] } {
  for (let turn = 0; turn < 3; turn++) {
    const mr = readMr(ref)
    const files = readFiles(ref)
    if (readMr(ref).head === mr.head) return { mr, files }
  }
  return stop('New commits keep coming in. Try again later.')
}

function show(ref: MrRef) {
  const { mr, files } = read(ref)
  const [old, ...more] = findBlocks(mr.description)
  console.log(`${linkOf(ref)}\n${files.length} changed files${mr.count.endsWith('+') || Number(mr.count) > files.length ? '. GitLab does not give all files, because there are too many' : ''}\n`)
  console.log(`First line of the order:\n${startLine(mr.head)}\n`)
  console.log('Files, with the new lines in the new version:')
  for (const file of orderFiles(files)) {
    const about = [file.kind === 'renamed' ? `renamed from ${file.oldPath}` : file.kind, file.kind === 'deleted' ? '' : file.tooLarge ? 'GitLab does not show this diff' : newLines(file.diff)]
    console.log(`- \`${pathOf(file)}\` (${about.filter(Boolean).join('; ')})`)
  }
  if (!old) return console.log('\nThe description has no reading order yet.')
  if (more.length || !old.finished) return console.log(`\nThe description has ${more.length ? 'more than one reading order' : 'a reading order without an end line'}. Repair that in GitLab first.`)
  const { skipped } = readingOrder(mr.description, files)
  console.log(`\nThe description has a reading order ${!old.head ? 'without a commit' : sameCommit(old.head, mr.head) ? 'for the latest commit' : `for the older commit ${old.head}. See what changed: git diff ${old.head.slice(0, 12)} ${mr.head.slice(0, 12)}`}. ${skipped.length} of its steps cannot be used now.`)
  console.log(`\n${mr.description.slice(old.from, old.to).trim()}`)
}

/** Gives the checked block. */
function check(ref: MrRef, file: string) {
  let text = ''
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    stop(`Cannot read ${file}.`)
  }
  const { mr, files } = read(ref)
  const counts = new Map<string, number>()
  const lineCount = (path: string) => {
    const known = counts.get(path)
    if (known !== undefined) return known
    const content = ask(ref.host, 'GET', `projects/${encodeURIComponent(ref.project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${mr.head}`).body.toString('utf8')
    const count = content ? content.replace(/\n$/, '').split('\n').length : 0
    counts.set(path, count)
    return count
  }
  const problems = problemsOf(text, files, mr.head, lineCount)
  if (problems.length) stop(`The order is not ready:\n${problems.map((p) => `- ${p}`).join('\n')}`)
  console.log(`The order is complete: ${files.length} files, and cairn can read every step.`)
  return { block: blockOf(text)!, files, head: mr.head }
}

function save(ref: MrRef, file: string) {
  const { block, files, head } = check(ref, file)
  // Someone can have changed the description since. So take the text of this moment.
  const now = readMr(ref)
  if (now.head !== head) stop('A new commit came in. Run `show` again.')
  const description = putBlock(now.description, block)
  const order = readingOrder(description, files)
  if (order.from !== 'description' || order.skipped.length || order.warnings.length) stop('The order cannot be read in this description. Look at the end of the description in GitLab: is a code block or a comment still open there?')
  if (description === now.description) return console.log('The description already has this order.')
  const saved = json(ask(ref.host, 'PUT', `projects/${now.projectId}/merge_requests/${ref.iid}`, { description }))
  if (String(saved.description).replace(/\r\n/g, '\n').trim() !== description.replace(/\r\n/g, '\n').trim()) stop('GitLab stored another text than cairn sent. Look at the description in GitLab.')
  console.log(`Saved: ${linkOf(ref)}`)
}

const [command, link, file, ...rest] = process.argv.slice(2)
try {
  const ref = parseLink(link ?? '')
  if (command === 'show' && ref && !file) show(ref)
  else if (command === 'check' && ref && file && !rest.length) check(ref, file)
  else if (command === 'save' && ref && file && !rest.length) save(ref, file)
  else stop(link && !ref ? `This is not a link to a merge request: ${link}\n\n${help}` : help)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
