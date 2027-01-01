import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { viewOf } from '../shared/code'
import { knowsModes } from '../shared/files'
import { changesFromTexts, moveLines, splitLines, textFromDiff } from '../shared/lines'
import { keyOf, notALink, parseLink } from '../shared/link'
import { currentSpecOf, isDelta } from '../shared/openspec'
import { isMarkdown, pathOf } from '../shared/order'
import { baseOf, bodyFor, choices, isReady, noPlace, placeRefused, reconcile, resolves, sameList, toPush, type RemoteDraft, type StoredDraft } from '../shared/pending'
import { newCommits, onNewBase, versionAt, whatHappened } from '../shared/since'
import { nameOf, onOtherOldText, sameRefs } from '../shared/refs'
import { lookup } from '../shared/table'
import { bodyOf, findArrived, hasRange, isOpen, lastNote, otherVersions, toPlace } from '../shared/threads'
import { changedLines, countViewed, viewState } from '../shared/viewed'
import { summaryOf, verdictOf } from '../shared/checks'
import { mergeAction, newerCommit } from '../shared/merge'
import type { Added, ChangedFile, HowToMerge, Commit, Decision, Draft, Excerpt, FileSizes, FileText, Finished, Happened, Looked, Mark, Marks, MrRef, Note, Problem, Progress, Refs, Review, Seen, Sent, Side, Since, Snapshot, TextSearch, Thread, ThreadPlace, VersionId } from '../shared/types'
import { fail, ProblemError } from './problem'
import { changesOf, fileLimit, filePosition, positionOf, textLimit, TooLarge, type GitLab } from './gitlab'
import type { Lane } from './budget'
import { createTextSearch, notText, tooLarge, type Readable } from './search'
import { bodyOf as readUpTo } from './faces'
import { onlyOurHost } from './oauth'
import { targetOf, type Store } from './store'

const pictures: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
}
/** Every commit costs a request. */
const commitsToRead = 20
const commitsAtOnce = 4
/** How many merge requests of the start screen cairn reads ahead. They stay in memory. */
const visitsAhead = 3
/** A text that did not come a moment ago is not asked again behind the back of the user. */
const failedFor = 5000
/** Asked before somebody waits for it. So its error only counts when somebody does. */
const early = <T>(work: Promise<T>) => (work.catch(() => {}), work)
const atOnce = <T>(work: () => Promise<T>) => work()
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const dataUrl = (type: string, body: Uint8Array) => `data:${type};base64,${Buffer.from(body).toString('base64')}`

/** The merge requests that are open now, and everything the user can do with them. */
export function createReviews(gitlab: GitLab, store: Store) {
  const service = gitlab.words
  /** `asked` keeps the answers about a version that do not change anymore. `seen` is the mark that the last look found news at. */
  type Open = { latest: Snapshot; /** By `nameOf`. */ versions: Map<string, Snapshot>; asked: Map<string, { answer: Promise<unknown>; ahead: boolean }>; seen?: string; /** What the page did not wait for. */ extras?: () => Promise<Partial<Snapshot>>; pending?: ReturnType<typeof look> }
  type Round = { since: Since | null; then?: { refs: Refs; files: ChangedFile[] } }
  const open = new Map<string, Open>()
  const sending = new Set<string>()

  /** One thing at a time for each merge request. Otherwise a slow refresh could hide a comment that was just sent. */
  const queues = new Map<string, Promise<unknown>>()
  /** How many turns there ever were, and how many are not done yet. */
  let turns = 0
  let busy = 0
  function inTurn<T>(ref: MrRef, work: () => Promise<T>): Promise<T> {
    const key = keyOf(ref)
    turns++
    busy++
    const result = (queues.get(key) ?? Promise.resolve()).then(work).finally(() => busy--)
    queues.set(key, result.catch(() => {}))
    return result
  }

  const opened = (ref: MrRef) => open.get(keyOf(ref)) ?? fail('other', `This ${service.thing} is not open.`)
  const version = (ref: MrRef, at: VersionId) => opened(ref).versions.get(nameOf(at)) ?? fail('other', 'cairn does not know this version.')
  const known = (s: Snapshot, path: string) => s.files.find((f) => pathOf(f) === path)
  const fileOf = (s: Snapshot, path: string) => known(s, path) ?? fail('other', `This file is not in the ${service.thing}.`)

  /** The screens do not need the place in the words of GitLab. */
  const drafts = (key: string): Draft[] =>
    store.drafts(key).filter((d) => !d.gone).map((d) => {
      const { position, filePosition, remote, tried, whole, gone, ...draft } = d
      const base = baseOf(d)
      return { ...draft, ...(base && { base }), ...(d.pending && bodyFor(d) !== remote?.body && { here: true }) }
    })

  /** `fresh` is false for a version that comes from this computer: that one is stored already. */
  function accept(s: Snapshot, fresh = true) {
    const key = keyOf(s.ref)
    const now = open.get(key) ?? { latest: s, versions: new Map(), asked: new Map() }
    now.latest = s
    now.versions.set(nameOf(s.refs), s)
    open.set(key, now)
    if (fresh) store.putSnapshot(key, s)
    // A comment that was on its way when cairn stopped.
    for (const draft of store.drafts(key)) if (draft.state === 'sending' && !sending.has(draft.id)) settle(key, draft, s)
    return s
  }

  /** The sent text arrived. Then the draft is done, unless the user typed something else since. */
  function arrived(key: string, draft: StoredDraft) {
    const { text, body } = draft.sent!
    // Only the words count. More lines or another quote is not something else that the user typed.
    const same = text === undefined ? [bodyOf(draft, false), draft.kind === 'thread' ? bodyOf(draft, true) : ''].includes(body) : text.trim() === draft.text.trim()
    if (same) store.dropDraft(key, draft.id)
    else store.putDraft(key, { ...draft, state: 'draft', sent: undefined })
  }
  /** Did the sent text arrive? */
  function settle(key: string, draft: StoredDraft, s: Snapshot): Note | undefined {
    const note = findArrived(s.threads, draft, s.me)
    if (note) arrived(key, draft)
    return note
  }

  /**
   * What cairn read before the user asked for it. It is only in memory: a text goes to the disk when the user opens its file.
   * So the disk only holds what the user opened.
   */
  type AheadText = { own: Lane; text: Promise<string>; failed?: number }
  const aheadTexts = new Map<string, AheadText>()
  let aheadTurn = 0
  const aheadVisits = new Map<string, { updated: string; own: Lane; found: ReturnType<GitLab['read']> }>()

  const busyThen = (error: unknown) => error instanceof ProblemError && error.problem.kind === 'too-many'
  async function text(ref: MrRef, path: string, commit: string) {
    const key = keyOf(ref)
    const known = store.file(key, commit, path)
    if (known !== undefined) return known
    const id = `${key} ${commit} ${path}`
    const before = aheadTexts.get(id)
    if (gitlab.onlyAhead()) {
      if (before) return before.text
      const own: AheadText = { own: { kind: 'ahead' }, text: undefined as never }
      own.text = gitlab.ahead(() => gitlab.text(ref, path, commit), own.own)
      aheadTexts.set(id, own)
      // Without room in the budget nobody asked GitLab, so that is not an answer.
      own.text.catch((error) => (busyThen(error) ? aheadTexts.get(id) === own && aheadTexts.delete(id) : (own.failed = Date.now())))
      return own.text
    }
    aheadTexts.delete(id)
    const usable = before && (before.failed === undefined || Date.now() - before.failed < failedFor)
    if (usable) gitlab.hurry(before.own)
    const ask = () => gitlab.text(ref, path, commit)
    const fresh = await (usable ? before.text.catch((error) => (busyThen(error) ? ask() : Promise.reject(error))) : ask())
    store.putFile(key, commit, path, fresh)
    return fresh
  }

  const sides = async (s: Snapshot, file: ChangedFile) => {
    const [before, after] = await Promise.all([
      file.kind === 'new' ? undefined : text(s.ref, file.oldPath, s.refs.base),
      file.kind === 'deleted' ? undefined : text(s.ref, file.newPath, s.refs.head),
    ])
    return { old: before, new: after }
  }

  /** Any file of the repository. A text can point to a film or a program, so cairn looks before it keeps it. */
  async function readable(ref: MrRef, path: string, commit: string): Promise<Readable> {
    const stored = store.file(keyOf(ref), commit, path)
    if (stored !== undefined) return stored
    const body = await gitlab.rawUpTo(ref, path, commit, textLimit)
    if (!body) return { skip: tooLarge }
    if (body.includes(0)) return { skip: notText }
    const fresh = new TextDecoder().decode(body)
    store.putFile(keyOf(ref), commit, path, fresh)
    return fresh
  }
  const unchanged = async (ref: MrRef, path: string, commit: string): Promise<{ new?: string }> => {
    const found = await readable(ref, path, commit)
    return typeof found === 'string' ? { new: found } : {}
  }
  /** The file view keeps any text. The search only reads what fits. */
  const fits = (text: string): Readable => (text.length > textLimit ? { skip: tooLarge } : text.includes('\0') ? { skip: notText } : text)
  const textSearch = createTextSearch({
    service,
    stored(ref, path, commit) {
      const text = store.file(keyOf(ref), commit, path)
      return text === undefined ? undefined : fits(text)
    },
    // A click goes first.
    read: (ref, path, commit) => gitlab.details(() => readable(ref, path, commit)),
    // GitLab answers this kind of question, or cairn found out at the list that it does not.
    readMany: (ref, commit, paths) => (store.onlyListsUntil() > Date.now() ? Promise.resolve(undefined) : gitlab.details(async () => {
      const many = await gitlab.texts(ref, commit, paths)
      if (!many) return
      const found = new Map([...many.found].map(([path, file]): [string, Readable] => [path, file.size > textLimit ? { skip: tooLarge } : fits(file.text)]))
      store.putFiles(keyOf(ref), commit, [...found].flatMap(([path, text]) => (typeof text === 'string' ? [[path, text]] : [])))
      return { found, later: many.later }
    })),
  })

  /** The current spec, for a spec file of an OpenSpec change. No answer is something else than no spec. */
  async function currentSpec(s: Snapshot, path: string, own: string | undefined): Promise<FileText['current']> {
    const at = currentSpecOf(path)
    if (!at || own === undefined || !isDelta(own)) return
    return text(s.ref, at, targetOf(s)).then(
      (text) => ({ path: at, text }),
      (error) => {
        if (!(error instanceof ProblemError)) throw error
        return error.problem.kind === 'no-access' ? { path: at } : { path: at, problem: error.problem }
      },
    )
  }

  /** One listing for each folder and commit, kept with the files of that commit. */
  const listings = new Map<string, Promise<{ files: string[]; folders: string[] }>>()
  function folder(ref: MrRef, commit: string, path: string) {
    const key = keyOf(ref)
    // A file cannot have this name, so it never takes the place of one.
    const name = `${path}//`
    const id = `${key} ${commit} ${path}`
    const now = listings.get(id) ?? (async () => {
      const stored = store.file(key, commit, name)
      if (stored !== undefined) return JSON.parse(stored)
      const fresh = await gitlab.folder(ref, path, commit)
      store.putFile(key, commit, name, JSON.stringify(fresh))
      return fresh
    })()
    listings.set(id, now)
    now.catch(() => listings.delete(id))
    return now
  }
  /** Another mode is a change too. Without one, the fingerprint stays as it always was. */
  const modesOf = (file: ChangedFile) => (file.modes ? ` ${file.modes.join(' ')}` : '')
  /** All bytes of a file, to compare it with another one. */
  async function content(ref: MrRef, path: string, commit: string) {
    const body = await gitlab.rawUpTo(ref, path, commit, fileLimit)
    if (!body) throw new TooLarge()
    return body
  }
  /** For a file without lines in its diff: the old and the new content. */
  async function printOfContent(s: Snapshot, file: ChangedFile) {
    const read = isMarkdown(pathOf(file)) ? text : content
    const [before, after] = await Promise.all([
      file.kind === 'new' ? '' : read(s.ref, file.oldPath, s.refs.base).then(hash),
      file.kind === 'deleted' ? '' : read(s.ref, file.newPath, s.refs.head).then(hash),
    ])
    return hash(`${before} ${after}${modesOf(file)}`)
  }

  /**
   * Gives every file its fingerprint. Reading whole files costs a request,
   * so that only happens for a file that was viewed in another version.
   */
  async function withPrints(s: Snapshot): Promise<Snapshot> {
    const key = keyOf(s.ref)
    const marks = store.marks(key)
    const before = store.snapshot(key)
    const known = new Map(before && sameRefs(before.refs, s.refs) ? before.files.map((f) => [pathOf(f), f.print]) : [])
    const files = await Promise.all(s.files.map(async (file) => {
      if (file.print) return file
      const path = pathOf(file)
      const lines = changedLines(file.diff)
      const mark = lookup(marks, path)
      const needed = mark?.print && viewState(mark, file, s.refs) !== 'viewed'
      // Without an answer, the user hears that the file changed. That is the safe side.
      const print = lines ? hash(lines + modesOf(file)) : (known.get(path) ?? (needed ? await printOfContent(s, file).catch(() => undefined) : undefined))
      return print ? { ...file, print } : file
    }))
    return { ...s, files }
  }

  /**
   * The work is done once. When it fails, the next one tries again. What is read ahead gives up when little is left of what GitLab allows.
   * A click that waited for that answer then asks it itself.
   */
  function once<T>(ref: MrRef, s: Snapshot, name: string, work: () => Promise<T>): Promise<T> {
    const { asked } = opened(ref)
    const id = `${name} ${nameOf(s.refs)}`
    const before = asked.get(id)
    if (before) {
      const answer = before.answer as Promise<T>
      return before.ahead && !gitlab.isAhead() ? answer.catch((error) => (busyThen(error) ? once(ref, s, name, work) : Promise.reject(error))) : answer
    }
    const answer = gitlab.shared(work)
    asked.set(id, { answer, ahead: gitlab.isAhead() })
    answer.catch(() => asked.delete(id))
    return answer
  }
  /** Nothing changed in GitLab, and nothing is missing here. */
  const upToDate = (mark: string, s: Snapshot) => mark === s.mark && knowsModes(s.files)
  const textOrNothing = (ref: MrRef, path: string, commit: string) => text(ref, path, commit).catch((error) => (error instanceof ProblemError && error.problem.kind === 'no-access' ? undefined : Promise.reject(error)))

  /** GitLab makes a version for a push and for another target branch. Both change the refs. */
  const versionsOf = (ref: MrRef) => once(ref, opened(ref).latest, 'versions', () => gitlab.versions(ref))
  /** The commits of one version, newest first. */
  const commitsOf = (ref: MrRef, s: Snapshot) => once(ref, s, 'commits', async () => {
    const now = await gitlab.commits(ref)
    const at = now.findIndex((c) => c.id === s.refs.head)
    if (at >= 0) return now.slice(at)
    // A newer version took its place.
    const own = (await versionsOf(ref)).find((v) => sameRefs(v.refs, s.refs))
    return (own && (await gitlab.versionOf(ref, own.id))?.commits) ?? []
  })

  const sameFile = (files: ChangedFile[], file: ChangedFile) => files.find((f) => f.newPath === file.newPath) ?? files.find((f) => f.oldPath === file.oldPath)
  /** The text that the user reviewed, with what came from the target branch since. */
  async function reviewedText(s: Snapshot, file: ChangedFile, then: NonNullable<Round['then']>): Promise<string | undefined> {
    const was = sameFile(then.files, file)
    if (!was) return file.kind === 'new' ? undefined : text(s.ref, file.oldPath, s.refs.base)
    if (was.kind === 'deleted') return
    const reviewed = text(s.ref, was.newPath, then.refs.head)
    if (then.refs.base === s.refs.base || was.kind === 'new' || file.kind === 'new') return reviewed
    return onNewBase(await text(s.ref, was.oldPath, then.refs.base), await reviewed, await text(s.ref, file.oldPath, s.refs.base))
  }
  /** Has this file other changes than in the review? A change that only came from the target branch is not one. */
  async function isNew(s: Snapshot, file: ChangedFile, then: NonNullable<Round['then']>): Promise<boolean> {
    const was = sameFile(then.files, file)
    if (!was || was.newPath !== file.newPath || (was.kind === 'deleted') !== (file.kind === 'deleted') || modesOf(was) !== modesOf(file) || (was.mode && file.mode && was.mode !== file.mode)) return true
    const [a, b] = [changedLines(was.diff), changedLines(file.diff)]
    if (a && a === b) return false
    if (a && b && then.refs.base === s.refs.base) return true
    if (file.kind === 'deleted') return false
    if ([file, was].some((f) => viewOf(f) === 'binary')) {
      const [before, now] = await Promise.all([content(s.ref, was.newPath, then.refs.head), content(s.ref, file.newPath, s.refs.head)])
      return !before.equals(now)
    }
    // Both only moved, or only have another mode.
    if (![a, b].some(Boolean) && !was.tooLarge && !file.tooLarge) return false
    return (await reviewedText(s, file, then)) !== (await text(s.ref, file.newPath, s.refs.head))
  }

  const nothingNew: Since = { commits: [], files: [], gone: [] }
  const noVersion: Since = { ...nothingNew, missing: `${service.name} no longer has the version that you reviewed. So cairn cannot tell what is new, and you see all changes.` }
  /**
   * The version that the user reviewed last. Null when there was no review, `gone` when GitLab does not have that version.
   * GitLab knows most reviews, also from another program or computer. cairn remembers its own:
   * then it knows the exact version that was on the screen.
   */
  async function reviewOf(ref: MrRef): Promise<Refs | null | 'gone'> {
    const key = keyOf(ref)
    const told = opened(ref).latest.reviewed
    const stored = store.review(key)
    if (!told || (stored && told.note <= stored.after)) return stored?.refs ?? null
    const found = versionAt(await versionsOf(ref), told.at)
    if (found) store.putReview(key, { refs: found.refs, after: told.note })
    return found?.refs ?? 'gone'
  }

  /** What is new since the last review, and the version of that review. */
  async function lookBack(ref: MrRef, s: Snapshot): Promise<Round> {
    const review = await reviewOf(ref)
    if (!review) return { since: null }
    if (review === 'gone') return { since: noVersion }
    if (sameRefs(review, s.refs)) return { since: nothingNew }
    return once(ref, s, `round ${nameOf(review)}`, async () => {
      const list = await versionsOf(ref)
      const found = list.find((v) => sameRefs(v.refs, review)) ?? list.find((v) => v.refs.head === review.head)
      if (!found) return { since: noVersion }
      const at = list.findIndex((v) => sameRefs(v.refs, s.refs))
      // The user reviewed a version that is newer than the one on the screen.
      if (at >= 0 && list.indexOf(found) <= at) return { since: nothingNew }
      const version = await gitlab.versionOf(ref, found.id)
      if (!version) return { since: noVersion }
      const then = { refs: found.refs, files: version.files }
      try {
        // A file that is too large to compare counts as new. That is the safe side.
        const [all, changed] = await Promise.all([commitsOf(ref, s), Promise.all(s.files.map((f) => isNew(s, f, then).catch((error) => error instanceof TooLarge || Promise.reject(error))))])
        const gone = then.files.filter((f) => !s.files.some((x) => sameFile([f], x))).map(pathOf)
        return { since: { commits: newCommits(version.commits, all), files: s.files.filter((_, i) => changed[i]).map(pathOf), gone }, then }
      } catch (error) {
        // GitLab knows the version, but does not have its files.
        if (error instanceof ProblemError && error.problem.kind === 'no-access') return { since: noVersion }
        throw error
      }
    })
  }

  const excerpt = (lines: string[], start: number, end: number): Excerpt => {
    // After removed lines at the end, the last line is the nearest one.
    start = Math.max(1, Math.min(start, lines.length))
    const last = Math.max(start, Math.min(end, lines.length))
    const shown = Math.min(last, start + 9)
    return { start, end: last, text: lines.slice(start - 1, shown).join('\n').slice(0, 2000), ...(last > shown && { more: last - shown }) }
  }
  /** Which commit changed these lines? Looks from the newest commit back, until the lines are the same as in the question. */
  async function changedBy(ref: MrRef, s: Snapshot, p: ThreadPlace, path: string, before: string): Promise<Happened['by']> {
    const same = (now: string | undefined) => now !== undefined && whatHappened(changesFromTexts(before, now), p.start, p.end).kind === 'same'
    if (p.base && p.base !== s.refs.base) {
      const [was, target] = await Promise.all([textOrNothing(ref, p.oldPath, p.base), textOrNothing(ref, p.oldPath, s.refs.base)])
      if (was !== undefined && target !== undefined && !same(onNewBase(was, before, target))) return 'target'
    }
    const all = await commitsOf(ref, s)
    const read = all.slice(0, commitsToRead)
    const textAt = async ({ id }: Commit) => (await textOrNothing(ref, path, id)) ?? (path === p.newPath ? undefined : await textOrNothing(ref, p.newPath, id))
    const texts: ReturnType<typeof textAt>[] = []
    let by: Commit | undefined
    for (const [i, commit] of read.entries()) {
      // A few at a time. They count in the order of the commits, and not in the order of the answers.
      if (i === texts.length) texts.push(...read.slice(i, i + commitsAtOnce).map((c) => early(textAt(c))))
      if (same(await texts[i])) return by
      by = commit
    }
    return all.length > commitsToRead ? undefined : by
  }

  /**
   * Of a thread on more lines, GitLab only looks at the last one. When another line changed, the thread goes along without a word.
   * So cairn compares with the version that was there when the thread was written.
   */
  async function withinLines(ref: MrRef, s: Snapshot, thread: Thread, p: ThreadPlace): Promise<Happened | null> {
    const { head } = s.refs
    const versions = await versionsOf(ref)
    const now = await textOrNothing(ref, p.newPath, head)
    const compare = async (at: string | undefined) => {
      const then = at && versionAt(versions, at)?.refs
      const before = then && (then.head === head ? now : await textOrNothing(ref, p.newPath, then.head))
      if (!then || before === undefined || now === undefined) return
      return { then, before, ...whatHappened(changesFromTexts(now, before), p.start, p.end) }
    }
    const first = await compare(thread.notes[0].created)
    if (!first || first.kind === 'removed') return null
    const same = first.kind === 'same'
    const both = { side: p.side, before: excerpt(splitLines(first.before), first.start, first.end), now: excerpt(splitLines(now!), p.start, p.end) }
    if (same) return { kind: 'same', ...both }
    const by = await changedBy(ref, s, { ...p, ...first.then, start: first.start, end: first.end }, p.newPath, first.before)
    const later = await compare(thread.notes.findLast((n) => n.author.id === s.me.id)?.created)
    return { kind: 'changed', ...both, ...(by && { by }), ...(later && later.kind !== 'same' && { unseen: true }) }
  }

  /** Puts one pending comment in GitLab as a private draft, or gives GitLab its new words. */
  async function push(s: Snapshot, id: string) {
    const key = keyOf(s.ref)
    const d = store.draft(key, id)
    const what = d && toPush(d, s.threads)
    if (!what) return
    const body = bodyFor(d)
    const keep = (r: RemoteDraft) => {
      // The user can type on, or delete it, while GitLab answers.
      const { tried, refused, ...now } = store.draft(key, id)!
      store.putDraft(key, { ...now, remote: { id: r.id, body: r.body, resolve: r.resolve }, ...(noPlace(r) && { refused: placeRefused }) })
    }
    if (what === 'update') {
      const changed = await gitlab.changeDraft(s, d.remote!.id, body)
      if (changed) return keep(changed)
      // It was just deleted in GitLab, but the user has new words here.
    }
    // First forget the old draft here. If cairn stops in between, the words are still pending, and an old draft is found by them.
    store.putDraft(key, { ...d, remote: undefined, tried: body })
    if (what === 'replace') await gitlab.dropDraft(s, d.remote!.id)
    const position = d.asFile ? d.filePosition : d.position
    try {
      keep(await gitlab.createDraft(s, body, { ...(d.kind === 'thread' && { position }), ...(d.kind === 'reply' && { threadId: d.threadId }), ...(resolves(d, s.threads) && { resolve: true }) }))
    } catch (error) {
      if (isRefusal(error)) store.putDraft(key, { ...store.draft(key, id)!, tried: undefined, refused: error.problem.message })
      throw error
    }
  }
  /** GitLab said no to this one thing. The connection and the login are fine. */
  const refuses = (problem: Problem) => ['refused', 'not-allowed', 'no-access'].includes(problem.kind)
  const isRefusal = (error: unknown): error is ProblemError => error instanceof ProblemError && refuses(error.problem)

  const look = (ref: MrRef) => gitlab.drafts(ref).then((list) => ({ list, error: undefined }), (error: unknown) => ({ list: undefined, error }))
  /**
   * Makes the pending comments here and in GitLab the same. Only words that the user added to the review go to GitLab.
   * The first problem comes back. Everything stays on this computer, so the next time does the rest.
   */
  async function sync(s: Snapshot, looked = look(s.ref)): Promise<Problem | undefined> {
    const key = keyOf(s.ref)
    let problem: Problem | undefined
    try {
      const { list, error } = await looked
      if (!list) throw error
      const { put, drop, erase } = reconcile(store.drafts(key), list, s.files)
      for (const d of put) store.putDraft(key, d)
      for (const id of drop) store.dropDraft(key, id)
      for (const d of erase) {
        await gitlab.dropDraft(s, d.remote)
        store.dropDraft(key, d.id)
      }
      for (const { id } of store.drafts(key)) {
        await push(s, id).catch((error) => {
          if (!isRefusal(error)) throw error
          problem ??= error.problem
        })
      }
    } catch (error) {
      if (!(error instanceof ProblemError)) throw error
      return error.problem
    }
    return problem
  }
  /** The newest version. Its files are only read when they are not the ones that cairn has. */
  const fetchNow = async (ref: MrRef) => withPrints(await gitlab.snapshot(ref, open.get(keyOf(ref))?.latest))
  const pendingOf = (key: string) => store.drafts(key).filter((d) => d.pending && !d.gone)

  const withThreads = (s: Snapshot, threads: Thread[]) => accept({ ...s, threads, fetched: new Date().toISOString() })

  /**
   * On the whole file, the quote connects a comment to its lines. The screen only gives one when those lines are on it.
   * Otherwise it comes from the version that the text belongs to, so it never has the words of another line.
   */
  async function quoteOf(ref: MrRef, d: StoredDraft): Promise<string | undefined> {
    const at = toPlace(d.filePosition)
    if (d.quote?.trim() || d.whole || !d.start || !at) return d.quote
    const own = d.side === 'old' ? at.base && (await text(ref, at.oldPath, at.base)) : await text(ref, at.newPath, at.head)
    return own?.split('\n').slice(d.start - 1, d.end).join('\n').slice(0, 2000)
  }

  const sameLines = (a: StoredDraft, b: StoredDraft) => a.path === b.path && a.start === b.start && a.end === b.end && a.side === b.side && a.head === b.head && (!baseOf(a) || !baseOf(b) || baseOf(a) === baseOf(b))

  /** The draft as it is after reading the quote. The user can type on, or delete it, while GitLab answers. */
  async function withQuote(ref: MrRef, d: StoredDraft): Promise<StoredDraft> {
    const quote = await quoteOf(ref, d)
    const now = store.draft(keyOf(ref), d.id) ?? fail('other', 'This text was already sent or deleted.')
    if (!sameLines(now, d)) return fail('other', 'The lines of this text changed just now, so nothing is sent. Your text is safe. Try again.')
    return { ...now, quote }
  }

  /** Sends one draft. It never sends a text again before it looked whether the text is already there. */
  async function sendOne(ref: MrRef, id: string, asFile: boolean): Promise<Sent> {
    const key = keyOf(ref)
    const s = opened(ref).latest
    let draft = store.draft(key, id) ?? fail('other', 'This text was already sent or deleted.')
    if (draft.pending) return fail('other', 'This comment is a part of your review.')
    if (sending.has(id)) return fail('other', 'cairn is sending this text.')
    if (!draft.text.trim()) return fail('other', 'There is nothing to send yet.')
    sending.add(id)
    try {
      if (draft.state === 'sending') {
        const now = withThreads(s, await gitlab.threads(ref).catch((error) => error instanceof ProblemError && error.problem.kind === 'sign-in' ? Promise.reject(error) : fail('unknown-result', `${service.name} does not answer. Your text is safe. It may have arrived, so cairn looks first before it sends again.`)))
        const note = settle(key, draft, now)
        if (note) {
          if (store.draft(key, id)) return fail('other', 'Your earlier text did arrive. The text you typed after that is still here.')
          return { snapshot: now, drafts: drafts(key) }
        }
        draft = store.draft(key, id)!
      }
      const position = draft.kind === 'thread' ? (asFile ? draft.filePosition : draft.position) : undefined
      if (draft.kind === 'thread' && !position) return fail('refused-line', placeRefused)
      if (asFile) draft = await withQuote(ref, draft)
      const body = bodyOf(draft, asFile)
      store.putDraft(key, { ...draft, state: 'sending', sent: { body, text: draft.text, afterNote: lastNote(opened(ref).latest.threads), ...(position && { position }) } })
      let threads = opened(ref).latest.threads
      try {
        if (draft.kind === 'thread') {
          const thread = await gitlab.createThread(s, body, position!)
          if (thread) threads = [...threads, thread]
        } else if (draft.kind === 'reply') {
          const note = await gitlab.reply(s, draft.threadId!, body)
          threads = threads.map((t) => (t.id === draft.threadId ? { ...t, resolvable: true, notes: [...t.notes, note] } : t))
        } else {
          const own = await gitlab.general(s, body)
          // It does not have the id of the real thread. So read the list again, or show the words without it.
          threads = await gitlab.threads(ref).catch(() => [...threads, own])
        }
      } catch (error) {
        const problem = error instanceof ProblemError ? error.problem : undefined
        if (problem && !['offline', 'other'].includes(problem.kind)) {
          // A clear refusal: nothing was placed.
          store.putDraft(key, { ...(store.draft(key, id) ?? draft), state: 'draft', sent: undefined })
          throw error
        }
        // No clear answer. Look what arrived.
        const now = await gitlab.threads(ref).then((t) => withThreads(s, t), () => undefined)
        const waiting = store.draft(key, id)
        if (now && waiting && settle(key, waiting, now)) return { snapshot: now, drafts: drafts(key) }
        return fail(
          'unknown-result',
          now
            ? `${service.name} did not answer, and your comment is not there. Your text is safe. You can send it again.`
            : `${service.name} does not answer. Your text is safe. It may have arrived, so cairn looks first before it sends again.`,
        )
      }
      // The user can type on, or delete it, while GitLab answers.
      const now = store.draft(key, id)
      if (now) arrived(key, now)
      return { snapshot: withThreads(opened(ref).latest, threads), drafts: drafts(key) }
    } finally {
      sending.delete(id)
    }
  }

  async function fileText(ref: MrRef, at: VersionId, path: string, reviewed = false): Promise<FileText> {
    const s = version(ref, at)
    const file = known(s, path)
    // The merge request does not change it. There is nothing to compare, and no comment can be on it.
    if (!file) return { ...(await unchanged(ref, path, at.head)), since: {} }
    const own = sides(s, file)
    // Its own texts go first, and nobody waits for them before asking the others.
    const others = [...otherVersions(at, file, path, [...s.threads, ...opened(ref).latest.threads], store.drafts(keyOf(ref)).map((d) => ({ ...d, base: baseOf(d) })))]
      .map(([name, { side, commit, path }]) => ({ name, side, then: path === undefined || file.kind === (side === 'new' ? 'deleted' : 'new') ? undefined : early(text(ref, path, commit)) }))
    const texts = await own
    let now: FileText = { ...texts, since: {} }
    if (reviewed) {
      const { then } = await lookBack(ref, s)
      if (!then) return fail('other', 'cairn does not know what you reviewed.')
      now = { ...now, old: await reviewedText(s, file, then), reviewed }
    }
    const current = reviewed ? undefined : await currentSpec(s, file.newPath, now.new)
    await Promise.all(
      others.map(async ({ name, side, then }) => {
        const own = texts[side]
        now.since[name] = own === undefined || !then ? null : await then.then((t) => changesFromTexts(t, own), () => null)
      }),
    )
    return { ...now, ...(current && { current }) }
  }

  return {
    recent: () => store.recent().map((r) => {
      const key = keyOf(r.ref)
      const s = store.brief(key)
      return s ? { ...r, viewed: countViewed(store.marks(key), s.files, s.refs), files: s.files.length } : r
    }),

    /**
     * Opens a merge request as soon as it can be read. What this computer has goes first, without a question to GitLab.
     * Then `confirm` asks whether it is still right. Without anything stored, the page does not wait for what it can do without.
     */
    async begin(link: string): Promise<Review & { note?: number }> {
      const found = parseLink(link) ?? fail('bad-link', notALink)
      const { note, ...ref } = found
      // Before the stored data is used: a merge request on another server keeps its pending comments, untouched.
      onlyOurHost(ref.host)
      const key = keyOf(ref)
      let s = open.get(key)?.latest ?? store.snapshot(key)
      let unsure: Review['unsure'] = 'stored'
      if (s) accept(s, false)
      else {
        const ahead = aheadVisits.get(key)
        aheadVisits.delete(key)
        if (ahead) gitlab.hurry(ahead.own)
        else unsure = 'part'
        // Read again when what was read ahead did not come.
        const pending = ahead ? undefined : look(ref)
        const read = await (ahead?.found.catch(() => gitlab.read(ref)) ?? gitlab.read(ref)).catch((error) => {
          if (!(error instanceof ProblemError) || error.problem.kind !== 'offline') throw error
          throw new ProblemError({ ...error.problem, message: `${error.problem.message} ${service.sign}${ref.iid} is not on this computer. You can open it when ${service.name} answers again.` }, error.status)
        })
        s = accept(await withPrints(read.snapshot))
        Object.assign(open.get(key)!, { extras: read.extras, pending })
      }
      const progress = store.progress(key) ?? { places: {} }
      store.putRecent(key, { ref, title: s.title, path: progress.path, opened: new Date().toISOString() })
      // Cleaning up can take a moment, and the user does not wait for it.
      const own = s
      setImmediate(() => store.isOpen() && store.tidy(key, own))
      return { snapshot: s, drafts: drafts(key), progress, marks: store.marks(key), unsure, ...(note && { note }) }
    },

    /** After `begin`: is this still what GitLab has? When nothing changed, that costs a few small requests. It also gives GitLab the pending comments that it does not have. */
    confirm: (ref: MrRef): Promise<Sent> => inTurn(ref, async () => {
      const now = opened(ref)
      const { extras, pending = look(ref) } = now
      now.extras = now.pending = undefined
      let s: Snapshot
      if (extras && Date.now() - Date.parse(now.latest.fetched) < 10_000) s = accept({ ...now.latest, ...(await extras()) })
      else {
        const { latest } = now
        const [mark, target] = await Promise.all([gitlab.mark(ref), latest.state === 'opened' ? gitlab.targetHead(ref, latest.targetBranch) : undefined])
        s = !extras && upToDate(mark, latest) ? accept({ ...latest, ...(target && { target }), fetched: new Date().toISOString() }) : accept(await fetchNow(ref))
      }
      await sync(s, pending)
      return { snapshot: opened(ref).latest, drafts: drafts(keyOf(ref)) }
    }),

    /** Reads these files before the user opens them. Texts that are not near the open file anymore go. */
    readAhead(ref: MrRef, at: VersionId, paths: string[]) {
      const key = keyOf(ref)
      const s = open.get(key)?.versions.get(nameOf(at))
      if (!s) return
      const files = paths.flatMap((path) => known(s, path) ?? [])
      const near = new Set(files.flatMap((f) => [f.oldPath, f.newPath, currentSpecOf(f.newPath) ?? f.newPath]))
      for (const id of aheadTexts.keys()) if (!id.startsWith(`${key} `) || !near.has(id.slice(key.length + 1 + at.head.length + 1))) aheadTexts.delete(id)
      // One after another, so that the next file comes before the one after it.
      const turn = ++aheadTurn
      void gitlab.ahead(async () => {
        // The user can be somewhere else before the last one.
        for (const file of files) if (viewOf(file) !== 'binary' && turn === aheadTurn) await fileText(ref, at, pathOf(file), false).catch(() => {})
      })
    },

    /** Reads the first merge requests of the start screen, when the user never opened them. */
    visitAhead(list: { ref: MrRef; updated: string }[]) {
      const wanted = list.slice(0, visitsAhead).filter(({ ref }) => !open.has(keyOf(ref)) && !store.brief(keyOf(ref)))
      const keys = new Set(wanted.map(({ ref }) => keyOf(ref)))
      for (const key of aheadVisits.keys()) if (!keys.has(key)) aheadVisits.delete(key)
      for (const { ref, updated } of wanted) {
        const key = keyOf(ref)
        if (aheadVisits.get(key)?.updated === updated) continue
        const own: Lane = { kind: 'ahead' }
        const found = gitlab.ahead(() => gitlab.read(ref, undefined, true), own)
        const visit = { updated, own, found }
        aheadVisits.set(key, visit)
        // A click asks again, and then says what is wrong. Without a connection, the next list tries again.
        found.catch((error) => {
          const kind = error instanceof ProblemError ? error.problem.kind : 'other'
          if (['offline', 'too-many', 'sign-in'].includes(kind) && aheadVisits.get(key) === visit) aheadVisits.delete(key)
        })
      }
    },
    /** After signing out, nothing that was read ahead stays. */
    forgetAhead() {
      aheadTexts.clear()
      aheadVisits.clear()
    },

    async refresh(ref: MrRef): Promise<Sent> {
      opened(ref)
      return inTurn(ref, async () => {
        const pending = look(ref)
        const snapshot = accept(await fetchNow(ref))
        await sync(snapshot, pending)
        return { snapshot, drafts: drafts(keyOf(ref)) }
      })
    },

    /**
     * Looks for news in the background. It only reads: pending comments wait for something that the user does.
     * It never takes a turn, so the user never waits for it. When the user did something in between, that has the newest answer,
     * and this one could be older. Then it is thrown away.
     */
    async look(ref: MrRef): Promise<Looked> {
      const key = keyOf(ref)
      const now = opened(ref)
      if (busy) return {}
      const turn = turns
      const mark = await gitlab.mark(ref)
      if (turns !== turn) return {}
      const fetched = new Date().toISOString()
      if (upToDate(mark, now.latest) || mark === now.seen) {
        now.latest = { ...now.latest, fetched }
        return { fetched }
      }
      const fresh = await fetchNow(ref)
      if (turns !== turn) return {}
      now.seen = mark
      return { fetched: fresh.fetched, snapshot: accept(fresh), drafts: drafts(key) }
    },

    file: fileText,

    since: async (ref: MrRef, at: VersionId): Promise<Since | null> => (await lookBack(ref, version(ref, at))).since,

    /** The own threads whose lines changed while GitLab wrote nothing about it. One question for all of them. */
    async unseen(ref: MrRef, at: VersionId): Promise<string[]> {
      const s = version(ref, at)
      const { head } = at
      const own = s.threads.filter((t) => isOpen(t) && t.notes[0].author.id === s.me.id && t.place?.type === 'text' && t.place.head === head && hasRange(t.place))
      if (!own.length) return []
      const versions = await versionsOf(ref)
      // Written on this version, so nothing changed since.
      const older = own.filter((t) => versionAt(versions, t.notes[0].created)?.refs.head !== head)
      const found = await gitlab.ahead(() => Promise.all(older.map((t) => withinLines(ref, s, t, t.place!).then((what) => (what?.unseen ? [t.id] : []), () => []))), { kind: 'ahead', opened: true })
      return found.flat()
    },

    /** `asked`: the user opened this comment, so it does not wait for what the other cards look up. */
    happened: (ref: MrRef, at: VersionId, threadId: string, asked: boolean): Promise<Happened | null> => (asked ? atOnce : gitlab.cards)(async () => {
      const s = version(ref, at)
      const { head } = at
      const thread = s.threads.find((t) => t.id === threadId)
      const p = thread?.place
      if (!p || p.type !== 'text') return null
      const file = s.files.find((f) => f.newPath === p.newPath) ?? s.files.find((f) => f.oldPath === p.oldPath)
      if (onOtherOldText(p, s.refs)) {
        const [before, now] = await Promise.all([textOrNothing(ref, p.oldPath, p.base!), file && file.kind !== 'new' ? textOrNothing(ref, file.oldPath, s.refs.base) : undefined])
        if (before === undefined) return null
        const old = now === undefined ? undefined : moveLines(changesFromTexts(before, now), p.start, p.end)
        return { kind: old ? 'same' : 'gone', side: p.side, before: excerpt(splitLines(before), p.start, p.end), ...(old && { old }) }
      }
      if (p.head === head) return hasRange(p) ? withinLines(ref, s, thread, p) : null
      const { side, start, end } = p
      const path = file?.newPath ?? p.newPath
      const soon = file?.kind === 'deleted' ? undefined : early(textOrNothing(ref, path, head))
      const before = side === 'new' ? await textOrNothing(ref, p.newPath, p.head) : p.base ? await textOrNothing(ref, p.oldPath, p.base) : undefined
      if (before === undefined) return null
      const now = await soon
      const was = { side, before: excerpt(splitLines(before), start, end) }
      if (now === undefined) return { kind: side === 'old' ? 'same' : 'removed', ...was, ...(side === 'new' && { by: await changedBy(ref, s, p, path, before) }) }
      const lines = splitLines(now)
      const what = whatHappened(changesFromTexts(before, now), start, end)
      // An old line is removed already when the user writes on it. So for that one, it is news when it is there.
      const kind = side === 'new' ? what.kind : ({ same: 'back', removed: 'same', changed: 'changed' } as const)[what.kind]
      const by = kind === 'same' || side === 'old' ? undefined : await changedBy(ref, s, p, path, before)
      return { kind, ...was, now: excerpt(lines, what.start, what.end), ...(by && { by }) }
    }),

    async find(ref: MrRef, at: VersionId, paths: string[]): Promise<Record<string, 'file' | 'folder'>> {
      const s = version(ref, at)
      const { head } = at
      const kindOf = async (path: string): Promise<'file' | 'folder' | undefined> => {
        if (s.files.some((f) => f.newPath === path && f.kind !== 'deleted')) return 'file'
        const parts = path.split('/')
        const name = parts.pop()!
        // From the top down, so a path that does not exist never asks for a folder that does not exist.
        for (let i = 0; i < parts.length; i++) if (!(await folder(ref, head, parts.slice(0, i).join('/'))).folders.includes(parts[i])) return
        const { files, folders } = await folder(ref, head, parts.join('/'))
        return files.includes(name) ? 'file' : folders.includes(name) ? 'folder' : undefined
      }
      const found = await Promise.all([...new Set(paths)].map(async (path) => [path, await kindOf(path)] as const))
      return Object.fromEntries(found.flatMap(([path, kind]) => (kind ? [[path, kind]] : [])))
    },

    /** The size of each version in bytes, for a file that cairn does not show as text. */
    async sizes(ref: MrRef, at: VersionId, path: string): Promise<FileSizes> {
      const s = version(ref, at)
      const file = fileOf(s, path)
      const [old, now] = await Promise.all([
        file.kind === 'new' ? undefined : gitlab.size(ref, file.oldPath, s.refs.base),
        file.kind === 'deleted' ? undefined : gitlab.size(ref, file.newPath, s.refs.head),
      ])
      return { old, new: now }
    },

    async image(ref: MrRef, at: VersionId, path: string, side: Side, source: string): Promise<string> {
      const s = version(ref, at)
      const file = path ? known(s, path) : undefined
      let target: string
      try {
        target = decodeURIComponent(source.split(/[?#]/)[0])
      } catch {
        return fail('other', 'The path of this picture is not right.')
      }
      const from = file ? (side === 'old' ? file.oldPath : file.newPath) : path
      const full = target.startsWith('/') ? posix.normalize(target.slice(1)) : posix.join(posix.dirname(from), target)
      const type = lookup(pictures, posix.extname(full).slice(1).toLowerCase()) ?? fail('other', 'This is not a picture that cairn can show.')
      const body = (await gitlab.rawUpTo(ref, full, side === 'old' ? s.refs.base : s.refs.head, fileLimit)) ?? fail('other', 'This picture is too large.')
      return dataUrl(type, body)
    },

    /**
     * Only after a click of the user. The other computer sees the address of the user, so the screen says which one it is.
     * Is the picture at another website? Then this gives the address there, and the user decides again.
     */
    async outsideImage(url: string): Promise<string> {
      const signal = AbortSignal.timeout(20_000)
      let answer: Response | undefined
      for (let at: URL | null = new URL(url), hops = 0; at?.protocol === 'https:' && !at.username && !at.password && hops < 5; hops++) {
        if (at.host !== new URL(url).host) return at.href
        answer = await fetch(at.href, { credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer', signal }).catch(() => undefined)
        const next = answer && answer.status >= 300 && answer.status < 400 && answer.headers.get('location')
        if (!next) break
        void answer!.body?.cancel().catch(() => {})
        at = URL.parse(next, at)
      }
      const type = answer?.headers.get('content-type')?.split(';')[0].trim() ?? ''
      if (!answer?.ok || !Object.values(pictures).includes(type) || Number(answer.headers.get('content-length')) > fileLimit) return fail('other', 'This picture did not load.')
      const body = (await readUpTo(answer, fileLimit)) ?? fail('other', 'This picture is too large.')
      return dataUrl(type, body)
    },

    async saveDraft(ref: MrRef, draft: Draft) {
      const key = keyOf(ref)
      opened(ref)
      const before = store.draft(key, draft.id)
      // The screens only give the words and the place. What was sent, only this process knows.
      let next: StoredDraft = { ...draft, state: before?.state ?? 'draft', sent: before?.sent }
      if (before?.pending) {
        // GitLab has its place already, or gets it now. Only the words can change.
        const here = before.start === draft.start && before.end === draft.end
        next = { ...before, text: draft.text, ...(here && { quote: draft.quote }) }
      } else if (before && sameLines(before, draft)) {
        next = { ...before, text: draft.text, quote: draft.quote }
      } else if (draft.kind === 'thread') {
        // First on disk, then the place: a crash must not take the words, and neither must a version that cairn does not have.
        store.putDraft(key, next)
        const s = version(ref, { head: draft.head!, base: draft.base ?? opened(ref).latest.refs.base })
        const file = fileOf(s, draft.path!)
        const { old = '', new: now = '' } = file.diff || file.noLines ? {} : await sides(s, file)
        const at = { side: draft.side!, start: draft.start!, end: draft.end! }
        next = {
          ...(store.draft(key, draft.id) ?? next),
          ...(!file.noLines && { position: positionOf(file, s.refs, changesOf(file, old, now), at) }),
          filePosition: filePosition(file, s.refs),
        }
      }
      store.putDraft(key, next)
      return null
    },

    deleteDraft(ref: MrRef, id: string) {
      const key = keyOf(ref)
      const { latest } = opened(ref)
      const d = store.draft(key, id)
      if (!d?.remote && !d?.tried) store.dropDraft(key, id)
      else {
        // GitLab has it too. It is gone for the user now, and in GitLab as soon as there is a connection.
        store.putDraft(key, { ...d, gone: true })
        void inTurn(ref, () => sync(latest)).catch(() => {})
      }
      return null
    },

    add: (ref: MrRef, id: string, asFile: boolean): Promise<Added> => inTurn(ref, async () => {
      const key = keyOf(ref)
      const s = opened(ref).latest
      let d = store.draft(key, id) ?? fail('other', 'This text was already sent or deleted.')
      if (d.kind === 'summary') return fail('other', 'The summary is not a comment.')
      if (d.state === 'sending') return fail('other', `${service.name} did not answer when you sent this, so it may be there already. Click Send now. Then cairn looks first.`)
      if (!d.text.trim()) return fail('other', 'There is nothing to add yet.')
      if (d.kind === 'thread' && (asFile ? !d.filePosition : !d.whole && !d.position)) return fail('refused-line', placeRefused)
      const result = (problem?: Problem): Added => ({ snapshot: opened(ref).latest, drafts: drafts(key), ...(problem && { problem }) })
      if (asFile) d = await withQuote(ref, d)
      const { refused, ...rest } = d
      if (d.remote && asFile && !d.asFile) {
        // Another place is another draft. If cairn stops in between, the old one is found by its words.
        store.putDraft(key, { ...rest, remote: undefined, tried: d.remote.body })
        try {
          await gitlab.dropDraft(s, d.remote.id)
        } catch (error) {
          store.putDraft(key, d)
          if (error instanceof ProblemError) return result(error.problem)
          throw error
        }
        delete rest.remote
      }
      store.putDraft(key, { ...rest, pending: true, ...(asFile && { asFile }) })
      return result(await sync(s))
    }),

    /**
     * Sends the review: first the comments, then the decision and the summary.
     * Every step can stop. What was sent is gone from the list, and what was not sent is still there, so trying again is safe.
     */
    finish: (ref: MrRef, at: VersionId, decision: Decision, seen: Seen[], anyway: boolean): Promise<Finished> => inTurn(ref, async () => {
      const key = keyOf(ref)
      version(ref, at)
      let refused: string[] = []
      const result = (more: Partial<Finished> = {}): Finished => ({ snapshot: opened(ref).latest, drafts: drafts(key), total: seen.length, refused, decided: false, ...more })
      const stop = (problem: Problem) => result({ problem })
      const fresh = async () => accept(await fetchNow(ref))
      try {
        // Asked now, nothing stands between the last look at the pending comments and sending them.
        if (decision !== 'approve' || seen.length) gitlab.readyToPublish(ref.host)
        let s = await fresh()
        if (decision === 'approve' && !sameRefs(s.refs, at)) return stop({ kind: 'newer', message: 'There is a newer version that you did not read. Nothing is sent: your approval, your comments and your summary are still here.' })
        for (const { refused, ...d } of pendingOf(key)) if (refused) store.putDraft(key, d)
        const problem = await sync(s)
        if (problem && !refuses(problem)) return stop(problem)
        const now = pendingOf(key)
        if (!sameList(now, seen)) {
          const fewer = now.every((d) => seen.some((x) => x.id === d.id && x.text === d.text))
          return stop({ kind: 'other-list', message: fewer ? `Some comments are not pending anymore: they arrived earlier, or were deleted in ${service.name}. Look at the list, and choose again.` : `Your pending comments changed in ${service.name}. Nothing is sent. Look at the list, and choose again.` })
        }
        if (pendingOf(key).some((d) => !d.text.trim())) return stop({ kind: 'other', message: 'One comment has no text. Write it, or delete it.' })
        const summary = store.draft(key, 'summary')
        const why = choices(s, seen.length, summary?.text ?? '', service)[decision]
        // After a lost answer, the approval can be there while the summary still waits.
        if (why && !(decision === 'approve' && s.standing?.approved)) return stop({ kind: 'not-allowed', message: why })

        const ready = pendingOf(key).filter(isReady)
        if (ready.length) {
          const lost = await gitlab.publish(s, ready.map((d) => d.remote!.id)).then(() => false, (error) => {
            if (error instanceof ProblemError && ['offline', 'other'].includes(error.problem.kind)) return true
            throw error
          })
          const { list } = await look(ref)
          if (!list) return stop({ kind: 'unknown-result', message: `${service.name} does not answer. Your comments may have arrived, so cairn looks first before it sends again.` })
          const left = new Set(list.map((d) => d.id))
          if (lost && ready.every((d) => left.has(d.remote!.id))) return stop({ kind: 'unknown-result', message: `${service.name} did not answer, and your comments are not sent. You can send them again.` })
          for (const { remote, ...d } of ready) {
            const now = store.draft(key, d.id)
            if (left.has(remote!.id)) store.putDraft(key, { ...now!, refused: `${service.name} did not take this comment, and gave no reason.` })
            // Words that were typed after the click are a new text.
            else if (now && now.text !== d.text) store.putDraft(key, { ...now, pending: undefined, remote: undefined, whole: undefined })
            else store.dropDraft(key, d.id)
          }
          s = await gitlab.threads(ref).then((t) => withThreads(s, t), () => s)
        }
        refused = pendingOf(key).filter((d) => seen.some((x) => x.id === d.id)).map((d) => d.id)
        if (refused.length && !anyway) return result({ problem })

        if (decision === 'approve' && !s.standing?.approved) {
          await gitlab.approve(s, at.head).catch(async (error) => {
            if (!(error instanceof ProblemError) || !['offline', 'other', 'newer'].includes(error.problem.kind)) throw error
            const now = await fresh()
            if (error.problem.kind === 'newer') {
              const notSent = `Your approval is not sent${ready.length ? ', but your comments are' : ''}.`
              if (!sameRefs(now.refs, at)) return fail('newer', `There is a newer version that you did not read. ${notSent}`)
              // The user did read this version. From 19.7, GitLab refuses the commit when an earlier version with it had other changes:
              // https://docs.gitlab.com/api/merge_request_approvals/#approve-merge-request. It says to leave the commit out. Then nothing checks what the user read.
              return fail('only-in-gitlab', `The target branch changed, and the last push is from before that. Until the next push, you can only approve on the website of ${service.name}. ${notSent}`)
            }
            if (!now.standing?.approved) throw error
          })
        }
        if (decision === 'request' && !s.standing?.requested) await gitlab.review(s, 'requested_changes')
        if (summary?.text.trim()) await sendOne(ref, 'summary', false)
        // Without this, others see that the user started a review and never finished it. It also ends "requested changes", so then it stays away.
        if (decision === 'comment' && !s.standing?.requested) await gitlab.review(s, 'reviewed').catch(() => {})
        const remember = () => store.putReview(key, { refs: version(ref, at).refs, after: opened(ref).latest.lastNote ?? 0 })
        remember()
        // GitLab writes a note about this decision. With its number, cairn sees that it is not another review.
        await fresh().then(remember, () => {})
        return result({ decided: true })
      } catch (error) {
        if (error instanceof ProblemError) return stop(error.problem)
        throw error
      }
    }),

    /**
     * Merges after the user confirmed it in the dialog. It reads the merge request first, in the turn of this merge request,
     * and does not merge when the head commit is not the one on screen. GitLab gets that commit too, for a push after this look.
     */
    merge: (ref: MrRef, at: VersionId, how: HowToMerge): Promise<Added> => inTurn(ref, async () => {
      const key = keyOf(ref)
      version(ref, at)
      const { head } = at
      const fresh = async () => accept(await fetchNow(ref))
      const result = (problem?: Problem): Added => ({ snapshot: opened(ref).latest, drafts: drafts(key), ...(problem && { problem }) })
      const done = (s: Snapshot) => s.state === 'merged' || (how.whenReady && s.state === 'opened' && !!s.merge?.autoMerge)
      try {
        const s = await fresh()
        if (s.refs.head !== head) return result({ kind: 'newer', message: newerCommit })
        if (s.state === 'merged') return result()
        if (s.targetBranch !== how.target) return result({ kind: 'not-allowed', message: 'The target branch changed. Check the new target before merging.' })
        if (s.state !== 'opened') return result({ kind: 'not-allowed', message: 'It is closed, so it cannot be merged.' })
        const merge = s.merge ?? fail('other', `${service.name} did not say whether it can be merged. Click Refresh.`)
        const about = { merge, pipeline: s.pipeline, draft: s.draft, state: s.state }
        const action = mergeAction(about)
        if (!action || (action === 'when-ready' && !how.whenReady)) {
          const { reason } = summaryOf(verdictOf(about), { target: s.targetBranch, openThreads: s.threads.filter(isOpen).length, approvals: merge.approvals }, service)
          if (merge.autoMerge) return result({ kind: 'not-allowed', message: `${service.name} already merges it when the pipeline passes.` })
          return result({ kind: 'not-allowed', message: merge.canMerge === false ? `${service.name} does not let you merge this ${service.thing}.` : `It cannot be merged now. ${reason ?? ''}`.trim() })
        }
        const problem = await gitlab.merge(s, head, how).then(() => undefined, (error) => {
          if (error instanceof ProblemError && ['offline', 'other', 'newer'].includes(error.problem.kind)) return error.problem
          throw error
        })
        // After a push, the screen gets the newer version. After a lost answer, this look says whether it merged.
        const now = await fresh().catch(() => undefined)
        if (problem?.kind === 'newer') return result(problem)
        if (problem && !(now && done(now))) return result(now ? { ...problem, message: `It is not merged. ${problem.message}` } : { kind: 'unknown-result', message: `${service.name} did not answer. Click Refresh to see whether it is merged.` })
        if (!now || !done(now)) return result({ kind: 'unknown-result', message: `${service.name} accepted the request. Click Refresh to check the result.` })
        return result()
      } catch (error) {
        if (error instanceof ProblemError) return result(error.problem)
        throw error
      }
    }),

    takeBack: (ref: MrRef): Promise<Sent> => inTurn(ref, async () => {
      await gitlab.takeBack(opened(ref).latest)
      return { snapshot: accept(await fetchNow(ref)), drafts: drafts(keyOf(ref)) }
    }),

    send: (ref: MrRef, id: string, asFile: boolean): Promise<Sent> => inTurn(ref, () => sendOne(ref, id, asFile)),

    resolve: (ref: MrRef, threadId: string, resolved: boolean): Promise<Snapshot> => inTurn(ref, async () => {
      const s = opened(ref).latest
      if (!s.threads.some((t) => t.id === threadId)) fail('other', `This thread is not in the ${service.thing}.`)
      const thread = await gitlab.resolve(s, threadId, resolved)
      const { latest } = opened(ref)
      return withThreads(latest, latest.threads.map((t) => (t.id === threadId && thread ? thread : t)))
    }),

    async mark(ref: MrRef, at: VersionId, paths: string[], viewed: boolean, as?: string): Promise<Marks> {
      const key = keyOf(ref)
      const s = version(ref, at)
      const files = paths.map((path) => fileOf(s, path))
      if (!viewed) {
        store.dropMarks(key, paths)
        return {}
      }
      const marks = new Map<string, Mark>(files.map(({ print, mode }, i) => [paths[i], { head: s.refs.head, base: s.refs.base, ...(print && { print }), ...(mode && { mode }), ...(as !== undefined && { as }) }]))
      store.putMarks(key, Object.fromEntries(marks))
      await Promise.all(files.map(async (file, i) => {
        const path = paths[i]
        if (file.print) return
        // For a group, the page that the user opens next goes before these.
        const read = () => printOfContent(s, file)
        const print = await (files.length > 1 ? gitlab.details(read) : read()).catch(() => undefined)
        const now = lookup(store.marks(key), path)
        if (now) marks.set(path, now)
        else marks.delete(path)
        // The user can take the mark away while GitLab answers.
        if (!print || !now || !sameRefs(now, s.refs)) return
        marks.set(path, { ...now, print })
        store.putMarks(key, { [path]: { ...now, print } })
      }))
      return Object.fromEntries(marks)
    },

    /** Only after the user typed words, and only while the window of the search is open. */
    searchText: (ref: MrRef, at: VersionId, words: string): TextSearch => textSearch.ask(version(ref, at), words),
    stopSearch: (ref: MrRef) => textSearch.stop(ref),
    signedIn: () => textSearch.signedIn(),

    knownText(ref: MrRef, at: VersionId, path: string): string | null {
      const s = version(ref, at)
      const stored = store.file(keyOf(ref), at.head, path)
      const file = s.files.find((f) => f.newPath === path && f.kind !== 'deleted')
      if (stored !== undefined || !file || file.tooLarge || (!file.diff && !file.noLines)) return stored ?? null
      const before = file.kind === 'new' ? '' : store.file(keyOf(ref), s.refs.base, file.oldPath)
      return (before === undefined ? undefined : textFromDiff(before, file.diff)) ?? null
    },
    saveProgress(ref: MrRef, progress: Progress) {
      const key = keyOf(ref)
      const s = opened(ref).latest
      store.putProgress(key, progress)
      const before = store.recent().find((r) => keyOf(r.ref) === key)
      if (before && before.path !== progress.path) store.putRecent(key, { ...before, title: s.title, path: progress.path })
    },
  }
}
