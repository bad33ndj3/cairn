import { keyOf } from '../shared/link'
import { groupOf, highSteps, nextStep } from '../shared/overview'
import { toPerson } from '../shared/threads'
import { countViewed } from '../shared/viewed'
import type { MrRef, Overview, OverviewItem } from '../shared/types'
import type { GitLab } from './gitlab'
import { oauthHost } from './oauth'
import type { Store } from './store'

/** The merge requests that wait for the user, on gitlab.com. It only reads. */
export function createOverview(gitlab: GitLab, store: Store) {
  const host = oauthHost
  return async function overview(): Promise<Overview> {
    const me = await gitlab.me(host)
    const [asReviewer, asAuthor] = await Promise.all([
      gitlab.openMergeRequests(host, `scope=all&reviewer_id=${me.id}`),
      gitlab.openMergeRequests(host, 'scope=created_by_me'),
    ])
    const reviewing = new Set(asReviewer.map((mr) => `${mr.project_id}!${mr.iid}`))
    const seen = new Set<string>()
    const all = [...asReviewer, ...asAuthor].filter((mr) => {
      const id = `${mr.project_id}!${mr.iid}`
      return !seen.has(id) && seen.add(id)
    })
    const missing = new Set<string>()
    const items = await Promise.all(all.map(async (mr): Promise<OverviewItem | undefined> => {
      const project = String(mr.references?.full ?? '').split('!')[0]
      if (!project || !Number.isInteger(mr.iid)) return
      const ref: MrRef = { host, project, iid: mr.iid }
      const key = keyOf(ref)
      const head = String(mr.sha ?? '')
      const reviewer = reviewing.has(`${mr.project_id}!${mr.iid}`)
      // Without the state, the merge request still shows: as "your review", so nothing disappears.
      const state = reviewer
        ? await gitlab.reviewers(host, mr.project_id, mr.iid).then((all) => all.find((r) => r.id === me.id)?.state, () => void missing.add(project))
        : undefined
      const reviewedHead = store.review(key)?.refs.head
      const group = groupOf({ reviewer, mine: mr.author?.id === me.id, state, head, reviewedHead })
      if (!group) return
      const s = store.snapshot(key)
      const files = s?.files.length
      const viewed = s ? countViewed(store.marks(key), s.files, s.refs) : undefined
      const newCommits = group === 'review' && reviewedHead && reviewedHead !== head
        ? await gitlab.commits(ref).then((commits) => {
            const at = commits.findIndex((c) => c.id === reviewedHead)
            return at < 0 ? commits.length : at
          }, () => undefined)
        : undefined
      const high = highSteps(String(mr.description ?? ''))
      return {
        ref,
        title: String(mr.title ?? ''),
        author: toPerson(mr.author),
        draft: !!mr.draft,
        updated: String(mr.updated_at ?? ''),
        group,
        next: nextStep(group, { opened: !!s, files, viewed, newCommits, mergeable: mr.detailed_merge_status === 'mergeable' }),
        ...(high !== undefined && { high }),
        ...(s && { viewed, files }),
      }
    }))
    const found = items.filter((item) => item !== undefined).sort((a, b) => (a.updated < b.updated ? 1 : -1))
    return { items: found, checked: new Date().toISOString(), missing: [...missing] }
  }
}
