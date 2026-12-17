/** An invented GitLab in a folder. It knows one merge request, and refuses the same places as the real one. */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Fault = {
  method?: string
  match: string
  times: number
  /** `lose`: do the work, but give no answer. `drop`: do nothing and give no answer. A number is an HTTP status. */
  act: 'lose' | 'drop' | number
}
export type State = {
  mr: any
  me: any
  texts: Record<string, Record<string, string>>
  /** Files of the repository that the merge request does not change. */
  rest: Record<string, string>
  diffs: any[]
  discussions: any[]
  /** The ids of the commits, newest first. */
  commits: string[]
  faults: Fault[]
  pageSize: number
  delay: number
}

export const sha = (name: string) => createHash('sha1').update(name).digest('hex')
export const project = { id: 4242, path: 'parcels/api' }
export const link = `https://gitlab.example.com/${project.path}/-/merge_requests/12`
export const people = {
  robin: { id: 1, name: 'Robin', username: 'robin' },
  sam: { id: 2, name: 'Sam', username: 'sam' },
}

const read = (folder: string): State => JSON.parse(readFileSync(join(folder, 'gitlab.json'), 'utf8'))
const write = (folder: string, state: State) => {
  writeFileSync(join(folder, `gitlab.json.${process.pid}`), JSON.stringify(state))
  renameSync(join(folder, `gitlab.json.${process.pid}`), join(folder, 'gitlab.json'))
}

function gitDiff(before: string, after: string) {
  const at = mkdtempSync(join(tmpdir(), 'cairn-diff-'))
  writeFileSync(join(at, 'a'), before)
  writeFileSync(join(at, 'b'), after)
  const out = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', 'a', 'b'], { cwd: at, encoding: 'utf8', maxBuffer: 1e9 }).stdout
  return out.includes('@@') ? out.slice(out.indexOf('@@')) : ''
}

/** A text that starts with `base64:` is a binary file. */
export type Files = Record<string, { old?: string; new?: string; from?: string; modes?: [string, string]; generated?: boolean }>

/** Makes a new version. An undefined side means that the file is not there. */
function version(state: State, name: string, files: Files) {
  const [base, head] = [sha('base'), sha(name)]
  state.texts[base] ??= { ...state.rest }
  state.texts[head] = { ...state.rest }
  state.diffs = Object.entries(files).map(([path, f]) => {
    const oldPath = f.from ?? path
    if (f.old !== undefined) state.texts[base][oldPath] = f.old
    if (f.new !== undefined) state.texts[head][path] = f.new
    const name = (side: 'a' | 'b', text: string | undefined, at: string) => (text === undefined ? '/dev/null' : `${side}/${at}`)
    const binary = (f.new ?? f.old)!.startsWith('base64:')
    const diff = binary ? (f.old === f.new ? '' : `Binary files ${name('a', f.old, oldPath)} and ${name('b', f.new, path)} differ\n`) : gitDiff(f.old ?? '', f.new ?? '')
    const large = diff.length > 204_800
    return { old_path: oldPath, new_path: path, new_file: f.old === undefined, deleted_file: f.new === undefined, renamed_file: oldPath !== path, diff: large ? '' : diff, too_large: large, collapsed: false, generated_file: f.generated === true, a_mode: f.old === undefined ? '0' : (f.modes?.[0] ?? '100644'), b_mode: f.new === undefined ? '0' : (f.modes?.[1] ?? '100644') }
  })
  // The target branch went on after this branch was made. Tests can change its files.
  state.texts[sha('target')] ??= { ...state.texts[base] }
  state.commits.unshift(head)
  state.mr.diff_refs = { base_sha: base, start_sha: base, head_sha: head }
  state.mr.changes_count = String(state.diffs.length)
}

let noteId = 1000
export function discussion(author: any, body: string, position?: object, more: object = {}) {
  const id = ++noteId
  return {
    id: sha(`discussion ${id}`),
    individual_note: !position,
    notes: [{ id, body, author, created_at: new Date(Date.now() - 3_600_000).toISOString(), system: false, resolvable: !!position, resolved: false, resolved_by: null, position, ...more }],
  }
}

export function createFake(files: Files, description = 'Why we do this.', rest: Record<string, string> = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'cairn-fake-'))
  const state: State = {
    me: people.robin,
    mr: {
      iid: 12, project_id: project.id, title: 'Send failed parcels again', description, state: 'opened', draft: false, author: people.sam,
      source_branch: 'retry-parcels', target_branch: 'main', web_url: link, created_at: '2026-01-05T09:00:00Z',
    },
    texts: {}, rest, diffs: [], discussions: [], commits: [], faults: [], pageSize: 100, delay: 0,
  }
  version(state, 'head', files)
  write(folder, state)
  const change = (work: (state: State) => void) => {
    const now = read(folder)
    work(now)
    write(folder, now)
  }
  return {
    folder,
    get state() {
      return read(folder)
    },
    change,
    push: (name: string, next: Files) => change((s) => version(s, name, next)),
    position: (path: string, lines: { old_line?: number; new_line?: number; line_range?: object; position_type?: string }, head = sha('head')) => ({
      position_type: 'text', old_path: path, new_path: path, base_sha: sha('base'), start_sha: sha('base'), head_sha: head, old_line: null, new_line: null, ...lines,
    }),
    log: () => (existsSync(join(folder, 'log')) ? readFileSync(join(folder, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []) as { method: string; path: string; body?: any }[],
    writes() {
      return this.log().filter((l) => !['GET', 'HEAD'].includes(l.method))
    },
  }
}
export type Fake = ReturnType<typeof createFake>

type Answer = { status: number; headers?: Record<string, string>; body: string | Buffer } | undefined

/** Is this a line that GitLab knows? Unchanged lines need both numbers, and they must belong together. */
function validLine(state: State, p: any): boolean {
  const d = state.diffs.find((x) => x.new_path === p.new_path && x.old_path === p.old_path)
  if (!d || d.too_large || !d.diff) return false
  let [old, now, offset] = [0, 0, 0]
  const pairs = new Set<string>()
  const regions: [number, number][] = [] // first old line after a hunk, and the offset there
  for (const line of d.diff.split('\n').slice(0, -1)) {
    const head = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (head) {
      old = Number(head[1]) + (head[2] === '0' ? 1 : 0)
      now = Number(head[3]) + (head[4] === '0' ? 1 : 0)
    } else if (line[0] === '-') pairs.add(`${old++}:`)
    else if (line[0] === '+') pairs.add(`:${now++}`)
    else if (line[0] !== '\\') pairs.add(`${old++}:${now++}`)
    offset = now - old
    regions.push([old, offset])
  }
  if (pairs.has(`${p.old_line ?? ''}:${p.new_line ?? ''}`)) return true
  if (!p.old_line || !p.new_line) return false
  const before = regions.filter(([at]) => at <= p.old_line).pop()
  const inHunk = [...pairs].some((x) => x.startsWith(`${p.old_line}:`) || x.endsWith(`:${p.new_line}`))
  return !inHunk && p.new_line - p.old_line === (before?.[1] ?? 0)
}

export function handle(folder: string, method: string, path: string, body?: any): Answer {
  appendFileSync(join(folder, 'log'), JSON.stringify({ method, path, body }) + '\n')
  const state = read(folder)
  let lose = false
  for (const [i, fault] of state.faults.entries()) {
    if ((fault.method ?? 'GET') !== method || !path.includes(fault.match)) continue
    for (let n = 0; n < fault.times; n++) {
      try {
        mkdirSync(join(folder, `fault-${i}-${n}`)) // Only one process can take it.
      } catch {
        continue
      }
      if (fault.act === 'drop') return
      if (fault.act === 'lose') lose = true
      else return { status: fault.act, headers: { 'Retry-After': '1' }, body: '{"message":"invented fault"}' }
      break
    }
  }
  const answer = work(folder, state, method, path, body)
  return lose ? undefined : answer
}

const json = (value: unknown, status = 200, headers = {}): Answer => ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value) })

function work(folder: string, state: State, method: string, path: string, body: any): Answer {
  const url = new URL(path, 'https://x/')
  const parts = url.pathname.slice(1).split('/').map(decodeURIComponent)
  if (path === 'user') return json(state.me)
  if (parts[0] !== 'projects' || ![project.path, String(project.id)].includes(parts[1])) return json({ message: '404 Project Not Found' }, 404)
  if (!['GET', 'HEAD'].includes(method) && parts[1] !== String(project.id)) return json({ message: 'a write must use the number of the project' }, 500)
  const list = (items: unknown[]) => {
    const page = Number(url.searchParams.get('page') ?? 1)
    const pages = Math.max(1, Math.ceil(items.length / state.pageSize))
    return json(items.slice((page - 1) * state.pageSize, page * state.pageSize), 200, { 'X-Next-Page': page < pages ? String(page + 1) : '', 'X-Total-Pages': String(pages) })
  }
  if (parts[2] === 'repository') {
    if (parts[3] === 'branches') return parts[4] === state.mr.target_branch ? json({ name: parts[4], commit: { id: sha('target') } }) : json({ message: '404 Branch Not Found' }, 404)
    if (parts[3] === 'tree') {
      const at = url.searchParams.get('path') ? `${url.searchParams.get('path')}/` : ''
      const names = new Map<string, string>()
      for (const path of Object.keys(state.texts[url.searchParams.get('ref')!] ?? {})) if (path.startsWith(at)) names.set(path.slice(at.length).split('/')[0], path.slice(at.length).includes('/') ? 'tree' : 'blob')
      return names.size ? list([...names].map(([name, type]) => ({ name, type, path: at + name }))) : json({ message: '404 invalid revision or path Not Found' }, 404)
    }
    const text = state.texts[url.searchParams.get('ref')!]?.[parts[4]]
    if (text === undefined) return json({ message: '404 File Not Found' }, 404)
    const bytes = text.startsWith('base64:') ? Buffer.from(text.slice(7), 'base64') : Buffer.from(text)
    if (method === 'HEAD') return { status: 200, headers: { 'X-Gitlab-Size': String(bytes.length) }, body: '' }
    return { status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: bytes }
  }
  if (parts[2] !== 'merge_requests' || parts[3] !== String(state.mr.iid)) return json({ message: '404 Not found' }, 404)
  const rest = parts.slice(4)
  if (method === 'GET') {
    if (!rest.length) return json(state.mr)
    if (rest[0] === 'diffs') return list(state.diffs)
    if (rest[0] === 'discussions') return list(state.discussions)
    if (rest[0] === 'commits') return list(state.commits.map((id) => ({ id })))
    return json({ message: '404' }, 404)
  }
  if (method === 'PUT' && !rest.length) {
    state.mr.description = body.description
    write(folder, state)
    return json(state.mr)
  }
  // Number notes like GitLab: always higher than before.
  const next = Math.max(5000, ...state.discussions.flatMap((d) => d.notes.map((n: any) => n.id))) + 1
  const note = (more: object) => ({ id: next, body: body.body.trim(), author: state.me, created_at: new Date().toISOString(), system: false, resolvable: false, resolved: false, ...more })
  if (method === 'POST' && rest[0] === 'notes') {
    const n = note({})
    state.discussions.push({ id: sha(`discussion ${next}`), individual_note: true, notes: [n] })
    write(folder, state)
    return json(n, 201)
  }
  if (method === 'POST' && rest[0] === 'discussions' && rest.length === 1) {
    const p = body.position
    if (p.position_type === 'text' && !validLine(state, p)) return json({ message: '400 Bad request - Note {:line_code=>["can\'t be blank", "must be a valid line code"]}' }, 400)
    const d = { id: sha(`discussion ${next}`), individual_note: false, notes: [note({ resolvable: true, position: { old_line: null, new_line: null, ...p } })] }
    state.discussions.push(d)
    write(folder, state)
    return json(d, 201)
  }
  const d = state.discussions.find((x) => x.id === rest[1])
  if (!d) return json({ message: '404 Discussion Not Found' }, 404)
  if (method === 'POST') {
    const n = note({ resolvable: true })
    d.notes.push(n)
    write(folder, state)
    return json(n, 201)
  }
  for (const n of d.notes) if (n.resolvable) Object.assign(n, { resolved: body.resolved, resolved_by: body.resolved ? state.me : null })
  write(folder, state)
  return json(d)
}
