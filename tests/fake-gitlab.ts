/** An invented GitLab in a folder. It knows one merge request, a few more for the lists of the overview, and refuses the same places as the real one. */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { changesFromDiff, changesFromTexts, linePairs, moveLines } from '../src/shared/lines'

export type Fault = {
  method?: string
  match: string
  times: number
  /** `cut`: as `lose`, and after that GitLab never answers again. `lose`: do the work, but give no answer. `drop`: do nothing and give no answer. A number is an HTTP status. */
  act: 'lose' | 'drop' | 'cut' | number
  /** In seconds, for `Retry-After`. Normally 1. */
  wait?: number
}
export type State = {
  mr: any
  me: any
  texts: Record<string, Record<string, string>>
  /** Files of the repository that the merge request does not change. */
  rest: Record<string, string>
  diffs: any[]
  discussions: any[]
  /** The pending comments of the user. Nobody else gets them. */
  drafts: any[]
  /** GitLab refuses a draft with these words when it is published, and does not say why. */
  refuse?: string
  /** `rules` is false on GitLab Free. There `can` is always false for the author. */
  approvals: { rules: boolean; can: boolean; by: any[] }
  reviewers: { user: any; state: string }[]
  version: string
  /** The ids of the commits, newest first. */
  commits: string[]
  /** What is known about a commit. A rebase makes a new one with the same words and moment. */
  about: Record<string, { title: string; written: string }>
  /** Every push, newest first. */
  versions: { id: number; created: string; refs: { base_sha: string; start_sha: string; head_sha: string }; diffs: any[]; commits: string[]; state?: string }[]
  faults: Fault[]
  cut?: boolean
  pageSize: number
  delay: number
  /** Requests with these words in their path wait until the test removes them. */
  hold?: string
  /** More open merge requests, only for the lists of the overview and their reviewers. */
  others?: Other[]
}
export type Other = { mr: any; reviewers: { user: any; state: string }[] }

/** An invented open merge request for the overview. Only the lists and its reviewers know it. */
export function other(iid: number, more: { title?: string; project?: { id: number; path: string }; author?: any; reviewers?: { user: any; state: string }[]; head?: string; description?: string; updated?: string; mergeable?: boolean } = {}): Other {
  const at = more.project ?? { id: 5151, path: 'parcels/web' }
  return {
    mr: {
      iid, project_id: at.id, title: more.title ?? `Change number ${iid}`, description: more.description ?? 'Why we do this.', state: 'opened', draft: false,
      author: more.author ?? people.sam, sha: more.head ?? sha(`other ${iid}`), references: { full: `${at.path}!${iid}` },
      web_url: `https://gitlab.com/${at.path}/-/merge_requests/${iid}`, updated_at: more.updated ?? '2026-01-05T10:00:00Z',
      detailed_merge_status: more.mergeable ? 'mergeable' : 'not_approved', reviewers: (more.reviewers ?? []).map((r) => r.user),
    },
    reviewers: more.reviewers ?? [],
  }
}

export const sha = (name: string) => createHash('sha1').update(name).digest('hex')
export const project = { id: 4242, path: 'parcels/api' }
export const link = `https://gitlab.com/${project.path}/-/merge_requests/12`
export const people = {
  robin: { id: 1, name: 'Robin', username: 'robin' },
  sam: { id: 2, name: 'Sam', username: 'sam' },
}

const read = (folder: string): State => JSON.parse(readFileSync(join(folder, 'gitlab.json'), 'utf8'))
/** Does this request wait? */
export const held = (folder: string, path: string) => {
  try {
    const { hold } = read(folder)
    return !!hold && path.includes(hold)
  } catch {
    return false
  }
}
const notesOf = (state: State) => state.discussions.flatMap((d) => d.notes) as any[]
const write = (folder: string, state: State) => {
  // As in GitLab, a note knows when it changed, and the merge request often does not.
  const same = (n: any) => JSON.stringify({ ...n, updated_at: '' })
  const before = new Set(existsSync(join(folder, 'gitlab.json')) ? notesOf(read(folder)).map(same) : [])
  for (const n of notesOf(state)) if (!n.updated_at || !before.has(same(n))) n.updated_at = new Date().toISOString()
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

export type Push = {
  title?: string
  /** GitLab moves the threads along, or writes that their lines changed. */
  follow?: boolean
  /** The branch starts at another commit of the target branch now. All commits are new copies. */
  rebase?: string
  /** One commit takes the place of all others. */
  squash?: boolean
  created?: string
}

/** Makes a new version. An undefined side means that the file is not there. */
function version(state: State, name: string, files: Files, how: Push = {}) {
  const before = state.versions[0]
  const [base, head] = [how.rebase ? sha(how.rebase) : (before?.refs.base_sha ?? sha('base')), sha(name)]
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
  if (how.rebase) {
    state.texts[sha('target')] = { ...state.texts[base] }
    state.commits = state.commits.map((id, i) => {
      const copy = i ? sha(`${name} ${id}`) : head
      state.about[copy] = state.about[id]
      if (i) state.texts[copy] = state.texts[id]
      return copy
    })
  } else {
    if (how.squash) state.commits = []
    state.commits.unshift(head)
    state.about[head] = { title: how.title ?? name, written: new Date().toISOString() }
  }
  const refs = { base_sha: base, start_sha: base, head_sha: head }
  state.mr.diff_refs = refs
  state.mr.changes_count = String(state.diffs.length)
  state.versions.unshift({ id: 700 + state.versions.length, created: how.created ?? new Date().toISOString(), refs, diffs: state.diffs, commits: state.commits })
  if (how.follow) for (const d of state.discussions) follow(state, d)
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
/** GitLab also writes news between the comments, such as "approved this merge request". */
const system = (author: any, body: string, at = ago(0)) => ({ id: ++noteId, body, author, created_at: at, system: true, resolvable: false })
const news = (state: State, body: string, author = state.me, at?: string) => {
  const n = system(author, body, at)
  // Number notes like GitLab: always higher than before.
  n.id = Math.max(n.id, 5000, ...state.discussions.flatMap((d) => d.notes.map((x: any) => x.id))) + 1
  state.discussions.push({ id: sha(`discussion ${n.id}`), individual_note: true, notes: [n] })
}

/** A thread goes along to the new version when its line is the same. Otherwise it stays, and GitLab writes why. */
function follow(state: State, d: any) {
  const p = d.notes[0].position
  const refs = state.mr.diff_refs
  if (!p || p.position_type !== 'text' || p.head_sha === refs.head_sha) return
  const file = state.diffs.find((f) => f.new_path === p.new_path) ?? state.diffs.find((f) => f.old_path === p.old_path)
  const pairs = linePairs(changesFromDiff(file?.diff ?? ''))
  const side = p.new_line ? 'new' : 'old'
  const [from, to] = side === 'new' ? [state.texts[p.head_sha]?.[p.new_path], state.texts[refs.head_sha]?.[file?.new_path]] : [state.texts[p.base_sha]?.[p.old_path], state.texts[refs.base_sha]?.[file?.old_path]]
  const now = from !== undefined && to !== undefined ? moveLines(changesFromTexts(from, to), p[`${side}_line`], p[`${side}_line`]) : undefined
  const pair = now && (side === 'new' ? pairs.atNew(now.start) : pairs.atOld(now.start))
  if (!pair || (side === 'old' && pair.new !== null)) {
    const n = system(people.sam, `changed this line in [version ${state.versions.length} of the diff](/diffs?diff_id=${state.versions[0].id})`)
    n.id = Math.max(n.id, 5000, ...state.discussions.flatMap((x) => x.notes.map((y: any) => y.id))) + 1
    d.notes.push(n)
    return
  }
  const by = now!.start - p[`${side}_line`]
  const move = (e: any) => ({ ...e, ...(e[`${side}_line`] && { [`${side}_line`]: e[`${side}_line`] + by }) })
  d.notes[0].position = { ...p, ...refs, old_path: file.old_path, new_path: file.new_path, old_line: pair.old, new_line: pair.new, ...(p.line_range && { line_range: { start: move(p.line_range.start), end: move(p.line_range.end) } }) }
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
    texts: {}, rest, diffs: [], discussions: [], drafts: [], approvals: { rules: true, can: true, by: [] }, reviewers: [], version: '19.8.0-pre',
    commits: [], about: {}, versions: [], faults: [], pageSize: 100, delay: 0,
  }
  version(state, 'head', files, { created: ago(120) })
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
    push: (name: string, next: Files, how?: Push) => change((s) => version(s, name, next, how)),
    /** A decision that somebody made in another program, such as the website of GitLab. */
    decide: (body: 'approved this merge request' | 'requested changes' | 'left review comments', author = people.robin, minutesAgo = 30) => change((s) => news(s, body, author, ago(minutesAgo))),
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
  if (state.cut) return
  let lose = false
  let cut = false
  for (const [i, fault] of state.faults.entries()) {
    if ((fault.method ?? 'GET') !== method || !path.includes(fault.match)) continue
    for (let n = 0; n < fault.times; n++) {
      try {
        mkdirSync(join(folder, `fault-${i}-${n}`)) // Only one process can take it.
      } catch {
        continue
      }
      if (fault.act === 'drop') return
      if (fault.act === 'lose' || fault.act === 'cut') [lose, cut] = [true, fault.act === 'cut']
      else return { status: fault.act, headers: { 'Retry-After': String(fault.wait ?? 1) }, body: '{"message":"invented fault"}' }
      break
    }
  }
  const answer = work(folder, state, method, path, body)
  if (cut) write(folder, { ...read(folder), cut: true })
  return lose ? undefined : answer
}

const json = (value: unknown, status = 200, headers = {}): Answer => ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value) })

function work(folder: string, state: State, method: string, path: string, body: any): Answer {
  const missing = () => {
    appendFileSync(join(folder, 'missing'), method + ' ' + path + '\n')
    return json({ message: 'No fake reply' }, 500)
  }
  const url = new URL(path, 'https://x/')
  const parts = url.pathname.slice(1).split('/').map(decodeURIComponent)
  if (path === 'user') return json(state.me)
  if (path === 'version') return json({ version: state.version })
  const list = (items: unknown[]) => {
    const page = Number(url.searchParams.get('page') ?? 1)
    const pages = Math.max(1, Math.ceil(items.length / state.pageSize))
    return json(items.slice((page - 1) * state.pageSize, page * state.pageSize), 200, { 'X-Next-Page': page < pages ? String(page + 1) : '', 'X-Total-Pages': String(pages) })
  }
  const first: Other = {
    mr: { ...state.mr, sha: state.versions[0]?.refs.head_sha, references: { full: `${project.path}!${state.mr.iid}` }, updated_at: state.mr.created_at, reviewers: state.reviewers.map((r) => r.user) },
    reviewers: state.reviewers,
  }
  const all = [first, ...(state.others ?? [])]
  if (parts[0] === 'merge_requests' && parts.length === 1 && method === 'GET') {
    if (url.searchParams.get('state') !== 'opened') return missing()
    const reviewer = url.searchParams.get('reviewer_id')
    const mine = url.searchParams.get('scope') === 'created_by_me'
    return list(all.filter((x) => (!reviewer || x.reviewers.some((r) => String(r.user.id) === reviewer)) && (!mine || x.mr.author.id === state.me.id)).map((x) => x.mr))
  }
  const another = state.others?.find((x) => String(x.mr.project_id) === parts[1] && String(x.mr.iid) === parts[3])
  if (another && parts[2] === 'merge_requests' && parts[4] === 'reviewers' && method === 'GET') return list(another.reviewers)
  if (parts[0] !== 'projects' || ![project.path, String(project.id)].includes(parts[1])) return json({ message: '404 Project Not Found' }, 404)
  if (!['GET', 'HEAD'].includes(method) && parts[1] !== String(project.id)) return json({ message: 'a write must use the number of the project' }, 500)
  if (parts[2] === 'repository') {
    if (parts[3] === 'branches') return parts[4] === state.mr.target_branch ? json({ name: parts[4], commit: { id: sha('target') } }) : json({ message: '404 Branch Not Found' }, 404)
    if (parts[3] === 'tree') {
      const at = url.searchParams.get('path') ? `${url.searchParams.get('path')}/` : ''
      const names = new Map<string, string>()
      for (const path of Object.keys(state.texts[url.searchParams.get('ref')!] ?? {})) if (path.startsWith(at)) names.set(path.slice(at.length).split('/')[0], path.slice(at.length).includes('/') ? 'tree' : 'blob')
      return names.size ? list([...names].map(([name, type]) => ({ name, type, path: at + name }))) : json({ message: '404 invalid revision or path Not Found' }, 404)
    }
    if (parts[3] !== 'files') return missing()
    const text = state.texts[url.searchParams.get('ref')!]?.[parts[4]]
    if (text === undefined) return json({ message: '404 File Not Found' }, 404)
    const bytes = text.startsWith('base64:') ? Buffer.from(text.slice(7), 'base64') : Buffer.from(text)
    if (method === 'HEAD') return { status: 200, headers: { 'X-Gitlab-Size': String(bytes.length) }, body: '' }
    return { status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: bytes }
  }
  if (parts[2] !== 'merge_requests' || parts[3] !== String(state.mr.iid)) return json({ message: '404 Not found' }, 404)
  const rest = parts.slice(4)
  if (method === 'GET') {
    if (!rest.length) return json({ ...state.mr, user_notes_count: notesOf(state).filter((n) => !n.system).length })
    if (rest[0] === 'notes' && url.searchParams.get('order_by') === 'updated_at') return json(notesOf(state).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, Number(url.searchParams.get('per_page'))))
    if (rest[0] === 'diffs') return list(state.diffs)
    if (rest[0] === 'discussions') return list(state.discussions)
    if (rest[0] === 'draft_notes') return draftNotes(folder, state, 'GET', [], undefined, () => undefined)
    if (rest[0] === 'reviewers') return list(state.reviewers)
    if (rest[0] === 'approvals') return json(approvals(state))
    const commit = (id: string) => ({ id, title: state.about[id]?.title ?? id, message: `${state.about[id]?.title ?? id}\n`, authored_date: state.about[id]?.written ?? '', committed_date: new Date().toISOString() })
    if (rest[0] === 'commits') return list(state.commits.map(commit))
    if (rest[0] === 'versions') {
      const about = (v: State['versions'][number]) => ({ id: v.id, head_commit_sha: v.refs.head_sha, base_commit_sha: v.refs.base_sha, start_commit_sha: v.refs.start_sha, created_at: v.created, state: v.state ?? 'collected', real_size: String(v.diffs.length) })
      if (!rest[1]) return list(state.versions.map(about))
      const v = state.versions.find((x) => String(x.id) === rest[1])
      return v ? json({ ...about(v), commits: v.commits.map(commit), diffs: v.state === 'without_files' ? [] : v.diffs }) : json({ message: '404 Not found' }, 404)
    }
    return missing()
  }
  if (method === 'PUT' && !rest.length) {
    state.mr.description = body.description
    write(folder, state)
    return json(state.mr)
  }
  // Number notes like GitLab: always higher than before.
  const next = Math.max(5000, ...state.discussions.flatMap((d) => d.notes.map((n: any) => n.id))) + 1
  const note = (more: object) => ({ id: next, body: (body?.body ?? '').trim(), author: state.me, created_at: new Date().toISOString(), system: false, resolvable: false, resolved: false, ...more })
  if (rest[0] === 'draft_notes') return draftNotes(folder, state, method, rest.slice(1), body, note)
  if (rest[0] === 'approve' || rest[0] === 'unapprove') {
    const { by } = state.approvals
    const mine = by.some((u) => u.id === state.me.id)
    if (rest[0] === 'unapprove') {
      if (!mine) return json({ message: '404 Not Found' }, 404)
      state.approvals.by = by.filter((u) => u.id !== state.me.id)
      news(state, 'unapproved this merge request')
    } else {
      if (body?.sha && body.sha !== state.mr.diff_refs.head_sha) return json({ message: `SHA does not match HEAD of source branch: ${state.mr.diff_refs.head_sha}` }, 409)
      if (mine || (state.approvals.rules && !state.approvals.can)) return json({ message: '401 Unauthorized' }, 401)
      by.push(state.me)
      news(state, 'approved this merge request')
    }
    write(folder, state)
    return json(approvals(state), 201)
  }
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
  if (rest[0] !== 'discussions') return missing()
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

const approvals = ({ approvals: { rules, can, by }, me }: State) => {
  const mine = by.some((u) => u.id === me.id)
  return { approved: true, user_has_approved: mine, user_can_approve: rules && can && !mine, merge_request_approvers_available: rules, has_approval_rules: rules, approved_by: by.map((user) => ({ user })) }
}

/** Drafts as GitLab has them: almost every place is accepted, and only publishing it can fail. */
function draftNotes(folder: string, state: State, method: string, rest: string[], body: any, note: (more: object) => any): Answer {
  const place = (d: any) => d.position?.new_path || d.position?.old_path
  const knows = (d: any) => !!place(d) && d.position.position_type === 'text' && (d.position.head_sha !== state.mr.diff_refs.head_sha ? !!state.texts[d.position.head_sha] : validLine(state, d.position))
  const shown = (d: any) => ({ ...d, line_code: knows(d) ? 'abc_1_1' : null })
  if (method === 'GET') return json(state.drafts.map(shown))
  const done = (answer: Answer) => (write(folder, state), answer)
  const publish = (d: any) => {
    if (!d.note.trim() || (state.refuse && d.note.includes(state.refuse)) || (place(d) && d.position.position_type === 'text' && !knows(d))) return false
    const n = { ...note({ resolvable: true, ...(place(d) && { position: d.position }) }), id: Math.max(5000, ...state.discussions.flatMap((x) => x.notes.map((y: any) => y.id))) + 1, body: d.note.replace(/\r\n/g, '\n').trimEnd() }
    const thread = state.discussions.find((x) => x.id === d.discussion_id)
    if (thread) {
      thread.notes.push(n)
      for (const x of thread.notes) if (x.resolvable) x.resolved = d.resolve_discussion
    } else state.discussions.push({ id: sha(`discussion ${n.id}`), individual_note: false, notes: [n] })
    state.drafts = state.drafts.filter((x) => x.id !== d.id)
    return true
  }
  if (method === 'POST' && rest[0] === 'bulk_publish') {
    if (!Array.isArray(body.ids)) return json({ message: 'a test must never publish everything' }, 500)
    for (const d of [...state.drafts]) if (body.ids.includes(d.id)) publish(d)
    if (body.reviewer_state === 'requested_changes') state.approvals.by = state.approvals.by.filter((u) => u.id !== state.me.id)
    if (body.reviewer_state) news(state, body.reviewer_state === 'reviewed' ? 'left review comments' : 'requested changes')
    if (body.reviewer_state) state.reviewers = [...state.reviewers.filter((x) => x.user.id !== state.me.id), { user: state.me, state: body.reviewer_state }]
    return done({ status: 204, body: '' })
  }
  if (method === 'POST') {
    if (body.in_reply_to_discussion_id && !state.discussions.some((x) => x.id === body.in_reply_to_discussion_id)) return json({ message: { base: ['Thread to reply to cannot be found'] } }, 400)
    const d = {
      id: 90000 + Number(process.hrtime.bigint() % 1_000_000_000n), author_id: state.me.id, note: body.note, resolve_discussion: body.resolve_discussion === true, discussion_id: body.in_reply_to_discussion_id ?? null,
      position: body.position ? { old_line: null, new_line: null, ...body.position } : { position_type: 'text', new_path: null, old_path: null, head_sha: null },
    }
    state.drafts.push(d)
    return done(json(shown(d), 201))
  }
  const d = state.drafts.find((x) => String(x.id) === rest[0])
  if (!d) return json({ message: '404 Not found' }, 404)
  if (method === 'DELETE') {
    state.drafts = state.drafts.filter((x) => x !== d)
    return done({ status: 204, body: '' })
  }
  if (rest[1] === 'publish') return publish(d) ? done({ status: 204, body: '' }) : json({ message: '500 Internal Server Error' }, 500)
  d.note = body.note
  return done(json(shown(d)))
}
