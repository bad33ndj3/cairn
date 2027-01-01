import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createFakeGitHub, people, sixty, testClient, type FakeGitHub, type Unmeasured } from './fake-github'
import { connect, measure, planOf, usage, type Plan, type Tools } from './measure-github'

let fake: FakeGitHub
let lines: string[]
const link = (repo: string, number: number) => `https://github.com/${repo}/pull/${number}`
const words = ['--client', testClient, '--as', 'robin', '--private', link('parcels/depot', 5), '--public', link('parcels/web', 7)]
const plan = planOf(words)
const guess: Unmeasured = {
  sendNowWhilePending: 'refused', failedStartLeaves: false, lineCommentMakesReview: true, commitAfterPush: 'read', replacedCommit: 'kept', refusedLine: 'error',
  oneRefused: 'others stay', needsSummary: ['REQUEST_CHANGES'], writeWithoutApp: false, revokeEnds: 'one', generalWhilePending: 'sent', latestIsPending: false,
}

beforeEach(async () => {
  fake = await createFakeGitHub()
  lines = []
  closed = 'parcels/depot'
  fake.add({ repo: 'parcels/depot', number: 5, title: 'A private title' })
  fake.add({ repo: 'parcels/web', number: 7, title: 'A public title', asked: [{ team: 'parcels/reviewers' }] })
  fake.choose(guess)
})
afterEach(() => fake.close())

const changed = { 30: 'line 30, changed' }
/** The private repository of this test. */
let closed: string
const push = (name: string, change: Record<number, string>, force = false) => fake.push(name, { 'lines.txt': { old: sixty(), new: sixty({ ...changed, ...change }) } }, { repo: closed, number: 5, force })
/** The person at the keyboard. They do what the script says. Time goes by without waiting, and nothing but the fake is on the other side. */
const person = (more: Partial<Tools> & { allow?: boolean | 'nobody' } = {}): Tools => ({
  web: fake.url, api: fake.url,
  fetch: (to, how) => {
    if (!String(to).startsWith('http://127.0.0.1:')) throw new Error('This test went to the network')
    return fetch(to, how)
  },
  wait: async (time) => fake.pass(time / 1000),
  print: (line) => {
    lines.push(line)
    const code = /Type this code: (\S+)/.exec(line)?.[1]
    if (code && more.allow !== 'nobody') fake.type(code, more.allow ?? true)
    if (line.includes('push a commit to the PRIVATE')) push('B', { 50: 'other' })
    if (line.includes('replace the commits of the PRIVATE')) push('C', { 50: 'other' }, true)
  },
  ask: async () => 'y',
  ...more,
})
const script = join(import.meta.dirname, 'measure-github.ts')
const lost = 'CLEAN UP YOURSELF: an answer about a login got lost, so there can be a login that this script cannot end.'
const isToken = (to: unknown) => String(to).endsWith('/login/oauth/access_token')
const said = () => lines.join('\n')
const run = (more?: Parameters<typeof person>[0], what: Partial<Plan> = {}) => measure({ ...plan, ...what }, person(more))
const addCairn = () => fake.change((s) => void (s.added.parcels = ['parcels/api', 'parcels/depot']))
const row = (result: Awaited<ReturnType<typeof measure>>, name: string) => result.results.find((r) => r.name === name)?.text
/** No token, no name of a person, a repository or a team, and no title. */
const clean = () => {
  for (const secret of fake.secrets) expect(said()).not.toContain(secret)
  expect(said()).not.toMatch(/robin|\bsam\b|parcels|depot|private title|public title|gh[ur]_/i)
  expect(said()).not.toMatch(/SECRET/)
}
/** Nothing waits, and every login of the script ended. */
const tidy = () => {
  expect(fake.state.pulls.flatMap((p) => p.reviews).filter((r) => r.state === 'PENDING')).toEqual([])
  expect(fake.revoked.length).toBeGreaterThan(0)
  expect(fake.live()).toEqual([])
}

test('measures everything in two runs, only in the two repositories', async () => {
  const first = await run()
  expect(said()).not.toContain('STOPPED')
  expect(first).toMatchObject({ good: true, added: false })
  expect(first.results.map((r) => r.name)).toEqual(['M6', 'M5'])
  // Decision 4 of the design counts on 3 points.
  expect(row(first, 'M6')).toContain('It costs 3 points.')
  expect(row(first, 'M6')).toContain('finds a request through a team (public): yes')
  expect(row(first, 'M6')).toContain('Asking for the private pull request before cairn is added: no (200 NOT_FOUND, not found).')
  expect(row(first, 'M6')).toContain('in the list before cairn is added: no')
  expect(row(first, 'M5')).toContain('A general comment: no (403, the app may not do this)')
  expect(said()).toContain('NEXT: add the app to the private repository only.')
  expect(fake.writes().every((w) => w.path === '/graphql' || w.path.startsWith('/repos/parcels/web/'))).toBe(true)

  addCairn()
  const second = await run()
  expect(said()).not.toContain('STOPPED')
  expect(second.results.map((r) => r.name)).toEqual(['M6', 'M1', 'M3', 'M4', 'M5', 'M2', 'M7'])
  expect(row(second, 'M1')).toContain('A second review with REST: no (422, only one review can wait)')
  expect(row(second, 'M1')).toContain('Starting with a commit that is not there: no (200 UNPROCESSABLE, something with the commit). A review waits after that: no.')
  expect(row(second, 'M1')).toContain('"Send now" on a line while one waits: no (422')
  expect(row(second, 'M2')).toContain('APPROVE after a push, for a review that started before it: yes (200). GitHub keeps the commit that was read.')
  expect(row(second, 'M2')).toContain('Its comment stands on line 30 (first 30), outdated: no, on the newest commit, first on the commit that was read.')
  expect(row(second, 'M2')).toContain('The first commit that was replaced: comparing yes (200)')
  expect(row(second, 'M3')).toContain('One line after that: no (200 UNPROCESSABLE, something with the line)')
  expect(row(second, 'M3')).toContain('After it, 2 of the 3 are there.')
  expect(row(second, 'M4')).toBe('COMMENT with a comment and without a summary: yes (200). REQUEST_CHANGES with a comment and without a summary: no (200 UNPROCESSABLE, a text is needed). APPROVE with a comment and without a summary: yes (200).')
  expect(row(second, 'M5')).toContain('"viewerCanResolve": yes. Resolving: yes (200)')
  expect(row(second, 'M7')).toContain('Renewing without a secret: yes. ')
  expect(row(second, 'M7')).toContain('The access token from before renewing still works: no (401, this login is not good).')
  expect(row(second, 'M7')).toContain('The old renewal token works again: no (bad_refresh_token)')
  expect(row(second, 'M7')).toContain('Renewing still works after that: yes')
  clean()
  tidy()

  // Every request that wrote was for one of the two, and pull request 12 of the third repository is as it was.
  expect(fake.writes().filter((w) => w.path !== '/graphql').map((w) => w.path.split('/').slice(2, 4).join('/')).filter((repo) => !['parcels/web', 'parcels/depot'].includes(repo))).toEqual([])
  const other = fake.state.pulls.find((p) => p.repo === 'parcels/api')!
  expect([other.comments, other.threads, other.reviews]).toEqual([[], [], []])
})

test('sees it when GitHub works in another way', async () => {
  addCairn()
  fake.choose({ sendNowWhilePending: 'joins', failedStartLeaves: true, lineCommentMakesReview: false, commitAfterPush: 'newest', replacedCommit: 'gone', refusedLine: 'empty', oneRefused: 'nothing stays', needsSummary: [], revokeEnds: 'pair', generalWhilePending: 'refused', latestIsPending: true })
  fake.oldAccessWorks = true
  const result = await run()
  expect(said()).not.toContain('STOPPED')
  expect(row(result, 'M1')).toContain('One comment on a line makes a review of its own: no')
  expect(row(result, 'M1')).toContain('but it joined the one that waits')
  expect(row(result, 'M1')).toMatch(/line 100000: no .* A review waits after that: yes/)
  expect(row(result, 'M1')).toContain('"viewerLatestReview" gives the one that waits: yes')
  expect(row(result, 'M1')).toContain('A general comment while one waits: no (422')
  expect(row(result, 'M7')).toContain('The access token from before renewing still works: yes')
  expect(row(result, 'M2')).toContain('GitHub keeps the newest commit')
  expect(row(result, 'M2')).toContain('comparing no (404')
  expect(row(result, 'M3')).toContain('One line after that: no, without an error')
  expect(row(result, 'M3')).toContain('After it, 0 of the 3 are there.')
  expect(row(result, 'M7')).toContain('Renewing still works after that: no (bad_refresh_token)')
  clean()
  tidy()
})

test('without a login it stops before the first request that writes', async () => {
  addCairn()
  await run({ allow: false })
  expect(said()).toContain('STOPPED. You refused it in the browser. Nothing was written.')
  await run({ allow: 'nobody' })
  expect(said()).toContain('STOPPED. The code is too old. Nothing was written.')
  fake.noCodes = true
  await run()
  expect(said()).toContain('turn on "Enable Device Flow"')
  expect(said()).not.toContain('--only')
  expect(fake.log().every((l) => l.kind === 'login')).toBe(true)
  expect(fake.writes()).toEqual([])
  clean()
})

test('stops before it writes when the account, a repository or a waiting review is not as it should be', async () => {
  addCairn()
  fake.browser = people.sam
  await run()
  expect(said()).toContain('The browser gave another account than the one after --as.')
  fake.browser = people.robin
  await run({}, { public: { repo: 'parcels/depot', number: 5 } })
  expect(said()).toContain('The repository after --public is private.')
  fake.change((s) => void (s.added.parcels = 'all'))
  await run()
  expect(said()).toContain('The app is added to the public repository.')
  addCairn()
  fake.change((s) => void s.pulls.find((p) => p.number === 5)!.reviews.push({ id: 9, author: 'robin', body: 'My own', state: 'PENDING', commit: s.pulls.find((p) => p.number === 5)!.commits[0], at: new Date().toISOString() }))
  await run()
  expect(said()).toContain('has a review in one of the pull requests that is not sent. This script does not touch it.')
  expect(fake.state.pulls.find((p) => p.number === 5)!.reviews).toHaveLength(1)
  expect(fake.writes()).toEqual([])
  expect(fake.live()).toEqual([])
  clean()
})

test('a wrong number is not taken for the first run, and another refusal does not stop it', async () => {
  // Without cairn, GitHub can refuse in a way that this script does not know. That is a result.
  const { fetch: real } = person()
  const first = await run({
    fetch: async (to, how) => (String(how?.body).includes('"name":"depot"') ? Response.json({ data: { repository: null }, errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible by integration' }] }) : real(to, how)),
  }, { only: ['M6'] })
  expect(first).toMatchObject({ good: true, added: false })
  expect(said()).toContain('Asking for the private pull request before cairn is added: no (200 FORBIDDEN, the app may not do this).')

  addCairn()
  await run({}, { private: { repo: 'parcels/depot', number: 99 } })
  expect(said()).toContain('STOPPED. GitHub did not give the private pull request: no (200 NOT_FOUND, not found). Is the number in the link right?')
  expect(fake.writes()).toEqual([])
  clean()
  tidy()
})

test('never writes in a third repository', async () => {
  expect(() => planOf([...words, '--public', link('parcels/api', 12)])).toThrow('no third one')
  expect(() => planOf([...words, link('parcels/api', 12)])).toThrow('no third one')

  const github = connect(['parcels/depot', 'parcels/web'], person())
  await expect(github.post('parcels/web', '/issues/7/comments', { body: 'x' })).rejects.toThrow('There is no login')
  github.use(fake.mint())
  await expect(github.post('parcels/api', '/issues/12/comments', { body: 'x' })).rejects.toThrow('not in the command')
  await expect(github.post('parcels/web', '/../api/issues/12/comments', { body: 'x' })).rejects.toThrow('does not know that address')
  const { found } = await github.look('parcels/api', 'pullRequest(number: 12) { id }')
  const start = 'addPullRequestReview(input: { pullRequestId: $pull }) { pullRequestReview { id } }'
  // Reading the third repository is possible. Writing with its id is not, also not under the name of a good one.
  await expect(github.change('parcels/api', start, { pull: found.pullRequest.id })).rejects.toThrow('not in the command')
  await expect(github.change('parcels/web', start, { pull: found.pullRequest.id })).rejects.toThrow('somewhere else than in the two repositories')
  await expect(github.change('parcels/web', start.replace('$pull', '"PR_1"'), {})).rejects.toThrow('somewhere else than in the two repositories')
  await expect(github.ask(`mutation { ${start} }`)).rejects.toThrow('should only read')
  expect(fake.writes()).toEqual([])
  expect(() => connect([], { ...person(), api: 'https://example.com' })).toThrow('only talks to GitHub')
})

test('an error halfway: it stops, cleans up and says what to do', async () => {
  addCairn()
  // The start arrives and its answer gets lost, so a review waits that the script does not know.
  fake.before('addPullRequestReview', () => fake.change((s) => void s.faults.push({ match: 'addPullRequestReview', times: 1, act: 'lose' })))
  const lost = await run()
  expect(lost).toMatchObject({ good: false })
  expect(lost.results.map((r) => r.name)).toEqual(['M6'])
  expect(said()).toContain('STOPPED. GitHub did not answer.')
  expect(said()).toContain('--only M1,M2,M3,M4,M5,M7')
  expect(said()).toContain('GitHub took the request to end every login that this script has.')
  tidy()

  // GitHub does not work, and names somebody in its words.
  lines = []
  fake.change((s) => void s.faults.push({ match: 'addPullRequestReviewThread', times: 1, act: 500 }))
  await run({}, { only: ['M4'] })
  expect(said()).toContain('STOPPED. This did not work: a comment on line 30. GitHub said no (500')
  tidy()

  // And then the rest works.
  lines = []
  expect((await run({}, { only: ['M4'] })).results.map((r) => r.name)).toEqual(['M4'])
  clean()
})

test('says it when it cannot clean up', async () => {
  addCairn()
  fake.change((s) => void s.faults.push({ match: 'addPullRequestReviewThread', times: 1, act: 'cut' }))
  await run({}, { only: ['M3'] })
  expect(said()).toContain('CLEAN UP YOURSELF: in the private pull request there may be a review that is not sent.')
  expect(said()).toContain('CLEAN UP YOURSELF: GitHub did not end the login.')
  clean()
})

test('says it when a login got lost on its way', async () => {
  addCairn()
  let asked = 0
  fake.before('GET /user', () => fake.change((s) => void s.faults.push({ match: '/login/oauth/access_token', times: 1, act: 'lose' })))
  await run({ ask: async () => (asked++, 'y') }, { only: ['M7'] })
  expect(asked).toBe(2)
  expect(said()).toContain(lost)
  clean()
})

test('a login that never ends is ended, and the person hears which setting is wrong', async () => {
  addCairn()
  fake.neverEnds = true
  await run()
  expect(said()).toContain('STOPPED. The app gives logins that never end.')
  expect(said()).toContain('"Expire user authorization tokens"')
  expect(said()).toContain('GitHub took the request to end every login that this script has.')
  expect(fake.writes()).toEqual([])
  clean()
  tidy()

  // The same when a renewal gives one.
  fake.neverEnds = false
  lines = []
  fake.before('GET /user', () => void (fake.neverEnds = true))
  const result = await run({}, { only: ['M7'] })
  expect(result.results).toEqual([])
  expect(said()).toContain('STOPPED. The app gives logins that never end.')
  clean()
  tidy()
})

/** M7 asks for a login five times: signing in, renewing, renewing with the old token, after revoking one token, and after revoking both. */
const asks = [0, 1, 2, 3, 4].flatMap((n) => (['breaks off', 'is not whole', 'is a page of an error'] as const).map((how) => ({ n, how })))
test.each(asks)('says it when answer $n about a login $how, and ends what came in', async ({ n, how }) => {
  addCairn()
  const { fetch: real } = person()
  const came: string[] = []
  let at = 0
  const result = await run({
    fetch: async (to, init) => {
      const answer = await real(to, init)
      if (!isToken(to) || at++ !== n) return answer
      const whole = await answer.text()
      const half = whole.slice(0, whole.length / 2)
      const access = /"access_token":"([^"]+)"/.exec(half)?.[1]
      if (how === 'is a page of an error') return new Response('<html>Unicorn!</html>', { status: 502 })
      if (access) came.push(access)
      if (how === 'is not whole') return new Response(half)
      let first = true
      return new Response(new ReadableStream({
        pull: (to) => {
          if (first) to.enqueue(new TextEncoder().encode(half))
          else to.error(new TypeError('terminated'))
          first = false
        },
      }, { highWaterMark: 0 }))
    },
  }, { only: ['M7'] })
  expect(at).toBe(n + 1)
  expect(result).toMatchObject({ good: false, results: [] })
  expect(said()).toContain('STOPPED.')
  expect(said()).toContain(lost)
  expect(said()).toContain('"Authorized GitHub Apps", and revoke the test app')
  expect(fake.revoked).toEqual(expect.arrayContaining(came))
  if (how !== 'is a page of an error') expect(came).toHaveLength([0, 1, 3].includes(n) ? 1 : 0)
  // The second token of the answer that got lost. This is why the person must do something.
  if ([0, 1, 3].includes(n)) expect(fake.live()).not.toEqual([])
  clean()
})

/** The person, with a GitHub that gives this text in place of the answers that `when` picks. */
const instead = (when: (to: string, body: string) => boolean, change: (text: string) => string): Partial<Tools> => {
  const { fetch: real } = person()
  return {
    fetch: async (to, how) => {
      const answer = await real(to, how)
      return when(String(to), String(how?.body)) ? new Response(change(await answer.text()), { status: answer.status }) : answer
    },
  }
}

test('a code of GitHub that is not in its list is never printed, because it can be a name', async () => {
  addCairn()
  const strange = 'a code that this script does not know'
  await run(instead((to) => isToken(to), () => '{"error":"robin"}'))
  expect(said()).toContain(`STOPPED. GitHub does not give a login for this code: no (200, ${strange}). Nothing was written.`)
  const renewed = await run(instead((to, body) => isToken(to) && body.includes('grant_type=refresh_token'), () => '{"error":"parcels"}'), { only: ['M7'] })
  expect(row(renewed, 'M7')).toContain(`Renewing without a secret: no (200, ${strange}).`)
  await run(instead((_, body) => body.includes('addPullRequestReview('), () => '{"errors":[{"type":"PARCELS","message":"x"}]}'), { only: ['M4'] })
  expect(said()).toContain(`GitHub said no (200, ${strange}, words that this script does not know).`)
  clean()
})

test.each(['robin', 'robin-parcels', 'ROBIN-SAM', 'WDJB-MJHT1', 'WDJBMJHT'])('does not print %s as the code to type', async (code) => {
  await run({ allow: 'nobody', ...instead((to) => to.endsWith('/login/device/code'), (text) => JSON.stringify({ ...JSON.parse(text), user_code: code })) })
  expect(said()).toContain('3. Type this code: (GitHub gave a strange code. Stop with Ctrl+C.)')
  expect(said()).not.toContain(code)
})

test('a number of GitHub that is not a number is never printed', async () => {
  addCairn()
  const result = await run(instead((to) => to.endsWith('/graphql'), (text) => text.replace(/"(totalCount|cost|line|originalLine)":\d+/g, '"$1":"robin"')), { only: ['M6', 'M3', 'M2'] })
  expect(result.good).toBe(true)
  expect(row(result, 'M6')).toContain('It costs an unknown number of points.')
  expect(row(result, 'M3')).toContain('After it, an unknown number of the 3 are there.')
  expect(row(result, 'M2')).toContain('Its comment stands on line an unknown number (first an unknown number)')
  clean()
})

test.each(['{}', '[]', '"text"', '{"error":""}', '{"access_token":5,"refresh_token":6}'])('an answer about the login that is only %s can hide a login', async (text) => {
  addCairn()
  for (const grant of ['device_code', 'refresh_token']) {
    lines = []
    const result = await run(instead((to, body) => isToken(to) && new RegExp(`grant_type=[^&]*${grant}`).test(body), () => text), { only: ['M7'] })
    expect(result.results).toEqual([])
    expect(said()).toContain('STOPPED. GitHub gave an answer about the login that this script cannot read (200).')
    expect(said()).toContain(lost)
    clean()
  }
})

test('does not say that a login got lost when the request never left', async () => {
  addCairn()
  let stopped = false
  const { print } = person()
  const stopAt = (words: string) => run({ stopped: () => stopped, print: (line) => (print(line), (stopped ||= line.includes(words))) }, { only: ['M7'] })
  await stopAt('Type this code')
  expect(said()).toContain('STOPPED. You stopped it.')
  expect(said()).not.toContain('CLEAN UP')
  expect(fake.log().map((l) => l.path)).toEqual(['/login/device/code'])

  stopped = false
  await stopAt('M7: the login')
  expect(said().match(/STOPPED\. You stopped it\./g)).toHaveLength(2)
  expect(said()).not.toContain('CLEAN UP')
  tidy()

  // The connection is gone, so nothing listens.
  const { fetch: real } = person()
  const gone = await createFakeGitHub()
  await gone.close()
  await run({ fetch: (to, how) => (isToken(to) ? fetch(gone.url, how) : real(to, how)) })
  expect(said()).toContain('STOPPED. GitHub did not answer.')
  expect(said()).not.toContain('CLEAN UP')
  clean()
})

test('says the same, whatever the names of the repositories are', async () => {
  // Words that the script uses itself. Its text stays readable, and shows nothing of the names.
  const both = async (depot: string, web: string) => {
    lines = []
    const repos = { private: { repo: depot, number: 5 }, public: { repo: web, number: 7 } }
    await run({}, repos)
    fake.change((s) => void (s.added[depot.split('/')[0]] = [depot]))
    await run({}, repos)
    expect(said()).not.toContain('STOPPED')
    return said().replace(/Type this code: .*/g, 'Type this code: …')
  }
  const normal = await both('parcels/depot', 'parcels/web')
  clean()
  await fake.close()
  fake = await createFakeGitHub()
  fake.choose(guess)
  fake.change((s) => {
    s.repos['review/private'] = { ...s.repos['parcels/depot'], id: 21 }
    s.repos['review/public'] = { ...s.repos['parcels/web'], id: 22 }
    s.teams['review/line'] = ['robin']
  })
  fake.add({ repo: 'review/private', number: 5, title: 'the' })
  fake.add({ repo: 'review/public', number: 7, title: 'commit', asked: [{ team: 'review/line' }] })
  closed = 'review/private'
  expect(await both('review/private', 'review/public')).toBe(normal)
  expect(normal).toContain('NOW YOU: push a commit to the PRIVATE pull request.')
})

test('goes on with cleaning up when it cannot print anymore', async () => {
  addCairn()
  let gone = false
  const { print } = person()
  const broken = (line: string) => {
    if (gone) throw new Error('write EIO')
    print(line)
  }
  fake.before('addPullRequestReviewThread', () => void (gone = true))
  await run({ print: broken, stopped: () => gone }, { only: ['M3'] })
  tidy()

  // Without a signal too: a script that nobody can read does not go on with writing.
  gone = false
  fake.before('addPullRequestReviewThread', () => void (gone = true))
  await run({ print: broken }, { only: ['M3'] })
  expect(fake.writes().filter((w) => w.body?.query?.includes('addPullRequestReviewThread'))).toHaveLength(2)
  tidy()
})

/** The real program in a process of its own. Every request goes to the fake, and any other address fails. */
const program = (faster: number) => {
  const first = `const real = fetch, later = setTimeout
    process.stdin.isTTY = true
    globalThis.setTimeout = (work, time, ...more) => later(work, time / ${faster}, ...more)
    globalThis.fetch = (to, how) => {
      const path = /^https:\\/\\/(?:api\\.)?github\\.com(\\/.*)$/.exec(String(to))?.[1]
      if (!path) throw new Error('Another address')
      return real('${fake.url}' + path, how)
    }`
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(first)}`, script, ...words, '--only', 'M2'])
  return { child, ended: once(child, 'exit') }
}
/** The same, while a review waits and its question is open. */
const untilQuestion = async () => {
  addCairn()
  const { child, ended } = program(100)
  const tick = () => {
    fake.pass(20)
    fake.before('/login/oauth/access_token', tick)
  }
  tick()
  let out = ''
  let typed = false
  let answered = 0
  child.stderr.on('data', (part) => (out += part))
  await Promise.race([ended, new Promise<void>((done) => child.stdout.on('data', (part) => {
    out += part
    const code = /Type this code: (\S+)\n/.exec(out)?.[1]
    if (code && !typed) fake.type(code), (typed = true)
    for (const asked = out.split('(y = yes').length - 1; answered < asked; answered++) child.stdin.write('y\n')
    if (out.includes('Press Enter when it is done.')) done()
  }))])
  expect(out).toContain('push a commit to the PRIVATE')
  expect(fake.live()).toHaveLength(2)
  expect(fake.state.pulls.flatMap((p) => p.reviews).filter((r) => r.state === 'PENDING')).toHaveLength(1)
  return { child, ended, said: () => out }
}

test.each(['SIGINT', 'SIGTERM', 'SIGHUP', 'the end of the input'] as const)('cleans up after %s', async (how) => {
  const { child, ended, said } = await untilQuestion()
  if (how === 'the end of the input') child.stdin.end()
  else child.kill(how)
  expect(await ended).toEqual([1, null])
  expect(said()).toContain('STOPPED. You stopped it.')
  expect(said()).not.toContain('CLEAN UP')
  tidy()
}, 20_000)

test('a stop does not wait until it is time for the next request', async () => {
  const { child, ended } = program(1)
  await once(child.stdout, 'data')
  while (!fake.log().length) await new Promise((done) => setTimeout(done, 20))
  await new Promise((done) => setTimeout(done, 300))
  const from = Date.now()
  child.kill('SIGTERM')
  expect(await ended).toEqual([1, null])
  // The next request is 5 seconds after the code.
  expect(Date.now() - from).toBeLessThan(3000)
}, 20_000)

test('cleans up after the terminal window is closed', async () => {
  const { child, ended } = await untilQuestion()
  // Nobody reads anymore, so printing fails.
  child.stdout.destroy()
  child.stderr.destroy()
  child.stdin.end()
  child.kill('SIGHUP')
  expect(await ended).toEqual([1, null])
  tidy()
}, 20_000)

test('one person alone can finish both runs', async () => {
  fake.change((s) => {
    for (const p of s.pulls) if (p.number !== 12) p.author = 'robin'
    s.pulls.find((p) => p.number === 5)!.asked = []
  })
  let asked = 0
  const ask = async (question: string) => {
    if (++asked > 40) throw new Error('It asks forever')
    return question.includes('is the reviewer asked for a review') ? 'n' : 'y'
  }
  const first = await run({ ask })
  expect(first.good).toBe(true)
  expect(row(first, 'M6')).toContain('is NOT measured: nobody asked the reviewer by name.')
  addCairn()
  const second = await run({ ask })
  expect(second.good).toBe(true)
  expect(row(second, 'M6')).toContain('is NOT measured: nobody asked the reviewer by name.')
})

test('the preparation names every setting of the app', () => {
  const step = usage.slice(usage.indexOf(' 1. '), usage.indexOf(' 2. '))
  for (const setting of ['name: any name that is free', 'Homepage URL: the address of the test organisation, or of the public repository of cairn', '"Expire user authorization tokens": on', '"Enable Device Flow": on', 'Webhook, "Active": off', '"Any account"', 'Actions, Checks, Commit statuses, Contents and Metadata: Read-only', 'Pull requests: Read and write', 'Organization permissions and Account permissions: No access']) expect(step).toContain(setting)
})

test('Ctrl+C stops it, and it still cleans up', async () => {
  addCairn()
  let stopped = false
  fake.before('addPullRequestReviewThread', () => void (stopped = true))
  await run({ stopped: () => stopped }, { only: ['M3'] })
  expect(said()).toContain('STOPPED. You stopped it.')
  expect(fake.log().at(-1)!.path).toBe('/credentials/revoke')
  tidy()
})

test('says what is not measured when the reviewer is the author', async () => {
  addCairn()
  fake.change((s) => void (s.pulls.find((p) => p.number === 5)!.author = 'robin'))
  const result = await run({}, { only: ['M2', 'M4'] })
  expect(result.good).toBe(true)
  expect(row(result, 'M4')).toContain('APPROVE and REQUEST_CHANGES are NOT measured')
  expect(row(result, 'M2')).toContain('an approval is NOT measured')
})

test('words of GitHub with a name in them are never printed', async () => {
  addCairn()
  const { fetch: real } = person()
  await run({
    fetch: async (to, how) => {
      const answer = await real(to, how)
      if (!String(how?.body).includes('addPullRequestReview(')) return answer
      return Response.json({ message: `robin of parcels may not do this, ${fake.secrets[0]}` }, { status: 403 })
    },
  }, { only: ['M4'] })
  expect(said()).toContain('GitHub said no (403, words that this script does not know)')
  clean()
})

test('the command says what is wrong with it, without repeating it', () => {
  const at = (name: string, value: string) => words.map((w, i) => (words[i - 1] === name ? value : w))
  // Not a real token. It is in two parts, so no scanner takes it for one.
  const token = 'gh' + 'u_inventedinventedinvented'
  for (const bad of [at('--client', token), at('--as', token)]) {
    expect(() => planOf(bad)).toThrow('There is a token in the command.')
    expect(() => planOf(bad)).not.toThrow(token)
  }
  expect(() => planOf(at('--private', 'parcels/api'))).toThrow('--private is not a link to a pull request')
  expect(() => planOf(at('--public', link('Parcels/Depot', 5)))).toThrow('the same repository')
  expect(() => planOf(words.slice(0, 6))).toThrow('--public is missing')
  expect(planOf([...words, '--only', 'm3,M4']).only).toEqual(['M3', 'M4'])

  // Node starts it as it is. Without a person at a terminal it stops before it asks anything of GitHub.
  const start = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  expect(start().stdout.trim()).toBe(usage)
  const alone = start(...words)
  expect([alone.status, alone.stdout]).toEqual([1, ''])
  expect(alone.stderr).toContain('a person must run it in a terminal')
})
