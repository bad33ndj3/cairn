import { knowsModes, toFile } from '../shared/files'
import { changesFromDiff, changesFromTexts, linePairs, type Change, type Pair } from '../shared/lines'
import { isMarkdown } from '../shared/order'
import { findBlocks, sameCommit } from '../shared/reading-order'
import { placeRefused, type RemoteDraft } from '../shared/pending'
import type { MergeFacts } from '../shared/checks'
import { newerCommit } from '../shared/merge'
import { orderOf, type Facts } from '../shared/overview'
import { lastDecision } from '../shared/since'
import { sameRefs } from '../shared/refs'
import { toPerson, toThread } from '../shared/threads'
import type { ChangedFile, Commit, CommitChanges, Job, MrRef, Note, Person, PipelineDetail, PipelineRow, Refs, Side, Snapshot, Standing, Thread } from '../shared/types'
import { lineCounts } from '../shared/header'
import { wordsOf } from '../shared/words'
import { bodyOf, type Faces } from './faces'
import type { OverviewRow } from './overview'
import { fail, ProblemError } from './problem'
import { createHash } from 'node:crypto'
import { createBudget, type Lane } from './budget'

/** Markdown, and a text that the merge request does not change. Each block of Markdown is a part of the page, so its limit is lower. */
export const textLimit = 2_000_000
/** Every other file. */
export const fileLimit = 10_000_000
export class TooLarge extends ProblemError {
  constructor() {
    super({ kind: 'only-in-gitlab', message: 'This file is larger than cairn reads. Open it in GitLab to see all of it.' })
  }
}

export type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE'
export type Answer = { status: number; headers: Map<string, string>; body: Buffer; cut?: boolean }
export type ReadBody = (response: Response) => Promise<Pick<Answer, 'body' | 'cut'>>
/** Sends one request with the login of the user. It fails with the problem `offline` when there is no answer. */
export type SendRequest = (host: string, method: Method, path: string, body?: object, read?: ReadBody) => Promise<Answer>

// Answers of GitLab. Nobody checked them yet, so a field can be missing or hold something else.
type GitLabCommit = { id?: unknown; title?: unknown; message?: unknown; authored_date?: unknown; author_name?: unknown }
type GitLabJob = { id?: unknown; name?: unknown; stage?: unknown; status?: unknown; allow_failure?: unknown; duration?: unknown; started_at?: unknown }
type GitLabApprovals = { approvals_required?: unknown; approvals_left?: unknown; approved_by?: { user?: { name?: unknown; username?: unknown } | null }[] | null }
type GitLabRow = {
  iid?: unknown; project_id?: unknown; title?: unknown; description?: unknown; author?: Parameters<typeof toPerson>[0]; draft?: unknown; updated_at?: unknown; sha?: unknown
  references?: { full?: unknown } | null
}
type GitLabNote = { id?: unknown; author?: Parameters<typeof toPerson>[0]; body?: unknown; created_at?: unknown }
type GitLabDraft = { id?: unknown; note?: unknown; resolve_discussion?: unknown; discussion_id?: unknown; position?: unknown; line_code?: unknown }

const project = (ref: MrRef) => `projects/${encodeURIComponent(ref.project)}`
const mergeRequest = (ref: MrRef) => `${project(ref)}/merge_requests/${ref.iid}`
const json = (answer: Answer): any => {
  try {
    return JSON.parse(answer.body.toString('utf8'))
  } catch {
    return fail('other', 'GitLab gave an answer that cairn cannot read.')
  }
}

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
  if (answer.status >= 500) throw new ProblemError({ kind: 'offline', message: `GitLab has a problem (HTTP ${answer.status}).`, host }, answer.status)
  return fail('refused', `GitLab refused this: ${reason(answer)}`, host)
}

const isCommit = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{40,64}$/.test(id)
/** For a question where "it is not there" is a good answer. Every other problem stays a problem. */
const nothing = (error: unknown) => (error instanceof ProblemError && error.problem.kind === 'no-access' ? undefined : Promise.reject(error))

export type Version = { id: number; created: string; refs: Refs }

/** `hear` gets the people in these answers as GitLab gave them, with the address of their picture. */
export function createGitLab(sendNow: SendRequest, hear: Faces['hear'] = () => {}) {
  const people = new Map<string, Promise<Person>>()
  const budget = createBudget(sendNow, wordsOf.gitlab)
  const { send } = budget

  async function get(host: string, path: string, method: 'GET' | 'HEAD' = 'GET', again = 3, read?: ReadBody): Promise<Answer> {
    for (let turn = 0; ; turn++) {
      const answer = await send(host, method, path, undefined, read)
      if (answer.status < 400) return answer
      const seconds = Number(answer.headers.get('retry-after') ?? 10)
      // The budget lets nobody ask before that moment, so everyone who waits goes on together.
      if (answer.status !== 429 || turn >= again || !(seconds <= 60) || budget.isAhead()) problemOf(answer, host)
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

  /** Can this login read this merge request? One question, and nobody gets the answer of GitLab itself. */
  const canRead = (ref: MrRef): Promise<boolean> => get(ref.host, mergeRequest(ref), 'GET', 0).then(() => true).catch(nothing).then((yes) => !!yes)

  const me = (host: string) => {
    const known = people.get(host) ?? get(host, 'user').then((a) => {
      const user = json(a)
      hear(user)
      return toPerson(user)
    })
    people.set(host, known)
    known.catch(() => people.delete(host))
    return known
  }

  /**
   * One page of one list of the start screen, with the state of the user, the pipelines and the merge states. GraphQL takes a GET for a
   * question, so this only reads too. The scope `api` of the login allows it, and `read_api` would be enough: https://docs.gitlab.com/api/graphql/
   * It allows 250 points for a question. This one costs about 63 with 100 merge requests: see design.md of instant-and-smooth.
   * An answer with an error is never used, also when a part of the list is in it.
   */
  async function overviewPage(host: string, name: 'reviewRequestedMergeRequests' | 'authoredMergeRequests', first: number, after?: string) {
    const reviewer = name === 'reviewRequestedMergeRequests'
    const id = (gid: unknown) => Number(/\/(\d+)$/.exec(String(gid))?.[1] ?? 0)
    const personOf = (u: any) => toPerson({ ...u, id: id(u?.id) })
    const fields = `iid projectId title description draft updatedAt diffHeadSha reference(full: true) author { id name username avatarUrl } detailedMergeStatus conflicts mergeableDiscussionsState headPipeline { status }${reviewer ? ' reviewers(first: 20) { nodes { id mergeRequestInteraction { reviewState } } }' : ''}`
    const query = `query { queryComplexity { score limit } currentUser { id name username avatarUrl ${name}(state: opened, first: ${first}${after ? `, after: ${JSON.stringify(after)}` : ''}) { pageInfo { hasNextPage endCursor } nodes { ${fields} } } } }`
    const answer = json(await get(host, `graphql?query=${encodeURIComponent(query)}`))
    const user = answer?.data?.currentUser
    const list = user?.[name]
    const known = answer?.errors === undefined && user && Array.isArray(list?.nodes) && typeof list.pageInfo?.hasNextPage === 'boolean' && list.nodes.every((mr: any) => mr && Number.isInteger(Number(mr.iid)) && String(mr.reference ?? '').includes('!'))
    if (!known) return fail('other', 'GitLab does not answer this question.', host)
    const me = personOf(user)
    hear({ id: me.id, avatar_url: user.avatarUrl })
    const rows = list.nodes.map((mr: any): OverviewRow => {
      hear({ id: id(mr.author?.id), avatar_url: mr.author?.avatarUrl })
      const state = (mr.reviewers?.nodes ?? []).find((r: any) => id(r.id) === me.id)?.mergeRequestInteraction?.reviewState
      return {
        ref: { host, project: String(mr.reference).split('!')[0], iid: Number(mr.iid) }, projectId: Number(mr.projectId), title: String(mr.title ?? ''), author: personOf(mr.author), draft: mr.draft === true, updated: String(mr.updatedAt ?? ''), head: String(mr.diffHeadSha ?? ''),
        ...orderOf(String(mr.description ?? '')), reviewer, mine: id(mr.author?.id) === me.id,
        // The same words as the other API, in small letters. With very many reviewers the user may not be in this part, and then cairn asks.
        ...(typeof state === 'string' && { state: state.toLowerCase() }), asked: !reviewer || typeof state === 'string',
        facts: {
          pipeline: String(mr.headPipeline?.status ?? '').toLowerCase(), conflict: mr.conflicts === true, merge: String(mr.detailedMergeStatus ?? '').toLowerCase(),
          threadsResolved: mr.mergeableDiscussionsState !== false, draft: mr.draft === true,
        },
      }
    })
    const { score, limit } = answer.data.queryComplexity ?? {}
    return { me, rows, next: list.pageInfo.hasNextPage ? String(list.pageInfo.endCursor) : undefined, cost: Number(score) / Number(limit) || 0 }
  }
  /** Both lists, every page. `first` is the size of a page. */
  async function overview(host: string, first: number): Promise<{ me: Person; rows: OverviewRow[]; cost: number }> {
    let cost = 0
    const all = async (name: Parameters<typeof overviewPage>[1]) => {
      const rows: OverviewRow[] = []
      let me!: Person
      for (let after: string | undefined, turn = 0; ; turn++) {
        // Nobody works from a list this long, and it must end.
        if (turn >= 20) return fail('other', 'This list is too long for one question.', host)
        const page = await overviewPage(host, name, first, after)
        rows.push(...page.rows)
        me = page.me
        cost = Math.max(cost, page.cost)
        if (!page.next) return { rows, me }
        after = page.next
      }
    }
    const [review, own] = await Promise.all([all('reviewRequestedMergeRequests'), all('authoredMergeRequests')])
    people.set(host, Promise.resolve(review.me))
    const found = new Map<string, OverviewRow>()
    for (const row of [...review.rows, ...own.rows]) if (!found.has(`${row.ref.project}!${row.ref.iid}`)) found.set(`${row.ref.project}!${row.ref.iid}`, row)
    return { me: review.me, rows: [...found.values()], cost }
  }

  /** Open merge requests on the whole server. */
  const openMergeRequests = async (host: string, query: string): Promise<GitLabRow[]> => {
    const all = await list(host, `merge_requests?state=opened&${query}`)
    for (const mr of all) hear(mr.author)
    return all
  }
  const rowOf = (host: string, mr: GitLabRow, me: Person, reviewing: Set<string>): OverviewRow | undefined => {
    const project = String(mr.references?.full ?? '').split('!')[0]
    if (!project || !Number.isInteger(mr.iid)) return
    const reviewer = reviewing.has(`${mr.project_id}!${mr.iid}`)
    return {
      ref: { host, project, iid: Number(mr.iid) }, projectId: Number(mr.project_id), title: String(mr.title ?? ''), author: toPerson(mr.author), draft: !!mr.draft, updated: String(mr.updated_at ?? ''), head: String(mr.sha ?? ''),
      ...orderOf(String(mr.description ?? '')), reviewer, mine: mr.author?.id === me.id, asked: false,
    }
  }
  /** Both lists, in plain questions. The merge requests come without the state of the user and without their pipelines. */
  async function lists(host: string): Promise<{ me: Person; rows: OverviewRow[] }> {
    const user = await me(host)
    const [asReviewer, asAuthor] = await Promise.all([
      openMergeRequests(host, `scope=all&reviewer_id=${user.id}`),
      openMergeRequests(host, 'scope=created_by_me'),
    ])
    const reviewing = new Set<string>(asReviewer.map((mr) => `${mr.project_id}!${mr.iid}`))
    const seen = new Set<string>()
    const all = [...asReviewer, ...asAuthor].filter((mr) => {
      const id = `${mr.project_id}!${mr.iid}`
      return !seen.has(id) && seen.add(id)
    })
    return { me: user, rows: all.map((mr) => rowOf(host, mr, user, reviewing)).filter((row) => row !== undefined) }
  }

  const discussions = async (ref: MrRef) => {
    const all = await list(ref.host, `${mergeRequest(ref)}/discussions`)
    for (const { notes } of all) for (const note of notes ?? []) hear(note?.author)
    return all
  }
  function toThreads(items: any[]): Thread[] {
    const found = new Map<string, Thread>()
    // A new comment can push a thread to the next page while we read. Then it comes twice.
    for (const item of items) {
      const thread = toThread(item)
      if (thread) found.set(thread.id, thread)
    }
    return [...found.values()]
  }

  const toCommit = (c: GitLabCommit): Commit => ({ id: String(c.id), title: String(c.title ?? ''), message: String(c.message ?? ''), written: String(c.authored_date ?? ''), ...(typeof c.author_name === 'string' && { author: c.author_name }) })
  /** The commits of the merge request, newest first. Those of the target branch are not in it. */
  const commits = (ref: MrRef): Promise<Commit[]> => list(ref.host, `${mergeRequest(ref)}/commits`).then((all) => all.map(toCommit))

  /** The files and lines one commit changed. https://docs.gitlab.com/api/commits/#get-the-diff-of-a-commit */
  async function commitChanges(ref: MrRef, sha: string): Promise<CommitChanges> {
    if (!isCommit(sha)) fail('other', 'cairn does not know this commit.')
    const files = (await list(ref.host, `${project(ref)}/repository/commits/${sha}/diff`)).map(toFile)
    return { files: files.map((f) => f.newPath || f.oldPath), ...lineCounts(files, true) }
  }

  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
  /** The pipelines of a merge request, newest first. https://docs.gitlab.com/api/merge_requests/#list-merge-request-pipelines */
  async function pipelines(ref: MrRef): Promise<PipelineRow[]> {
    const all = await list(ref.host, `${mergeRequest(ref)}/pipelines`)
    return all.map((p) => ({ id: Number(p.id), sha: String(p.sha ?? ''), status: String(p.status ?? ''), source: String(p.source ?? ''), created: String(p.created_at ?? '') }))
  }
  /**
   * One pipeline with its jobs. Retried jobs are left out, as GitLab does by default.
   * https://docs.gitlab.com/api/pipelines/#get-a-single-pipeline and https://docs.gitlab.com/api/jobs/#list-pipeline-jobs
   */
  async function pipeline(ref: MrRef, id: number): Promise<PipelineDetail> {
    const [p, jobs] = await Promise.all([get(ref.host, `${project(ref)}/pipelines/${id}`).then(json), list(ref.host, `${project(ref)}/pipelines/${id}/jobs`)])
    const toJob = (j: GitLabJob): Job => ({
      id: Number(j.id),
      name: String(j.name ?? ''),
      stage: String(j.stage ?? ''),
      status: String(j.status ?? ''),
      allowFailure: j.allow_failure === true,
      ...(number(j.duration) !== undefined && { seconds: number(j.duration) }),
      ...(typeof j.started_at === 'string' && { started: j.started_at }),
    })
    return { id: Number(p.id), ...(number(p.duration) !== undefined && { seconds: number(p.duration) }), jobs: jobs.map(toJob) }
  }
  /** The log of a job as text. https://docs.gitlab.com/api/jobs/#get-a-log-file */
  const trace = (ref: MrRef, job: number, read: ReadBody) => get(ref.host, `${project(ref)}/jobs/${job}/trace`, 'GET', 3, read)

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
  async function standing(ref: MrRef, user: Promise<Person>, approvals: Promise<any>): Promise<Standing | undefined> {
    try {
      const [a, reviewers, me] = await Promise.all([approvals, list(ref.host, `${mergeRequest(ref)}/reviewers`), user])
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

  /** How many approvals are needed and who gave one. Undefined when GitLab does not say it. */
  function approvalsOf(a: GitLabApprovals | null | undefined): MergeFacts['approvals'] {
    if (typeof a?.approvals_required !== 'number' || typeof a.approvals_left !== 'number') return
    return { required: a.approvals_required, left: a.approvals_left, by: (a.approved_by ?? []).map((x) => String(x.user?.name ?? x.user?.username ?? '')).filter(Boolean) }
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
      .update(JSON.stringify([mr.diff_refs, mr.updated_at, mr.user_notes_count, mr.state, mr.draft, mr.title, mr.description, mr.target_branch, mr.head_pipeline?.status, mr.detailed_merge_status, mr.has_conflicts, mr.merge_when_pipeline_succeeds, mr.auto_merge_enabled, mr.user?.can_merge, mr.squash, mr.force_remove_source_branch, lastNote]))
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
    // A version that an older cairn stored has no pictures yet. So these two get theirs without a question.
    hear(mr.author)
    hear(notes[0]?.author)
    return markOf(mr, String(notes[0]?.updated_at ?? ''))
  }

  /** GitLab still has the version that cairn knows. Then its files are the same too. A list that was not complete is read again. */
  const sameVersion = (mr: any, s: Snapshot) => {
    const r = mr.diff_refs
    return !s.filesMissing && s.files.length > 0 && knowsModes(s.files) && String(mr.changes_count) === String(s.files.length) && r?.head_sha === s.refs.head && r.base_sha === s.refs.base && r.start_sha === s.refs.start
  }

  /**
   * One complete version. `known` is the version that cairn has: when GitLab has the same one, its files are not read again.
   * The page does not need `extras` to be readable: what the user may decide, who approved, and the last commit of the target branch.
   * Without `later`, they are asked together with the last question about the version, so they cost no time.
   */
  async function read(ref: MrRef, known?: Snapshot, later = false): Promise<{ snapshot: Snapshot; extras: () => Promise<Partial<Snapshot>> }> {
    for (let turn = 0; ; turn++) {
      const path = mergeRequest(ref)
      const user = me(ref.host)
      const first = get(ref.host, path).then(json)
      const fresh = (): Promise<ChangedFile[]> => list(ref.host, `${path}/diffs`).then((all) => all.map(toFile))
      const [mr, files, talk, person] = await Promise.all([first, known ? first.then((mr) => (sameVersion(mr, known) ? known.files : fresh())) : fresh(), discussions(ref), user]).catch(async (error) => {
        // Without a login, a private project looks like it does not exist. The real reason comes first.
        people.delete(ref.host)
        await me(ref.host)
        throw error
      })
      hear(mr.author)
      const r = mr.diff_refs
      if (!r?.head_sha || !r.base_sha || !r.start_sha) fail('other', 'GitLab is still preparing this merge request. Try again in a moment.')
      const reviewed = lastDecision(talk, person)
      const count = String(mr.changes_count ?? '')
      const merge = {
        status: String(mr.detailed_merge_status ?? ''),
        conflict: mr.has_conflicts === true,
        threadsResolved: mr.blocking_discussions_resolved !== false,
        ...(typeof mr.user?.can_merge === 'boolean' && { canMerge: mr.user.can_merge }),
        autoMerge: mr.merge_when_pipeline_succeeds === true || mr.auto_merge_enabled === true,
        ...(typeof mr.squash === 'boolean' && { squash: mr.squash }),
        ...(typeof mr.force_remove_source_branch === 'boolean' && { deleteBranch: mr.force_remove_source_branch }),
      }
      const snapshot: Snapshot = {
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
        files,
        filesMissing: count.endsWith('+') || Number(count) > files.length,
        threads: toThreads(talk),
        me: person,
        ...(reviewed && { reviewed }),
        lastNote: Math.max(0, ...talk.flatMap((d) => (d.notes ?? []).map((n: any) => Number(n.id) || 0))),
        ...(typeof mr.head_pipeline?.status === 'string' && { pipeline: mr.head_pipeline.status }),
        merge,
        // From before the rest was read. So a change in between is seen at the next look.
        mark: markOf(mr, talk.flatMap((d) => (d.notes ?? []).map((n: any) => String(n.updated_at ?? ''))).reduce((a, b) => (a > b ? a : b), '')),
        fetched: new Date().toISOString(),
      }
      const extras = async (): Promise<Partial<Snapshot>> => {
        const written = findBlocks(snapshot.description)[0]?.head
        const approvals = get(ref.host, `${path}/approvals`).then(json)
        const [target, rights, approved, ids] = await Promise.all([
          mr.state === 'opened' ? headOf(ref, String(mr.target_branch)) : undefined,
          standing(ref, user, approvals),
          // Who approved and how many are needed. Without it, the Checks card says less.
          approvals.then(approvalsOf, () => undefined),
          // Without this list, the warning about an old order only says less.
          written && !sameCommit(written, snapshot.refs.head) ? (known && sameRefs(known.refs, snapshot.refs) && known.commits) || commits(ref).then((all) => all.map((c) => c.id), () => undefined) : undefined,
        ])
        return { ...(target && { target }), ...(ids && { commits: ids }), ...(rights && { standing: rights }), merge: { ...merge, ...(approved && { approvals: approved }) } }
      }
      const asked = later ? undefined : extras()
      asked?.catch(() => {})
      // A push or another target branch in between would mix two versions.
      const after = json(await get(ref.host, path))
      if ((['head_sha', 'base_sha', 'start_sha'] as const).some((sha) => after.diff_refs?.[sha] !== r[sha]) && turn < 3) continue
      return { snapshot, extras: () => asked ?? extras() }
    }
  }
  const snapshot = async (ref: MrRef, known?: Snapshot): Promise<Snapshot> => {
    const { snapshot, extras } = await read(ref, known)
    return { ...snapshot, ...(await extras()) }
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
  /** The only way to read a file. Undefined when it is larger than the limit. It stops reading there. */
  async function rawUpTo(ref: MrRef, path: string, commit: string, limit: number): Promise<Buffer | undefined> {
    const { body, cut } = await get(ref.host, inRepository(ref, path, commit, '/raw'), 'GET', 3, async (answer) => {
      const body = await bodyOf(answer, limit)
      return { body: body ?? Buffer.alloc(0), cut: !body }
    })
    return cut ? undefined : body
  }

  /** GitLab gives at most 100 items for one question, and allows 250 points. A file costs 2, and a question for 100 files costs 225. */
  let textsAtOnce = 100
  /** After an answer that cairn cannot use, files are only asked one by one. */
  let textsOne = false
  let textsFirst: Promise<unknown> | undefined
  type Texts = { found: Map<string, { size: number; text: string }>; later: string[] }
  /** The address of a question holds its paths, and GitLab reads addresses of this length. */
  const questionLength = 6000
  /**
   * The texts of many files of one commit, with one question: https://docs.gitlab.com/api/graphql/reference/#repositoryblobs
   * Tried on gitlab.com on 2026-12-23: see design.md of instant-and-smooth. A GET, so this only reads.
   * `found` has only texts that are the same as the file itself, byte for byte. `later` did not fit in this question.
   * A path in neither is asked alone, as before: GitLab does not have it, calls it binary, or changed its bytes into readable text.
   * Undefined when GitLab does not answer such a question.
   */
  async function texts(ref: MrRef, commit: string, paths: string[]): Promise<Texts | undefined> {
    // The others wait for the first answer. So a GitLab that does not know this question gets it once.
    const now = textsFirst ? textsFirst.catch(() => {}).then(() => askTexts(ref, commit, paths)) : askTexts(ref, commit, paths)
    textsFirst ??= now
    return now
  }
  async function askTexts(ref: MrRef, commit: string, paths: string[]): Promise<Texts | undefined> {
    if (textsOne || !isCommit(commit)) return
    const usable = paths.filter((path) => path && !path.split('/').some((p) => p === '' || p === '.' || p === '..'))
    const address = (count: number) => {
      const query = `query { project(fullPath: ${JSON.stringify(ref.project)}) { repository { blobs(ref: "${commit}", paths: ${JSON.stringify(usable.slice(0, count))}, first: ${count}) { nodes { path size rawTextBlob } } } } }`
      return `graphql?query=${encodeURIComponent(query)}`
    }
    let count = Math.min(usable.length, textsAtOnce)
    while (count > 1 && address(count).length > questionLength) count--
    const asked = new Set(usable.slice(0, count))
    const later = usable.slice(count)
    if (!count) return { found: new Map(), later }
    let answer: any
    try {
      answer = json(await get(ref.host, address(count)))
    } catch (error) {
      // Without a connection or a login, asking one by one says the same. Any other refusal is about this kind of question.
      if (error instanceof ProblemError && !['offline', 'too-many', 'sign-in'].includes(error.problem.kind)) return void (textsOne = true)
      throw error
    }
    const nodes = answer?.data?.project?.repository?.blobs?.nodes
    if (answer?.errors !== undefined || !Array.isArray(nodes)) {
      // Too heavy for GitLab: the same files again, in smaller questions.
      if (count > 1 && JSON.stringify(answer?.errors ?? '').includes('complexity')) return (textsAtOnce = Math.ceil(count / 2)), { found: new Map(), later: usable }
      return void (textsOne = true)
    }
    const found = new Map<string, { size: number; text: string }>()
    for (const node of nodes) {
      const [path, size, text] = [node?.path, Number(node?.size), node?.rawTextBlob]
      // Bytes that are not UTF-8 come as other characters, and then the length differs or the mark for an unknown character is there.
      if (typeof path !== 'string' || !asked.has(path) || typeof text !== 'string' || Buffer.byteLength(text) !== size || text.includes('\ufffd')) continue
      // As `TextDecoder` does with the file itself.
      found.set(path, { size, text: text.startsWith('\ufeff') ? text.slice(1) : text })
    }
    return { found, later }
  }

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

  const toNote = (n: GitLabNote): Note => ({ id: Number(n.id), author: toPerson(n.author), body: String(n.body), created: String(n.created_at) })
  const toDraft = (d: GitLabDraft): RemoteDraft => ({
    id: Number(d.id),
    body: String(d.note ?? ''),
    resolve: d.resolve_discussion === true,
    ...(!!d.discussion_id && { threadId: String(d.discussion_id) }),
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
    /** For the messages of every part that asks through this one. */
    words: wordsOf.gitlab,
    /** After signing in or out, it can be someone else. */
    forgetPeople: () => people.clear(),
    me,
    canRead,
    overview,
    lists,
    /** What one merge request says about itself: the pipeline, conflicts, threads and the reason it cannot be merged. Lists often say `unchecked`. This question makes GitLab look. */
    async facts(host: string, projectId: number, iid: number): Promise<Facts> {
      const mr = json(await get(host, `projects/${projectId}/merge_requests/${iid}`))
      return {
        pipeline: String(mr.head_pipeline?.status ?? ''),
        conflict: mr.has_conflicts === true,
        merge: String(mr.detailed_merge_status ?? ''),
        threadsResolved: mr.blocking_discussions_resolved !== false,
        draft: mr.draft === true,
      }
    },
    reviewers: async (host: string, projectId: number, iid: number): Promise<{ id: number; state: string }[]> =>
      (await list(host, `projects/${projectId}/merge_requests/${iid}/reviewers`)).map((r) => ({ id: Number(r.user?.id), state: String(r.state) })),
    snapshot,
    read,
    mark,
    targetHead: headOf,
    /** Work that the user did not ask for yet. It stops first when GitLab gets busy. */
    ahead: <T>(work: () => Promise<T>, lane: Lane = { kind: 'ahead' }): Promise<T> => budget.inLane(lane, work),
    /** The details of a list. The user sees the list already, so a click goes first. */
    details: <T>(work: () => Promise<T>): Promise<T> => budget.inLane({ kind: 'list' }, work),
    /** What the cards on the page look up by themselves. A click goes first, and the list after them. */
    cards: <T>(work: () => Promise<T>): Promise<T> => budget.inLane({ kind: 'cards' }, work),
    /** For an answer that cards and a click both wait for: it never stands in the lane of the cards. What is read ahead stays what it is. */
    shared: <T>(work: () => Promise<T>): Promise<T> => (budget.isAhead() ? work() : budget.inLane(undefined, work)),
    /** Only when nobody asks GitLab anything. */
    last: budget.last,
    hurry: budget.hurry,
    onlyAhead: budget.onlyAhead,
    isAhead: budget.isAhead,
    threads: (ref: MrRef) => discussions(ref).then(toThreads),
    commits,
    commitChanges,
    pipelines,
    pipeline,
    trace,
    versions,
    versionOf,
    folder,
    rawUpTo,
    texts,
    size,
    /** The text of a changed file, or of a spec. */
    text: async (ref: MrRef, path: string, commit: string) => {
      const body = await rawUpTo(ref, path, commit, isMarkdown(path) ? textLimit : fileLimit)
      if (!body) throw new TooLarge()
      return new TextDecoder().decode(body)
    },
    /** Lines that GitLab refuses are the problem `refused-line`: then the comment can still go on the whole file. */
    async createThread(s: Snapshot, body: string, position: { position_type?: unknown }): Promise<Thread | undefined> {
      return toThread(await write(s, 'POST', 'discussions', { body, position }).catch((error) => {
        if (position.position_type === 'text' && error instanceof ProblemError && error.problem.kind === 'refused' && /line_code|position/i.test(error.problem.message)) fail('refused-line', placeRefused)
        throw error
      }))
    },
    /** The answer has no id of the thread, so this thread gets an id of cairn. */
    async general(s: Snapshot, body: string): Promise<Thread> {
      const note = toNote(await write(s, 'POST', 'notes', { body }))
      return { id: `note-${note.id}`, resolvable: false, resolved: false, notes: [note] }
    },
    /** The pending comments of the user. Nobody else can see them. */
    drafts: async (ref: MrRef): Promise<RemoteDraft[]> => (await list(ref.host, `${mergeRequest(ref)}/draft_notes`)).map(toDraft),
    createDraft: async (s: Snapshot, note: string, { position, threadId, resolve }: { position?: object; threadId?: string; resolve?: boolean }): Promise<RemoteDraft> =>
      toDraft(await write(s, 'POST', 'draft_notes', { note, position, in_reply_to_discussion_id: threadId, ...(resolve && { resolve_discussion: true }) })),
    /** Undefined when the draft is gone. */
    changeDraft: (s: Snapshot, id: number, note: string): Promise<RemoteDraft | undefined> => write(s, 'PUT', `draft_notes/${id}`, { note }).then(toDraft, nothing),
    /** A draft that is already gone is fine. */
    dropDraft: (s: Snapshot, id: number): Promise<void> => write(s, 'DELETE', `draft_notes/${id}`).catch(nothing),
    /** Asks early what `publish` needs to know. Without an answer, `publish` asks again and says what is wrong. */
    readyToPublish: (host: string) => void canChoose(host).catch(() => {}),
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
    /**
     * Merges, or asks GitLab to merge when the pipeline passes. `sha` is the head commit the user saw:
     * GitLab refuses the merge with 409 when the branch has another one now.
     */
    async merge(s: Snapshot, sha: string, how: { squash: boolean; deleteBranch: boolean; whenReady: boolean }): Promise<void> {
      if (!isCommit(sha)) fail('other', 'cairn does not know this version.')
      await write(s, 'PUT', 'merge', { sha, squash: how.squash, should_remove_source_branch: how.deleteBranch, ...(how.whenReady && { auto_merge: true }) }).catch((error) => {
        if (error instanceof ProblemError && error.problem.kind === 'newer') fail('newer', newerCommit, s.ref.host)
        // 405: GitLab cannot merge it now. Its own words say why.
        if (error instanceof ProblemError && error.status === 401) fail('not-allowed', 'GitLab does not let you merge this merge request.', s.ref.host)
        throw error
      })
    },
    reply: async (s: Snapshot, threadId: string, body: string): Promise<Note> => toNote(await write(s, 'POST', `discussions/${encodeURIComponent(threadId)}/notes`, { body })),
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
    ...filePosition(file, refs),
    position_type: 'text',
    ...numbers(line(at.end)),
    ...(at.start !== at.end && { line_range: { start: end(line(at.start)), end: end(line(at.end)) } }),
  }
}

/** The place of a comment on the whole file. */
export const filePosition = (file: ChangedFile, refs: Refs) => ({
  position_type: 'file',
  base_sha: refs.base,
  start_sha: refs.start,
  head_sha: refs.head,
  old_path: file.oldPath,
  new_path: file.newPath,
})
