import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { requests, schemaParts } from '../scripts/github-api.mjs'
import { createFake } from './fake-gitlab'
import { apiVersion, costOf, createFakeGitHub, people, sha, sixty, testClient, type FakeGitHub, type Files } from './fake-github'
import { createFakeOAuth } from './fake-oauth'

let fake: FakeGitHub
let token: string
beforeEach(async () => {
  fake = await createFakeGitHub()
  token = fake.mint().access
})
/** Also the check that no test leaves a problem behind. */
afterEach(() => fake.close())

const common = { 'User-Agent': 'cairn', 'X-GitHub-Api-Version': apiVersion, Accept: 'application/vnd.github+json' }
type More = { login?: string; headers?: Record<string, string | undefined> }
async function send(method: string, path: string, body?: unknown, { login = token, headers }: More = {}) {
  const all: Record<string, string | undefined> = { ...common, ...(login && { Authorization: `Bearer ${login}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers }
  const answer = await fetch(fake.url + path, { method, redirect: 'manual', headers: Object.fromEntries(Object.entries(all).filter((h): h is [string, string] => h[1] !== undefined)), body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await answer.text()
  return { status: answer.status, headers: answer.headers, text, json: answer.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : undefined }
}
const get = (path: string, more?: More) => send('GET', path, undefined, more)
const ask = async (query: string, variables?: object, more?: More) => (await send('POST', '/graphql', { query, variables }, more)).json
/** The request was wrong: it gets 501, and the fake remembers why. */
const wrong = async (request: Promise<{ status: number }>, why: string | RegExp) => {
  expect((await request).status).toBe(501)
  const problems = fake.problems()
  expect(problems).toHaveLength(1)
  expect(problems[0]).toMatch(why)
}
const pull = '/repos/parcels/api/pulls/12'
const A = sha('parcels/api 12 A')
const place = { commit_id: A, path: 'lines.txt', line: 30 }

const start = `mutation ($pull: ID!, $commit: GitObjectID, $body: String) { addPullRequestReview(input: { pullRequestId: $pull, commitOID: $commit, body: $body }) { pullRequestReview { id state commit { oid } } } }`
const fill = `mutation ($review: ID!, $line: Int) { addPullRequestReviewThread(input: { pullRequestReviewId: $review, path: "lines.txt", line: $line, body: "Why?" }) { thread { id line } } }`
const submit = `mutation ($review: ID!, $event: PullRequestReviewEvent!) { submitPullRequestReview(input: { pullRequestReviewId: $review, event: $event }) { pullRequestReview { state commit { oid } } } }`
const reviews = `{ repository(owner: "parcels", name: "api") { pullRequest(number: 12) { id headRefOid reviews(first: 10) { totalCount nodes { body state } } reviewThreads(first: 10) { totalCount nodes { line isOutdated originalLine viewerCanResolve } } } } }`
const read = async (more?: More) => (await ask(reviews, undefined, more)).data.repository.pullRequest
const begin = async (body = 'Good work') => (await ask(start, { pull: (await read()).id, commit: A, body })).data.addPullRequestReview.pullRequestReview.id as string

// What the fake refuses.

test('refuses an address or a method that is not in the description', async () => {
  await wrong(get('/repos/parcels/api/pulls/12/unknown'), 'no GET /repos/parcels/api/pulls/12/unknown')
  await wrong(send('PUT', `${pull}/merge`, {}), 'no PUT')
  await wrong(send('DELETE', pull), 'no DELETE')
})

test('refuses a missing field, an unknown field and a wrong value', async () => {
  await wrong(send('POST', `${pull}/comments`, { body: 'Why?', path: 'lines.txt', line: 30 }), 'the body misses "commit_id"')
  await wrong(send('POST', `${pull}/comments`, { ...place, body: 'Why?', colour: 'red' }), 'unknown field "colour"')
  await wrong(send('POST', `${pull}/comments`, { ...place, body: 'Why?', side: 'MIDDLE' }), /side is "MIDDLE", not one of LEFT, RIGHT/)
  await wrong(send('POST', `${pull}/comments`, { ...place, body: 'Why?', line: '30' }), 'line is string, not integer')
  await wrong(get(`${pull}/files?per_page=100&colour=red`), 'unknown part "colour"')
  await wrong(get(`${pull}/files?per_page=101`), 'from 1 to 100')
  await wrong(get('/repos/parcels/api/pulls/twelve'), 'pull_number is string')
  expect(fake.state.pulls[0].threads).toEqual([])
})

test('refuses a question with a field, an input or a value that is not in the schema', async () => {
  await wrong(send('POST', '/graphql', { query: '{ viewer { login colour } }' }), 'Cannot query field "colour"')
  await wrong(send('POST', '/graphql', { query: 'mutation { submitPullRequestReview(input: { event: LIKE }) { pullRequestReview { id } } }' }), /LIKE/)
  await wrong(send('POST', '/graphql', { query: 'mutation { addPullRequestReview(input: { body: "x" }) { pullRequestReview { id } } }' }), 'pullRequestId')
  await wrong(send('POST', '/graphql', { query: start, variables: { pull: 'PR_1', commit: 'main' } }), '"main" is not a GitObjectID')
  await wrong(send('POST', '/graphql', { query: '{ viewer { login }' }), 'Not a question')
  await wrong(send('POST', '/graphql', { query: '{ viewer { login } }', extra: 1 }), 'no field "extra"')
})

test('refuses its own answer when that does not fit the description', async () => {
  fake.change((s) => void Object.assign(s.pulls[0], { title: 12 }))
  await wrong(get(pull), 'title is integer, not string')
  fake.change((s) => void Object.assign(s.pulls[0], { title: 'Good again', mergeState: 'PURPLE' }))
  await wrong(send('POST', '/graphql', { query: '{ repository(owner: "parcels", name: "api") { pullRequest(number: 12) { mergeStateStatus } } }' }), 'PURPLE')
  // A status that GitHub does not name for this address.
  fake.change((s) => void s.faults.push({ match: 'GET /user', times: 1, act: 418 }, { match: 'GET /user', times: 1, act: 503, wait: 7 }))
  await wrong(get('/user'), 'GitHub never answers 418')
  const busy = await get('/user')
  expect([busy.status, busy.headers.get('retry-after')]).toEqual([503, '7'])
})

test('refuses a login of GitLab, and GitLab refuses one of GitHub', async () => {
  const gitlab = await createFakeOAuth(createFake({ 'a.ts': { new: 'a\n' } }).folder)
  try {
    const other = gitlab.mint()
    await wrong(get('/user', { login: other.access }), 'A login of another service came to GitHub')
    await wrong(send('POST', '/graphql', { query: '{ viewer { login } }' }, { login: other.access }), 'A login of another service came to GitHub')
    await wrong(send('POST', '/credentials/revoke', { credentials: [other.access] }, { login: '' }), 'A login of another service came to GitHub')
    const at = (login: string) => fetch(`${gitlab.url}/api/v4/user`, { headers: { Authorization: `Bearer ${login}` } }).then((a) => a.status)
    expect([await at(other.access), await at(token)]).toEqual([200, 401])
  } finally {
    await gitlab.close()
  }
})

test('refuses a mutation in a question that only reads', async () => {
  const id = (await read()).id
  await wrong(send('POST', '/graphql', { query: `query Look { viewer { login } } ${start.replace('mutation', 'mutation Write')}`, operationName: 'Look', variables: { pull: id } }), 'One question at a time')
  fake.onlyReads = true
  await wrong(send('POST', '/graphql', { query: start, variables: { pull: id } }), 'This only reads')
  await wrong(send('POST', '/repos/parcels/api/issues/12/comments', { body: 'Hello' }), 'This only reads')
  expect((await ask('{ viewer { login } }')).data.viewer.login).toBe('robin')
  expect(fake.state.pulls[0].reviews).toEqual([])
})

test('refuses a request without the name of the app, the version or the right kind of answer', async () => {
  await wrong(get('/user', { headers: { 'User-Agent': 'robin' } }), '"User-Agent" is robin, not cairn')
  await wrong(get('/user', { headers: { 'X-GitHub-Api-Version': '2022-11-28' } }), 'X-GitHub-Api-Version')
  await wrong(get('/user', { headers: { Accept: '*/*' } }), '"Accept" is */*')
})

test('a problem that no test looked at makes closing fail', async () => {
  const other = await createFakeGitHub()
  await fetch(`${other.url}/unknown`, { headers: common })
  await expect(other.close()).rejects.toThrow('no GET /unknown')
})

test('what is not measured yet is a problem until the test chooses', async () => {
  await wrong(send('POST', `${pull}/comments`, { ...place, body: 'Why?' }), 'Not measured yet (M1): lineCommentMakesReview')
  fake.choose({ lineCommentMakesReview: true })
  const answer = await send('POST', `${pull}/comments`, { ...place, body: 'Why?' })
  expect(answer).toMatchObject({ status: 201, json: { line: 30, user: { login: 'robin' } } })
  expect(answer.json.pull_request_review_id).toBe(fake.state.pulls[0].reviews[0].id)
})

// The rules of decision 10.

test('one pending review for each person, and nobody else sees it', async () => {
  const sam = { login: fake.mint(people.sam).access }
  const review = await begin()
  expect((await ask(fill, { review, line: 30 })).data.addPullRequestReviewThread.thread.line).toBe(30)
  const second = await ask(start, { pull: (await read()).id, commit: A })
  expect(second).toMatchObject({ data: { addPullRequestReview: null }, errors: [{ type: 'UNPROCESSABLE', path: ['addPullRequestReview'] }] })
  expect((await send('POST', `${pull}/reviews`, { commit_id: A })).status).toBe(422)

  expect(await read()).toMatchObject({ reviews: { totalCount: 1 }, reviewThreads: { totalCount: 1 } })
  expect(await read(sam)).toMatchObject({ reviews: { totalCount: 0 }, reviewThreads: { totalCount: 0 } })
  const asked = await ask('query ($id: ID!) { node(id: $id) { id } }', { id: review }, sam)
  expect(asked).toMatchObject({ data: { node: null }, errors: [{ type: 'NOT_FOUND' }] })

  fake.choose({ needsSummary: [] })
  await ask(submit, { review, event: 'COMMENT' })
  expect(await read(sam)).toMatchObject({ reviews: { totalCount: 1, nodes: [{ body: 'Good work', state: 'COMMENTED' }] }, reviewThreads: { totalCount: 1 } })
})

test('refuses a comment on a line outside the changes', async () => {
  fake.choose({ lineCommentMakesReview: true })
  const at = async (line: number, more = {}) => (await send('POST', `${pull}/comments`, { ...place, line, body: 'Why?', ...more })).status
  // The changes show three lines before and after line 30.
  expect([await at(26), await at(27), await at(33), await at(34)]).toEqual([422, 201, 201, 422])
  expect([await at(29, { start_line: 28, start_side: 'RIGHT' }), await at(29, { start_line: 5, start_side: 'RIGHT' })]).toEqual([201, 422])
  expect([await at(30, { side: 'LEFT' }), await at(30, { path: 'other.txt' })]).toEqual([201, 422])

  const review = await begin()
  await wrong(send('POST', '/graphql', { query: fill, variables: { review, line: 1 } }), 'Not measured yet (M3): refusedLine')
  fake.choose({ refusedLine: 'empty' })
  expect((await ask(fill, { review, line: 1 })).data.addPullRequestReviewThread.thread).toBeNull()
  fake.choose({ refusedLine: 'error' })
  expect((await ask(fill, { review, line: 1 })).errors[0].type).toBe('UNPROCESSABLE')
})

test('something private without cairn gives 404, and is not in a search', async () => {
  fake.add({ repo: 'parcels/depot', number: 5, title: 'A closed door' })
  fake.add({ repo: 'parcels/web', number: 7, title: 'Open for all' })
  const find = async () => (await ask('{ search(type: ISSUE, first: 50, query: "is:pr is:open archived:false review-requested:@me") { issueCount nodes { ... on PullRequest { number } } } }')).data.search.nodes.map((n: any) => n.number)
  expect((await get('/repos/parcels/depot/pulls/5')).status).toBe(404)
  expect(await ask('{ repository(owner: "parcels", name: "depot") { id } }')).toMatchObject({ data: { repository: null }, errors: [{ type: 'NOT_FOUND' }] })
  expect(await find()).toEqual([12, 7])
  expect((await get('/user/installations')).json).toMatchObject({ total_count: 1, installations: [{ account: { login: 'parcels' }, repository_selection: 'selected' }] })

  fake.change((s) => void (s.added.parcels = 'all'))
  expect((await get('/repos/parcels/depot/pulls/5')).status).toBe(200)
  expect(await find()).toEqual([12, 5, 7])
  // Somebody who is not in the project does not see it either.
  expect((await get('/repos/parcels/depot/pulls/5', { login: fake.mint(people.kim).access })).status).toBe(404)
})

test('finds a request through a team, and a request goes away after the review', async () => {
  fake.change((s) => void (s.pulls[0].asked = [{ team: 'parcels/reviewers' }]))
  const find = async (who: string, login?: string) => (await ask(`{ search(type: ISSUE, first: 50, query: "is:pr is:open archived:false ${who}") { nodes { ... on PullRequest { number reviewRequests(first: 5) { nodes { requestedReviewer { __typename } } } } } } }`, undefined, { login })).data.search.nodes
  expect(await find('review-requested:@me')).toEqual([{ number: 12, reviewRequests: { nodes: [{ requestedReviewer: { __typename: 'Team' } }] } }])
  expect(await find('author:@me', fake.mint(people.sam).access)).toHaveLength(1)
  await send('POST', `${pull}/reviews`, { commit_id: A, event: 'APPROVE' })
  expect(await find('review-requested:@me')).toEqual([])
  expect(await find('reviewed-by:@me -author:@me')).toHaveLength(1)
  await wrong(send('POST', '/graphql', { query: '{ search(type: ISSUE, first: 5, query: "label:red") { issueCount } }' }), 'does not know "label:red"')
})

const form = async (path: string, fields: Record<string, string>, headers = {}) => (await fetch(fake.url + path, { method: 'POST', headers: { 'User-Agent': 'cairn', Accept: 'application/json', ...headers }, body: new URLSearchParams(fields) })).json()
const waiting = (device: string) => form('/login/oauth/access_token', { client_id: testClient, device_code: device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
const renew = (refresh: string) => form('/login/oauth/access_token', { client_id: testClient, grant_type: 'refresh_token', refresh_token: refresh })

test('signs in with a code, and says why it does not', async () => {
  const code = await form('/login/device/code', { client_id: testClient })
  expect(code).toMatchObject({ verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 })
  expect((await waiting(code.device_code)).error).toBe('slow_down')
  fake.pass(10)
  expect((await waiting(code.device_code)).error).toBe('authorization_pending')
  fake.browser = people.kim
  fake.type(code.user_code)
  fake.pass(10)
  const login = await waiting(code.device_code)
  expect(login).toMatchObject({ expires_in: 28800, token_type: 'bearer', scope: '' })
  expect((await get('/user', { login: login.access_token })).json.login).toBe('kim')

  const refused = await form('/login/device/code', { client_id: testClient })
  fake.type(refused.user_code, false)
  fake.pass(5)
  expect((await waiting(refused.device_code)).error).toBe('access_denied')
  const late = await form('/login/device/code', { client_id: testClient })
  fake.pass(901)
  expect((await waiting(late.device_code)).error).toBe('expired_token')
  fake.noCodes = true
  expect((await form('/login/device/code', { client_id: testClient })).error).toBe('device_flow_disabled')
  await form('/login/oauth/access_token', { client_id: testClient, client_secret: 'x' })
  expect(fake.problems()).toEqual(['cairn has no secret'])
  // Nothing of the sign-in stands in the log.
  expect(readFileSync(join(fake.folder, 'log'), 'utf8')).not.toContain('SECRET')
})

test('a login ends after 8 hours, and a renewal token works once', async () => {
  const old = fake.mint()
  fake.pass(8 * 3600)
  expect((await get('/user', { login: old.access })).status).toBe(401)
  const next = await renew(old.refresh)
  expect((await get('/user', { login: next.access_token })).status).toBe(200)
  expect((await renew(old.refresh)).error).toBe('bad_refresh_token')
  const again = await renew(next.refresh_token)
  // GitHub says this about both old tokens.
  expect((await get('/user', { login: next.access_token })).status).toBe(401)
  fake.oldAccessWorks = true
  expect((await get('/user', { login: next.access_token })).status).toBe(200)
  fake.oldAccessWorks = false
  fake.pass(200 * 24 * 3600)
  expect((await renew(again.refresh_token)).error).toBe('bad_refresh_token')
})

test('ends a login without a login', async () => {
  const { access, refresh } = fake.mint()
  await wrong(send('POST', '/credentials/revoke', { credentials: [access] }, { login: '' }), 'Not measured yet (M7)')
  expect((await send('POST', '/credentials/revoke', { credentials: [access, refresh] }, { login: '' })).status).toBe(202)
  expect((await get('/user', { login: access })).status).toBe(401)
  expect((await renew(refresh)).error).toBe('bad_refresh_token')
})

test('gives a login that never ends when the app is set that way', async () => {
  fake.neverEnds = true
  const code = await form('/login/device/code', { client_id: testClient })
  fake.type(code.user_code)
  fake.pass(5)
  const login = await waiting(code.device_code)
  expect(Object.keys(login).sort()).toEqual(['access_token', 'scope', 'token_type'])
  fake.pass(200 * 24 * 3600)
  expect((await get('/user', { login: login.access_token })).status).toBe(200)
  expect((await renew('')).error).toBe('bad_refresh_token')
  expect(fake.live()).toEqual([login.access_token])
  expect((await send('POST', '/credentials/revoke', { credentials: [login.access_token] }, { login: '' })).status).toBe(202)
  expect((await get('/user', { login: login.access_token })).status).toBe(401)
  expect(fake.live()).toEqual([])
})

test('refuses an approval of the author', async () => {
  const sam = { login: fake.mint(people.sam).access }
  expect((await send('POST', `${pull}/reviews`, { commit_id: A, event: 'APPROVE' }, sam)).status).toBe(422)
  expect((await send('POST', `${pull}/reviews`, { commit_id: A, event: 'REQUEST_CHANGES', body: 'No' }, sam)).status).toBe(422)
  expect((await send('POST', `${pull}/reviews`, { commit_id: A, event: 'COMMENT', body: 'Look' }, sam)).status).toBe(200)
  // REST says that these two need a text.
  expect((await send('POST', `${pull}/reviews`, { commit_id: A, event: 'COMMENT' })).status).toBe(422)
})

test('a push comes between two requests', async () => {
  fake.choose({ lineCommentMakesReview: true })
  await send('POST', `${pull}/comments`, { ...place, body: 'Stays' })
  await send('POST', `${pull}/comments`, { ...place, line: 32, body: 'Changes' })
  const files: Files = { 'lines.txt': { old: sixty(), new: 'new\n' + sixty({ 30: 'line 30, changed', 32: 'other' }) } }
  fake.before('submitPullRequestReview', () => void fake.push('B', files))
  const review = await begin()
  await wrong(send('POST', '/graphql', { query: submit, variables: { review, event: 'APPROVE' } }), 'Not measured yet (M2): commitAfterPush')
  fake.choose({ commitAfterPush: 'read' })
  expect((await ask(submit, { review, event: 'APPROVE' })).data.submitPullRequestReview.pullRequestReview).toEqual({ state: 'APPROVED', commit: { oid: A } })
  const now = await read()
  expect(now.headRefOid).toBe(sha('parcels/api 12 B'))
  expect(now.reviewThreads.nodes).toMatchObject([{ line: 31, isOutdated: false }, { line: null, isOutdated: true, originalLine: 32 }])
})

test('an answer has errors beside a part of the data', async () => {
  fake.breakField('PullRequest.reviews')
  const answer = await ask(reviews)
  expect(answer.data.repository.pullRequest).toMatchObject({ headRefOid: A, reviews: null })
  expect(answer.errors).toMatchObject([{ path: ['repository', 'pullRequest', 'reviews'] }])
  expect((await ask(reviews)).errors).toBeUndefined()
})

test('loses, drops or cuts an answer once', async () => {
  const fault = (act: 'lose' | 'drop' | 'cut') => fake.change((s) => void s.faults.push({ match: '/issues/12/comments', times: 1, act }))
  const say = (body: string) => send('POST', '/repos/parcels/api/issues/12/comments', { body })
  const there = () => fake.state.pulls[0].comments.map((c) => c.body)
  fault('lose')
  await expect(say('lost')).rejects.toThrow()
  fault('drop')
  await expect(say('dropped')).rejects.toThrow()
  expect((await say('good')).status).toBe(201)
  expect(there()).toEqual(['lost', 'good'])
  fault('cut')
  await expect(say('cut')).rejects.toThrow()
  await expect(get('/user')).rejects.toThrow()
  expect(there()).toEqual(['lost', 'good', 'cut'])
  expect(fake.writes().map((l) => [l.user, l.body.body])).toEqual([['robin', 'lost'], ['robin', 'dropped'], ['robin', 'good'], ['robin', 'cut']])
})

// Reading.

test('gives files, commits and texts in pages, and compares versions', async () => {
  const many: Files = Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`src/${String(i).padStart(3, '0')}.ts`, { new: `${i}\n` }]))
  fake.add({ number: 13, files: { ...many, 'large.txt': { old: 'a\n', new: 'b\n', silent: true }, 'photo.png': { new: 'base64:AAEC' }, 'new.txt': { old: 'same\n', new: 'same\n', from: 'old.txt' } } })
  const first = await get('/repos/parcels/api/pulls/13/files?per_page=100')
  expect(first.json).toHaveLength(100)
  expect(first.headers.get('link')).toContain('page=2')
  const last = await get('/repos/parcels/api/pulls/13/files?per_page=100&page=4')
  expect(last.headers.get('link')).toBeNull()
  expect(last.json.map((f: any) => [f.filename, f.status, 'patch' in f])).toEqual([['src/300.ts', 'added', true], ['large.txt', 'modified', false], ['photo.png', 'added', false], ['new.txt', 'renamed', false]])

  const B = fake.push('B', { 'lines.txt': { old: sixty(), new: sixty({ 30: 'again' }) } })
  const raw = { headers: { Accept: 'application/vnd.github.raw+json' } }
  expect((await get(`/repos/parcels/api/contents/lines.txt?ref=${B}`, raw)).text).toBe(sixty({ 30: 'again' }))
  const whole = (await get(`/repos/parcels/api/compare/main...${B}`)).json
  expect(whole).toMatchObject({ total_commits: 2, merge_base_commit: { sha: sha('parcels/api 12 base') } })
  const since = (await get(`/repos/parcels/api/compare/${A}...${B}`)).json
  expect(since).toMatchObject({ status: 'ahead', total_commits: 1, merge_base_commit: { sha: A } })
  expect(since.files.map((f: any) => [f.filename, f.status])).toEqual([['lines.txt', 'modified'], ['src/retry.ts', 'removed']])

  const C = fake.push('C', { 'lines.txt': { old: sixty(), new: sixty({ 30: 'force' }) } }, { force: true })
  fake.choose({ replacedCommit: 'gone' })
  expect((await get(`/repos/parcels/api/compare/${B}...${C}`)).status).toBe(404)
  fake.choose({ replacedCommit: 'kept' })
  expect((await get(`/repos/parcels/api/compare/${B}...${C}`)).json.status).toBe('diverged')
  const pushes = await ask('{ repository(owner: "parcels", name: "api") { pullRequest(number: 12) { timelineItems(first: 5, itemTypes: [HEAD_REF_FORCE_PUSHED_EVENT]) { nodes { ... on HeadRefForcePushedEvent { beforeCommit { oid } } } } } } }')
  expect(pushes.data.repository.pullRequest.timelineItems.nodes).toEqual([{ beforeCommit: { oid: B } }])
})

test('gives texts and checks with one question, and a log on another host', async () => {
  fake.change((s) => {
    s.runs[A] = [{ id: 71, name: 'Build and test', status: 'completed', conclusion: 'failure', jobs: [{ id: 81, name: 'unit', status: 'completed', conclusion: 'failure', log: 'it broke\n' }, { id: 82, name: 'lint', status: 'completed', conclusion: 'success' }] }]
    s.others[A] = [{ context: 'depot/scan', state: 'SUCCESS' }]
    s.cutAbove = 10
  })
  const { data } = await ask(`{ repository(owner: "parcels", name: "api") { object(expression: "${A}:lines.txt") { ... on Blob { text isTruncated isBinary } } pullRequest(number: 12) { commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 50) { nodes { ... on CheckRun { name conclusion } ... on StatusContext { context } } } } } } } } } }`)
  expect(data.repository.object).toEqual({ text: 'line 1\nlin', isTruncated: true, isBinary: false })
  expect(data.repository.pullRequest.commits.nodes[0].commit.statusCheckRollup).toEqual({ state: 'FAILURE', contexts: { nodes: [{ name: 'unit', conclusion: 'FAILURE' }, { name: 'lint', conclusion: 'SUCCESS' }, { context: 'depot/scan' }] } })
  expect((await get(`/repos/parcels/api/actions/runs?head_sha=${A}`)).json.workflow_runs).toHaveLength(1)
  expect((await get('/repos/parcels/api/actions/runs/71/jobs')).json.jobs.map((j: any) => j.name)).toEqual(['unit', 'lint'])
  const log = await get('/repos/parcels/api/actions/jobs/81/logs')
  expect(log.status).toBe(302)
  const to = log.headers.get('location')!.slice(fake.url.length)
  await wrong(get(to), 'It never gets a login')
  expect((await get(to, { login: '' })).text).toBe('it broke\n')
})

test('counts the points of a question as GitHub does', async () => {
  const pulls = 'nodes { ... on PullRequest { statusCheckRollup { state } reviewThreads(first: 50) { nodes { isResolved } } reviewRequests(first: 20) { totalCount } } }'
  const list = ['a', 'b', 'c'].map((name) => `${name}: search(type: ISSUE, first: 50, query: "is:pr") { ${pulls} }`).join(' ')
  // Decision 4 of the design: (3 + 300) / 100.
  expect(costOf(`{ ${list} }`)).toEqual({ points: 3, nodes: 150 + 150 * 50 + 150 * 20 })
  expect(() => costOf('{ search(type: ISSUE, first: 101, query: "x") { issueCount } }')).toThrow('from 1 to 100')
  await wrong(send('POST', '/graphql', { query: '{ search(type: ISSUE, query: "is:pr") { issueCount } }' }), 'needs "first" or "last"')

  fake.change((s) => void (s.limits = { rest: 1, graphql: 1 }))
  const first = await get('/user')
  expect([first.status, first.headers.get('x-ratelimit-remaining')]).toEqual([200, '0'])
  expect((await get('/user')).status).toBe(403)
  expect((await ask('{ rateLimit { cost remaining } }')).data.rateLimit).toEqual({ cost: 1, remaining: 0 })
  expect((await ask('{ viewer { login } }')).errors[0].type).toBe('RATE_LIMITED')
  expect((await get('/user', { login: fake.mint(people.sam).access })).status).toBe(200)
  fake.pass(3600)
  expect((await get('/user')).status).toBe(200)
})

// What the fake checks against.

test('the stored parts of GitHub have a date and a licence, and are what the script makes', () => {
  const at = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8')
  const api = JSON.parse(at('github-api.json'))
  expect(api.date).toMatch(/^\d{4}-\d\d-\d\d$/)
  expect(api.licence[0]).toBe('MIT License')
  expect(Object.keys(api.requests)).toEqual(Object.keys(requests))
  const text = at('github-schema.graphql')
  expect(text).toMatch(/^# Date: \d{4}-\d\d-\d\d$/m)
  expect(text).toMatch(/^# MIT License$/m)
  // Taking the parts of the parts changes nothing. So nobody changed the file by hand, and nothing is in it that cairn does not use.
  expect(schemaParts(text)).toBe(text.replace(/^#.*\n/gm, '').trimStart())
})
