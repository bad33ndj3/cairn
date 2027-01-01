/**
 * Measures M1 to M7 of openspec/changes/github-reviews/design.md on the real GitHub. A person runs it by hand, once. No test and no agent does.
 *
 *   node tests/measure-github.ts            says what to prepare, and what to type
 *
 * What keeps it safe:
 * - The login stays in memory. When the script stops, also after Ctrl+C or when its window closes, it asks GitHub to end every token that came in.
 *   When that does not work, or when an answer about a login got lost, it says what the person must do. After `kill -9` nothing cleans up.
 * - `connect` is the only part that sends. It writes only in the two repositories of the command line, and only with ids that it read there.
 * - `say` is the only part that prints. It gets no names and no words of GitHub, only a status, a number, a code from the lists in this file, and words of this file.
 *   So nothing has to be taken out of its text, and a repository may have any name.
 * It uses nothing but Node, and imports nothing of cairn.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

export type Place = { repo: string; number: number }
export type Plan = { client: string; as: string; private: Place; public: Place; only?: string[] }
export type Tools = {
  web: string
  api: string
  fetch: typeof fetch
  /** Milliseconds. */
  wait: (time: number) => Promise<unknown>
  ask: (question: string) => Promise<string>
  print: (line: string) => void
  /** The person pressed Ctrl+C, or the terminal is gone. */
  stopped?: () => boolean
}

/** Stops everything, with words for the person. */
export class Stop extends Error {}
/** The request left, and its answer did not come in whole. GitHub can have done the work. */
class Lost extends Stop {
  readonly text: string
  constructor(text: string) {
    super(noAnswer)
    this.text = text
  }
}
const noAnswer = 'GitHub did not answer. Is there a connection?'

const names = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7']
export const usage = `
This measures seven things on GitHub that no page of GitHub says.
It writes test comments and test reviews, only in the two repositories that you name.

PREPARE, ONCE
You need two people, each with their own GitHub account. One is the author. The other is the reviewer, and runs this.
Use a free test organisation, with invented texts only.
 1. Register the app on https://github.com/settings/apps/new with these settings. Leave the rest as it is.
      GitHub App name: any name that is free. Homepage URL: the address of the test organisation, or of the public repository of cairn
      "Expire user authorization tokens": on. From January 2027 it is always on, and may not be there.
      "Enable Device Flow": on
      Webhook, "Active": off
      Repository permissions:
        Actions, Checks, Commit statuses, Contents and Metadata: Read-only
        Pull requests: Read and write
        all others: No access
      Organization permissions and Account permissions: No access
      Where can this GitHub App be installed: "Any account"
    Copy its Client ID. Do not make a secret or a private key.
 2. Make two repositories: one private, one public. Both people may write in both.
 3. Make a team with the reviewer in it. Give the team access to the public repository.
 4. In both repositories, on the branch main, add a file lines.txt with these 60 lines: "line 1", "line 2", up to "line 60".
    This makes them, ready to paste:   seq -f 'line %g' 1 60 | pbcopy
 5. The author opens lines.txt in each repository, clicks the pencil, changes line 30, and chooses
    "Create a new branch for this commit and start a pull request". Do this in both repositories.
 6. In the private pull request, the author asks the reviewer for a review, by name.
    In the public pull request, the author asks the team, and not the reviewer.
 7. In the private repository: Settings, General, Pull Requests. Turn on "Always suggest updating pull request branches".
 8. Do not add the app to a repository yet.

RUN IT TWICE, WITH THE SAME COMMAND
The first time, the app is not added yet. At the end it says how to add it to the private repository. Then run it again.

  node tests/measure-github.ts \\
    --client <Client ID of the app> \\
    --as <GitHub name of the reviewer> \\
    --private <link to the pull request in the private repository> \\
    --public <link to the pull request in the public repository>

  --only M3,M4   measures only these, for example after it stopped halfway
`.trim()

/** Reads the command line. It never repeats what was typed, because that can be a token. */
export function planOf(words: string[]): Plan {
  const given: Record<string, string> = {}
  for (let i = 0; i < words.length; i += 2) {
    const name = /^--(client|as|private|public|only)$/.exec(words[i])?.[1]
    if (!name) throw new Stop(`Word ${i + 1} of the command is not one that this script knows. It takes two repositories, and no third one.`)
    if (given[name]) throw new Stop(`--${name} is there twice. It takes two repositories, and no third one.`)
    if (!words[i + 1] || words[i + 1].startsWith('--')) throw new Stop(`After --${name} comes a value.`)
    given[name] = words[i + 1]
  }
  if (Object.values(given).some((value) => /gh[a-z]_|github_pat_/.test(value))) throw new Stop('There is a token in the command. This script never needs one. End that token on GitHub, because the terminal may remember it.')
  for (const name of ['client', 'as', 'private', 'public']) if (!given[name]) throw new Stop(`--${name} is missing.`)
  if (!/^[\w.-]{5,60}$/.test(given.client)) throw new Stop('--client is not a Client ID. It stands on the page of the app, and starts with "Iv".')
  if (!/^[a-z\d-]{1,39}$/i.test(given.as)) throw new Stop('--as is not a GitHub name.')
  const place = (name: string): Place => {
    const [, repo, number] = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(given[name]) ?? []
    if (!repo) throw new Stop(`--${name} is not a link to a pull request. Copy it from the browser: https://github.com/<owner>/<repository>/pull/<number>`)
    return { repo, number: Number(number) }
  }
  const [closed, open] = [place('private'), place('public')]
  if (closed.repo.toLowerCase() === open.repo.toLowerCase()) throw new Stop('--private and --public are the same repository.')
  const only = given.only?.toUpperCase().split(',')
  if (only?.some((m) => !names.includes(m))) throw new Stop(`--only takes ${names.join(', ')}, with commas and without spaces.`)
  return { client: given.client, as: given.as, private: closed, public: open, only }
}

const { version } = JSON.parse(readFileSync(join(import.meta.dirname, 'github-api.json'), 'utf8')) as { version: string }
type Pair = { access: string; refresh: string }
type Answer = { status: number; json: any; text: string }
type Tried = { ok: boolean; status: number; json: any; how: string }

/** What GitHub says when it refuses, in words of this file. GitHub's own words can hold a name, so they are never printed. */
const reasons: [RegExp, string][] = [
  [/bad credentials/i, 'this login is not good'],
  [/one pending review/i, 'only one review can wait'],
  [/not accessible by integration/i, 'the app may not do this'],
  [/own pull request/i, 'not for the author'],
  [/blank|body is|can't be empty/i, 'a text is needed'],
  [/line|diff|position|hunk/i, 'something with the line'],
  [/commit|sha|oid/i, 'something with the commit'],
  [/rate limit|too many/i, 'too many requests'],
  [/not found|could not resolve/i, 'not found'],
  [/validation failed/i, 'not valid'],
]
const why = (words: unknown) => reasons.find(([find]) => find.test(String(words)))?.[1] ?? 'words that this script does not know'
/** The codes that this script prints. Another word has the form of a code too when it is a name, so only its status is shown. */
const codes = [
  // Signing in with a code, and renewing: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
  'authorization_pending', 'slow_down', 'expired_token', 'unsupported_grant_type', 'incorrect_client_credentials', 'incorrect_device_code', 'access_denied', 'device_flow_disabled', 'bad_refresh_token', 'unverified_user_email',
  // The types of an error in GraphQL. GitHub publishes no list of these.
  'NOT_FOUND', 'FORBIDDEN', 'UNPROCESSABLE', 'INTERNAL', 'RATE_LIMIT', 'RATE_LIMITED', 'INSUFFICIENT_SCOPES', 'MAX_NODE_LIMIT_EXCEEDED', 'SERVICE_UNAVAILABLE',
]
const strange = 'a code that this script does not know'
/** A number of GitHub. Anything else can hold a name. */
const count = (value: unknown) => (typeof value === 'number' ? value : 'an unknown number')

/** The request did not even leave: no address, or nothing that listens. */
const neverLeft = (error: any) => [error?.cause, ...(error?.cause?.errors ?? [])].some((e) => ['getaddrinfo', 'connect'].includes(e?.syscall) || e?.code === 'UND_ERR_CONNECT_TIMEOUT')

/** The only part that sends something. `places` are the two repositories where it may write. */
export function connect(places: string[], { web, api, fetch, wait, stopped }: Tools) {
  for (const host of [web, api]) if (!['https://github.com', 'https://api.github.com'].includes(host) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(host)) throw new Stop('This script only talks to GitHub.')
  let login: Pair | undefined
  /** The repository of each id that came from one of the two. */
  const ids = new Map<string, string>()
  const allowed = (repo: string) => {
    if (!places.some((p) => p.toLowerCase() === repo.toLowerCase())) throw new Stop('This would write in a repository that is not in the command. Nothing was sent.')
    if (!login) throw new Stop('There is no login, so nothing is written.')
  }
  let ending = false
  const send = async (url: string, how: RequestInit): Promise<Answer> => {
    if (stopped?.() && !ending) throw new Stop('You stopped it.')
    let status: number
    let text = ''
    try {
      // Never to another address: a login must not go along, and a moved repository is not one of the two.
      const answer = await fetch(url, { ...how, redirect: 'manual', signal: AbortSignal.timeout(30_000) })
      status = answer.status
      const letters = new TextDecoder()
      for await (const part of answer.body ?? []) text += letters.decode(part, { stream: true })
    } catch (error) {
      throw neverLeft(error) ? new Stop(noAnswer) : new Lost(text)
    }
    let json: any
    try {
      json = JSON.parse(text)
    } catch {
      json = undefined
    }
    return { status, json, text }
  }
  const headers = (accept = 'application/vnd.github+json') => ({ 'User-Agent': 'cairn', Accept: accept, 'X-GitHub-Api-Version': version, ...(login && { Authorization: `Bearer ${login.access}` }) })
  const form = (path: string, fields: Record<string, string>) => send(web + path, { method: 'POST', headers: { 'User-Agent': 'cairn', Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() })
  const graphql = (query: string, variables: object) => send(`${api}/graphql`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) })
  const remember = (value: any, repo: string): void => {
    if (!value || typeof value !== 'object') return
    if (typeof value.id === 'string') ids.set(value.id, repo)
    for (const part of Object.values(value)) remember(part, repo)
  }
  const result = ({ status, json }: Answer): Tried => {
    const error = json?.errors?.[0]
    const ok = status >= 200 && status < 300 && !json?.errors
    return { ok, status, json, how: ok ? `yes (${status})` : `no (${status}${!error?.type ? '' : codes.includes(error.type) ? ` ${error.type}` : `, ${strange}`}, ${why([json?.message, ...(json?.errors ?? []).map((e: any) => (typeof e === 'string' ? e : `${e?.field} ${e?.message}`))].join(' '))})` }
  }
  return {
    form,
    /** Uses this login from now on. */
    use: (pair: Pair | undefined) => void (login = pair),
    get login() {
      return login
    },
    /** From here on it cleans up, also after Ctrl+C. */
    end: () => void (ending = true),
    get ending() {
      return ending
    },
    get: async (path: string, accept?: string) => result(await send(api + path, { headers: headers(accept) })),
    /** A question that reads. */
    ask: async (query: string, variables: object = {}) => {
      if (!/^\s*(query\b|\{)/.test(query) || /\bmutation\b/.test(query)) throw new Stop('This question should only read. Nothing was sent.')
      return result(await graphql(query, variables))
    },
    /** Reads something of one of the two repositories, and remembers its ids. */
    look: async (repo: string, fields: string, variables: object = {}, kinds = '') => {
      const [owner, name] = repo.split('/')
      const tried = result(await graphql(`query ($owner: String!, $name: String!${kinds}) { repository(owner: $owner, name: $name) { nameWithOwner isPrivate isArchived ${fields} } }`, { owner, name, ...variables }))
      const found = tried.json?.data?.repository
      // GitHub also answers for a repository that has another name or owner now. That one is not in the command.
      if (found && found.nameWithOwner.toLowerCase() !== repo.toLowerCase()) throw new Stop('A repository in the command has another name now. Copy the link again.')
      if (found && places.some((p) => p.toLowerCase() === repo.toLowerCase())) remember(found, repo.toLowerCase())
      return { ...tried, found }
    },
    /** Changes something with GraphQL. Every id in it must be of this repository. */
    change: async (repo: string, body: string, variables: Record<string, string>, kinds = Object.keys(variables).map((name) => `$${name}: ID!`).join(', ')) => {
      allowed(repo)
      const used = Object.entries(variables).filter(([name]) => kinds.includes(`$${name}: ID!`)).map(([, id]) => id)
      if (!used.length || used.some((id) => ids.get(id) !== repo.toLowerCase())) throw new Stop('This would write somewhere else than in the two repositories. Nothing was sent.')
      // GitHub asks for a second between two things that write.
      await wait(1000)
      const tried = result(await graphql(`mutation (${kinds}) { ${body} }`, variables))
      remember(tried.json?.data, repo.toLowerCase())
      return tried
    },
    /** Changes something with REST. `path` is the part after the repository. */
    post: async (repo: string, path: string, body: object) => {
      allowed(repo)
      if (!/^\/(pulls|issues)\/\d+\/[a-z\d/]+$/.test(path)) throw new Stop('This script does not know that address. Nothing was sent.')
      await wait(1000)
      return result(await send(`${api}/repos/${repo}${path}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
    },
    /** Asks GitHub to end tokens. This request itself has no login. */
    revoke: async (tokens: string[]) => {
      const { Authorization: _, ...plain } = headers() as Record<string, string>
      return result(await send(`${api}/credentials/revoke`, { method: 'POST', headers: { ...plain, 'Content-Type': 'application/json' }, body: JSON.stringify({ credentials: tokens }) }))
    },
  }
}
type Client = ReturnType<typeof connect>

const note = 'Test of cairn. Nothing to do.'
const pullFields = `pullRequest(number: $number) {
  id number state headRefOid author { login }
  reviewRequests(first: 20) { nodes { requestedReviewer { __typename ... on User { login } } } }
  commits(last: 100) { nodes { commit { oid } } }
  waiting: reviews(first: 10, states: [PENDING]) { nodes { id databaseId state viewerDidAuthor comments(first: 50) { totalCount } } }
  viewerLatestReview { id state }
}`
/** The list of decision 4. Its cost is one of the things to measure. */
const listQuestion = `query { rateLimit { cost } ${[['asked', 'review-requested:@me'], ['reviewed', 'reviewed-by:@me -author:@me'], ['own', 'author:@me']].map(([name, who]) => `${name}: search(type: ISSUE, first: 50, query: "is:pr is:open archived:false ${who}") { issueCount pageInfo { hasNextPage } nodes { ... on PullRequest {
  number title isDraft updatedAt mergeable mergeStateStatus reviewDecision repository { nameWithOwner } author { login }
  viewerLatestReview { state commit { oid } } headRefOid statusCheckRollup { state }
  reviewRequests(first: 20) { nodes { requestedReviewer { __typename ... on User { login } } } } reviewThreads(first: 50) { nodes { isResolved } } } } }`).join(' ')} }`

export async function measure(plan: Plan, tools: Tools) {
  const github = connect([plan.private.repo, plan.public.repo], tools)
  const secret = new Set<string>()
  /** The last guard: nothing should hold a token, and if it does, the token goes away here. */
  const say = (text = '') => {
    let clean = text
    for (const token of secret) clean = clean.replaceAll(token, '…')
    try {
      tools.print(clean)
    } catch {
      // The terminal is gone. Cleaning up goes on, and anything else stops.
      if (!github.ending) throw new Stop('It cannot print anymore.')
    }
  }
  const results: { name: string; text: string }[] = []
  const found: string[] = []
  const see = (text: string) => {
    found.push(text)
    say(`  - ${text}`)
  }
  const pressed = (question: string) => {
    say()
    say(question)
    return tools.ask('Press Enter when it is done. ')
  }
  const choice = async (question: string) => {
    const answer = (await tools.ask(`${question} (y = yes, n = no, Enter = I do not know) `)).trim().toLowerCase()
    return answer.startsWith('y') ? 'yes' : answer.startsWith('n') ? 'no' : 'the person does not know'
  }
  const must = (tried: Tried, what: string) => {
    if (!tried.ok) throw new Stop(`This did not work: ${what}. GitHub said ${tried.how}.`)
    return tried
  }

  /** Reads one of the two pull requests. */
  const pullAt = async (place: Place) => {
    const { pull, how } = await lookAt(place)
    if (!pull) throw new Stop(`GitHub did not give the ${place === plan.public ? 'public' : 'private'} pull request: ${how}. Is the number in the link right?`)
    return pull
  }
  /** The same, but it is no mistake when GitHub does not show it. */
  const lookAt = async (place: Place): Promise<{ pull?: any; how: string }> => {
    const tried = await github.look(place.repo, pullFields, { number: place.number }, ', $number: Int!')
    const pull = tried.found?.pullRequest
    if (!pull) return { how: tried.how }
    return { how: tried.how, pull: { ...pull, private: tried.found.isPrivate, archived: tried.found.isArchived } }
  }
  const started = new Set<Place>()
  const dropWaiting = async (place: Place) => {
    const waiting = (await pullAt(place)).waiting.nodes.filter((r: any) => r.viewerDidAuthor)
    for (const { id } of waiting) must(await github.change(place.repo, 'deletePullRequestReview(input: { pullRequestReviewId: $review }) { pullRequestReview { id } }', { review: id }), 'removing the review that waits')
    return waiting.length as number
  }
  const begin = async (place: Place, id: string, commit: string, body = note, threads = '') => {
    started.add(place)
    const tried = await github.change(place.repo, `addPullRequestReview(input: { pullRequestId: $pull, commitOID: $commit, body: $body${threads} }) { pullRequestReview { id databaseId state } }`, { pull: id, commit, body }, '$pull: ID!, $commit: GitObjectID, $body: String')
    return { ...tried, review: tried.json?.data?.addPullRequestReview?.pullRequestReview }
  }
  const beginGood = async (place: Place, id: string, commit: string, body?: string) => {
    const { review } = must(await begin(place, id, commit, body), 'starting a review') as Awaited<ReturnType<typeof begin>>
    return review
  }
  const line = (n: number, more = '') => `path: "lines.txt", line: ${n}, body: "${note}"${more}`
  const thread = async (place: Place, review: string, what: string) => {
    const tried = await github.change(place.repo, `addPullRequestReviewThread(input: { pullRequestReviewId: $review, ${what} }) { thread { id line isOutdated } }`, { review })
    const there = !!tried.json?.data?.addPullRequestReviewThread?.thread
    return { ...tried, there, how: tried.ok && !there ? 'no, without an error: GitHub gives nothing in its place' : tried.how }
  }
  const submit = (place: Place, review: string, event: string, body?: string) => github.change(place.repo, `submitPullRequestReview(input: { pullRequestReviewId: $review, event: ${event}${body ? `, body: "${body}"` : ''} }) { pullRequestReview { id state commit { oid } } }`, { review })
  const sendNow = (place: Place, commit: string, n: number) => github.post(place.repo, `/pulls/${place.number}/comments`, { body: note, commit_id: commit, path: 'lines.txt', line: n, side: 'RIGHT' })
  /** The first and the last line that the changes of lines.txt show. */
  const shown = async (place: Place) => {
    const files = must(await github.get(`/repos/${place.repo}/pulls/${place.number}/files?per_page=100`), 'reading the files').json as { filename: string; patch?: string }[]
    const patch = files.find((f) => f.filename === 'lines.txt')?.patch ?? ''
    const [, from, count] = /^@@ -\d+(?:,\d+)? \+(\d+),(\d+) @@/.exec(patch) ?? []
    const [first, last] = [Number(from), Number(from) + Number(count) - 1]
    if (!(first > 5 && last < 55)) throw new Stop('lines.txt does not have a change near line 30 only. Do step 5 of the preparation again, with a new pull request.')
    return { first, last }
  }

  const M1 = async (place: Place) => {
    const { id, headRefOid: head } = await pullAt(place)
    const { last } = await shown(place)
    const before = must(await sendNow(place, head, 30), 'one comment on line 30').json
    see(`One comment on a line makes a review of its own: ${before.pull_request_review_id ? 'yes' : 'no'}.`)
    const review = await beginGood(place, id, head)
    see(`A review without a decision waits: ${review.state === 'PENDING' ? 'yes' : 'no'}.`)
    const latest = (await pullAt(place)).viewerLatestReview
    see(`"viewerLatestReview" gives the one that waits: ${latest?.id === review.id ? 'yes' : 'no'}.`)
    see(`A second review with GraphQL: ${(await begin(place, id, head)).how}.`)
    see(`A second review with REST: ${(await github.post(place.repo, `/pulls/${place.number}/reviews`, { commit_id: head, body: note })).how}.`)
    const now = await sendNow(place, head, last)
    see(`"Send now" on a line while one waits: ${now.how}${now.ok ? `, ${now.json.pull_request_review_id === review.databaseId ? 'but it joined the one that waits' : 'and it is apart from the one that waits'}` : ''}.`)
    see(`An answer while one waits: ${(await github.post(place.repo, `/pulls/${place.number}/comments/${before.id}/replies`, { body: note })).how}.`)
    see(`A general comment while one waits: ${(await github.post(place.repo, `/issues/${place.number}/comments`, { body: note })).how}.`)
    await dropWaiting(place)
    see(`Starting with a commit that is not there: ${(await begin(place, id, '0'.repeat(40))).how}. A review waits after that: ${(await dropWaiting(place)) ? 'yes' : 'no'}.`)
    see(`Starting with a comment on line 100000: ${(await begin(place, id, head, note, `, threads: [{ ${line(100000)} }]`)).how}. A review waits after that: ${(await dropWaiting(place)) ? 'yes' : 'no'}.`)
  }

  const M2 = async (place: Place) => {
    const { id, headRefOid: A, author } = await pullAt(place)
    const own = author?.login.toLowerCase() === plan.as.toLowerCase()
    const event = own ? 'COMMENT' : 'APPROVE'
    if (own) see('The reviewer is the author here, so an approval is NOT measured. Do it again with two people.')
    const review = await beginGood(place, id, A)
    must(await thread(place, review.id, line(30)), 'a comment on line 30')
    const until = async (question: string, good: (pull: any) => boolean) => {
      for (;;) {
        await pressed(question)
        const pull = await pullAt(place)
        if (good(pull)) return pull
        say('GitHub does not show this yet. Look once more at the steps above.')
      }
    }
    const { headRefOid: B } = await until(`NOW YOU: push a commit to the PRIVATE pull request. The author can do it, and you can too.
  1. Open the private pull request in the browser, and click "Files changed".
  2. At lines.txt, click the three dots, and then "Edit file".
  3. Change line 50 into something else. Leave line 30 as it is.
  4. Click "Commit changes", and keep the same branch.`, (pull) => pull.headRefOid !== A)
    const which = (oid: string | undefined) => (oid === A ? 'the commit that was read' : oid === B ? 'the newest commit' : 'another commit')
    const sent = await submit(place, review.id, event)
    const kept = sent.json?.data?.submitPullRequestReview?.pullRequestReview
    see(`${event} after a push, for a review that started before it: ${sent.how}${kept ? `. GitHub keeps ${which(kept.commit?.oid)}` : ''}.`)
    if (!sent.ok) await dropWaiting(place)
    const threads = (await github.look(place.repo, 'pullRequest(number: $number) { reviewThreads(last: 1) { nodes { line originalLine isOutdated comments(first: 1) { nodes { commit { oid } originalCommit { oid } } } } } }', { number: place.number }, ', $number: Int!')).found?.pullRequest.reviewThreads.nodes[0]
    const comment = threads?.comments.nodes[0]
    see(`Its comment stands on line ${threads?.line ? count(threads.line) : 'nothing'} (first ${count(threads?.originalLine)}), outdated: ${threads?.isOutdated ? 'yes' : 'no'}, on ${which(comment?.commit?.oid)}, first on ${which(comment?.originalCommit?.oid)}.`)
    const rest = await github.post(place.repo, `/pulls/${place.number}/reviews`, { commit_id: A, event, body: note })
    see(`${event} with REST for the commit before the push: ${rest.how}${rest.ok ? `. GitHub keeps ${which(rest.json.commit_id)}` : ''}.`)

    const { headRefOid: C } = await until(`NOW YOU: replace the commits of the PRIVATE pull request.
  1. In the private repository, on the branch main, add a file with the name other.txt and one word in it. Commit it to main.
  2. Open the private pull request, and go to the box near the end that says that the branch is out of date.
  3. Click the arrow beside "Update branch", choose "Update with rebase", and click "Rebase branch".
  No such button? Do step 7 of the preparation, and load the page again.`, (pull) => pull.headRefOid !== B && !pull.commits.nodes.some((n: any) => n.commit.oid === A))
    for (const [name, oid] of [['The first', A], ['The second', B]]) {
      const compared = await github.get(`/repos/${place.repo}/compare/${oid}...${C}`)
      const text = await github.get(`/repos/${place.repo}/contents/lines.txt?ref=${oid}`, 'application/vnd.github.raw+json')
      const object = await github.look(place.repo, 'object(oid: $oid) { oid }', { oid }, ', $oid: GitObjectID')
      see(`${name} commit that was replaced: comparing ${compared.how}, its text ${text.how}, with GraphQL ${object.found?.object ? 'yes' : 'no'}.`)
    }
    const events = (await github.look(place.repo, 'pullRequest(number: $number) { timelineItems(last: 10, itemTypes: [HEAD_REF_FORCE_PUSHED_EVENT]) { nodes { ... on HeadRefForcePushedEvent { beforeCommit { oid } } } } }', { number: place.number }, ', $number: Int!')).found?.pullRequest.timelineItems.nodes ?? []
    see(`The pull request remembers which commit was replaced: ${events.some((e: any) => e.beforeCommit?.oid === B) ? 'yes' : 'no'}.`)
    see('How long GitHub keeps such a commit is NOT measured.')
  }

  const M3 = async (place: Place) => {
    const { id, headRefOid: head } = await pullAt(place)
    const { first, last } = await shown(place)
    let review = await beginGood(place, id, head)
    const lines: [string, string][] = [
      ['The changed line', line(30)], ['The last line that the changes show', line(last)], ['One line after that', line(last + 1)], ['The first line of the file', line(1)], ['The last line of the file', line(60)],
      ['The old side of the changed line', line(30, ', side: LEFT')], ['Several lines, all shown', line(last, `, startLine: ${first}`)], ['Several lines, the last one not shown', line(last + 1, `, startLine: ${last}`)],
      ['The whole file', `path: "lines.txt", subjectType: FILE, body: "${note}"`],
    ]
    for (const [name, what] of lines) see(`${name}: ${(await thread(place, review.id, what)).how}.`)
    await dropWaiting(place)
    for (const [name, n] of [['One line after what the changes show', last + 1], ['The first line of the file', 1]] as const) see(`${name}, with REST ("Send now"): ${(await sendNow(place, head, n)).how}.`)

    review = await beginGood(place, id, head)
    const one = (name: string, n: number) => `${name}: addPullRequestReviewThread(input: { pullRequestReviewId: $review, ${line(n)} }) { thread { id } }`
    const three = await github.change(place.repo, [one('a', 30), one('b', 100000), one('c', last)].join(' '), { review: review.id })
    const now = (await pullAt(place)).waiting.nodes[0]?.comments.totalCount ?? 0
    see(`Three comments in one request, and the second is on line 100000: ${three.how}. After it, ${count(now)} of the 3 are there.`)
    await dropWaiting(place)
  }

  const M4 = async (place: Place) => {
    const { id, headRefOid: head, author } = await pullAt(place)
    const own = author?.login.toLowerCase() === plan.as.toLowerCase()
    if (own) see('The reviewer is the author here, so APPROVE and REQUEST_CHANGES are NOT measured. Do it again with two people.')
    for (const event of own ? ['COMMENT'] : ['COMMENT', 'REQUEST_CHANGES', 'APPROVE']) {
      const review = await beginGood(place, id, head, '')
      must(await thread(place, review.id, line(30)), 'a comment on line 30')
      see(`${event} with a comment and without a summary: ${(await submit(place, review.id, event)).how}.`)
      await dropWaiting(place)
    }
  }

  const M5 = async (place: Place) => {
    const { id, headRefOid: head } = await pullAt(place)
    const at = `/repos/${place.repo}`
    const where = place === plan.public ? 'Public, without cairn' : 'Private, with cairn'
    const reads: string[] = []
    for (const [name, path] of [['pull request', `/pulls/${place.number}`], ['files', `/pulls/${place.number}/files`], ['commits', `/pulls/${place.number}/commits`], ['runs of Actions', `/actions/runs?head_sha=${head}`]]) reads.push(`${name} ${(await github.get(at + path)).how}`)
    see(`${where}. Reading: ${reads.join(', ')}.`)
    const checks = await github.look(place.repo, 'object(oid: $oid) { ... on Commit { statusCheckRollup { state } } }', { oid: head }, ', $oid: GitObjectID')
    see(`${where}. Reading the checks of a commit: ${checks.how}.`)
    see(`${where}. A general comment: ${(await github.post(place.repo, `/issues/${place.number}/comments`, { body: note })).how}.`)
    const sent = await sendNow(place, head, 30)
    see(`${where}. A comment on a line: ${sent.how}.`)
    const review = await begin(place, id, head)
    see(`${where}. Starting a review: ${review.how}.`)
    await dropWaiting(place)
    if (!sent.ok) return see(`${where}. Resolving is NOT measured, because there is no thread.`)
    const threads = (await github.look(place.repo, 'pullRequest(number: $number) { reviewThreads(last: 20) { nodes { id viewerCanResolve comments(first: 1) { nodes { databaseId } } } } }', { number: place.number }, ', $number: Int!')).found?.pullRequest.reviewThreads.nodes ?? []
    const own = threads.find((t: any) => t.comments.nodes[0]?.databaseId === sent.json.id)
    if (!own) return see(`${where}. Resolving is NOT measured, because the thread is not there.`)
    see(`${where}. "viewerCanResolve": ${own.viewerCanResolve ? 'yes' : 'no'}. Resolving: ${(await github.change(place.repo, 'resolveReviewThread(input: { threadId: $thread }) { thread { isResolved } }', { thread: own.id })).how}.`)
  }

  const inList = async () => {
    const tried = await github.ask(listQuestion)
    const at = (name: string, place: Place) => !!tried.json?.data?.[name]?.nodes?.some((n: any) => n?.number === place.number && n?.repository?.nameWithOwner?.toLowerCase() === place.repo.toLowerCase())
    return { tried, at, cost: tried.json?.data?.rateLimit?.cost }
  }
  const M6 = async (added: boolean) => {
    const place = added ? plan.private : plan.public
    const asked = (pull: any) => (pull.reviewRequests?.nodes ?? []).map((n: any) => n?.requestedReviewer) as any[]
    const byName = (pull: any) => asked(pull).some((r: any) => r?.login?.toLowerCase() === plan.as.toLowerCase())
    // At most twice: GitHub may hide who is asked, and then looking again does not help.
    const twice = async (good: (pull: any) => boolean, question: string) => {
      for (let i = 0; i < 2 && !good(await pullAt(place)); i++) await pressed(question)
    }
    let named: boolean
    if (added) {
      await twice(byName, 'NOW YOU: in the PRIVATE pull request, the author asks the reviewer for a review, by name. It is at the right, under "Reviewers".')
      named = byName(await pullAt(place))
    } else {
      await twice((pull) => !byName(pull) && !!asked(pull).length, 'NOW YOU: in the PUBLIC pull request, the author asks the team for a review, and not the reviewer. It is at the right, under "Reviewers".')
      see(`GitHub says that a team is asked: ${asked(await pullAt(place)).some((r: any) => r?.__typename === 'Team') ? 'yes' : 'no, it hides who is asked'}.`)
      const byHand = () => choice('In the PRIVATE pull request: is the reviewer asked for a review, by name?')
      named = (await byHand()) === 'yes'
      if (!named) {
        await pressed('NOW YOU: the author asks the reviewer there, by name. Are you alone, and the author too? Then this is not possible, so go on.')
        named = (await byHand()) === 'yes'
      }
    }
    const nobody = 'The private pull request in the list is NOT measured: nobody asked the reviewer by name.'
    let list = await inList()
    // A search can be behind.
    for (let i = 0; i < 3 && !list.at('asked', place); i++) {
      await tools.wait(10_000)
      list = await inList()
    }
    see(`The question for the whole list: ${list.tried.how}. It costs ${count(list.cost)}${typeof list.cost === 'number' ? '' : ' of'} points.`)
    if (added) see(named ? `The private pull request is in the list after cairn was added: ${list.at('asked', place) ? 'yes' : 'no'}.` : nobody)
    else {
      for (const text of before) see(text)
      see(`The search finds a request through a team (public): ${list.at('asked', place) ? 'yes' : 'no'}.`)
      see(`${named ? `The private pull request is in the list before cairn is added: ${list.at('asked', plan.private) ? 'yes' : 'no'}.` : nobody} GitHub says that something is missing: ${list.tried.json?.errors ? 'yes' : 'no'}.`)
      see('A request through a team in a private repository is NOT measured.')
    }
  }

  /** Every token that came in. At the end all of them are ended, also one that should not work anymore. */
  const tokens = new Set<string>()
  /** There can be a login that did not come in, and then this script cannot end it. Once true, it stays true. */
  let lost = false
  /** Asks for a login. What comes in is remembered first, also from an answer that is not whole. */
  const token = async (fields: Record<string, string>): Promise<{ pair?: Pair; error?: string; how: string }> => {
    const keep = (text: string) => {
      for (const [, one] of text.matchAll(/"(?:access|refresh)_token"\s*:\s*"([^"]+)"/g)) secret.add(one), tokens.add(one)
    }
    let answer: Answer
    try {
      answer = await github.form('/login/oauth/access_token', { client_id: plan.client, ...fields })
    } catch (error) {
      if (error instanceof Lost) {
        keep(error.text)
        lost = true
      }
      throw error
    }
    keep(answer.text)
    const { status, json } = answer
    const [access, refresh, error] = [json?.access_token, json?.refresh_token, json?.error].map((word) => (word && typeof word === 'string' ? word : undefined))
    // A refusal has an error, or a status that says no. Anything else can be a login that this script does not see.
    if (!json || status >= 500 || (status < 400 && !access && !error)) {
      lost = true
      throw new Stop(`GitHub gave an answer about the login that this script cannot read (${status}).`)
    }
    if (access && !refresh) throw new Stop('The app gives logins that never end. Open the settings of the app on GitHub and turn on "Expire user authorization tokens". In an app that is there already, it is under "Optional features", as "User-to-server token expiration". Then run this again.')
    if (access && refresh) return { pair: { access, refresh }, how: 'yes' }
    return { error, how: `no (${!error ? status : codes.includes(error) ? error : `${status}, ${strange}`})` }
  }
  const renew = (refresh: string) => token({ grant_type: 'refresh_token', refresh_token: refresh })
  /** GitHub only says that it accepted the request. So look until the login stops, for at most half a minute. */
  const stops = async () => {
    for (let i = 0; i < 10; i++) {
      if ((await github.get('/user')).status === 401) return true
      await tools.wait(3000)
    }
    return false
  }
  const page: string[] = []
  const before: string[] = []
  const M7 = async () => {
    for (const text of page) see(text)
    const old = github.login!
    const next = await renew(old.refresh)
    see(`Renewing without a secret: ${next.how}.`)
    if (next.pair) {
      see(`The access token from before renewing still works: ${(await github.get('/user')).how}.`)
      github.use(next.pair)
      const again = await renew(old.refresh)
      see(`The old renewal token works again: ${again.how}.`)
      if (again.pair) github.use(again.pair)
      see(`The new login works after that: ${(await github.get('/user')).how}.`)
    }
    const now = github.login!
    see(`Revoking only the access token: ${(await github.revoke([now.access])).how}. It stops within half a minute: ${(await stops()) ? 'yes' : 'no'}.`)
    const after = await renew(now.refresh)
    see(`Renewing still works after that: ${after.how}.`)
    if (after.pair) {
      github.use(after.pair)
      see(`Revoking both tokens: ${(await github.revoke([after.pair.access, after.pair.refresh])).how}. The access token stops: ${(await stops()) ? 'yes' : 'no'}.`)
      const last = await renew(after.pair.refresh)
      see(`Renewing works after that: ${last.how}.`)
      github.use(last.pair)
    } else github.use(undefined)
    say()
    say('NOW YOU: open github.com as the reviewer. Click your picture, then Settings, Applications, "Authorized GitHub Apps".')
    see(`The app is still in the list of authorised apps: ${await choice('Is the test app still in that list?')}.`)
    say('Now look in the mail of the reviewer. A mail can take some minutes.')
    see(`GitHub sent a mail about it: ${await choice('Is there a mail of GitHub about this?')}. Does it sound alarming: ${await choice('If so: does it sound alarming?')}.`)
  }

  const signIn = async () => {
    say('STEP 1. SIGN IN')
    const { status, json } = await github.form('/login/device/code', { client_id: plan.client })
    if (json?.error === 'device_flow_disabled') throw new Stop('The app does not allow this sign-in. Open the settings of the app on GitHub, turn on "Enable Device Flow", and run this again.')
    if (typeof json?.device_code !== 'string' || typeof json.user_code !== 'string') throw new Stop(`GitHub gives no code (${status}). Is the Client ID right?`)
    secret.add(json.device_code)
    say('  1. Use a browser where the REVIEWER is signed in to GitHub. A private window is the safest.')
    say('  2. Open https://github.com/login/device')
    say(`  3. Type this code: ${/^[A-Z\d]{4}-[A-Z\d]{4}$/i.test(json.user_code) ? json.user_code : '(GitHub gave a strange code. Stop with Ctrl+C.)'}`)
    say('  4. Look at the name on that page, and whether you can choose another account. This script asks about it later.')
    say('  5. Allow the app. Then come back here. This goes on by itself.')
    let pause = Number(json.interval) || 5
    for (let left = Number(json.expires_in) || 900; left > 0; left -= pause) {
      await tools.wait(pause * 1000)
      const { pair, error, how } = await token({ device_code: json.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
      if (pair) return github.use(pair)
      if (error === 'slow_down') pause += 5
      else if (error === 'access_denied') throw new Stop('You refused it in the browser. Nothing was written. Run it again to get a new code.')
      else if (error === 'expired_token') break
      else if (error !== 'authorization_pending') throw new Stop(`GitHub does not give a login for this code: ${how}. Nothing was written.`)
    }
    throw new Stop('The code is too old. Nothing was written. Run it again to get a new one.')
  }

  /** Looks at everything before the first request that writes. */
  const check = async () => {
    const me = must(await github.get('/user'), 'asking who signed in').json.login as string
    if (me.toLowerCase() !== plan.as.toLowerCase()) throw new Stop('The browser gave another account than the one after --as. Nothing was written. Sign out there, or use a private window, and run this again.')
    say('  Signed in, as the account after --as.')
    say()
    page.push(`The code page shows which account gets the login: ${await choice('Did the page with the code show which account you are?')}.`)
    page.push(`The code page lets the user take another account: ${await choice('Could you choose another account there?')}.`)
    const open = await pullAt(plan.public)
    if (open.private) throw new Stop('The repository after --public is private. Nothing was written.')
    const places = must(await github.get('/user/installations?per_page=100'), 'asking where cairn is added').json.installations as { id: number }[]
    const repos: string[] = []
    for (const { id } of places) repos.push(...(must(await github.get(`/user/installations/${id}/repositories?per_page=100`), 'asking where cairn is added').json.repositories as { full_name: string }[]).map((r) => r.full_name.toLowerCase()))
    if (repos.includes(plan.public.repo.toLowerCase())) throw new Stop('The app is added to the public repository. Then M5 and M6 mean nothing. Take it away there: Settings of the organisation, GitHub Apps, Configure, "Only select repositories".')
    // This list says which run it is, and not whether a question works: that is one of the things to measure.
    const isAdded = repos.includes(plan.private.repo.toLowerCase())
    const { pull: closed, how } = isAdded ? { pull: await pullAt(plan.private), how: '' } : await lookAt(plan.private)
    before.push(`Asking for the private pull request before cairn is added: ${how}.`)
    if (closed && !closed.private) throw new Stop('The repository after --private is public. Nothing was written.')
    for (const pull of [closed, open].filter(Boolean)) {
      if (pull.state !== 'OPEN' || pull.archived) throw new Stop('A pull request is closed. Open a new one, and use its link.')
      if (pull.waiting.nodes.some((r: any) => r.viewerDidAuthor)) throw new Stop('The reviewer has a review in one of the pull requests that is not sent. This script does not touch it. Send it or delete it on GitHub, and run this again.')
    }
    return isAdded
  }

  let good = false
  let added = false
  let ready = false
  const wanted = (name: string) => !plan.only || plan.only.includes(name)
  try {
    say('This measures how GitHub works. Stop at any moment with Ctrl+C.')
    say()
    await signIn()
    added = await check()
    ready = true
    const steps: [string, string, () => Promise<unknown>][] = added
      ? [['M6', 'the list', () => M6(true)], ['M1', 'a review that waits', () => M1(plan.private)], ['M3', 'lines outside the changes', () => M3(plan.private)], ['M4', 'a review without a summary', () => M4(plan.private)], ['M5', 'what the app may do', () => M5(plan.private)], ['M2', 'a push in between', () => M2(plan.private)], ['M7', 'the login', M7]]
      : [['M6', 'the list', () => M6(false)], ['M5', 'what the app may do', () => M5(plan.public)]]
    say()
    say(added ? 'STEP 2. MEASURE. The app is added to the private repository, so this is the second run.' : 'STEP 2. MEASURE. The app is not added to the private repository yet, so this is the first run.')
    for (const [name, about, work] of steps.filter(([name]) => wanted(name))) {
      say()
      say(`${name}: ${about}`)
      found.length = 0
      await work()
      results.push({ name, text: found.join(' ') })
    }
    good = true
  } catch (error) {
    github.end()
    say()
    say(`STOPPED. ${error instanceof Stop ? error.message : `This script has a mistake (${error instanceof Error ? error.name : 'unknown'}). Tell the lead at which step it stopped.`}`)
    if (found.length) say('What was seen of the step that stopped is above, and is not in the results.')
  }

  github.end()
  // Clean up, also after a mistake: no review that waits, and no login.
  for (const place of github.login ? started : []) {
    try {
      await dropWaiting(place)
    } catch {
      say(`CLEAN UP YOURSELF: in the ${place === plan.public ? 'public' : 'private'} pull request there may be a review that is not sent. Open it as the reviewer, and delete that review.`)
    }
  }
  const yourself = 'Open github.com as the reviewer: your picture, Settings, Applications, "Authorized GitHub Apps", and revoke the test app.'
  if (lost) say(`CLEAN UP YOURSELF: an answer about a login got lost, so there can be a login that this script cannot end. ${yourself}`)
  if (tokens.size) {
    const ended = await github.revoke([...tokens]).catch(() => undefined)
    github.use(undefined)
    say()
    say(ended?.ok ? 'GitHub took the request to end every login that this script has. It may send a mail about that.' : `CLEAN UP YOURSELF: GitHub did not end the login. ${yourself}`)
  }

  const day = new Date().toISOString().slice(0, 10)
  say()
  say(results.length ? 'THE RESULTS. Copy these lines, and give them to the lead. They have no names and no tokens.' : 'There are no results.')
  for (const { name, text } of results) say(`| ${name} | ${day}, ${added ? 'after' : 'before'} cairn was added | ${text} |`)
  say()
  const missing = names.filter((name) => wanted(name) && (added || ['M5', 'M6'].includes(name)) && !results.some((r) => r.name === name))
  if (!good) say(ready && missing.length ? `NEXT: solve what is after "STOPPED". Then run the same command with this at the end: --only ${missing.join(',')}` : 'NEXT: solve what is after "STOPPED", and run the same command again.')
  else if (!added) {
    say('NEXT: add the app to the private repository only.')
    say('  1. Open the public page of the app: https://github.com/apps/<name of the app>/installations/new')
    say('  2. Choose the test organisation, then "Only select repositories", and only the PRIVATE one. Click "Install".')
    say('  3. Run the same command again.')
  } else say('NEXT: nothing. The test comments and reviews stay in the test repositories. You can delete those when the lead has the results.')
  return { good, added, results }
}

/** Runs it for a person. */
async function main() {
  const words = process.argv.slice(2)
  if (!words.length || words.includes('--help')) return console.log(usage)
  const plan = planOf(words)
  if (!process.stdin.isTTY) throw new Stop('This script asks things, so a person must run it in a terminal.')
  const reader = createInterface({ input: process.stdin, output: process.stdout })
  const controller = new AbortController()
  const stop = () => controller.abort()
  reader.on('SIGINT', stop)
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop)
  // The terminal can be gone: the input ends or fails, and so does printing. Without these the program ends at once, and cleans up nothing.
  reader.on('close', stop)
  reader.on('error', stop)
  for (const out of [process.stdout, process.stderr]) out.on('error', stop)
  try {
    const { good } = await measure(plan, {
      web: 'https://github.com', api: 'https://api.github.com', fetch, print: (line) => console.log(line), stopped: () => controller.signal.aborted,
      // A stop does not wait for the rest of this time.
      wait: (time) => new Promise<void>((done) => {
        const timer = setTimeout(done, time)
        if (!controller.signal.aborted) controller.signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true })
      }),
      ask: (question) => reader.question(question, { signal: controller.signal }).catch(() => {
        throw new Stop('You stopped it.')
      }),
    })
    if (!good) process.exitCode = 1
  } finally {
    reader.close()
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error instanceof Stop ? error.message : 'This script has a mistake.')
    console.error('Start without words to see what to type: node tests/measure-github.ts')
    process.exitCode = 1
  })
}
