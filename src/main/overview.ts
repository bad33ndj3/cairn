import { keyOf } from '../shared/link'
import { arrange, groupOf, nextStep, orderOf, statusOf, type Facts, type Status } from '../shared/overview'
import { afterCheck, isOn } from '../shared/settings'
import { sameCommit } from '../shared/reading-order'
import { toPerson } from '../shared/threads'
import { countViewed } from '../shared/viewed'
import type { MrRef, Overview, OverviewItem, Person } from '../shared/types'
import type { GitLab } from './gitlab'
import { ProblemError } from './problem'
import { oauthHost } from './oauth'
import type { Store } from './store'

/** One merge request as GitLab gave it. What the user did in cairn is not in it: that can change after the check. */
export type OverviewRow = {
  ref: MrRef
  projectId: number
  title: string
  author: Person
  draft: boolean
  updated: string
  head: string
  /** Only with a reading order in the description. */
  high?: number
  /** The commit that the reading order was written for. */
  orderHead?: string
  reviewer: boolean
  mine: boolean
  /** The state of the user as a reviewer. `asked` is false until GitLab said it, or did not answer. */
  state?: string
  asked: boolean
  newCommits?: number
  /** Not there until GitLab said it. */
  facts?: Facts
  /** GitLab gave these facts for this one alone, so there is nothing more to ask. */
  settled?: true
  /** Only for the user's own: it can be merged now. */
  mergeable?: boolean
}
export type StoredOverview = { rows: OverviewRow[]; states: Record<string, Status | null>; checked: string; missing: string[] }

/** GitLab does not know yet whether it can be merged. Asking for one merge request makes it look. */
const unsure = (merge: string) => ['', 'unchecked', 'checking', 'preparing'].includes(merge)

const day = 24 * 60 * 60_000

/** The merge requests that wait for the user, on gitlab.com. It only reads. */
export function createOverview(gitlab: GitLab, store: Store) {
  const host = oauthHost
  /** The rows of the last list, for their states. */
  let shown: OverviewRow[] = []
  let generation = 0
  /** Their statuses, as far as GitLab said them. */
  let known: Record<string, Status | null> = {}
  /** The rows of the newest check, before their details are there. */
  let soon: Promise<Overview | null> = Promise.resolve(null)
  /** How many merge requests to ask in one question. */
  let first = 100
  const commitsSince = new Map<string, number>()

  function itemOf(row: OverviewRow): OverviewItem | undefined {
    const key = keyOf(row.ref)
    const reviewedHead = store.review(key)?.refs.head
    const checking = row.reviewer && !row.asked
    const group = checking ? 'review' : groupOf({ reviewer: row.reviewer, mine: row.mine, state: row.state, head: row.head, reviewedHead })
    if (!group) return
    const brief = store.brief(key)
    const files = brief?.files.length
    const viewed = brief ? countViewed(store.marks(key), brief.files, brief.refs) : undefined
    const newCommits = group === 'review' && reviewedHead && reviewedHead !== row.head ? row.newCommits : undefined
    return {
      ref: row.ref,
      title: row.title,
      author: row.author,
      draft: row.draft,
      updated: row.updated,
      group,
      ...(checking && { checking }),
      next: checking || (group === 'yours' && row.mergeable === undefined) ? 'Checking…' : nextStep(group, { opened: !!brief, files, viewed, newCommits, mergeable: row.mergeable }),
      ...(row.high !== undefined && { high: row.high }),
      ...(row.orderHead && row.head && !sameCommit(row.orderHead, row.head) && { olderOrder: true as const }),
      ...(brief && { viewed, files }),
    }
  }
  const statesOf = (rows: OverviewRow[]) => Object.fromEntries(rows.flatMap((row) => (row.facts && (row.settled || !unsure(row.facts.merge)) ? [[keyOf(row.ref), statusOf(row.facts) ?? null] as const] : [])))
  const answerOf = (rows: OverviewRow[], missing: Iterable<string> = [], checked = new Date().toISOString()): Overview => {
    const items = rows.map(itemOf).filter((item) => item !== undefined).sort((a, b) => (a.updated < b.updated ? 1 : -1))
    return { items, checked, missing: [...missing], states: statesOf(rows) }
  }

  const rowOf = (mr: any, me: Person, reviewing: Set<string>): OverviewRow | undefined => {
    const project = String(mr.references?.full ?? '').split('!')[0]
    if (!project || !Number.isInteger(mr.iid)) return
    const reviewer = reviewing.has(`${mr.project_id}!${mr.iid}`)
    return {
      ref: { host, project, iid: mr.iid }, projectId: mr.project_id, title: String(mr.title ?? ''), author: toPerson(mr.author), draft: !!mr.draft, updated: String(mr.updated_at ?? ''), head: String(mr.sha ?? ''),
      ...orderOf(String(mr.description ?? '')), reviewer, mine: mr.author?.id === me.id, asked: false,
    }
  }
  /** Both lists. The merge requests come without the state of the user and without their pipelines. */
  async function lists(): Promise<{ me: Person; rows: OverviewRow[] }> {
    const me = await gitlab.me(host)
    const [asReviewer, asAuthor] = await Promise.all([
      gitlab.openMergeRequests(host, `scope=all&reviewer_id=${me.id}`),
      gitlab.openMergeRequests(host, 'scope=created_by_me'),
    ])
    const reviewing = new Set<string>(asReviewer.map((mr) => `${mr.project_id}!${mr.iid}`))
    const seen = new Set<string>()
    const all = [...asReviewer, ...asAuthor].filter((mr) => {
      const id = `${mr.project_id}!${mr.iid}`
      return !seen.has(id) && seen.add(id)
    })
    return { me, rows: all.map((mr) => rowOf(mr, me, reviewing)).filter((row) => row !== undefined) }
  }
  /**
   * The lists with everything in them, in two questions. Undefined when this GitLab does not answer them: then the plain lists do.
   * A question that is too heavy gets smaller once. When that does not help, cairn remembers it for a day, also after a restart.
   */
  async function atOnce(): Promise<{ me: Person; rows: OverviewRow[] } | undefined> {
    if (store.onlyListsUntil() > Date.now()) return
    for (;;) {
      try {
        const { cost, ...found } = await gitlab.overview(host, first)
        // GitLab says what a question costs. Far below its limit is safe, also when it changes how it counts.
        if (cost > 0.6) first = Math.max(25, Math.floor(first / 2))
        return found
      } catch (error) {
        const kind = error instanceof ProblemError ? error.problem.kind : undefined
        // A time limit of GitLab can look like a server error. The plain lists say whether it is there at all.
        if (!kind || kind === 'sign-in' || kind === 'too-many' || (kind === 'offline' && (error as ProblemError).status === undefined)) throw error
        // Without the words of GitLab: they can hold text of others.
        console.warn(`cairn: a question for ${first} ${gitlab.words.thing}s did not work (${kind}).`)
        if (first > 25 && kind !== 'no-access') first = 25
        else {
          store.putOnlyListsUntil(Date.now() + day)
          return
        }
      }
    }
  }

  async function check(request: number, rowsAreThere: (answer: Overview) => void): Promise<Overview> {
    const { me, rows } = (await atOnce()) ?? (await lists())
    // The settings page lists every project of this list with its open merge requests. The ones the user turned off are not asked further.
    const projects = afterCheck(store.projects(), rows.map((row) => row.ref.project))
    if (request === generation) store.putProjects(projects)
    const on = rows.filter((row) => isOn(projects, row.ref.project)).sort((a, b) => Number(b.reviewer) - Number(a.reviewer) || (a.updated < b.updated ? 1 : -1))
    for (const row of on) if (row.facts && !unsure(row.facts.merge)) row.mergeable = row.facts.merge === 'mergeable'
    rowsAreThere(answerOf(on))
    const missing = new Set<string>()
    // The rows that stand on top are asked first.
    await gitlab.details(() => Promise.all(on.map(async (row) => {
      // Without the state, the merge request still shows: as "your review", so nothing disappears.
      if (row.reviewer && !row.asked) row.state = await gitlab.reviewers(host, row.projectId, row.ref.iid).then((all) => all.find((r) => r.id === me.id)?.state, () => void missing.add(row.ref.project))
      if (!row.reviewer && row.mine) {
        const known = row.facts && !unsure(row.facts.merge)
        const facts = known ? row.facts : await gitlab.facts(host, row.projectId, row.ref.iid).catch(() => undefined)
        // The list came with the statuses, except for this one. When GitLab still does not know, asking again does not help.
        if (row.facts && facts) Object.assign(row, { facts, settled: true })
        row.mergeable = facts?.merge === 'mergeable'
      }
      row.asked = true
      const reviewedHead = store.review(keyOf(row.ref))?.refs.head
      if (!row.reviewer || !reviewedHead || reviewedHead === row.head || itemOf(row)?.group !== 'review') return
      // These commits do not change anymore, so one question for each pair is enough.
      const pair = `${keyOf(row.ref)} ${reviewedHead} ${row.head}`
      if (!commitsSince.has(pair)) {
        const found = await gitlab.commits(row.ref).then((commits) => {
          const at = commits.findIndex((c) => c.id === reviewedHead)
          return at < 0 ? commits.length : at
        }, () => undefined)
        if (found !== undefined) commitsSince.set(pair, found)
      }
      row.newCommits = commitsSince.get(pair)
    })))
    const answer = answerOf(on, missing)
    if (request === generation) {
      shown = on.filter((row) => itemOf(row))
      known = answer.states ?? {}
      keep(answer)
    }
    return answer
  }
  const keep = ({ checked, missing, states = {} }: Pick<Overview, 'checked' | 'missing' | 'states'>) => store.putOverview({ rows: shown, states, checked, missing })

  async function overview(): Promise<Overview> {
    const request = ++generation
    let there!: (answer: Overview | null) => void
    soon = new Promise((done) => (there = done))
    try {
      return await check(request, there)
    } catch (error) {
      // After the login ended, the next one can be someone else.
      if (error instanceof ProblemError && error.problem.kind === 'sign-in') store.dropOverview()
      throw error
    } finally {
      there(null)
    }
  }
  /** What the list does not know about each merge request, 6 at a time through `get()`. One that does not answer has no status. */
  async function states(): Promise<Record<string, Status | null>> {
    const request = generation
    const own = shown
    const there = statesOf(own)
    const answers = await gitlab.details(() => Promise.all(own.map(async (row) => {
      const key = keyOf(row.ref)
      if (key in there) return [key, there[key]] as const
      try {
        return [key, statusOf(await gitlab.facts(host, row.projectId, row.ref.iid)) ?? null] as const
      } catch (error) {
        if (!(error instanceof ProblemError) || error.problem.kind === 'sign-in' || error.problem.kind === 'too-many') throw error
        return [key, null] as const
      }
    })))
    const found = Object.fromEntries(answers)
    const stored = store.overview()
    if (request === generation) known = found
    if (request === generation && stored) keep({ ...stored, states: found })
    return found
  }
  return Object.assign(overview, {
    states,
    /**
     * The merge requests of the last list that GitLab confirmed, as the rows stand on the screen. Without the drafts, which are closed.
     * Only the first review goes before all: the user opens that to read, also when many others above it can be merged.
     */
    top() {
      const all = arrange(shown.map(itemOf).filter((item) => item !== undefined).filter((item) => !item.draft), (item) => known[keyOf(item.ref)])
      const review = all.find(({ section }) => section === 'review')
      return [...(review ? [review] : []), ...all.filter((one) => one !== review)].map(({ item: { ref, updated } }) => ({ ref, updated }))
    },
    /** The first rows of the check that runs now, before the details of each merge request. Null when it ended without them. */
    soon: () => soon,
    /** The last list that GitLab confirmed, with what the user did in cairn since. */
    last(): Overview | null {
      const stored = store.overview()
      if (!stored) return null
      const projects = store.projects()
      return { ...answerOf(stored.rows.filter((row) => isOn(projects, row.ref.project)), stored.missing, stored.checked), states: stored.states }
    },
    /** After signing out, the next login can be someone else. */
    forget() {
      generation++
      shown = []
      known = {}
      commitsSince.clear()
      store.dropOverview()
    },
  })
}
