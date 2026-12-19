import { toFile } from '../shared/files'
import { changesFromDiff, changesFromTexts, linePairs, type Change, type Pair } from '../shared/lines'
import { findBlocks, sameCommit } from '../shared/reading-order'
import type { RemoteDraft } from '../shared/pending'
import { lastDecision } from '../shared/since'
import { toPerson, toThread } from '../shared/threads'
import type { ChangedFile, Commit, MrRef, Person, Refs, Side, Snapshot, Standing, Thread } from '../shared/types'
import { fail, ProblemError } from './problem'
import { createHash } from 'node:crypto'

export type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE'
export type Answer = { status: number; headers: Map<string, string>; body: Buffer }
/** Sends one request with the login of the user. It fails with the problem `offline` when there is no answer. */
export type SendRequest = (host: string, method: Method, path: string, body?: object) => Promise<Answer>

const project = (ref: MrRef) => `projects/${encodeURIComponent(ref.project)}`
const mergeRequest = (ref: MrRef) => `${project(ref)}/merge_requests/${ref.iid}`
const json = (answer: Answer): any => {
  try {
    return JSON.parse(answer.body.toString('utf8'))
  } catch {
    return fail('other', 'GitLab gave an answer that cairn cannot read.')
  }
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** What GitLab says about a refusal. It can contain text of others, so it is only shown as text. */
function reason(answer: Answer) {
  try {
    const { message, error } = JSON.parse(answer.body.toString('utf8'))
    const text = message ?? error
    return (typeof text === 'string' ? text : JSON.stringify(text)).slice(0, 300)
  } catch {
    return `HTTP ${answer.status}`
  }
}

function problemOf(answer: Answer, host: string): never {
  // The OAuth client refreshes or ends a login that GitLab no longer accepts. A 401 that still comes here is a refusal of this action.
  if (answer.status === 401 || answer.status === 403) throw new ProblemError({ kind: 'not-allowed', message: `Your login is not allowed to do this. GitLab says: ${reason(answer)}`, host }, answer.status)
  if (answer.status === 404) return fail('no-access', 'It does not exist, or your account has no access to it.', host)
  if (answer.status === 409) return fail('newer', 'There is a newer version of this merge request.', host)
  const wait = Number(answer.headers.get('retry-after'))
  if (answer.status === 429) throw new ProblemError({ kind: 'too-many', message: 'GitLab got too many requests. Try again in a minute.', host, ...(wait > 0 && { wait }) })
  if (answer.status >= 500) return fail('offline', `GitLab has a problem (HTTP ${answer.status}).`, host)
  return fail('refused', `GitLab refused this: ${reason(answer)}`, host)
}

const isCommit = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{40,64}$/.test(id)
/** For a question where "it is not there" is a good answer. Every other problem stays a problem. */
const nothing = (error: unknown) => (error instanceof ProblemError && error.problem.kind === 'no-access' ? undefined : Promise.reject(error))

const atOnce = 6

export type Version = { id: number; created: string; refs: Refs }

export function createGitLab(sendNow: SendRequest) {
  const people = new Map<string, Promise<Person>>()
  let running = 0
  const waiting: (() => void)[] = []

  const send: SendRequest = async (...request) => {
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go))
    else running++
    try {
      return await sendNow(...request)
    } finally {
      // The next one takes over this turn.
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }

  async function get(host: string, path: string, method: 'GET' | 'HEAD' = 'GET', again = 3): Promise<Answer> {
    for (let turn = 0; ; turn++) {
      const answer = await send(host, method, path)
      if (answer.status < 400) return answer
      const seconds = Number(answer.headers.get('retry-after') ?? 10)
      if (answer.status !== 429 || turn >= again || !(seconds <= 60)) problemOf(answer, host)
      await wait(Math.max(1, seconds) * 1000)
    }
  }

  /** A list is complete only when its last page is there. One failed page fails the list. */
  async function list(host: string, path: string): Promise<any[]> {
    const page = (n: number | string) => get(host, `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${n}`)
    const answers = [await page(1)]
    const total = Number(answers[0].headers.get('x-total-pages'))
    if (total > 1) answers.push(...(await Promise.all(Array.from({ length: total - 1 }, (_, i) => page(i + 2)))))
    for (let next = answers[answers.length - 1].headers.get('x-next-page'); next; next = answers[answers.length - 1].headers.get('x-next-page')) {
      if (!/^\d+$/.test(next) || Number(next) <= answers.length) break
      answers.push(await page(next))
    }
    return answers.flatMap((answer) => {
      const items = json(answer)
      return Array.isArray(items) ? items : fail('other', 'GitLab gave an answer that cairn cannot read.')
    })
  }

  const me = (host: string) => {
    const known = people.get(host) ?? get(host, 'user').then((a) => toPerson(json(a)))
    people.set(host, known)
    known.catch(() => people.delete(host))
    return known
  }

  const discussions = (ref: MrRef) => list(ref.host, `${mergeRequest(ref)}/discussions`)
  function toThreads(items: any[]): Thread[] {
    const found = new Map<string, Thread>()
    // A new comment can push a thread to the next page while we read. Then it comes twice.
    for (const item of items) {
      const thread = toThread(item)
      if (thread) found.set(thread.id, thread)
    }
    return [...found.values()]
  }

  const toCommit = (c: any): Commit => ({ id: String(c.id), title: String(c.title ?? ''), message: String(c.message ?? ''), written: String(c.authored_date ?? '') })
  /** The commits of the merge request, newest first. Those of the target branch are not in it. */
  const commits = (ref: MrRef): Promise<Commit[]> => list(ref.host, `${mergeRequest(ref)}/commits`).then((all) => all.map(toCommit))

  /** GitLab keeps a version for every push, newest first. */
  async function versions(ref: MrRef): Promise<Version[]> {
    const all = await list(ref.host, `${mergeRequest(ref)}/versions`)
    return all.map((v) => ({ id: Number(v.id), created: String(v.created_at), refs: { base: String(v.base_commit_sha), start: String(v.start_commit_sha), head: String(v.head_commit_sha) } }))
  }
  /** What was in one version. Undefined when GitLab does not have it anymore, or threw its diffs away. */
  async function versionOf(ref: MrRef, id: number): Promise<{ files: ChangedFile[]; commits: Commit[] } | undefined> {
    const answer = await get(ref.host, `${mergeRequest(ref)}/versions/${id}`).catch(nothing)
    const v = answer && json(answer)
    if (!v || v.state === 'without_files' || (!v.diffs?.length && Number.parseInt(v.real_size) > 0)) return
    return { files: (v.diffs ?? []).map(toFile), commits: (v.commits ?? []).map(toCommit) }
  }

  /** What the user may decide. Undefined when GitLab does not say it: then the rest still works. */
  async function standing(ref: MrRef, user: Promise<Person>): Promise<Standing | undefined> {
    try {
      const [a, reviewers, me] = await Promise.all([get(ref.host, `${mergeRequest(ref)}/approvals`).then(json), list(ref.host, `${mergeRequest(ref)}/reviewers`), user])
      // Without approval rules, as on GitLab Free, `user_can_approve` says no to an author who can approve.
      const rules = a.merge_request_approvers_available === true
      return {
        approved: a.user_has_approved === true,
        mayApprove: !rules || a.user_can_approve === true || a.user_has_approved === true,
        requested: reviewers.some((r) => r.user?.id === me.id && r.state === 'requested_changes'),
        // The same plans of GitLab have both.
        blocks: rules,
      }
    } catch (error) {
      if (error instanceof ProblemError && error.problem.kind !== 'sign-in') return
      throw error
    }
  }

  /** The last commit of a branch. Undefined when the branch is gone. */
  async function headOf(ref: MrRef, branch: string): Promise<string | undefined> {
    const answer = await get(ref.host, `${project(ref)}/repository/branches/${encodeURIComponent(branch)}`).catch(nothing)
    const id = answer && json(answer).commit?.id
    return isCommit(id) ? id : undefined
  }

  /**
   * Changes when something changed that cairn shows. `updated_at` of a merge request is not enough: it stays the same
   * after many answers, changed comments, resolved threads and decisions. Those all change the last note,
   * and a deleted comment changes the number of notes.
   */
  const markOf = (mr: any, lastNote: string) =>
    createHash('sha1')
      .update(JSON.stringify([mr.diff_refs, mr.updated_at, mr.user_notes_count, mr.state, mr.draft, mr.title, mr.description, mr.target_branch, mr.head_pipeline?.status, lastNote]))
      .digest('hex')
  /** The mark of now, for two small requests. It does not wait when GitLab has no time: the one who asks knows better when to try again. */
  async function mark(ref: MrRef): Promise<string> {
    const path = mergeRequest(ref)
    const ask = (what: string) => get(ref.host, what, 'GET', 0).then(json)
    const [mr, notes] = await Promise.all([ask(path), ask(`${path}/notes?order_by=updated_at&sort=desc&per_page=1`)]).catch(async (error) => {
      // Without a login, a private project looks like it does not exist. The real reason comes first.
      people.delete(ref.host)
      if (error instanceof ProblemError && error.problem.kind === 'no-access') await me(ref.host)
      throw error
    })
    return markOf(mr, String(notes[0]?.updated_at ?? ''))
  }

  async function snapshot(ref: MrRef): Promise<Snapshot> {
    for (let turn = 0; ; turn++) {
      const path = mergeRequest(ref)
      const user = me(ref.host)
      const first = get(ref.host, path).then(json)
      const branch = first.then((mr) => (mr.state === 'opened' ? headOf(ref, String(mr.target_branch)) : undefined))
      const [mr, files, talk, person, target, rights] = await Promise.all([first, list(ref.host, `${path}/diffs`), discussions(ref), user, branch, standing(ref, user)]).catch(async (error) => {
        // Without a login, a private project looks like it does not exist. The real reason comes first.
        people.delete(ref.host)
        await me(ref.host)
        throw error
      })
      const r = mr.diff_refs
      if (!r?.head_sha || !r.base_sha || !r.start_sha) fail('other', 'GitLab is still preparing this merge request. Try again in a moment.')
      const written = findBlocks(String(mr.description ?? ''))[0]?.head
      // Without this list, the warning about an old order only says less.
      const ids = written && !sameCommit(written, String(r.head_sha)) ? await commits(ref).then((all) => all.map((c) => c.id), () => undefined) : undefined
      // A push in between would mix two versions.
      const after = json(await get(ref.host, path))
      if (after.diff_refs?.head_sha !== r.head_sha && turn < 3) continue
      const reviewed = lastDecision(talk, person)
      const count = String(mr.changes_count ?? '')
      return {
        ref,
        projectId: Number(mr.project_id),
        title: String(mr.title ?? ''),
        description: String(mr.description ?? ''),
        state: String(mr.state ?? ''),
        draft: mr.draft === true,
        author: toPerson(mr.author),
        sourceBranch: String(mr.source_branch ?? ''),
        targetBranch: String(mr.target_branch ?? ''),
        webUrl: String(mr.web_url ?? ''),
        created: String(mr.created_at ?? ''),
        refs: { base: String(r.base_sha), start: String(r.start_sha), head: String(r.head_sha) },
        ...(target && { target }),
        ...(ids && { commits: ids }),
        files: files.map(toFile),
        filesMissing: count.endsWith('+') || Number(count) > files.length,
        threads: toThreads(talk),
        me: person,
        ...(reviewed && { reviewed }),
        lastNote: Math.max(0, ...talk.flatMap((d) => (d.notes ?? []).map((n: any) => Number(n.id) || 0))),
        ...(rights && { standing: rights }),
        ...(typeof mr.head_pipeline?.status === 'string' && { pipeline: mr.head_pipeline.status }),
        // From before the rest was read. So a change in between is seen at the next look.
        mark: markOf(mr, talk.flatMap((d) => (d.notes ?? []).map((n: any) => String(n.updated_at ?? ''))).reduce((a, b) => (a > b ? a : b), '')),
        fetched: new Date().toISOString(),
      }
    }
  }

  /** The names of the files and folders in one folder. A folder that does not exist is empty. */
  async function folder(ref: MrRef, path: string, commit: string): Promise<{ files: string[]; folders: string[] }> {
    if (!isCommit(commit)) fail('other', 'cairn does not know this version.')
    const items = await list(ref.host, `${project(ref)}/repository/tree?ref=${commit}&path=${encodeURIComponent(path)}`).catch(nothing)
    const of = (type: string) => (items ?? []).filter((i) => i?.type === type).map((i) => String(i.name))
    return { files: of('blob'), folders: of('tree') }
  }

  function inRepository(ref: MrRef, path: string, commit: string, what = '') {
    if (!isCommit(commit)) fail('other', 'cairn does not know this version.')
    if (!path || path.split('/').some((p) => p === '' || p === '.' || p === '..')) fail('other', 'This path is not a file in the repository.')
    return `${project(ref)}/repository/files/${encodeURIComponent(path)}${what}?ref=${commit}`
  }
  const raw = async (ref: MrRef, path: string, commit: string): Promise<Buffer> => (await get(ref.host, inRepository(ref, path, commit, '/raw'))).body

  /** The number of bytes, without reading the file. */
  async function size(ref: MrRef, path: string, commit: string): Promise<number> {
    const answer = await get(ref.host, inRepository(ref, path, commit), 'HEAD')
    const bytes = Number(answer.headers.get('x-gitlab-size') ?? NaN)
    return Number.isSafeInteger(bytes) ? bytes : fail('other', 'GitLab did not give the size of this file.')
  }

  /** The only function that writes. The path always starts with the merge request itself. */
  async function write(s: Snapshot, method: 'POST' | 'PUT' | 'DELETE', rest: string, body?: object): Promise<any> {
    const only = process.env.CAIRN_WRITE_PROJECT
    if (only && String(s.projectId) !== only) fail('not-allowed', 'This run of cairn may only write to the test project.')
    const answer = await send(s.ref.host, method, `projects/${s.projectId}/merge_requests/${s.ref.iid}/${rest}`, body)
    if (answer.status >= 400) problemOf(answer, s.ref.host)
    // Some answers only say that it is done.
    return answer.status === 204 ? undefined : json(answer)
  }

  const toDraft = (d: any): RemoteDraft => ({
    id: Number(d.id),
    body: String(d.note ?? ''),
    resolve: d.resolve_discussion === true,
    ...(d.discussion_id && { threadId: String(d.discussion_id) }),
    position: d.position,
    placed: !!d.line_code,
  })
  const hosts = new Map<string, Promise<boolean>>()
  /** An older GitLab does not know `ids`, and then publishes every draft, also one that the user did not see. */
  const canChoose = (host: string) => {
    const known = hosts.get(host) ?? get(host, 'version').then((a) => {
      const [big, small] = String(json(a).version).split('.').map(Number)
      return big > 19 || (big === 19 && small >= 7)
    })
    hosts.set(host, known)
    known.catch(() => hosts.delete(host))
    return known
  }
  async function publish(s: Snapshot, body: { ids: number[]; reviewer_state?: 'reviewed' | 'requested_changes' }): Promise<void> {
    if (!(await canChoose(s.ref.host))) return fail('not-allowed', 'This GitLab is older than 19.7. It cannot send only the comments in this list, so cairn sends nothing. Finish your review in GitLab.')
    await write(s, 'POST', 'draft_notes/bulk_publish', body)
  }

  return {
    /** After signing in or out, it can be someone else. */
    forgetPeople: () => people.clear(),
    me,
    /** Open merge requests on the whole server. `query` comes from cairn, never from a screen. */
    openMergeRequests: (host: string, query: string) => list(host, `merge_requests?state=opened&${query}`),
    reviewers: async (host: string, projectId: number, iid: number): Promise<{ id: number; state: string }[]> =>
      (await list(host, `projects/${projectId}/merge_requests/${iid}/reviewers`)).map((r) => ({ id: Number(r.user?.id), state: String(r.state) })),
    snapshot,
    mark,
    threads: (ref: MrRef) => discussions(ref).then(toThreads),
    commits,
    versions,
    versionOf,
    folder,
    raw,
    size,
    text: async (ref: MrRef, path: string, commit: string) => new TextDecoder().decode(await raw(ref, path, commit)),
    async createThread(s: Snapshot, body: string, position: object): Promise<Thread | undefined> {
      return toThread(await write(s, 'POST', 'discussions', { body, position }))
    },
    general: (s: Snapshot, body: string) => write(s, 'POST', 'notes', { body }),
    /** The pending comments of the user. Nobody else can see them. */
    drafts: async (ref: MrRef): Promise<RemoteDraft[]> => (await list(ref.host, `${mergeRequest(ref)}/draft_notes`)).map(toDraft),
    createDraft: async (s: Snapshot, note: string, more: { position?: object; in_reply_to_discussion_id?: string; resolve_discussion?: boolean }): Promise<RemoteDraft> => toDraft(await write(s, 'POST', 'draft_notes', { note, ...more })),
    /** Undefined when the draft is gone. */
    changeDraft: (s: Snapshot, id: number, note: string): Promise<RemoteDraft | undefined> => write(s, 'PUT', `draft_notes/${id}`, { note }).then(toDraft, nothing),
    /** A draft that is already gone is fine. */
    dropDraft: (s: Snapshot, id: number): Promise<void> => write(s, 'DELETE', `draft_notes/${id}`).catch(nothing),
    /** Sends these drafts. GitLab does not say which ones it refused: those are still there after it. */
    publish: (s: Snapshot, ids: number[]) => publish(s, { ids }),
    review: (s: Snapshot, state: 'reviewed' | 'requested_changes') => publish(s, { ids: [], reviewer_state: state }),
    /** Approves one commit. GitLab refuses it when there is a newer one. */
    async approve(s: Snapshot, sha: string): Promise<void> {
      if (!isCommit(sha)) fail('other', 'cairn does not know this version.')
      await write(s, 'POST', 'approve', { sha }).catch((error) => {
        // GitLab answers 401 when the user may not approve. A 403 keeps GitLab's own reason.
        if (error instanceof ProblemError && error.status === 401) fail('not-allowed', 'GitLab does not let you approve this merge request.')
        throw error
      })
    },
    takeBack: (s: Snapshot): Promise<void> => write(s, 'POST', 'unapprove').catch(nothing),
    reply: (s: Snapshot, threadId: string, body: string) => write(s, 'POST', `discussions/${encodeURIComponent(threadId)}/notes`, { body }),
    async resolve(s: Snapshot, threadId: string, resolved: boolean): Promise<Thread | undefined> {
      return toThread(await write(s, 'PUT', `discussions/${encodeURIComponent(threadId)}`, { resolved }))
    },
  }
}
export type GitLab = ReturnType<typeof createGitLab>

/** The diff of GitLab goes first. Only when there is none, we compare the texts ourselves. */
export const changesOf = (file: ChangedFile, before: string, after: string): Change[] => (file.diff ? changesFromDiff(file.diff) : changesFromTexts(before, after))

/** The place of a comment, in the words of GitLab. */
export function positionOf(file: ChangedFile, refs: Refs, changes: Change[], at: { side: Side; start: number; end: number }) {
  const pairs = linePairs(changes)
  const name = createHash('sha1').update(file.newPath || file.oldPath).digest('hex')
  const line = (n: number) => (at.side === 'new' ? pairs.atNew(n) : pairs.atOld(n))
  const numbers = (p: Pair) => ({ ...(p.old !== null && { old_line: p.old }), ...(p.new !== null && { new_line: p.new }) })
  // An unchanged line is in both versions. The type says in which one the user chose it, so the thread comes back there.
  const end = (p: Pair) => ({ line_code: `${name}_${p.oldPos}_${p.newPos}`, type: at.side === 'old' ? 'old' : p.old === null ? 'new' : null, ...numbers(p) })
  return {
    position_type: 'text',
    ...filePosition(file, refs),
    ...numbers(line(at.end)),
    ...(at.start !== at.end && { line_range: { start: end(line(at.start)), end: end(line(at.end)) } }),
  }
}

export const filePosition = (file: ChangedFile, refs: Refs) => ({
  base_sha: refs.base,
  start_sha: refs.start,
  head_sha: refs.head,
  old_path: file.oldPath,
  new_path: file.newPath,
})
