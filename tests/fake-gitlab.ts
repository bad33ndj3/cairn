/** An invented GitLab in a folder. It knows one merge request, a few more for the lists of the overview, and refuses the same places as the real one. */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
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
  /** The user of a test with one user. A request through the fake sign-in is of the user of its token, see `handle`. */
  me: any
  /** By user name: the projects that GitLab does not show to that person. It answers 404, and lists nothing of them. */
  closed?: Record<string, string[]>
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
  approvals: { rules: boolean; can: boolean; by: any[]; required?: number }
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
  /** Every request takes this many milliseconds. */
  wait?: number
  /** This GitLab also answers GraphQL. Without it, the address does not exist. */
  graphql?: boolean
  /** The most points for one GraphQL question. GitLab.com allows 250. */
  points?: number
  /** A GraphQL question with more merge requests on a page than this runs out of time. Then a part of the answer comes with an error. */
  slowAbove?: number
  /** GitLab allows each user this many requests in `seconds`, and then answers 429. */
  rate?: { limit: number; seconds: number }
  /** More open merge requests, only for the lists of the overview and their reviewers. */
  others?: Other[]
  /** The pipelines of the merge request, newest first, as GitLab gives one pipeline, with its jobs. */
  pipelines?: FakePipeline[]
  /** The log of a job, by its id. A job without one gets a short log of its status. */
  logs?: Record<string, string>
}
export type FakeJob = { id: number; name: string; stage: string; status: string; allow_failure: boolean; duration: number | null; started_at: string | null }
export type FakePipeline = { id: number; sha: string; status: string; source: string; created_at: string; duration: number | null; jobs: FakeJob[] }
/** `opens`: cairn can open it. It has the same files as the one merge request, and no comments. */
export type Other = { mr: any; reviewers: { user: any; state: string }[]; opens?: true }

/** An invented open merge request for the overview. Only the lists and its reviewers know it. */
export type OtherMore = {
  title?: string; project?: { id: number; path: string }; author?: any; reviewers?: { user: any; state: string }[]; head?: string; description?: string; updated?: string; mergeable?: boolean
  /** The status of the latest pipeline, as GitLab writes it, such as `failed` or `running`. Only the merge request on its own says it. */
  pipeline?: string
  conflict?: boolean
  /** GitLab blocks the merge on threads that are not resolved. */
  threads?: boolean
  draft?: boolean
  /** `detailed_merge_status` when it is not `mergeable` or `not_approved`. */
  merge?: string
  /** cairn can open it. Then it is in the project of the one merge request. */
  opens?: true
}
export function other(iid: number, more: OtherMore = {}): Other {
  const at = more.project ?? (more.opens ? project : { id: 5151, path: 'parcels/web' })
  return {
    mr: {
      iid, project_id: at.id, title: more.title ?? `Change number ${iid}`, description: more.description ?? 'Why we do this.', state: 'opened', draft: false,
      author: more.author ?? people.sam, sha: more.head ?? sha(`other ${iid}`), references: { full: `${at.path}!${iid}` },
      web_url: `https://gitlab.com/${at.path}/-/merge_requests/${iid}`, updated_at: more.updated ?? '2026-01-05T10:00:00Z',
      detailed_merge_status: more.merge ?? (more.mergeable ? 'mergeable' : 'not_approved'), reviewers: (more.reviewers ?? []).map((r) => r.user),
      has_conflicts: !!more.conflict, blocking_discussions_resolved: !more.threads, ...(more.draft && { draft: true }),
      ...(more.pipeline && { head_pipeline: { id: 9000 + iid, status: more.pipeline } }),
    },
    reviewers: more.reviewers ?? [],
    ...(more.opens && { opens: true }),
  }
}

/**
 * 15 invented pipelines, as on the build page: the newest failed in lint, and its review app waits for a click.
 * The unit job of the newest one has a log of `lines` lines. The commits are those of the merge request, newest first.
 */
export function fifteenPipelines(state: State, lines = 10_000) {
  const plan: [string, [string, number][]][] = [
    ['build', [['compile', 72], ['docker-image', 160]]],
    ['test', [['unit', 185], ['integration', 391], ['openspec validate', 18]]],
    ['quality', [['lint', 54], ['sast', 107]]],
    ['deploy', [['review-app', 0]]],
  ]
  const runs = ['ooxr', 'ooxs', 'ooxr', 'ooxs', 'oxss', 'ooor', 'ooos', 'oxss', 'xsss', 'ooor', 'ooos', 'oxss', 'ooos', 'ooor', 'ooos']
  const seconds = [852, 838, 903, 880, 561, 895, 842, 370, 164, 330, 312, 65, 320, 341, 309]
  const ids = [10482, 10479, 10471, 10470, 10468, 10466, 10465, 10463, 10461, 10458, 10457, 10455, 10453, 10452, 10451]
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  state.pipelines = runs.map((run, i) => {
    const id = ids[i]
    let n = 0
    const jobs = plan.flatMap(([stage, list], s) => list.map(([name, time], j): FakeJob => {
      const letter = run[s]
      const status = letter === 'o' ? 'success' : letter === 'x' ? (j === 0 ? 'failed' : 'success') : letter === 'r' ? 'manual' : 'skipped'
      const ran = status === 'success' || status === 'failed'
      return { id: id * 10 + n++, name, stage, status, allow_failure: false, duration: ran ? time : null, started_at: ran ? at(120 + i * 20 - s) : null }
    }))
    return { id, sha: state.commits[Math.min(Math.floor(i / 4), state.commits.length - 1)], status: run.includes('x') ? 'failed' : 'success', source: i % 2 ? 'push' : 'merge_request_event', created_at: at(120 + i * 20), duration: seconds[i], jobs }
  })
  const newest = state.pipelines[0].jobs
  const lint = newest.find((j) => j.name === 'lint')!
  const unit = newest.find((j) => j.name === 'unit')!
  state.logs = {
    [lint.id]: ['\x1b[32;1m$ golangci-lint run ./...\x1b[0;m', '\x1b[31;1minternal/delivery/worker.go:43:4: Error return value of `w.q.MarkDead` is not checked (errcheck)\x1b[0;m', '            w.q.MarkDead(ctx, d.ID)', '            ^', '1 issues:', '* errcheck: 1', '\x1b[31;1mERROR: Job failed: exit code 1\x1b[0;m', ''].join('\n'),
    [unit.id]: Array.from({ length: lines }, (_, i) => (i === lines - 1 ? '\x1b[32;1mJob succeeded\x1b[0;m' : `ok  parcels/unit/case-${i + 1}  <b>${i + 1}</b>`)).join('\n') + '\n',
  }
}

export const sha = (name: string) => createHash('sha1').update(name).digest('hex')
/** A version, as the screens name it. */
export const at = (head: string, base = 'base') => ({ head: sha(head), base: sha(base) })
export const project = { id: 4242, path: 'parcels/api' }
export const link = `https://gitlab.com/${project.path}/-/merge_requests/12`
export const people = {
  robin: { id: 1, name: 'Robin', username: 'robin' },
  sam: { id: 2, name: 'Sam', username: 'sam' },
  /** The same person as robin, with a private account. */
  home: { id: 3, name: 'Robin at home', username: 'robin-home' },
}
export type User = (typeof people)[keyof typeof people]

/** 14 invented projects of the parcels group, for a long list. */
export const projects14 = ['api', 'web', 'app', 'couriers', 'labels', 'billing', 'depots', 'tracking', 'returns', 'notify', 'search', 'maps', 'docs', 'infra'].map((name, i) => ({ id: 6000 + i, path: `parcels/${name}` }))
const subjects = ['Count parcels per day', 'Show the courier on the label', 'Retry a failed pickup', 'Keep the depot open on Sunday', 'Print two labels at once', 'Round the price per parcel', 'Track a parcel by its code', 'Send a mail when a return arrives', 'Search parcels by street', 'Draw the route on the map']
const facts: OtherMore[] = [{ pipeline: 'failed', merge: 'ci_must_pass' }, { conflict: true, merge: 'conflict' }, {}, { threads: true, merge: 'discussions_not_resolved' }, { pipeline: 'running', merge: 'ci_still_running' }, { mergeable: true, pipeline: 'success' }]
/**
 * 50 open merge requests in 14 projects: 30 to review, 15 of the user, 5 where the author has to act. Invented data only.
 * `width` makes the title of the first one that long, such as 120 characters.
 */
export function fifty({ width }: { width?: number } = {}): Other[] {
  return Array.from({ length: 50 }, (_, i) => {
    const group = i < 30 ? 'review' : i < 45 ? 'yours' : 'author'
    const title = `${subjects[i % subjects.length]} ${i + 1}`
    return other(100 + i, {
      title: i === 0 && width ? `${title} and ${'keep the parcel safe while it waits '.repeat(9)}`.slice(0, width) : title,
      project: projects14[i % 14], updated: new Date(Date.UTC(2026, 0, 7, 12) - i * 3_600_000).toISOString(),
      ...(group === 'yours' ? { author: people.robin } : { reviewers: [{ user: people.robin, state: group === 'review' ? 'unreviewed' : 'requested_changes' }] }),
      ...(group === 'yours' ? facts[i % facts.length] : { ...facts[i % (facts.length - 1)] }),
    })
  })
}
/** A few merge requests, all in one project. */
export const inOneProject = (): Other[] => [
  other(30, { title: 'Count parcels per day', reviewers: [{ user: people.robin, state: 'unreviewed' }], pipeline: 'failed', merge: 'ci_must_pass', updated: '2026-01-07T10:00:00Z' }),
  other(31, { title: 'Show the courier', author: people.robin, mergeable: true, updated: '2026-01-07T09:00:00Z' }),
  other(32, { title: 'Retry a failed pickup', reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-01-06T10:00:00Z' }),
]

const read = (folder: string): State => JSON.parse(readFileSync(join(folder, 'gitlab.json'), 'utf8'))
/** The last state that was read, for requests that only read. A large merge request takes long to parse, and that must not count as time of GitLab. */
let last: { folder: string; file: string; state: State } | undefined
const seen = (folder: string): State => {
  const { ino, mtimeMs, size } = statSync(join(folder, 'gitlab.json'))
  const file = `${ino} ${mtimeMs} ${size}`
  if (last?.folder !== folder || last.file !== file) last = { folder, file, state: read(folder) }
  return last.state
}
/** Does this request wait? */
export const held = (folder: string, path: string) => {
  try {
    const { hold } = seen(folder)
    return !!hold && path.includes(hold)
  } catch {
    return false
  }
}
export const waitOf = (folder: string) => {
  try {
    return seen(folder).wait ?? 0
  } catch {
    return 0
  }
}
export const speaksGraphql = (folder: string) => {
  try {
    return seen(folder).graphql === true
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
  /** The merge request goes to another target branch, that starts at this commit. Nobody pushes, so the head commit stays. */
  retarget?: string
  created?: string
}

/** Makes a new version. An undefined side means that the file is not there. */
function version(state: State, name: string, files: Files, how: Push = {}) {
  const before = state.versions[0]
  const other = how.retarget ?? how.rebase
  const [base, head] = [other ? sha(other) : (before?.refs.base_sha ?? sha('base')), how.retarget ? before.refs.head_sha : sha(name)]
  // What is not in the changes is the same on both sides.
  state.texts[base] ??= { ...(how.retarget ? state.texts[head] : state.rest) }
  if (!how.retarget) state.texts[head] = { ...state.rest }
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
  if (how.retarget) {
    state.texts[sha('target')] = { ...state.texts[base] }
    state.mr.target_branch = name
  } else if (how.rebase) {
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

/**
 * Did an earlier version with this head commit have other changes? Then GitLab from 19.7 refuses an approval with `sha` until the next push:
 * https://docs.gitlab.com/api/merge_request_approvals/#approve-merge-request. Like a patch id, it does not look at the line numbers.
 */
function changedAtHead({ version, versions: [now, ...before] }: State) {
  const [big, small] = version.split('.').map(Number)
  const changes = (v: State['versions'][number]) => JSON.stringify(v.diffs.map((d) => [d.old_path, d.new_path, d.diff.replace(/^@@.*$/gm, '')]))
  return (big > 19 || (big === 19 && small >= 7)) && before.some((v) => v.refs.head_sha === now.refs.head_sha && changes(v) !== changes(now))
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
/** GitLab also writes news between the comments, such as "approved this merge request". */
const system = (author: any, body: string, at = ago(0)) => ({ id: ++noteId, body, author, created_at: at, system: true, resolvable: false })
const news = (state: State, body: string, author: User, at?: string) => {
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
    /** Another target branch, without a push. `next` has the files that are in the changes now. */
    retarget: (branch: string, next: Files) => change((s) => version(s, branch, next, { retarget: branch })),
    /** A decision that somebody made in another program, such as the website of GitLab. */
    decide: (body: 'approved this merge request' | 'requested changes' | 'left review comments', author = people.robin, minutesAgo = 30) => change((s) => news(s, body, author, ago(minutesAgo))),
    position: (path: string, lines: { old_line?: number; new_line?: number; line_range?: object; position_type?: string }, head = sha('head')) => ({
      position_type: 'text', old_path: path, new_path: path, base_sha: sha('base'), start_sha: sha('base'), head_sha: head, old_line: null, new_line: null, ...lines,
    }),
    log: () => (existsSync(join(folder, 'log')) ? readFileSync(join(folder, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []) as { method: string; path: string; body?: any; user: string; at: number }[],
    writes() {
      return this.log().filter((l) => !['GET', 'HEAD'].includes(l.method))
    },
  }
}
export type Fake = ReturnType<typeof createFake>

type Answer = { status: number; headers?: Record<string, string>; body: string | Buffer } | undefined

/**
 * Is this a line that GitLab knows? Unchanged lines need both numbers, and they must belong together.
 * GitLab looks in the comparison of the three commits that the place names, so a line of an earlier version is good too:
 * https://gitlab.com/gitlab-org/gitlab/-/blob/v19.7.0-ee/lib/gitlab/diff/position.rb (`find_diff_file`)
 * It takes any commits of the repository. This fake only knows the versions of the merge request, so other commits have no lines.
 */
function validLine(state: State, p: any): boolean {
  const named = ({ refs }: State['versions'][number]) => refs.base_sha === p.base_sha && refs.start_sha === p.start_sha && refs.head_sha === p.head_sha
  // A test can change `state.diffs`, which are the changes of the newest version.
  const diffs = state.versions.slice(1).find(named)?.diffs ?? (named(state.versions[0]) ? state.diffs : undefined)
  const d = diffs?.find((x) => x.new_path === p.new_path && x.old_path === p.old_path)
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

/** Counts the requests of each user as GitLab.com does, and says in each answer how many are left: https://docs.gitlab.com/user/gitlab_com/rate_limits/ */
const counted = new Map<string, { count: number; until: number }>()
function countIn(folder: string, user: number, { limit, seconds }: NonNullable<State['rate']>) {
  const key = `${folder} ${user}`
  let now = counted.get(key)
  if (!now || now.until <= Date.now()) counted.set(key, (now = { count: 0, until: Date.now() + seconds * 1000 }))
  const left = limit - ++now.count
  return { left, wait: Math.max(1, Math.ceil((now.until - Date.now()) / 1000)), headers: { 'RateLimit-Limit': String(limit), 'RateLimit-Remaining': String(Math.max(0, left)), 'RateLimit-Reset': String(Math.ceil(now.until / 1000)) } as Record<string, string> }
}

/** `user` is who the token of the request belongs to. Only a test that calls this without a login leaves it out. */
export function handle(folder: string, method: string, path: string, body?: any, user?: User): Answer {
  const at = Date.now()
  const state = method === 'GET' || method === 'HEAD' ? seen(folder) : read(folder)
  // `state.me` can say more about the same person, such as a picture. It never says who asks.
  const me = !user || user.id === state.me.id ? state.me : user
  appendFileSync(join(folder, 'log'), JSON.stringify({ method, path, body, user: me.username, at }) + '\n')
  if (state.cut) return
  const rate = state.rate && countIn(folder, me.id, state.rate)
  if (rate && rate.left < 0) return { status: 429, headers: { ...rate.headers, 'Retry-After': String(rate.wait) }, body: 'Retry later\n' }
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
  const answer = work(folder, state, me, method, path, body)
  if (answer && rate) answer.headers = { ...answer.headers, ...rate.headers }
  if (cut) write(folder, { ...read(folder), cut: true })
  return lose ? undefined : answer
}

const json = (value: unknown, status = 200, headers = {}): Answer => ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value) })

/** The state as if this is the one merge request. Nobody can write to it. */
const asOne = (state: State, { mr, reviewers }: Other): State => ({
  ...state, others: [], discussions: [], drafts: [], reviewers, pipelines: [], approvals: { ...state.approvals, by: [] },
  mr: { ...state.mr, iid: mr.iid, title: mr.title, description: mr.description, web_url: mr.web_url, author: mr.author },
})

function work(folder: string, state: State, me: User, method: string, path: string, body: any): Answer {
  const missing = () => {
    appendFileSync(join(folder, 'missing'), method + ' ' + path + '\n')
    return json({ message: 'No fake reply' }, 500)
  }
  const url = new URL(path, 'https://x/')
  const parts = url.pathname.slice(1).split('/').map(decodeURIComponent)
  if (path === 'user') return json(me)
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
  const closed = state.closed?.[me.username] ?? []
  const all = [first, ...(state.others ?? [])].filter((x) => !closed.includes(x.mr.references.full.split('!')[0]))
  if (parts[0] === 'merge_requests' && parts.length === 1 && method === 'GET') {
    if (url.searchParams.get('state') !== 'opened') return missing()
    const reviewer = url.searchParams.get('reviewer_id')
    const mine = url.searchParams.get('scope') === 'created_by_me'
    // As in GitLab, a list often has not checked whether a merge request can be merged, and it never has the pipeline.
    return list(all.filter((x) => (!reviewer || x.reviewers.some((r) => String(r.user.id) === reviewer)) && (!mine || x.mr.author.id === me.id)).map(({ mr: { head_pipeline, ...mr } }) => ({ ...mr, detailed_merge_status: 'unchecked' })))
  }
  if (path.startsWith('graphql?') && method === 'GET') return state.graphql ? graphql(state, me, all, url, closed.includes(project.path) ? undefined : project.path) : json({ message: '404 Not Found' }, 404)
  const opens = all.find((x) => x.opens && [project.path, String(project.id)].includes(parts[1]) && parts[2] === 'merge_requests' && String(x.mr.iid) === parts[3])
  if (opens) return method === 'GET' ? work(folder, asOne(state, opens), me, method, path, body) : missing()
  const another = all.find((x) => x !== first && String(x.mr.project_id) === parts[1] && String(x.mr.iid) === parts[3])
  if (another && parts[2] === 'merge_requests' && parts[4] === 'reviewers' && method === 'GET') return list(another.reviewers)
  if (another && parts[2] === 'merge_requests' && parts.length === 4 && method === 'GET') return json(another.mr)
  if (parts[0] !== 'projects' || ![project.path, String(project.id)].includes(parts[1]) || closed.includes(project.path)) return json({ message: '404 Project Not Found' }, 404)
  if (!['GET', 'HEAD'].includes(method) && parts[1] !== String(project.id)) return json({ message: 'a write must use the number of the project' }, 500)
  if (parts[2] === 'repository') {
    if (parts[3] === 'branches') return parts[4] === state.mr.target_branch ? json({ name: parts[4], commit: { id: sha('target') } }) : json({ message: '404 Branch Not Found' }, 404)
    if (parts[3] === 'tree') {
      const at = url.searchParams.get('path') ? `${url.searchParams.get('path')}/` : ''
      const names = new Map<string, string>()
      for (const path of Object.keys(state.texts[url.searchParams.get('ref')!] ?? {})) if (path.startsWith(at)) names.set(path.slice(at.length).split('/')[0], path.slice(at.length).includes('/') ? 'tree' : 'blob')
      return names.size ? list([...names].map(([name, type]) => ({ name, type, path: at + name }))) : json({ message: '404 invalid revision or path Not Found' }, 404)
    }
    if (parts[3] === 'commits' && parts[5] === 'diff') {
      // The diff of the push that made this commit. The fake has no diffs of single commits, so it shows what the version changed.
      const v = state.versions.find((x) => x.refs.head_sha === parts[4])
      return v ? list(v.diffs) : state.about[parts[4]] ? list([]) : json({ message: '404 Commit Not Found' }, 404)
    }
    if (parts[3] !== 'files') return missing()
    const text = state.texts[url.searchParams.get('ref')!]?.[parts[4]]
    if (text === undefined) return json({ message: '404 File Not Found' }, 404)
    const bytes = text.startsWith('base64:') ? Buffer.from(text.slice(7), 'base64') : Buffer.from(text)
    if (method === 'HEAD') return { status: 200, headers: { 'X-Gitlab-Size': String(bytes.length) }, body: '' }
    return { status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: bytes }
  }
  if (parts[2] === 'pipelines' && method === 'GET') {
    const p = state.pipelines?.find((x) => String(x.id) === parts[3])
    if (!p) return json({ message: '404 Not found' }, 404)
    if (parts.length === 4) return json({ id: p.id, sha: p.sha, status: p.status, source: p.source, created_at: p.created_at, duration: p.duration })
    // As GitLab: the newest job first.
    if (parts[4] === 'jobs' && parts.length === 5) return list([...p.jobs].sort((a, b) => b.id - a.id).map((j) => ({ ...j, pipeline: { id: p.id } })))
    return missing()
  }
  if (parts[2] === 'jobs' && parts[4] === 'trace' && method === 'GET') {
    const job = state.pipelines?.flatMap((p) => p.jobs).find((j) => String(j.id) === parts[3])
    if (!job) return json({ message: '404 Not found' }, 404)
    const text = state.logs?.[job.id] ?? (job.started_at ? `\x1b[32;1m$ make ${job.name.replace(/ /g, '-')}\x1b[0;m\nok\n${job.status === 'failed' ? '\x1b[31;1mERROR: Job failed: exit code 1\x1b[0;m' : '\x1b[32;1mJob succeeded\x1b[0;m'}\n` : '')
    return { status: 200, headers: { 'Content-Type': 'text/plain' }, body: text }
  }
  if (parts[2] !== 'merge_requests' || parts[3] !== String(state.mr.iid)) return json({ message: '404 Not found' }, 404)
  const rest = parts.slice(4)
  if (method === 'GET') {
    if (!rest.length) return json({ ...state.mr, user_notes_count: notesOf(state).filter((n) => !n.system).length })
    if (rest[0] === 'notes' && url.searchParams.get('order_by') === 'updated_at') return json(notesOf(state).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, Number(url.searchParams.get('per_page'))))
    if (rest[0] === 'diffs') return list(state.diffs)
    if (rest[0] === 'discussions') return list(state.discussions)
    if (rest[0] === 'draft_notes') return draftNotes(folder, state, me, 'GET', [], undefined, () => undefined)
    if (rest[0] === 'reviewers') return list(state.reviewers)
    if (rest[0] === 'approvals') return json(approvals(state, me))
    const commit = (id: string) => ({ id, title: state.about[id]?.title ?? id, message: `${state.about[id]?.title ?? id}\n`, author_name: state.mr.author.name, authored_date: state.about[id]?.written ?? '', committed_date: new Date().toISOString() })
    if (rest[0] === 'commits') return list(state.commits.map(commit))
    if (rest[0] === 'pipelines' && rest.length === 1) return list((state.pipelines ?? []).map(({ id, sha, status, source, created_at }) => ({ id, iid: id - 10000, project_id: project.id, sha, ref: `refs/merge-requests/${state.mr.iid}/head`, status, source, created_at, updated_at: created_at, web_url: `https://gitlab.com/${project.path}/-/pipelines/${id}` })))
    if (rest[0] === 'versions') {
      const about = (v: State['versions'][number]) => ({ id: v.id, head_commit_sha: v.refs.head_sha, base_commit_sha: v.refs.base_sha, start_commit_sha: v.refs.start_sha, created_at: v.created, state: v.state ?? 'collected', real_size: String(v.diffs.length) })
      if (!rest[1]) return list(state.versions.map(about))
      const v = state.versions.find((x) => String(x.id) === rest[1])
      return v ? json({ ...about(v), commits: v.commits.map(commit), diffs: v.state === 'without_files' ? [] : v.diffs }) : json({ message: '404 Not found' }, 404)
    }
    return missing()
  }
  if (method === 'PUT' && rest[0] === 'merge') {
    // As GitLab: 401 without the right, 405 when it cannot be merged, 409 when `sha` is not the head of the branch.
    if (state.mr.user?.can_merge === false) return json({ message: '401 Unauthorized' }, 401)
    if (state.mr.state !== 'opened') return json({ message: '405 Method Not Allowed' }, 405)
    if (body?.sha && body.sha !== state.mr.diff_refs.head_sha) return json({ message: 'SHA does not match HEAD of source branch' }, 409)
    const running = ['created', 'pending', 'running'].includes(state.mr.head_pipeline?.status)
    if (body?.auto_merge && running) state.mr.merge_when_pipeline_succeeds = true
    else if (state.mr.detailed_merge_status !== 'mergeable' || state.mr.draft) return json({ message: '405 Method Not Allowed' }, 405)
    else {
      Object.assign(state.mr, { state: 'merged', detailed_merge_status: 'not_open', merged_by: me, squash: body?.squash === true, force_remove_source_branch: body?.should_remove_source_branch === true })
      news(state, 'merged', me)
    }
    write(folder, state)
    return json(state.mr)
  }
  if (method === 'PUT' && !rest.length) {
    state.mr.description = body.description
    write(folder, state)
    return json(state.mr)
  }
  // Number notes like GitLab: always higher than before.
  const next = Math.max(5000, ...state.discussions.flatMap((d) => d.notes.map((n: any) => n.id))) + 1
  const note = (more: object) => ({ id: next, body: (body?.body ?? '').trim(), author: me, created_at: new Date().toISOString(), system: false, resolvable: false, resolved: false, ...more })
  if (rest[0] === 'draft_notes') return draftNotes(folder, state, me, method, rest.slice(1), body, note)
  if (rest[0] === 'approve' || rest[0] === 'unapprove') {
    const { by } = state.approvals
    const mine = by.some((u) => u.id === me.id)
    if (rest[0] === 'unapprove') {
      if (!mine) return json({ message: '404 Not Found' }, 404)
      state.approvals.by = by.filter((u) => u.id !== me.id)
      news(state, 'unapproved this merge request', me)
    } else {
      if (body?.sha && body.sha !== state.mr.diff_refs.head_sha) return json({ message: `SHA does not match HEAD of source branch: ${state.mr.diff_refs.head_sha}` }, 409)
      if (body?.sha && changedAtHead(state)) return json({ message: 'Merge request diff changed since a version with this SHA. Approve after the next push, or without the SHA after reviewing the current diff.' }, 409)
      if (mine || (state.approvals.rules && !state.approvals.can)) return json({ message: '401 Unauthorized' }, 401)
      by.push(me)
      news(state, 'approved this merge request', me)
    }
    write(folder, state)
    return json(approvals(state, me), 201)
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
  for (const n of d.notes) if (n.resolvable) Object.assign(n, { resolved: body.resolved, resolved_by: body.resolved ? me : null })
  write(folder, state)
  return json(d)
}

type Field = { name: string; first?: number; after?: number; fields: Field[] }
/** Reads the fields of a GraphQL question, with their arguments. */
function fieldsOf(query: string): Field[] {
  const words = [...query.matchAll(/\([^)]*\)|[{}]|[A-Za-z_]\w*/g)].map((m) => m[0])
  const read = (): Field[] => {
    const fields: Field[] = []
    for (let word = words.shift(); word && word !== '}'; word = words.shift()) {
      const last = fields[fields.length - 1]
      if (word === '{') last.fields = read()
      else if (word[0] === '(') Object.assign(last, { first: Number(/first: (\d+)/.exec(word)?.[1]) || undefined, after: Number(/after: "(\d+)"/.exec(word)?.[1]) || undefined })
      else fields.push({ name: word, fields: [] })
    }
    return fields
  }
  return read()
}
const connections = new Set(['reviewRequestedMergeRequests', 'authoredMergeRequests', 'reviewers'])
/** What a question costs: one point for a field, and a list costs 1% more for every item that it can hold. So 100 items double it. */
const pointsOf = (fields: Field[]): number => fields.reduce((sum, f) => {
  const own = 1 + pointsOf(f.fields)
  return sum + (connections.has(f.name) ? own * (1 + Math.min(f.first ?? 100, 100) / 100) : own)
}, 0)
const knownFields = new Set(['query', 'queryComplexity', 'score', 'limit', 'currentUser', ...connections, 'pageInfo', 'hasNextPage', 'endCursor', 'nodes', 'iid', 'projectId', 'title', 'description', 'draft', 'updatedAt', 'diffHeadSha', 'reference', 'author', 'id', 'name', 'username', 'avatarUrl', 'mergeRequestInteraction', 'reviewState', 'detailedMergeStatus', 'conflicts', 'mergeableDiscussionsState', 'headPipeline', 'status'])

/** The lists of the overview, with what GitLab knows about each merge request. It has the limits and the errors of the real one: https://docs.gitlab.com/api/graphql/ */
function graphql(state: State, me: User & { avatar_url?: string }, all: Other[], url: URL, project: string | undefined): Answer {
  const query = url.searchParams.get('query') ?? ''
  // An error of the question itself also comes with HTTP 200.
  const refuse = (message: string, data?: unknown) => json({ ...(data !== undefined && { data }), errors: [{ message, locations: [{ line: 1, column: 1 }], path: ['query'] }] })
  if (query.length > 10_000) return refuse('Query too large')
  if (query.startsWith('query { project(')) return blobs(state, query, project, refuse)
  const fields = fieldsOf(query)
  const names = (list: Field[]): string[] => list.flatMap((f) => [f.name, ...names(f.fields)])
  const wrong = names(fields).find((name) => !knownFields.has(name))
  if (wrong) return refuse(`Field '${wrong}' doesn't exist`)
  const [score, limit] = [Math.round(pointsOf(fields[0].fields)), state.points ?? 250]
  if (score > limit) return refuse(`Query has complexity of ${score}, which exceeds max complexity of ${limit}`)
  const person = (u: any) => ({ id: `gid://gitlab/User/${u.id}`, name: u.name, username: u.username })
  const node = ({ mr, reviewers }: Other) => ({
    iid: String(mr.iid), projectId: mr.project_id, title: mr.title, description: mr.description, draft: mr.draft === true, updatedAt: mr.updated_at, diffHeadSha: mr.sha,
    reference: mr.references.full, author: { ...person(mr.author), avatarUrl: (mr.author.id === state.me.id ? state.me : mr.author).avatar_url ?? null }, detailedMergeStatus: String(mr.detailed_merge_status ?? 'mergeable').toUpperCase(), conflicts: mr.has_conflicts === true,
    mergeableDiscussionsState: mr.blocking_discussions_resolved !== false, headPipeline: mr.head_pipeline ? { status: mr.head_pipeline.status.toUpperCase() } : null,
    reviewers: { nodes: reviewers.slice(0, 20).map((r) => ({ ...person(r.user), mergeRequestInteraction: { reviewState: r.state.toUpperCase() } })) },
  })
  const user = fields[0].fields.find((f) => f.name === 'currentUser')
  const lists: Record<string, Other[]> = {
    reviewRequestedMergeRequests: all.filter((x) => x.reviewers.some((r) => r.user.id === me.id)),
    authoredMergeRequests: all.filter((x) => x.mr.author.id === me.id),
  }
  let late = false
  const pages = (user?.fields ?? []).filter((f) => lists[f.name]).map(({ name, first = 100, after = 0 }) => {
    const [items, size] = [lists[name], Math.min(first, 100, state.pageSize)]
    late ||= !!state.slowAbove && size > state.slowAbove
    const nodes = items.slice(after, after + size).map(node)
    return [name, { pageInfo: { hasNextPage: items.length > after + size, endCursor: String(after + size) }, nodes: late ? nodes.map((n, i) => (i < nodes.length / 2 ? n : null)) : nodes }]
  })
  const data = { queryComplexity: { score, limit }, currentUser: { ...person(me), avatarUrl: me.avatar_url ?? null, ...Object.fromEntries(pages) } }
  return late ? refuse('Timeout on MergeRequest.reviewers', data) : json({ data })
}

/**
 * The texts of many files of one commit, as gitlab.com answered on 2026-12-23. A question for 100 files costs 225 points: 2 for each path,
 * and a part for the size of the page. A path that is not there is left out. A file that is not text comes without its text.
 */
function blobs(state: State, query: string, project: string | undefined, refuse: (message: string) => Answer): Answer {
  const [, asked, ref, list, size] = /^query \{ project\(fullPath: ("[^"]*")\) \{ repository \{ blobs\(ref: "(\w+)", paths: (\[.*\]), first: (\d+)\) \{ nodes \{ path size rawTextBlob \} \} \} \} \}$/s.exec(query) ?? []
  if (!asked) return refuse('The fake GitLab does not know this question')
  const paths: string[] = JSON.parse(list)
  const [score, limit] = [2 * paths.length + Math.round(Number(size) / 4), state.points ?? 250]
  if (score > limit) return refuse(`Query has complexity of ${score}, which exceeds max complexity of ${limit}`)
  if (JSON.parse(asked) !== project) return json({ data: { project: null } })
  const nodes = paths.slice(0, Math.min(Number(size), 100)).flatMap((path) => {
    const text = state.texts[ref]?.[path]
    if (text === undefined) return []
    const bytes = text.startsWith('base64:') ? Buffer.from(text.slice(7), 'base64') : Buffer.from(text)
    const readable = !bytes.includes(0) && Buffer.from(bytes.toString()).equals(bytes)
    return [{ path, size: bytes.length, rawTextBlob: readable ? bytes.toString() : null }]
  })
  return json({ data: { project: { repository: { blobs: { nodes } } } } })
}

const approvals = ({ approvals: { rules, can, by, required = 0 } }: State, me: User) => {
  const mine = by.some((u) => u.id === me.id)
  return {
    approved: true, user_has_approved: mine, user_can_approve: rules && can && !mine, merge_request_approvers_available: rules, has_approval_rules: rules, approved_by: by.map((user) => ({ user })),
    approvals_required: required, approvals_left: Math.max(0, required - by.length),
  }
}

/** Drafts as GitLab has them: almost every place is accepted, and only publishing it can fail. */
function draftNotes(folder: string, state: State, me: User, method: string, rest: string[], body: any, note: (more: object) => any): Answer {
  const place = (d: any) => d.position?.new_path || d.position?.old_path
  const knows = (d: any) => !!place(d) && d.position.position_type === 'text' && validLine(state, d.position)
  const shown = (d: any) => ({ ...d, line_code: knows(d) ? 'abc_1_1' : null })
  // Nobody else gets a pending comment, so another user cannot see, change or publish it.
  const own = state.drafts.filter((d) => d.author_id === me.id)
  if (method === 'GET') return json(own.map(shown))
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
    for (const d of own) if (body.ids.includes(d.id)) publish(d)
    if (body.reviewer_state === 'requested_changes') state.approvals.by = state.approvals.by.filter((u) => u.id !== me.id)
    if (body.reviewer_state) news(state, body.reviewer_state === 'reviewed' ? 'left review comments' : 'requested changes', me)
    if (body.reviewer_state) state.reviewers = [...state.reviewers.filter((x) => x.user.id !== me.id), { user: me, state: body.reviewer_state }]
    return done({ status: 204, body: '' })
  }
  if (method === 'POST') {
    if (body.in_reply_to_discussion_id && !state.discussions.some((x) => x.id === body.in_reply_to_discussion_id)) return json({ message: { base: ['Thread to reply to cannot be found'] } }, 400)
    const d = {
      id: 90000 + Number(process.hrtime.bigint() % 1_000_000_000n), author_id: me.id, note: body.note, resolve_discussion: body.resolve_discussion === true, discussion_id: body.in_reply_to_discussion_id ?? null,
      position: body.position ? { old_line: null, new_line: null, ...body.position } : { position_type: 'text', new_path: null, old_path: null, head_sha: null },
    }
    state.drafts.push(d)
    return done(json(shown(d), 201))
  }
  const d = own.find((x) => String(x.id) === rest[0])
  if (!d) return json({ message: '404 Not found' }, 404)
  if (method === 'DELETE') {
    state.drafts = state.drafts.filter((x) => x !== d)
    return done({ status: 204, body: '' })
  }
  if (rest[1] === 'publish') return publish(d) ? done({ status: 204, body: '' }) : json({ message: '500 Internal Server Error' }, 500)
  d.note = body.note
  return done(json(shown(d)))
}
