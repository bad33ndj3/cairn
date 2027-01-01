/** The real main process parts on the fake GitLab, without a window. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGitLab, type SendRequest } from '../src/main/gitlab'
import { createOverview } from '../src/main/overview'
import { fail } from '../src/main/problem'
import { createReviews } from '../src/main/reviews'
import { openStore } from '../src/main/store'
import { createFake, handle, other, people, type Fake, type State } from './fake-gitlab'

export const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/file-${String(i).padStart(2, '0')}.ts`, { old: `old(${i})\n`, new: `now(${i})\n` }]))
export const paths = Object.keys(files)
export const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
export const seventy = [
  ...Array.from({ length: 50 }, (_, i) => other(100 + i, { reviewers: [{ user: people.robin, state: 'unreviewed' }], pipeline: i % 2 ? 'failed' : 'success' })),
  ...Array.from({ length: 20 }, (_, i) => other(200 + i, { author: people.robin, mergeable: i % 2 === 0 })),
]

export function setup(more: Partial<State> = {}, wait = 0, fake: Fake = createFake(files), folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))) {
  fake.change((s) => void Object.assign(s, more))
  let now = 0
  let most = 0
  const send: SendRequest = async (_, method, path, body) => {
    most = Math.max(most, ++now)
    if (wait) await new Promise((done) => setTimeout(done, wait))
    now--
    const answer = handle(fake.folder, method, path, body) ?? fail('offline', 'GitLab did not answer.')
    // Like the OAuth client: a 401 on a GET ends the login.
    if (answer.status === 401 && method === 'GET') fail('sign-in', 'Your login on gitlab.com has ended. Sign in again.')
    return { status: answer.status, headers: new Map(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: Buffer.from(answer.body as string) }
  }
  const store = openStore(folder)
  const gitlab = createGitLab(send)
  const asked = async (work: () => Promise<unknown>) => {
    const before = fake.log().length
    await work()
    return fake.log().slice(before).map((l) => l.path)
  }
  return { fake, folder, store, gitlab, reviews: createReviews(gitlab, store), overview: createOverview(gitlab, store), asked, most: () => most }
}
/** Opens a merge request as the app does: first what can be read, then what GitLab has now. */
export async function openNow(reviews: ReturnType<typeof createReviews>, address: string) {
  const { unsure, ...first } = await reviews.begin(address)
  return { ...first, ...(await reviews.confirm(first.snapshot.ref)) }
}
export const calm = async (fake: Fake) => {
  for (let before = -1; before !== fake.log().length; ) {
    before = fake.log().length
    await new Promise((done) => setTimeout(done, 60))
  }
}
export const questions = (all: string[]) => all.filter((p) => p.startsWith('graphql?'))
export const kind = (work: Promise<unknown>) => work.then(() => 'fine', (error) => error.problem?.kind ?? String(error))
