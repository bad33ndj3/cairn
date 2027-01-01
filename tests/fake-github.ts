/**
 * An invented github.com on this computer: the sign-in with a code, REST and GraphQL. Its state is in a folder.
 *
 * It is strict. Every request and every answer is checked against what GitHub publishes, see `scripts/github-api.mjs`. What does not fit
 * gets the status 501 and stands in `problems`, and `close` fails when a test did not look at them. A refusal that GitHub gives too, such as 404, is no problem.
 *
 * What no page of GitHub says is in `Unmeasured`. A test that needs such an answer must choose one, or it fails.
 * See "Measure first" in openspec/changes/github-reviews/design.md.
 */
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GraphQLError, Kind, buildSchema, execute, getNamedType, parse, validate, type DocumentNode, type GraphQLObjectType, type GraphQLScalarType, type SelectionSetNode } from 'graphql'
import { changesFromTexts, moveLines } from '../src/shared/lines'

export type Person = { id: number; login: string; name: string }
export const people = {
  robin: { id: 101, login: 'robin', name: 'Robin' },
  sam: { id: 102, login: 'sam', name: 'Sam' },
  kim: { id: 103, login: 'kim', name: 'Kim' },
} satisfies Record<string, Person>
export const testClient = 'Iv-invented-client'
export const sha = (name: string) => createHash('sha1').update(name).digest('hex')

/** Answers that no page of GitHub gives. Without a choice of the test, a request that needs one is a problem. Tasks 7.1 and 8.1 put what was measured in their place. */
export type Unmeasured = {
  /** M1: "Send now" while this person has a review that is not sent. */
  sendNowWhilePending: 'refused' | 'sent' | 'joins'
  /** M1: a general comment while this person has a review that is not sent. */
  generalWhilePending: 'refused' | 'sent'
  /** M1: `viewerLatestReview` also gives a review that is not sent. */
  latestIsPending: boolean
  /** M1: a review that could not start is there all the same, and waits. */
  failedStartLeaves: boolean
  /** M1: one comment on a line also makes a review, with only that comment. */
  lineCommentMakesReview: boolean
  /** M2: the commit of a review that was started before a push and sent after it. */
  commitAfterPush: 'read' | 'newest'
  /** M2: a commit that a force push replaced. */
  replacedCommit: 'kept' | 'gone'
  /** M3: how GraphQL refuses a line: with an error, or without one and with nothing in its place. */
  refusedLine: 'error' | 'empty'
  /** M3: one comment in a request is refused. */
  oneRefused: 'others stay' | 'nothing stays'
  /** M4: the decisions that need a summary, also when there are comments. */
  needsSummary: ('COMMENT' | 'APPROVE' | 'REQUEST_CHANGES')[]
  /** M5: writing in a public repository that did not add cairn. */
  writeWithoutApp: boolean
  /** M7: what ends when only the access token is revoked. */
  revokeEnds: 'one' | 'pair'
}
const questions: Record<keyof Unmeasured, string> = {
  sendNowWhilePending: 'M1', generalWhilePending: 'M1', latestIsPending: 'M1', failedStartLeaves: 'M1', lineCommentMakesReview: 'M1', commitAfterPush: 'M2', replacedCommit: 'M2',
  refusedLine: 'M3', oneRefused: 'M3', needsSummary: 'M4', writeWithoutApp: 'M5', revokeEnds: 'M7',
}

type Role = 'READ' | 'WRITE'
type Side = 'LEFT' | 'RIGHT'
type Event = 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'
export type Repository = { id: number; private: boolean; archived?: boolean; people: Record<string, Role> }
type Comment = { id: number; author: string; body: string; at: string; review?: number; commit: string; first: string; answers?: number }
type Thread = { id: number; path: string; subject: 'LINE' | 'FILE'; side: Side; line?: number; start?: number; startSide?: Side; firstLine?: number; firstStart?: number; outdated: boolean; resolvedBy?: string; comments: Comment[] }
type Review = { id: number; author: string; body: string; state: 'PENDING' | 'COMMENTED' | 'APPROVED' | 'CHANGES_REQUESTED' | 'DISMISSED'; commit: string; at: string; sent?: string }
/** A text that starts with `base64:` is not text. `silent`: GitHub gives no `patch` for it, as for a large file. */
export type Files = Record<string, { old?: string; new?: string; from?: string; silent?: boolean }>
export type Pull = {
  id: number; number: number; repo: string; title: string; body: string; author: string; draft: boolean; branch: string; at: string; updated: string
  base: { ref: string; oid: string }
  /** The commits, oldest first. */
  commits: string[]
  /** What each version changes. The key is its last commit. */
  files: Record<string, Files>
  asked: { user?: string; team?: string }[]
  threads: Thread[]
  comments: { id: number; author: string; body: string; at: string }[]
  reviews: Review[]
  /** Every force push. */
  replaced: { id: number; before: string; after: string; at: string }[]
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  mergeState: string
}
export type Job = { id: number; name: string; status: string; conclusion: string | null; log?: string }
/** One run of a workflow of GitHub Actions. */
export type Run = { id: number; name: string; status: string; conclusion: string | null; jobs: Job[] }
export type Fault = {
  /** A part of the method and the address, such as `GET /user`. After `POST /graphql` come the names in the question, such as `addPullRequestReview`. */
  match: string
  times: number
  /** `lose`: do the work, but give no answer. `drop`: do nothing and give no answer. `cut`: as `lose`, and after that GitHub never answers again. A number is an HTTP status. */
  act: 'lose' | 'drop' | 'cut' | number
  /** In seconds, for `Retry-After`. */
  wait?: number
}
export type State = {
  next: number
  repos: Record<string, Repository>
  teams: Record<string, string[]>
  /** The accounts that added cairn, for all repositories or for these. */
  added: Record<string, 'all' | string[]>
  pulls: Pull[]
  /** The texts of a commit, by path. */
  texts: Record<string, Record<string, string>>
  about: Record<string, { message: string; author: string; at: string }>
  /** What ran for a commit. */
  runs: Record<string, Run[]>
  /** Checks of other programs for a commit. */
  others: Record<string, { context: string; state: string; description?: string; url?: string }[]>
  faults: Fault[]
  cut?: boolean
  measured: Partial<Unmeasured>
  /** What a user may ask in an hour. */
  limits: { rest: number; graphql: number }
  /** GraphQL cuts a text that is longer. No page says where. */
  cutAbove?: number
}

/** GitHub itself says no. The test goes on. */
class Refused extends Error {
  readonly status: number
  readonly type: string
  constructor(status: number, type: string, message: string) {
    super(message)
    this.status = status
    this.type = type
  }
}
/** The request or the fake is wrong. The test must fail. */
class Problem extends Error {}

type Shape = { type?: string; nullable?: boolean; enum?: unknown[]; properties?: Record<string, Shape>; required?: string[]; items?: Shape; anyOf?: Shape[]; minItems?: number; maxItems?: number }
type Known = { parameters: (Shape & { name: string; in: string; required?: boolean })[]; body?: Shape; answers: Record<string, Shape | null> }
const api = JSON.parse(readFileSync(join(import.meta.dirname, 'github-api.json'), 'utf8')) as { version: string; requests: Record<string, Known> }
const schema = buildSchema(readFileSync(join(import.meta.dirname, 'github-schema.graphql'), 'utf8'))
/** The version that every REST request must name. */
export const apiVersion = api.version

const scalar = (name: string, good: RegExp) => {
  const type = schema.getType(name) as GraphQLScalarType
  const checked = (value: unknown) => {
    if (typeof value !== 'string' || !good.test(value)) throw new GraphQLError(`${JSON.stringify(value)} is not a ${name}`)
    return value
  }
  Object.assign(type, { serialize: checked, parseValue: checked, coerceOutputValue: checked, coerceInputValue: checked, parseLiteral: undefined, coerceInputLiteral: undefined })
}
scalar('GitObjectID', /^[0-9a-f]{40}$/)
scalar('DateTime', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/)
scalar('GitTimestamp', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/)
scalar('URI', /^https?:\/\//)

/** What is wrong with this value, by the description of GitHub. A field that is not there is wrong too. */
function wrong(shape: Shape, value: unknown, where: string): string[] {
  if (value === null) return shape.nullable ? [] : [`${where} is null`]
  if (shape.anyOf) return shape.anyOf.some((one) => !wrong(one, value, where).length) ? [] : [`${where} fits none of its choices`]
  const kind = Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value
  if (shape.type && kind !== shape.type && !(shape.type === 'number' && kind === 'integer')) return [`${where} is ${kind}, not ${shape.type}`]
  if (shape.enum && !shape.enum.includes(value)) return [`${where} is ${JSON.stringify(value)}, not one of ${shape.enum.join(', ')}`]
  if (Array.isArray(value)) {
    if (value.length < (shape.minItems ?? 0) || value.length > (shape.maxItems ?? Infinity)) return [`${where} has ${value.length} parts`]
    return value.flatMap((part, i) => (shape.items ? wrong(shape.items, part, `${where}[${i}]`) : []))
  }
  if (kind !== 'object') return []
  const fields = value as Record<string, unknown>
  return [
    ...(shape.required ?? []).filter((name) => fields[name] === undefined).map((name) => `${where} misses "${name}"`),
    ...Object.entries(fields).filter(([, v]) => v !== undefined).flatMap(([name, v]) => (shape.properties?.[name] ? wrong(shape.properties[name], v, `${where}.${name}`) : [`${where} has an unknown field "${name}"`])),
  ]
}

const patterns = Object.entries(api.requests).map(([name, known]) => {
  const [method, path] = name.split(' ')
  const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
  // Only a path in the repository can have a slash.
  const pattern = new RegExp(`^${path.replace(/\{(\w+)\}/g, (_, key) => (key === 'path' ? '(.+)' : '([^/]+)'))}$`)
  return { name, method, pattern, names, known }
})
/** These can come with every request: a login that ended, a limit, something that this user may not see, and GitHub that does not work. https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api */
const always = [401, 403, 404, 429, 500, 502, 503, 504]
/** The description names only 201 and 404 for an answer in a thread. A test that chooses `sendNowWhilePending: 'refused'` gets 422 here too, until M1 shows what comes. */
const notNamed: Record<string, number[]> = { 'POST /repos/{owner}/{repo}/pulls/{pull_number}/comments/{comment_id}/replies': [422] }

/** Starting git takes long, and the same texts come back in each request. */
const patches = new Map<string, string>()
/** The changes of one text, as `patch` has them. */
function patchOf(before: string, after: string) {
  const key = JSON.stringify([before, after])
  const known = patches.get(key) ?? makePatch(before, after)
  patches.set(key, known)
  return known
}
function makePatch(before: string, after: string) {
  // A new or a removed file is one block.
  if (!before !== !after && (before || after).endsWith('\n')) {
    const lines = (before || after).split('\n').slice(0, -1)
    const size = lines.length === 1 ? '1' : `1,${lines.length}`
    return [before ? `@@ -${size} +0,0 @@` : `@@ -0,0 +${size} @@`, ...lines.map((line) => (before ? '-' : '+') + line)].join('\n')
  }
  const at = mkdtempSync(join(tmpdir(), 'cairn-diff-'))
  writeFileSync(join(at, 'a'), before)
  writeFileSync(join(at, 'b'), after)
  const out = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', 'a', 'b'], { cwd: at, encoding: 'utf8', maxBuffer: 1e9 }).stdout
  return out.includes('@@') ? out.slice(out.indexOf('@@')).trimEnd() : ''
}
const isText = (text: string | undefined) => !text?.startsWith('base64:')
const bytes = (text: string) => (isText(text) ? Buffer.from(text) : Buffer.from(text.slice(7), 'base64'))
const blobId = (text: string) => createHash('sha1').update(`blob ${bytes(text).length}\0`).update(bytes(text)).digest('hex')

/** The points of a question: https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api */
export function costOf(text: string, variables: Record<string, unknown> = {}) {
  const document = parse(text)
  let [requests, nodes] = [0, 0]
  const walk = (set: SelectionSetNode | undefined, on: string, times: number): void => {
    for (const one of set?.selections ?? []) {
      if (one.kind === Kind.INLINE_FRAGMENT) walk(one.selectionSet, one.typeCondition?.name.value ?? on, times)
      else if (one.kind === Kind.FRAGMENT_SPREAD) {
        const part = document.definitions.find((d) => d.kind === Kind.FRAGMENT_DEFINITION && d.name.value === one.name.value)
        if (part?.kind === Kind.FRAGMENT_DEFINITION) walk(part.selectionSet, part.typeCondition.name.value, times)
      } else {
        const field = (schema.getType(on) as GraphQLObjectType).getFields?.()[one.name.value]
        if (!field) continue
        const type = getNamedType(field.type).name
        if (!type.endsWith('Connection')) {
          walk(one.selectionSet, type, times)
          continue
        }
        const given = one.arguments?.find((a) => ['first', 'last'].includes(a.name.value))?.value
        const size = Number(given?.kind === Kind.VARIABLE ? variables[given.name.value] : given?.kind === Kind.INT ? given.value : NaN)
        if (!(size >= 1 && size <= 100)) throw new Problem(`${on}.${one.name.value} needs "first" or "last", from 1 to 100`)
        requests += times
        nodes += times * size
        walk(one.selectionSet, type, times * size)
      }
    }
  }
  for (const d of document.definitions) if (d.kind === Kind.OPERATION_DEFINITION) walk(d.selectionSet, d.operation === 'mutation' ? 'Mutation' : 'Query', 1)
  if (nodes > 500_000) throw new Problem(`A question for ${nodes} things. GitHub allows 500,000`)
  return { points: Math.max(1, Math.round(requests / 100)), nodes }
}

/** Everything that one user sees and does. `state` changes in place. */
function world(state: State, me: Person, url: string, now: () => string, left: { limit: number; remaining: number; used: number; resetAt: string }) {
  const web = 'https://github.com'
  const next = () => ++state.next
  const measured = <K extends keyof Unmeasured>(key: K): Unmeasured[K] => {
    const value = state.measured[key]
    if (value === undefined) throw new Problem(`Not measured yet (${questions[key]}): ${key}. Choose an answer in the test, or wait for the measurement`)
    return value as Unmeasured[K]
  }
  const ownerOf = (path: string) => path.split('/')[0]
  const isAdded = (path: string) => {
    const at = state.added[ownerOf(path)]
    return at === 'all' || !!at?.includes(path)
  }
  const sees = (path: string) => {
    const repo = state.repos[path]
    return !!repo && (!repo.private || (!!repo.people[me.login] && isAdded(path)))
  }
  const gone = () => new Refused(404, 'NOT_FOUND', 'Not Found')
  const invalid = (message: string) => new Refused(422, 'UNPROCESSABLE', message)
  const repoAt = (path: string) => {
    // GitHub makes no difference between large and small letters here.
    const name = Object.keys(state.repos).find((p) => p.toLowerCase() === path.toLowerCase())
    if (!name || !sees(name)) throw gone()
    return name
  }
  const pullAt = (path: string, number: number) => {
    const name = repoAt(path)
    const pull = state.pulls.find((p) => p.repo === name && p.number === number)
    if (!pull) throw gone()
    return pull
  }
  /** The fake does not know the permissions of the app. Where cairn is added it may do everything here, and M5 measures whether that is so. */
  const mayWrite = (repo: string) => {
    if (!isAdded(repo) && !measured('writeWithoutApp')) throw new Refused(403, 'FORBIDDEN', 'Resource not accessible by integration')
  }
  const head = (pull: Pull) => pull.commits.at(-1)!
  const isReplaced = (oid: string) => !state.pulls.some((p) => p.commits.includes(oid) || p.base.oid === oid) && state.pulls.some((p) => p.files[oid] || p.replaced.some((r) => r.before === oid))
  /** The commit, or nothing when GitHub does not have it. */
  const commitAt = (oid: string) => (!state.about[oid] || (isReplaced(oid) && measured('replacedCommit') === 'gone') ? undefined : oid)
  const person = (login: string) => {
    const found = Object.values(people).find((p) => p.login === login)
    if (!found) throw new Problem(`Nobody is called ${login}`)
    return found
  }

  // What a review holds. Nobody else sees one that is not sent.
  const reviewSeen = (r: Review) => r.state !== 'PENDING' || r.author === me.login
  const commentSeen = (pull: Pull) => (c: Comment) => {
    const review = pull.reviews.find((r) => r.id === c.review)
    return !review || reviewSeen(review)
  }
  const threadsSeen = (pull: Pull) => pull.threads.filter((t) => t.comments.some(commentSeen(pull)))
  const pendingOf = (pull: Pull) => pull.reviews.find((r) => r.author === me.login && r.state === 'PENDING')
  const mayResolve = (pull: Pull) => pull.author === me.login || state.repos[pull.repo].people[me.login] === 'WRITE'
  const sentBy = (pull: Pull, login: string) => pull.reviews.filter((r) => r.author === login && r.state !== 'PENDING').sort((a, b) => a.sent!.localeCompare(b.sent!) || a.id - b.id)

  // Files.
  const changed = (files: Files) => Object.entries(files).map(([path, f]) => {
    const [before, after] = [f.old ?? '', f.new ?? '']
    const patch = isText(f.old) && isText(f.new) ? patchOf(before, after) : ''
    const count = (sign: string) => patch.split('\n').filter((l) => l.startsWith(sign)).length
    const status = f.from ? 'renamed' : f.old === undefined ? 'added' : f.new === undefined ? 'removed' : 'modified'
    return { sha: blobId(f.new ?? f.old!), filename: path, ...(f.from && { previous_filename: f.from }), status, additions: count('+'), deletions: count('-'), changes: count('+') + count('-'), ...(patch && !f.silent && { patch }) }
  })
  const between = (from: string, to: string): Files => {
    const [a, b] = [state.texts[from] ?? {}, state.texts[to] ?? {}]
    return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((path) => a[path] !== b[path]).map((path) => [path, { old: a[path], new: b[path] }]))
  }
  /** GitHub takes a comment on a line that changed, and on the lines that its changes show around it. M3 measures whether it takes more. */
  const takes = (pull: Pull, commit: string, path: string, side: Side, line: number) => {
    const file = pull.files[commit]?.[path]
    if (!file || !isText(file.old) || !isText(file.new)) return false
    let [old, now] = [0, 0]
    for (const row of patchOf(file.old ?? '', file.new ?? '').split('\n')) {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
      if (hunk) [old, now] = [Number(hunk[1]), Number(hunk[2])]
      else if (row[0] === '-') {
        if (side === 'LEFT' && old++ === line) return true
      } else if (row[0] === '+') {
        if (side === 'RIGHT' && now++ === line) return true
      } else if (row[0] !== '\\') {
        if ((side === 'LEFT' ? old : now) === line) return true
        old++
        now++
      }
    }
    return false
  }

  // Everything that writes. REST and GraphQL share it.
  type Place = { path?: string | null; line?: number | null; side?: Side | null; startLine?: number | null; startSide?: Side | null; subject?: 'LINE' | 'FILE' | null }
  const place = (pull: Pull, commit: string, at: Place) => {
    const { path, line, side = 'RIGHT', startLine, subject = 'LINE' } = at
    if (!path || !pull.files[commit]?.[path]) return
    if (subject === 'FILE') return { path, subject, side: side ?? 'RIGHT', outdated: false } as const
    if (!line || !takes(pull, commit, path, side ?? 'RIGHT', line)) return
    if (startLine && (startLine >= line || !takes(pull, commit, path, at.startSide ?? side ?? 'RIGHT', startLine))) return
    return { path, subject: 'LINE', side: side ?? 'RIGHT', line, firstLine: line, outdated: false, ...(startLine && { start: startLine, firstStart: startLine, startSide: at.startSide ?? side ?? 'RIGHT' }) } as const
  }
  const addThread = (pull: Pull, commit: string, at: Place, body: string, review?: number) => {
    const good = place(pull, commit, at)
    if (!good) return
    const thread: Thread = { ...good, id: next(), comments: [{ id: next(), author: me.login, body, at: now(), review, commit, first: commit }] }
    pull.threads.push(thread)
    if (commit !== head(pull)) follow(state, pull, thread, commit, head(pull))
    return thread
  }
  const decide = (pull: Pull, event: Event, body: string, needs: Event[]) => {
    if (pull.author === me.login && event !== 'COMMENT') throw invalid(`Can not ${event === 'APPROVE' ? 'approve' : 'request changes on'} your own pull request`)
    if (!body.trim() && needs.includes(event)) throw invalid('Body can\'t be blank')
  }
  const send = (pull: Pull, review: Review, event: Event) => {
    review.state = event === 'APPROVE' ? 'APPROVED' : event === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : 'COMMENTED'
    review.sent = pull.updated = now()
    // A request goes away after the review, also the one of a team: https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests
    pull.asked = pull.asked.filter((a) => a.user !== me.login && !(a.team && state.teams[a.team]?.includes(me.login)))
  }
  type Draft = { path?: string | null; body: string; line?: number | null; side?: Side | null; startLine?: number | null; startSide?: Side | null }
  const start = (pull: Pull, how: { commit?: string | null; body?: string | null; event?: Event | null; threads?: Draft[] | null; needs?: () => Event[] }) => {
    mayWrite(pull.repo)
    if (pendingOf(pull)) throw invalid('User can only have one pending review per pull request')
    const commit = how.commit ?? head(pull)
    const review: Review = { id: next(), author: me.login, body: how.body ?? '', state: 'PENDING', commit, at: now() }
    const known = !!pull.files[commit] && !!commitAt(commit)
    if (!known || how.threads?.some((t) => !place(pull, commit, t))) {
      if (measured('failedStartLeaves')) pull.reviews.push({ ...review, commit: known ? commit : head(pull) })
      throw invalid(known ? 'Line could not be resolved' : 'The commit is not part of the pull request')
    }
    if (how.event) decide(pull, how.event, review.body, how.needs?.() ?? measured('needsSummary'))
    pull.reviews.push(review)
    for (const t of how.threads ?? []) addThread(pull, commit, t, t.body, review.id)
    if (how.event) send(pull, review, how.event)
    return review
  }
  const oneComment = (pull: Pull, commit: string, at: Place, body: string) => {
    mayWrite(pull.repo)
    const waiting = pendingOf(pull)
    const how = waiting ? measured('sendNowWhilePending') : 'sent'
    if (how === 'refused') throw invalid('User can only have one pending review per pull request')
    if (!commitAt(commit) || !place(pull, commit, at)) throw invalid('Validation Failed')
    let review = how === 'joins' ? waiting : undefined
    if (!review && measured('lineCommentMakesReview')) {
      review = { id: next(), author: me.login, body: '', state: 'COMMENTED', commit, at: now(), sent: now() }
      pull.reviews.push(review)
    }
    pull.updated = now()
    return addThread(pull, commit, at, body, review?.id)!
  }
  const answer = (pull: Pull, thread: Thread, body: string, review?: number) => {
    mayWrite(pull.repo)
    const first = thread.comments[0]
    const comment: Comment = { id: next(), author: me.login, body, at: now(), review, commit: first.commit, first: first.first, answers: first.id }
    thread.comments.push(comment)
    return comment
  }

  // GraphQL. An object gives a value, or a function when it needs arguments or more work.
  const page = (all: any[], args: { first?: number; last?: number; after?: string; before?: string }) => {
    const at = (cursor: string) => Number(Buffer.from(cursor, 'base64').toString())
    const from = args.after ? at(args.after) + 1 : 0
    const to = args.before ? at(args.before) : all.length
    const some = args.last ? all.slice(Math.max(from, to - args.last), to) : all.slice(from, Math.min(to, from + args.first!))
    const end = args.last ? to : from + some.length
    return { totalCount: all.length, nodes: some, pageInfo: { hasNextPage: end < to, endCursor: some.length ? Buffer.from(String(end - 1)).toString('base64') : null } }
  }
  const user = (login: string) => {
    const p = person(login)
    return { __typename: 'User', id: `U_${p.id}`, databaseId: p.id, login, name: p.name, url: `${web}/${login}`, avatarUrl: `https://avatars.githubusercontent.com/u/${p.id}` }
  }
  const commitView = (oid: string) => {
    const about = state.about[oid]
    return {
      __typename: 'Commit', id: `C_${oid}`, oid, message: about.message, messageHeadline: about.message.split('\n')[0], authoredDate: about.at, committedDate: about.at, url: `${web}/commit/${oid}`,
      author: () => ({ name: person(about.author).name, date: about.at, user: user(about.author) }),
      statusCheckRollup: () => rollup(oid),
    }
  }
  const upper = (word: string | null) => word && word.toUpperCase()
  const rollup = (oid: string) => {
    const checks = (state.runs[oid] ?? []).flatMap((run) => run.jobs.map((job) => ({
      __typename: 'CheckRun', id: `CR_${job.id}`, databaseId: job.id, name: job.name, status: upper(job.status), conclusion: upper(job.conclusion), startedAt: null, completedAt: null, title: null, summary: null,
      detailsUrl: `${web}/runs/${job.id}`, url: `${web}/runs/${job.id}`, isRequired: false,
      checkSuite: { id: `CS_${run.id}`, databaseId: run.id, app: { id: 'A_1', name: 'GitHub Actions', slug: 'github-actions' }, workflowRun: { id: `WFR_${run.id}`, databaseId: run.id, runNumber: 1, event: 'pull_request', createdAt: state.about[oid].at, url: `${web}/actions/runs/${run.id}`, workflow: { id: `W_${run.name}`, name: run.name } } },
    })))
    const others = (state.others[oid] ?? []).map((o, i) => ({ __typename: 'StatusContext', id: `SC_${oid}_${i}`, context: o.context, state: o.state, description: o.description ?? null, targetUrl: o.url ?? null, createdAt: state.about[oid].at, isRequired: false }))
    const all = [...checks, ...others]
    if (!all.length) return null
    const states = all.map((c) => ('context' in c ? c.state : c.status !== 'COMPLETED' ? 'PENDING' : c.conclusion))
    const total = states.some((s) => ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'STARTUP_FAILURE', 'ACTION_REQUIRED'].includes(s!)) ? 'FAILURE' : states.some((s) => ['PENDING', 'EXPECTED'].includes(s!)) ? 'PENDING' : 'SUCCESS'
    return { id: `SCR_${oid}`, state: total, contexts: (args: any) => page(all, args) }
  }
  const commentView = (pull: Pull, thread: Thread) => (c: Comment): any => {
    const review = pull.reviews.find((r) => r.id === c.review)
    return {
      __typename: 'PullRequestReviewComment', id: `PRRC_${c.id}`, databaseId: c.id, author: user(c.author), body: c.body, createdAt: c.at, updatedAt: c.at, url: `${web}/${pull.repo}/pull/${pull.number}#discussion_r${c.id}`,
      path: thread.path, line: thread.line ?? null, originalLine: thread.firstLine ?? null, outdated: thread.outdated, state: review?.state === 'PENDING' ? 'PENDING' : 'SUBMITTED', subjectType: thread.subject,
      diffHunk: () => patchOf(pull.files[c.first]?.[thread.path]?.old ?? '', pull.files[c.first]?.[thread.path]?.new ?? '').split('\n@@')[0],
      commit: () => (commitAt(c.commit) ? commitView(c.commit) : null), originalCommit: () => (commitAt(c.first) ? commitView(c.first) : null),
      replyTo: () => (c.answers ? commentView(pull, thread)(thread.comments.find((x) => x.id === c.answers)!) : null),
      pullRequestReview: () => (review ? reviewView(pull)(review) : null),
    }
  }
  const threadView = (pull: Pull) => (t: Thread) => ({
    __typename: 'PullRequestReviewThread', id: `PRRT_${t.id}`, isResolved: !!t.resolvedBy, resolvedBy: t.resolvedBy ? user(t.resolvedBy) : null, isOutdated: t.outdated, path: t.path, subjectType: t.subject, diffSide: t.side, startDiffSide: t.startSide ?? null,
    line: t.line ?? null, startLine: t.start ?? null, originalLine: t.firstLine ?? null, originalStartLine: t.firstStart ?? null,
    viewerCanResolve: mayResolve(pull) && !t.resolvedBy, viewerCanUnresolve: mayResolve(pull) && !!t.resolvedBy, viewerCanReply: true,
    comments: (args: any) => page(t.comments.filter(commentSeen(pull)).map(commentView(pull, t)), args),
  })
  const reviewView = (pull: Pull) => (r: Review): any => ({
    __typename: 'PullRequestReview', id: `PRR_${r.id}`, databaseId: r.id, author: user(r.author), body: r.body, state: r.state, createdAt: r.at, submittedAt: r.sent ?? null, viewerDidAuthor: r.author === me.login, url: `${web}/${pull.repo}/pull/${pull.number}#pullrequestreview-${r.id}`,
    commit: () => (commitAt(r.commit) ? commitView(r.commit) : null),
    comments: (args: any) => page(pull.threads.flatMap((t) => t.comments.filter((c) => c.review === r.id).map(commentView(pull, t))), args),
  })
  const pullView = (p: Pull): any => {
    const files = () => changed(p.files[head(p)])
    const latest = (login: string) => sentBy(p, login).filter((r) => r.state !== 'COMMENTED').at(-1)?.state
    const decisions = () => [...new Set(p.reviews.map((r) => r.author))].map(latest)
    return {
      __typename: 'PullRequest', id: `PR_${p.id}`, databaseId: p.id, number: p.number, title: p.title, body: p.body, url: `${web}/${p.repo}/pull/${p.number}`, state: 'OPEN', isDraft: p.draft, author: user(p.author), createdAt: p.at, updatedAt: p.updated,
      baseRefName: p.base.ref, headRefName: p.branch, baseRefOid: p.base.oid, headRefOid: head(p), mergeable: p.mergeable, mergeStateStatus: p.mergeState, viewerDidAuthor: p.author === me.login,
      reviewDecision: () => (decisions().includes('CHANGES_REQUESTED') ? 'CHANGES_REQUESTED' : decisions().includes('APPROVED') ? 'APPROVED' : 'REVIEW_REQUIRED'),
      viewerLatestReview: () => {
        const waiting = pendingOf(p)
        const latest = waiting && measured('latestIsPending') ? waiting : sentBy(p, me.login).at(-1)
        return latest ? reviewView(p)(latest) : null
      },
      changedFiles: Object.keys(p.files[head(p)]).length, additions: () => files().reduce((n, f) => n + f.additions, 0), deletions: () => files().reduce((n, f) => n + f.deletions, 0),
      commits: (args: any) => page(p.commits.map((oid) => ({ id: `PRC_${oid}`, commit: commitView(oid) })), args),
      comments: (args: any) => page(p.comments.map((c) => ({ id: `IC_${c.id}`, databaseId: c.id, author: user(c.author), body: c.body, createdAt: c.at, updatedAt: c.at, url: `${web}/${p.repo}/pull/${p.number}#issuecomment-${c.id}` })), args),
      reviews: (args: any) => page(p.reviews.filter((r) => reviewSeen(r) && (!args.states || args.states.includes(r.state)) && (!args.author || args.author === r.author)).map(reviewView(p)), args),
      reviewThreads: (args: any) => page(threadsSeen(p).map(threadView(p)), args),
      reviewRequests: (args: any) => page(p.asked.map((a, i) => ({ id: `RR_${p.id}_${i}`, asCodeOwner: false, requestedReviewer: a.user ? user(a.user) : { __typename: 'Team', id: `T_${a.team}` } })), args),
      timelineItems: (args: any) => page(p.replaced.map((r) => ({ __typename: 'HeadRefForcePushedEvent', id: `HRFPE_${r.id}`, actor: user(p.author), createdAt: r.at, beforeCommit: () => (commitAt(r.before) ? commitView(r.before) : null), afterCommit: () => (commitAt(r.after) ? commitView(r.after) : null) })), args),
      statusCheckRollup: () => rollup(head(p)),
      repository: () => repoView(p.repo),
    }
  }
  const repoView = (path: string): any => {
    const repo = state.repos[path]
    return {
      __typename: 'Repository', id: `R_${repo.id}`, databaseId: repo.id, nameWithOwner: path, isPrivate: repo.private, isArchived: !!repo.archived, url: `${web}/${path}`, viewerPermission: repo.people[me.login] ?? 'READ',
      pullRequest: ({ number }: { number: number }) => pullView(pullAt(path, number)),
      object: ({ oid, expression }: { oid?: string; expression?: string }) => {
        const [commit, ...rest] = (oid ?? expression ?? '').split(':')
        if (!commitAt(commit)) return null
        if (!rest.length) return commitView(commit)
        const text = state.texts[commit]?.[rest.join(':')]
        if (text === undefined) return null
        const cut = isText(text) && text.length > (state.cutAbove ?? Infinity)
        return { __typename: 'Blob', id: `B_${blobId(text)}`, oid: blobId(text), isBinary: !isText(text), isTruncated: cut, byteSize: bytes(text).length, text: isText(text) ? text.slice(0, state.cutAbove) : null }
      },
    }
  }
  /** The searches of the list. Any other word is a problem, because this fake would answer it wrong. */
  const search = (words: string) => {
    let found = state.pulls.filter((p) => sees(p.repo))
    for (const word of words.trim().split(/\s+/)) {
      if (word === 'is:pr' || word === 'is:open') continue
      if (word === 'archived:false') found = found.filter((p) => !state.repos[p.repo].archived)
      else if (word === 'author:@me') found = found.filter((p) => p.author === me.login)
      else if (word === '-author:@me') found = found.filter((p) => p.author !== me.login)
      else if (word === 'reviewed-by:@me') found = found.filter((p) => sentBy(p, me.login).length)
      else if (word === 'review-requested:@me') found = found.filter((p) => p.asked.some((a) => a.user === me.login || (a.team && state.teams[a.team]?.includes(me.login))))
      else if (word === 'sort:updated-desc') found = [...found].sort((a, b) => b.updated.localeCompare(a.updated))
      else throw new Problem(`The fake GitHub does not know "${word}" in a search`)
    }
    return found
  }
  /** Finds something by its id. What this user may not see is not there. */
  const byId = (id: string) => {
    const [kind, number] = [id.slice(0, id.indexOf('_')), Number(id.slice(id.indexOf('_') + 1))]
    for (const pull of state.pulls.filter((p) => sees(p.repo))) {
      if (kind === 'PR' && pull.id === number) return { pull }
      const review = kind === 'PRR' ? pull.reviews.find((r) => r.id === number && reviewSeen(r)) : undefined
      if (review) return { pull, review }
      const thread = kind === 'PRRT' ? threadsSeen(pull).find((t) => t.id === number) : undefined
      if (thread) return { pull, thread }
    }
    throw new Refused(200, 'NOT_FOUND', `Could not resolve to a node with the global id of '${id}'`)
  }
  const mine = (id: string | null | undefined) => {
    if (!id) throw new Problem('Name the review. No page of GitHub says what happens without it')
    const { pull, review } = byId(id)
    if (!review) throw new Refused(200, 'NOT_FOUND', 'Could not resolve to a review')
    if (review.author !== me.login || review.state !== 'PENDING') throw invalid('The review is not pending')
    return { pull, review }
  }
  const threadOf = (id: string) => {
    const { pull, thread } = byId(id)
    if (!thread) throw new Refused(200, 'NOT_FOUND', 'Could not resolve to a thread')
    return { pull, thread }
  }
  type Input<T> = { input: T }
  const root = {
    viewer: () => user(me.login),
    rateLimit: { cost: 0, nodeCount: 0, ...left },
    repository: ({ owner, name }: { owner: string; name: string }) => repoView(repoAt(`${owner}/${name}`)),
    node: ({ id }: { id: string }) => {
      const { pull, review, thread } = byId(id)
      return review ? reviewView(pull)(review) : thread ? threadView(pull)(thread) : pullView(pull)
    },
    search: ({ query, type, ...args }: any) => {
      if (type !== 'ISSUE' && type !== 'ISSUE_ADVANCED') throw new Problem(`The fake GitHub does not search for ${type}`)
      const { totalCount, ...found } = page(search(query).slice(0, 1000).map(pullView), args)
      return { ...found, issueCount: totalCount }
    },
    addPullRequestReview: ({ input }: Input<any>) => {
      if (input.comments) throw new Problem('"comments" goes away at GitHub. Use "threads"')
      const { pull } = byId(input.pullRequestId)
      return { pullRequestReview: reviewView(pull)(start(pull, { commit: input.commitOID, body: input.body, event: input.event, threads: input.threads })) }
    },
    addPullRequestReviewThread: ({ input }: Input<any>) => {
      const { pull, review } = mine(input.pullRequestReviewId)
      mayWrite(pull.repo)
      const thread = addThread(pull, review.commit, { ...input, subject: input.subjectType }, input.body, review.id)
      if (!thread && measured('refusedLine') === 'error') throw invalid('Line could not be resolved')
      return { thread: thread ? threadView(pull)(thread) : null }
    },
    addPullRequestReviewThreadReply: ({ input }: Input<any>) => {
      const { pull, review } = mine(input.pullRequestReviewId)
      const { thread } = threadOf(input.pullRequestReviewThreadId)
      return { comment: commentView(pull, thread)(answer(pull, thread, input.body, review.id)) }
    },
    submitPullRequestReview: ({ input }: Input<any>) => {
      const { pull, review } = mine(input.pullRequestReviewId)
      mayWrite(pull.repo)
      if (input.event === 'DISMISS') throw new Problem('cairn never dismisses a review')
      const body = input.body ?? review.body
      decide(pull, input.event, body, body.trim() ? [] : measured('needsSummary'))
      if (review.commit !== head(pull) && measured('commitAfterPush') === 'newest') review.commit = head(pull)
      review.body = body
      send(pull, review, input.event)
      return { pullRequestReview: reviewView(pull)(review) }
    },
    deletePullRequestReview: ({ input }: Input<any>) => {
      const { pull, review } = mine(input.pullRequestReviewId)
      const view = reviewView(pull)({ ...review })
      pull.reviews = pull.reviews.filter((r) => r !== review)
      for (const t of pull.threads) t.comments = t.comments.filter((c) => c.review !== review.id)
      pull.threads = pull.threads.filter((t) => t.comments.length)
      return { pullRequestReview: view }
    },
    resolveReviewThread: ({ input }: Input<any>) => settle(input.threadId, me.login),
    unresolveReviewThread: ({ input }: Input<any>) => settle(input.threadId, undefined),
  }
  const settle = (id: string, by: string | undefined) => {
    const { pull, thread } = threadOf(id)
    mayWrite(pull.repo)
    // https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/commenting-on-a-pull-request
    if (!mayResolve(pull)) throw new Refused(200, 'FORBIDDEN', `${me.login} does not have the correct permissions to resolve this thread`)
    thread.resolvedBy = by
    return { thread: threadView(pull)(thread) }
  }

  // REST.
  type Given = Record<string, any>
  type Reply = { status: number; body?: unknown; raw?: Buffer; to?: string; all?: unknown[]; inside?: string }
  const commentRest = (pull: Pull, thread: Thread, c: Comment) => ({
    id: c.id, node_id: `PRRC_${c.id}`, body: c.body, path: thread.path, line: thread.line, side: thread.side, start_line: thread.start ?? null, start_side: thread.startSide ?? null, subject_type: thread.subject.toLowerCase(), commit_id: c.commit, original_commit_id: c.first,
    pull_request_review_id: c.review ?? null, in_reply_to_id: c.answers, user: { login: c.author }, created_at: c.at, html_url: `${web}/${pull.repo}/pull/${pull.number}#discussion_r${c.id}`,
  })
  const commitRest = (oid: string) => {
    const about = state.about[oid]
    return { sha: oid, commit: { message: about.message, author: { name: person(about.author).name, date: about.at } }, author: { login: about.author, avatar_url: `https://avatars.githubusercontent.com/u/${person(about.author).id}` } }
  }
  const comment = (body: Given) => ({ path: body.path, line: body.line, side: body.side, startLine: body.start_line, startSide: body.start_side, subject: body.subject_type === 'file' ? 'FILE' : 'LINE' }) as const
  const pullOf = (p: Given) => pullAt(`${p.owner}/${p.repo}`, Number(p.pull_number ?? p.issue_number))
  const rest: Record<string, (p: Given, body: Given) => Reply> = {
    'GET /user': () => ({ status: 200, body: { id: me.id, login: me.login, name: me.name, avatar_url: `https://avatars.githubusercontent.com/u/${me.id}`, html_url: `${web}/${me.login}`, type: 'User' } }),
    'GET /user/installations': () => {
      const all = Object.keys(state.added).filter((owner) => Object.entries(state.repos).some(([path, r]) => ownerOf(path) === owner && r.people[me.login]))
        .map((owner) => ({ id: Object.keys(state.added).indexOf(owner) + 1, account: { login: owner }, repository_selection: state.added[owner] === 'all' ? 'all' : 'selected', suspended_at: null, html_url: `${web}/settings/installations/1` }))
      return { status: 200, all, inside: 'installations' }
    },
    'GET /user/installations/{installation_id}/repositories': (p) => {
      const owner = Object.keys(state.added)[Number(p.installation_id) - 1]
      if (!owner) throw gone()
      return { status: 200, inside: 'repositories', all: Object.entries(state.repos).filter(([path, r]) => ownerOf(path) === owner && isAdded(path) && r.people[me.login]).map(([path, r]) => ({ full_name: path, private: r.private })) }
    },
    'GET /repos/{owner}/{repo}/pulls/{pull_number}': (p) => {
      const pull = pullOf(p)
      const files = changed(pull.files[head(pull)])
      return {
        status: 200, body: {
          node_id: `PR_${pull.id}`, number: pull.number, title: pull.title, body: pull.body, state: 'open', draft: pull.draft, merged: false, user: { login: pull.author }, html_url: `${web}/${pull.repo}/pull/${pull.number}`, created_at: pull.at, updated_at: pull.updated,
          head: { sha: head(pull), ref: pull.branch }, base: { sha: pull.base.oid, ref: pull.base.ref, repo: { full_name: pull.repo, private: state.repos[pull.repo].private, archived: !!state.repos[pull.repo].archived } },
          mergeable: pull.mergeable === 'UNKNOWN' ? null : pull.mergeable === 'MERGEABLE', mergeable_state: pull.mergeState.toLowerCase(), commits: pull.commits.length, changed_files: files.length, additions: files.reduce((n, f) => n + f.additions, 0), deletions: files.reduce((n, f) => n + f.deletions, 0),
        },
      }
    },
    'GET /repos/{owner}/{repo}/pulls/{pull_number}/files': (p) => {
      const pull = pullOf(p)
      return { status: 200, all: changed(pull.files[head(pull)]).slice(0, 3000) }
    },
    'GET /repos/{owner}/{repo}/pulls/{pull_number}/commits': (p) => ({ status: 200, all: pullOf(p).commits.slice(0, 250).map(commitRest) }),
    'GET /repos/{owner}/{repo}/compare/{basehead}': (p) => {
      const repo = repoAt(`${p.owner}/${p.repo}`)
      const pulls = state.pulls.filter((x) => x.repo === repo)
      const named = (ref: string) => pulls.find((x) => x.branch === ref)?.commits.at(-1) ?? pulls.find((x) => x.base.ref === ref)?.base.oid ?? ref
      const [from, to] = String(p.basehead).split('...').map(named)
      if (!to) throw new Problem('Compare needs two commits with "..." between them')
      if (!commitAt(from) || !commitAt(to)) throw gone()
      const pull = pulls.find((x) => x.files[to])
      if (!pull) throw new Problem('The fake GitHub only compares with a version of a pull request')
      const at = pull.commits.indexOf(from)
      const end = pull.commits.indexOf(to)
      const own = end < 0 ? [to] : pull.commits.slice(at < 0 ? 0 : at + 1, end + 1)
      const start = at >= 0 && end >= at ? from : pull.base.oid
      const status = from === to ? 'identical' : start === from ? 'ahead' : 'diverged'
      return { status: 200, body: { status, ahead_by: from === to ? 0 : own.length, behind_by: start === from ? 0 : 1, total_commits: own.length, merge_base_commit: { sha: start }, commits: own.map(commitRest), files: changed(start === pull.base.oid ? pull.files[to] : between(start, to)).slice(0, 300) } }
    },
    'GET /repos/{owner}/{repo}/contents/{path}': (p) => {
      repoAt(`${p.owner}/${p.repo}`)
      if (!p.ref) throw new Problem('Name the commit of a text with "ref"')
      const text = commitAt(p.ref) && state.texts[p.ref]?.[p.path]
      if (text === undefined) throw gone()
      return { status: 200, raw: bytes(text) }
    },
    'GET /repos/{owner}/{repo}/actions/runs': (p) => {
      repoAt(`${p.owner}/${p.repo}`)
      if (!p.head_sha) throw new Problem('Ask the runs of one commit, with "head_sha"')
      const at = state.about[p.head_sha]?.at
      return { status: 200, inside: 'workflow_runs', all: (state.runs[p.head_sha] ?? []).map((r) => ({ id: r.id, name: r.name, head_sha: p.head_sha, status: r.status, conclusion: r.conclusion, event: 'pull_request', created_at: at, run_started_at: at, run_number: 1, html_url: `${web}/actions/runs/${r.id}`, workflow_id: r.id, check_suite_id: r.id })) }
    },
    'GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs': (p) => {
      repoAt(`${p.owner}/${p.repo}`)
      const [oid, run] = Object.entries(state.runs).flatMap(([oid, runs]) => runs.map((r) => [oid, r] as const)).find(([, r]) => r.id === Number(p.run_id)) ?? []
      if (!run) throw gone()
      const at = state.about[oid!].at
      return { status: 200, inside: 'jobs', all: run.jobs.map((j) => ({ id: j.id, run_id: run.id, name: j.name, workflow_name: run.name, status: j.status, conclusion: j.conclusion, started_at: at, completed_at: j.conclusion ? at : null, html_url: `${web}/actions/runs/${run.id}/job/${j.id}` })) }
    },
    'GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs': (p) => {
      repoAt(`${p.owner}/${p.repo}`)
      if (Object.values(state.runs).flat().flatMap((r) => r.jobs).find((j) => j.id === Number(p.job_id))?.log === undefined) throw gone()
      return { status: 302, to: `${url}/a-log-elsewhere/${p.job_id}` }
    },
    'POST /repos/{owner}/{repo}/pulls/{pull_number}/comments': (p, body) => {
      if (body.position !== undefined) throw new Problem('"position" goes away at GitHub. Use "line"')
      if (body.in_reply_to !== undefined) throw new Problem('Answer with the address for replies')
      const pull = pullOf(p)
      const thread = oneComment(pull, body.commit_id, comment(body), body.body)
      return { status: 201, body: commentRest(pull, thread, thread.comments[0]) }
    },
    'POST /repos/{owner}/{repo}/pulls/{pull_number}/comments/{comment_id}/replies': (p, body) => {
      const pull = pullOf(p)
      const thread = threadsSeen(pull).find((t) => t.comments[0].id === Number(p.comment_id))
      if (!thread) throw gone()
      if (pendingOf(pull) && measured('sendNowWhilePending') === 'refused') throw invalid('User can only have one pending review per pull request')
      return { status: 201, body: commentRest(pull, thread, answer(pull, thread, body.body)) }
    },
    'POST /repos/{owner}/{repo}/issues/{issue_number}/comments': (p, body) => {
      const pull = pullOf(p)
      mayWrite(pull.repo)
      if (pendingOf(pull) && measured('generalWhilePending') === 'refused') throw invalid('User can only have one pending review per pull request')
      const one = { id: next(), author: me.login, body: body.body, at: now() }
      pull.comments.push(one)
      pull.updated = now()
      return { status: 201, body: { id: one.id, node_id: `IC_${one.id}`, body: one.body, user: { login: me.login }, created_at: one.at, html_url: `${web}/${pull.repo}/pull/${pull.number}#issuecomment-${one.id}` } }
    },
    'POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews': (p, body) => {
      const pull = pullOf(p)
      if (body.comments?.some((c: Given) => c.position !== undefined)) throw new Problem('"position" goes away at GitHub. Use "line"')
      const threads = body.comments?.map((c: Given) => ({ path: c.path, body: c.body, line: c.line, side: c.side, startLine: c.start_line, startSide: c.start_side }))
      // The page says it for REST: https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request
      const review = start(pull, { commit: body.commit_id, body: body.body, event: body.event, threads, needs: () => ['COMMENT', 'REQUEST_CHANGES'] })
      return { status: 200, body: { id: review.id, node_id: `PRR_${review.id}`, body: review.body, state: review.state, commit_id: review.commit, user: { login: me.login }, submitted_at: review.sent, html_url: `${web}/${pull.repo}/pull/${pull.number}#pullrequestreview-${review.id}` } }
    },
  }
  return { root, rest, measured }
}

/**
 * A thread goes along to another version when its lines are the same. Otherwise it is outdated and has no line anymore.
 * GitHub only says that a comment can become outdated. Where its line and its commit stand after a push is not measured yet (M2).
 */
function follow(state: State, pull: Pull, thread: Thread, from: string, to: string) {
  if (thread.subject === 'FILE' || !thread.line) return
  // The old side only changes when the branch starts somewhere else. The fake keeps the text of the old side then.
  if (thread.side === 'RIGHT') {
    const [before, after] = [state.texts[from]?.[thread.path], state.texts[to]?.[thread.path]]
    const moved = before !== undefined && after !== undefined && pull.files[to][thread.path] ? moveLines(changesFromTexts(before, after), thread.start ?? thread.line, thread.line) : undefined
    if (!moved) {
      thread.outdated = true
      thread.line = thread.start = undefined
      return
    }
    thread.line = moved.end
    if (thread.start) thread.start = moved.start
  }
  for (const c of thread.comments) c.commit = to
}

/** 60 lines, with line 30 changed. */
export const sixty = (change: Record<number, string> = {}) => Array.from({ length: 60 }, (_, i) => change[i + 1] ?? `line ${i + 1}`).join('\n') + '\n'
const twoFiles: Files = { 'lines.txt': { old: sixty(), new: sixty({ 30: 'line 30, changed' }) }, 'src/retry.ts': { new: 'export const retries = 3\n' } }

export type NewPull = { repo?: string; number?: number; title?: string; body?: string; author?: Person; asked?: Pull['asked']; draft?: boolean; files?: Files; mergeable?: Pull['mergeable']; mergeState?: string; updated?: string }

/**
 * Starts with three repositories of the invented company parcels: `api` is private and has cairn, `web` is public and does not have it, and `depot` is private without cairn.
 * robin and sam are in all three. Pull request 12 of `api` is of sam, and asks robin.
 */
export async function createFakeGitHub() {
  const folder = mkdtempSync(join(tmpdir(), 'cairn-github-'))
  const file = join(folder, 'github.json')
  const both = { robin: 'WRITE', sam: 'WRITE' } as const
  const first: State = {
    next: 1000,
    repos: { 'parcels/api': { id: 1, private: true, people: { ...both } }, 'parcels/web': { id: 2, private: false, people: { ...both } }, 'parcels/depot': { id: 3, private: true, people: { ...both } } },
    teams: { 'parcels/reviewers': ['robin'] }, added: { parcels: ['parcels/api'] }, pulls: [], texts: {}, about: {}, runs: {}, others: {}, faults: [], measured: {}, limits: { rest: 5000, graphql: 5000 },
  }
  const read = (): State => JSON.parse(readFileSync(file, 'utf8'))
  const write = (state: State) => {
    writeFileSync(`${file}.new`, JSON.stringify(state))
    renameSync(`${file}.new`, file)
  }
  write(first)

  type Login = { user: Person; access: string; refresh: string; ends: number; renewable: number }
  let logins: Login[] = []
  /** Logins that were renewed. Whether their access token still works is not measured yet. */
  const renewed: Login[] = []
  /** Every token that this GitHub ever gave. One that ended is no problem, and one of another service is. */
  const given = new Set<string>()
  let codes: { device: string; user: string; ends: number; pause: number; asked: number; who?: Person; no?: boolean }[] = []
  let shift = 0
  const used: Record<string, number> = {}
  const befores: { match: string; work: () => void }[] = []
  const broken: { field: string; message: string }[] = []
  const problems: string[] = []
  const now = () => Date.now() + shift
  const time = () => new Date(now()).toISOString()
  const issue = (user: Person): Login => {
    // Clear names, so a test can look for them. The first letters are those of GitHub.
    const login = { user, access: `ghu_SECRETaccess${randomUUID().replaceAll('-', '')}`, refresh: fake.neverEnds ? '' : `ghr_SECRETrefresh${randomUUID().replaceAll('-', '')}`, ends: fake.neverEnds ? Infinity : now() + 28_800_000, renewable: now() + 15_897_600_000 }
    logins.push(login)
    given.add(login.access)
    if (login.refresh) given.add(login.refresh)
    return login
  }
  const change = <T>(work: (state: State) => T) => {
    const state = read()
    const result = work(state)
    write(state)
    return result
  }
  const pullIn = (state: State, number: number, repo: string) => {
    const pull = state.pulls.find((p) => p.number === number && p.repo === repo)
    if (!pull) throw new Error(`No pull request ${number} in ${repo}`)
    return pull
  }
  /** Writes a version of a pull request. */
  const version = (state: State, pull: Pull, oid: string, files: Files, message: string) => {
    state.about[oid] = { message, author: pull.author, at: time() }
    state.texts[pull.base.oid] ??= {}
    state.about[pull.base.oid] ??= { message: 'Start', author: pull.author, at: time() }
    state.texts[oid] = { ...state.texts[pull.base.oid] }
    for (const [path, f] of Object.entries(files)) {
      const old = f.from ?? path
      if (f.old !== undefined) state.texts[pull.base.oid][old] = f.old
      delete state.texts[oid][old]
      if (f.new !== undefined) state.texts[oid][path] = f.new
    }
    pull.files[oid] = files
  }

  const fake = {
    folder,
    url: '',
    /** Who is signed in to GitHub in the browser. */
    browser: people.robin as Person,
    /** The app does not allow the sign-in with a code. */
    noCodes: false,
    /** "Expire user authorization tokens" is off in the settings of the app. Then a login has no renewal token. */
    neverEnds: false,
    /**
     * Not what GitHub says: after renewing, "that refresh token and the old user access token will no longer work".
     * With this the old access token still works, so a test can show that M7 would see it.
     * https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
     */
    oldAccessWorks: false,
    /** Every request that writes is a problem now. */
    onlyReads: false,
    /** The tokens that somebody asked to end. */
    revoked: [] as string[],
    /** The tokens that still work, if somebody has them. */
    live: () => [...logins.flatMap((l) => [...(l.ends > now() ? [l.access] : []), ...(l.refresh && l.renewable > now() ? [l.refresh] : [])]), ...(fake.oldAccessWorks ? renewed.filter((l) => l.ends > now()).map((l) => l.access) : [])],
    /** Everything that must stay secret. */
    get secrets() {
      return [...given]
    },
    get state() {
      return read()
    },
    change,
    /** What went wrong so far, and forgets it. A test that expects a problem calls this, or `close` fails. */
    problems: () => problems.splice(0),
    /** The answers of a test to what is not measured yet. */
    choose: (answers: Partial<Unmeasured>) => change((s) => void Object.assign(s.measured, answers)),
    /** A pull request. Without a number it gets the next one. */
    add: (more: NewPull = {}) => change((s) => {
      const repo = more.repo ?? 'parcels/api'
      const number = more.number ?? Math.max(0, ...s.pulls.map((p) => p.number)) + 1
      const oid = sha(`${repo} ${number} A`)
      const pull: Pull = {
        id: ++s.next, number, repo, title: more.title ?? `Change number ${number}`, body: more.body ?? 'Why we do this.', author: (more.author ?? people.sam).login, draft: more.draft ?? false, branch: `change-${number}`, at: time(), updated: more.updated ?? time(),
        base: { ref: 'main', oid: sha(`${repo} ${number} base`) }, commits: [oid], files: {}, asked: more.asked ?? [{ user: 'robin' }], threads: [], comments: [], reviews: [], replaced: [], mergeable: more.mergeable ?? 'MERGEABLE', mergeState: more.mergeState ?? 'BLOCKED',
      }
      version(s, pull, oid, more.files ?? twoFiles, `Commit A of ${number}`)
      s.pulls.push(pull)
      return { number, repo, head: oid, base: pull.base.oid }
    }),
    /** A push of the author. `force`: this commit takes the place of all others. Gives the new commit. */
    push: (name: string, files: Files, { number = 12, repo = 'parcels/api', force = false } = {}) => change((s) => {
      const pull = pullIn(s, number, repo)
      const [before, oid] = [pull.commits.at(-1)!, sha(`${repo} ${number} ${name}`)]
      version(s, pull, oid, files, `Commit ${name}`)
      pull.commits = force ? [oid] : [...pull.commits, oid]
      if (force) pull.replaced.push({ id: ++s.next, before, after: oid, at: time() })
      for (const t of pull.threads) follow(s, pull, t, before, oid)
      pull.updated = time()
      return oid
    }),
    /** Does this once, right before the next request that matches. So a push can come between two requests of cairn. */
    before: (match: string, work: () => void) => void befores.push({ match, work }),
    /** The next answer has an error in place of this field, such as `PullRequest.reviewThreads`, and the rest of the data. */
    breakField: (field: string, message = 'Something went wrong while executing your query.') => void broken.push({ field, message }),
    /** The user pastes the code in the browser, and allows cairn or not. */
    type: (code: string, allow = true) => {
      const found = codes.find((c) => c.user === code && c.ends > now())
      if (!found) throw new Error('GitHub does not know this code')
      if (allow) found.who = fake.browser
      else found.no = true
    },
    /** Time goes by for this GitHub, without waiting. */
    pass: (seconds: number) => void (shift += seconds * 1000),
    /** A login that is good now. */
    mint: (user: Person = people.robin) => {
      const { access, refresh } = issue(user)
      return { access, refresh }
    },
    /** Every request with its user. A request of the sign-in has no body here. */
    log: () => (existsSync(join(folder, 'log')) ? readFileSync(join(folder, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []) as { method: string; path: string; what: string; kind: 'login' | 'reads' | 'writes'; user: string | null; body?: any }[],
    writes: () => fake.log().filter((l) => l.kind === 'writes'),
    /** Stops the server. Fails when a request or an answer was wrong and the test did not look at it. */
    close: async () => {
      await new Promise((done) => server.close(done).closeAllConnections())
      if (problems.length) throw new Error(`The fake GitHub found problems:\n${problems.join('\n')}`)
    },
  }

  type Out = { status: number; headers?: Record<string, string>; body: string | Buffer } | 'nothing'
  const json = (status: number, value: unknown, headers: Record<string, string> = {}): Out => ({ status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }, body: JSON.stringify(value) })
  const note = (line: object) => appendFileSync(join(folder, 'log'), JSON.stringify(line) + '\n')

  /** github.com: the sign-in. These two addresses are not in the description of the API: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app */
  const signIn = (request: IncomingMessage, url: URL, text: string): Out => {
    if (request.method !== 'POST' || !['/login/device/code', '/login/oauth/access_token'].includes(url.pathname)) throw new Problem(`github.com has no ${request.method} ${url.pathname}`)
    if (url.search) throw new Problem('A login does not go in an address')
    if (!request.headers.accept?.includes('application/json')) throw new Problem('Without "Accept: application/json", github.com does not answer with JSON')
    if (request.headers.authorization) throw new Problem('The sign-in takes no login')
    const q: Record<string, string> = request.headers['content-type']?.includes('json') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text))
    if ('client_secret' in q) throw new Problem('cairn has no secret')
    const known = url.pathname === '/login/device/code' ? ['client_id', 'scope'] : ['client_id', 'device_code', 'grant_type', 'refresh_token', 'repository_id']
    for (const name of Object.keys(q)) if (!known.includes(name)) throw new Problem(`${url.pathname} has no field "${name}"`)
    const no = (error: string) => json(200, { error, error_description: `Invented: ${error}`, error_uri: 'https://docs.github.com' })
    if (q.client_id !== testClient) return url.pathname === '/login/device/code' ? json(404, { error: 'Not Found' }) : no('incorrect_client_credentials')
    if (url.pathname === '/login/device/code') {
      if (fake.noCodes) return no('device_flow_disabled')
      const letters = () => randomUUID().replace(/[^a-f]/g, '').slice(0, 2).toUpperCase().padEnd(2, 'X') + String(Math.floor(Math.random() * 90) + 10)
      const code = { device: `SECRETdevice${randomUUID().replaceAll('-', '').slice(0, 28)}`, user: `${letters()}-${letters()}`, ends: now() + 900_000, pause: 5, asked: now() }
      codes.push(code)
      given.add(code.device)
      return json(200, { device_code: code.device, user_code: code.user, verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 })
    }
    const pair = (user: Person) => {
      const { access, refresh } = issue(user)
      return json(200, { access_token: access, ...(refresh && { expires_in: 28800, refresh_token: refresh, refresh_token_expires_in: 15897600 }), scope: '', token_type: 'bearer' })
    }
    if (q.grant_type === 'refresh_token') {
      const old = logins.find((l) => l.refresh && l.refresh === q.refresh_token)
      if (q.refresh_token && !given.has(q.refresh_token)) throw new Problem('A login of another service came to GitHub')
      // It works once, and for 6 months.
      if (!old || old.renewable < now()) return no('bad_refresh_token')
      logins = logins.filter((l) => l !== old)
      renewed.push(old)
      return pair(old.user)
    }
    if (q.grant_type !== 'urn:ietf:params:oauth:grant-type:device_code') return no('unsupported_grant_type')
    const code = codes.find((c) => c.device === q.device_code)
    if (!code) return no('incorrect_device_code')
    const early = now() - code.asked < code.pause * 1000 - 50
    code.asked = now()
    if (code.ends < now()) return no('expired_token')
    if (early) {
      code.pause += 5
      return json(200, { error: 'slow_down', error_description: 'Invented: slow_down', interval: code.pause })
    }
    if (code.no) return no('access_denied')
    if (!code.who) return no('authorization_pending')
    codes = codes.filter((c) => c !== code)
    return pair(code.who)
  }

  /** The first name in each part of a question, for the log and the faults. */
  const partsOf = (document: DocumentNode) => document.definitions.flatMap((d) => (d.kind === Kind.OPERATION_DEFINITION ? d.selectionSet.selections.map((s) => (s.kind === Kind.FIELD ? s.name.value : '…')) : []))

  const graphqlAnswer = (state: State, user: Person, body: any, cost: { points: number; nodes: number }, left: Parameters<typeof world>[4], document: DocumentNode): unknown => {
    const { root, measured } = world(state, user, fake.url, time, left)
    Object.assign(root.rateLimit, { cost: cost.points, nodeCount: cost.nodes })
    const before = JSON.stringify(state)
    const refused: Refused[] = []
    const result = execute({
      schema, document, rootValue: root, variableValues: body.variables, typeResolver: (value: any) => value.__typename,
      fieldResolver: (source: any, args, _context, info) => {
        const name = `${info.parentType.name}.${info.fieldName}`
        const fault = broken.findIndex((b) => b.field === name)
        if (fault >= 0) throw new Refused(200, 'INTERNAL', broken.splice(fault, 1)[0].message)
        const value = source[info.fieldName]
        if (value === undefined) throw new Problem(`The fake GitHub does not know ${name} yet`)
        return typeof value === 'function' ? value(args) : value
      },
    })
    if (result instanceof Promise) throw new Problem('The fake GitHub answers at once')
    if (!result.data && result.data !== null) throw new Problem(result.errors!.map((e) => e.message).join('; '))
    const errors = result.errors?.map((e) => {
      const why = e.originalError
      if (!(why instanceof Refused)) throw new Problem(`${e.message} (${e.path?.join('.')})`)
      refused.push(why)
      return { type: why.type, path: e.path, locations: e.locations, message: why.message }
    })
    const lines = Object.values(result.data ?? {}).filter((v: any) => v && 'thread' in v && v.thread === null).length
    if ((refused.length || lines) && partsOf(document).length > 1 && partsOf(document)[0] in schema.getMutationType()!.getFields() && measured('oneRefused') === 'nothing stays') Object.assign(state, JSON.parse(before))
    return { data: result.data, ...(errors && { errors }) }
  }

  const answerTo = (request: IncomingMessage, url: URL, text: string): Out => {
    if (url.pathname.startsWith('/a-log-elsewhere/')) {
      if (request.headers.authorization) throw new Problem('A log is on another host. It never gets a login')
      note({ method: request.method, path: url.pathname, what: 'log', kind: 'reads', user: null })
      const job = Object.values(read().runs).flat().flatMap((r) => r.jobs).find((j) => j.id === Number(url.pathname.split('/').at(-1)))
      return { status: job?.log === undefined ? 404 : 200, headers: { 'Content-Type': 'text/plain' }, body: job?.log ?? '' }
    }
    const isLogin = url.pathname.startsWith('/login/')
    const isGraphql = url.pathname === '/graphql'
    const isRevoke = url.pathname === '/credentials/revoke'
    const body = text && !isLogin ? JSON.parse(text) : undefined
    let document: DocumentNode | undefined
    if (isGraphql) {
      if (request.method !== 'POST' || typeof body?.query !== 'string') throw new Problem('GraphQL is a POST with a "query"')
      for (const name of Object.keys(body)) if (!['query', 'variables', 'operationName'].includes(name)) throw new Problem(`GraphQL has no field "${name}"`)
      try {
        document = parse(body.query)
      } catch (error) {
        throw new Problem(`Not a question: ${(error as Error).message}`)
      }
    }
    const operations = document?.definitions.flatMap((d) => (d.kind === Kind.OPERATION_DEFINITION ? [d.operation as string] : [])) ?? []
    const writes = isGraphql ? operations.some((o) => o !== 'query') : request.method !== 'GET' && !isRevoke
    const token = request.headers.authorization?.replace(/^Bearer /, '')
    const login = logins.find((l) => l.access === token) ?? (fake.oldAccessWorks ? renewed.find((l) => l.access === token) : undefined)
    const what = `${request.method} ${url.pathname}${document ? ` ${partsOf(document).join(' ')}` : ''}`
    note({ method: request.method, path: url.pathname + url.search, what, kind: isLogin || isRevoke ? 'login' : writes ? 'writes' : 'reads', user: login?.user.login ?? null, ...(!isLogin && !isRevoke && { body }) })

    for (const one of befores.filter((b) => what.includes(b.match))) {
      befores.splice(befores.indexOf(one), 1)
      one.work()
    }
    const state = read()
    if (state.cut) return 'nothing'
    const fault = state.faults.find((f) => f.times > 0 && what.includes(f.match))
    if (fault) {
      fault.times--
      if (fault.act === 'cut') state.cut = true
      write(state)
      if (fault.act === 'drop') return 'nothing'
      if (typeof fault.act === 'number' && !always.includes(fault.act)) {
        const named = patterns.find((p) => p.method === request.method && p.pattern.test(url.pathname))?.known.answers[fault.act]
        if (named === undefined) throw new Problem(`${what}: GitHub never answers ${fault.act}`)
      }
      if (typeof fault.act === 'number') return json(fault.act, { message: 'Invented: GitHub does not work', documentation_url: 'https://docs.github.com' }, fault.wait ? { 'Retry-After': String(fault.wait) } : {})
    }
    const done = (out: Out): Out => (fault ? 'nothing' : out)

    // The name of the app, and never a name or an address of the user.
    if (request.headers['user-agent'] !== 'cairn') throw new Problem(`"User-Agent" is ${request.headers['user-agent']}, not cairn`)
    if (isLogin) return done(signIn(request, url, text))
    if (writes && fake.onlyReads) throw new Problem(`This only reads, and here comes ${what}`)

    let match: { name: string; known: Known; values: Record<string, string> } | undefined
    if (!isGraphql) {
      const found = patterns.find((p) => p.method === request.method && p.pattern.test(url.pathname))
      if (!found) throw new Problem(`The API of GitHub that cairn uses has no ${request.method} ${url.pathname}`)
      const values = Object.fromEntries(found.pattern.exec(url.pathname)!.slice(1).map((value, i) => [found.names[i], decodeURIComponent(value)]))
      const wrongs = [...url.searchParams].flatMap(([name]) => (found.known.parameters.some((p) => p.in === 'query' && p.name === name) ? [] : [`the address has an unknown part "${name}"`]))
      for (const p of found.known.parameters) {
        const value = p.in === 'query' ? url.searchParams.get(p.name) : values[p.name]
        if (value === null || value === undefined) {
          if (p.required) wrongs.push(`"${p.name}" is missing`)
          continue
        }
        wrongs.push(...wrong(p, p.type === 'integer' && /^\d+$/.test(value) ? Number(value) : value, p.name))
        if (p.name === 'per_page' && !(Number(value) >= 1 && Number(value) <= 100)) wrongs.push('"per_page" goes from 1 to 100')
        values[p.name] = value
      }
      if (found.known.body) wrongs.push(...(body === undefined ? ['there is no body'] : wrong(found.known.body, body, 'the body')))
      else if (body !== undefined) wrongs.push('this request takes no body')
      const accept = request.headers.accept ?? ''
      if (!(url.pathname.includes('/contents/') ? accept === 'application/vnd.github.raw+json' : accept === 'application/vnd.github+json')) wrongs.push(`"Accept" is ${accept}`)
      if (request.headers['x-github-api-version'] !== api.version) wrongs.push(`"X-GitHub-Api-Version" is not ${api.version}`)
      if (wrongs.length) throw new Problem(`${found.name}: ${wrongs.join('; ')}`)
      match = { name: found.name, known: found.known, values }
    }
    /** Every answer of REST goes through here. */
    const checked = (status: number, value: unknown, headers: Record<string, string> = {}): Out => {
      const shape = match!.known.answers[status]
      if (shape === undefined && ![...always, ...(notNamed[match!.name] ?? [])].includes(status)) throw new Problem(`${match!.name}: GitHub never answers ${status}`)
      // An empty value goes away in JSON, as it does on the way to cairn.
      const plain = value === undefined ? undefined : JSON.parse(JSON.stringify(value))
      const wrongs = shape && plain !== undefined ? wrong(shape, plain, 'the answer') : []
      if (wrongs.length) throw new Problem(`${match!.name} ${status}: ${wrongs.join('; ')}`)
      return done(json(status, plain ?? {}, headers))
    }
    if (isRevoke) {
      if (request.headers.authorization) return checked(403, { message: 'Invented: this takes no login' })
      for (const secret of body.credentials) {
        if (!given.has(secret)) throw new Problem('A login of another service came to GitHub')
        fake.revoked.push(secret)
        for (const l of renewed) if (l.access === secret) l.ends = 0
        const one = logins.find((l) => l.access === secret || l.refresh === secret)
        if (!one) continue
        const whole = body.credentials.includes(one.access) && (!one.refresh || body.credentials.includes(one.refresh))
        if (!whole && state.measured.revokeEnds === undefined) throw new Problem('Not measured yet (M7): revokeEnds. Revoke both tokens, or choose an answer in the test')
        if (whole || state.measured.revokeEnds === 'pair') logins = logins.filter((l) => l !== one)
        else if (one.access === secret) one.ends = 0
        else one.refresh = ''
      }
      return checked(202, {})
    }

    if (token && !given.has(token)) throw new Problem('A login of another service came to GitHub')
    if (!login || request.headers.authorization !== `Bearer ${login.access}` || login.ends <= now()) return isGraphql ? done(json(401, { message: 'Bad credentials' })) : checked(401, { message: 'Bad credentials' })

    // The limits of an hour are for each user, and apart for GraphQL.
    let cost = { points: 1, nodes: 0 }
    if (document) {
      if (operations.length !== 1) throw new Problem('One question at a time. Nothing that writes hides behind a question that reads')
      const errors = validate(schema, document)
      if (errors.length) throw new Problem(`The schema of GitHub does not know this: ${errors.map((e) => e.message).join('; ')}`)
      cost = costOf(body.query, body.variables)
    }
    const kind = isGraphql ? 'graphql' : 'rest'
    const key = `${kind} ${login.user.login} ${Math.floor(now() / 3_600_000)}`
    const limit = state.limits[kind]
    const over = (used[key] ?? 0) + cost.points > limit
    if (!over) used[key] = (used[key] ?? 0) + cost.points
    const reset = (Math.floor(now() / 3_600_000) + 1) * 3600
    const left = { limit, remaining: over ? 0 : limit - used[key], used: used[key] ?? 0, resetAt: new Date(reset * 1000).toISOString() }
    const headers = { 'x-ratelimit-limit': String(limit), 'x-ratelimit-remaining': String(left.remaining), 'x-ratelimit-used': String(left.used), 'x-ratelimit-reset': String(reset), 'x-ratelimit-resource': isGraphql ? 'graphql' : 'core' }
    if (over) {
      const message = 'API rate limit exceeded'
      return isGraphql ? done(json(200, { errors: [{ type: 'RATE_LIMITED', message }] }, headers)) : checked(403, { message }, headers)
    }

    if (document) {
      const out = graphqlAnswer(state, login.user, body, cost, left, document)
      if (writes) write(state)
      return done(json(200, out, headers))
    }
    const { name, values } = match!
    try {
      const reply = world(state, login.user, fake.url, time, left).rest[name](values, body)
      if (writes) write(state)
      if (reply.raw) return done({ status: 200, headers: { ...headers, 'Content-Type': 'application/vnd.github.raw+json; charset=utf-8' }, body: reply.raw })
      if (reply.to) return checked(reply.status, undefined, { ...headers, Location: reply.to })
      if (!reply.all) return checked(reply.status, reply.body, headers)
      const [size, page] = [Number(values.per_page ?? 30), Number(values.page ?? 1)]
      const some = reply.all.slice((page - 1) * size, page * size)
      const more = new URL(url)
      more.searchParams.set('page', String(page + 1))
      const link: Record<string, string> = page * size < reply.all.length ? { Link: `<${more}>; rel="next"` } : {}
      return checked(200, reply.inside ? { total_count: reply.all.length, [reply.inside]: some } : some, { ...headers, ...link })
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      // What a refused request left behind stays, as with a review that could not start.
      if (writes) write(state)
      return checked(error.status, { message: error.message, documentation_url: 'https://docs.github.com' }, headers)
    }
  }

  const server = createServer(async (request, answer) => {
    const parts: Buffer[] = []
    for await (const part of request) parts.push(part)
    let out: Out
    try {
      out = answerTo(request, new URL(request.url!, fake.url), Buffer.concat(parts).toString())
    } catch (error) {
      // A mistake in the fake must not pass either.
      problems.push(error instanceof Problem ? error.message : String((error as Error).stack))
      out = json(501, { message: `The fake GitHub: ${(error as Error).message}` })
    }
    if (out === 'nothing') return request.socket.destroy()
    answer.writeHead(out.status, out.headers).end(out.body)
  })
  // As in the fake GitLab: a silent connection stays open when a test is slow.
  server.keepAliveTimeout = 60_000
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  fake.add({ number: 12, title: 'Send failed parcels again' })
  return fake
}
export type FakeGitHub = Awaited<ReturnType<typeof createFakeGitHub>>
