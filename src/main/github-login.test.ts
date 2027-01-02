import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createFakeGitHub, people, testClient, type FakeGitHub } from '../../tests/fake-github'
import { slowClock } from '../../tests/slow-clock'
import { codePage, createGitHubLogin, type SignInCode } from './github-login'
import { createOAuth, type Vault } from './oauth'

let fake: FakeGitHub
beforeEach(async () => void (fake = await createFakeGitHub()))
// It fails when GitHub would not take a request of these tests.
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await fake.close()
})

/** A vault in memory, that counts what goes in. */
function memory() {
  const box = { text: undefined as string | undefined, saves: 0 }
  const vault: Vault = {
    load: async () => box.text,
    save: async (text) => (box.saves++, (box.text = text), true),
    clear: async () => void (box.text = undefined),
  }
  return Object.assign(box, { vault })
}
function setup(box = memory(), more: { clientId?: string; server?: string } = {}) {
  const shown: SignInCode[] = []
  const clock = slowClock((time) => fake.pass(time / 1000))
  const login = createGitHubLogin({ clientId: testClient, server: fake.url, vault: box.vault, show: (code) => void shown.push(code), wait: clock.wait, ...more })
  const get = () => login.send('github.com', 'GET', 'user')
  return {
    login, box, shown, clock, get,
    /** The user asks for a code, and types it. */
    async signIn(who = people.robin) {
      fake.browser = who
      const n = shown.length
      const done = login.signIn()
      await vi.waitFor(() => expect(shown.length).toBe(n + 1))
      fake.type(shown[n].code)
      await clock.next()
      await done
    },
  }
}
const problem = (work: Promise<unknown>) => work.then(() => undefined, (error) => ({ kind: error.problem?.kind, message: String(error.message) }))
const ended = { kind: 'sign-in', message: 'Your login on github.com has ended. Sign in again. Text you did not send stays.' }
const asked = (path: string) => fake.log().filter((l) => l.path === path).length
const tokens = '/login/oauth/access_token'
const eightHours = 28_800

test('Sign in: the code is there, and after the user typed it the login works without another click, also after a restart', async () => {
  const { login, shown, clock, box, get } = setup()
  expect(await login.login()).toBe('out')
  expect(await problem(get())).toEqual({ kind: 'sign-in', message: 'You are not signed in to github.com.' })
  const done = login.signIn()
  await vi.waitFor(() => expect(shown).toEqual([{ code: expect.stringMatching(/^\w{4}-\w{4}$/), page: 'https://github.com/login/device', answers: true }]))
  expect(codePage).toBe(shown[0].page)
  // GitHub says how long to wait, and the user is not done yet.
  expect([await clock.next(), await clock.next()]).toEqual([5000, 5000])
  await clock.waits()
  expect([await login.login(), box.text, shown.length]).toEqual(['out', undefined, 1])
  fake.type(shown[0].code)
  await clock.next()
  await done
  expect(await login.login()).toBe('in')
  const later = setup(box)
  expect(await later.login.login()).toBe('in')
  expect(JSON.parse((await later.get()).body.toString())).toMatchObject({ id: 101, login: 'robin' })
})

test('Two clicks are one code, and "slow down" makes the pause longer', async () => {
  const { login, shown, clock } = setup()
  const both = [login.signIn(), login.signIn()]
  await clock.waits()
  // Another request about this code comes too early.
  await fetch(`${fake.url}${tokens}`, { method: 'POST', headers: { Accept: 'application/json', 'User-Agent': 'cairn' }, body: new URLSearchParams({ client_id: testClient, device_code: fake.secrets.at(-1)!, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }) })
  // The one of cairn came after 5 seconds, and GitHub wants 10 now.
  expect([await clock.next(), await clock.next()]).toEqual([5000, 15_000])
  await clock.waits()
  expect(shown).toHaveLength(1)
  fake.type(shown[0].code)
  await clock.next()
  await Promise.all(both)
  expect(await login.login()).toBe('in')
})

test('Code that is too old: cairn says so, and a new one works', async () => {
  const { login, clock, box, signIn } = setup()
  const tooOld = { kind: 'sign-in', message: 'This code is too old. Ask for a new one.' }
  const done = problem(login.signIn())
  await clock.waits()
  fake.pass(900)
  await clock.next()
  expect(await done).toEqual(tooOld)
  // Without a connection GitHub cannot say it, so cairn looks at the time itself.
  const silent = problem(login.signIn())
  await clock.waits()
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 900_000 })
  const n = asked(tokens)
  await clock.next()
  expect(await silent).toEqual(tooOld)
  expect([asked(tokens), box.text]).toEqual([n, undefined])
  await signIn()
  expect(await login.login()).toBe('in')
})

test('The user refuses or stops: no login is stored, and nothing asks about this code anymore', async () => {
  const { login, shown, clock, box } = setup()
  const refused = problem(login.signIn())
  await clock.waits()
  fake.type(shown[0].code, false)
  await clock.next()
  expect(await refused).toEqual({ kind: 'sign-in', message: 'You did not give cairn access in GitHub.' })

  const stopped = problem(login.signIn())
  await clock.waits()
  const n = fake.log().length
  login.stopSignIn()
  expect(await stopped).toEqual({ kind: 'cancelled', message: 'You stopped signing in.' })
  await clock.next()
  expect(fake.log().length).toBe(n)

  // Stopped so late that GitHub gives the login: that login ends.
  const late = problem(login.signIn())
  await clock.waits()
  fake.type(shown.at(-1)!.code)
  fake.before(`POST ${tokens}`, () => login.stopSignIn())
  await clock.next()
  expect(await late).toMatchObject({ kind: 'cancelled' })
  await vi.waitFor(() => expect(fake.revoked).toHaveLength(2))
  expect([fake.live(), box.text, box.saves, await login.login()]).toEqual([[], undefined, 0, 'out'])
})

test('No connection while waiting: the code stays, cairn says that GitHub does not answer, and it goes on after that', async () => {
  const { login, shown, clock } = setup()
  const done = login.signIn()
  await clock.waits()
  const { code } = shown[0]
  fake.change((s) => s.faults.push({ match: tokens, times: 1, act: 'drop' }, { match: tokens, times: 1, act: 502 }))
  for (const _ of [1, 2]) await clock.next()
  await clock.waits()
  expect(shown.slice(1)).toEqual([{ code, page: codePage, answers: false }])
  await clock.next()
  await clock.waits()
  expect(shown.slice(2)).toEqual([{ code, page: codePage, answers: true }])
  fake.type(code)
  await clock.next()
  await done
  expect(await login.login()).toBe('in')
})

test('No code: GitHub does not answer, or does not allow this way', async () => {
  const { login, shown } = setup()
  fake.change((s) => s.faults.push({ match: 'device/code', times: 1, act: 'drop' }))
  expect(await problem(login.signIn())).toEqual({ kind: 'offline', message: 'GitHub did not answer.' })
  fake.noCodes = true
  expect(await problem(login.signIn())).toMatchObject({ kind: 'sign-in', message: expect.stringContaining('does not let cairn sign in with a code now') })
  expect(shown).toEqual([])
})

test('Login that is renewed: once for all questions at the same moment, and it is stored before it is used', async () => {
  const { login, box, get, signIn } = setup()
  await signIn()
  await login.belongsTo('101')
  const six = () => Promise.all(Array.from({ length: 6 }, () => get().then((a) => a.status)))
  const [n, saves] = [asked(tokens), box.saves]
  // GitHub says it: the login is too old there.
  fake.pass(eightHours)
  const first = box.text
  expect(await six()).toEqual(Array(6).fill(200))
  expect([asked(tokens) - n, box.saves - saves]).toEqual([1, 1])
  expect(box.text).not.toBe(first)
  expect(JSON.parse(box.text!)).toMatchObject({ user: '101', clientId: testClient })
  // cairn sees it itself, a moment before the end.
  vi.useFakeTimers({ toFake: ['Date'], now: JSON.parse(box.text!).tokens.ends - 30_000 })
  const second = box.text
  let atFirstQuestion: string | undefined
  fake.before('GET /user', () => (atFirstQuestion = box.text))
  expect(await six()).toEqual(Array(6).fill(200))
  expect(asked(tokens) - n).toBe(2)
  // The new one was there before the first question went out.
  expect(box.text).not.toBe(second)
  expect(atFirstQuestion).toBe(box.text)
  // And it works after a restart.
  expect((await setup(box).get()).status).toBe(200)
})

test('Not used for a long time: GitHub does not renew it anymore, so cairn asks to sign in again', async () => {
  const { login, box, get, signIn } = setup()
  await signIn()
  fake.pass(15_897_601)
  expect(await problem(get())).toEqual(ended)
  expect(await problem(get())).toEqual(ended)
  expect([await login.login(), box.text]).toEqual(['out', undefined])
  await signIn()
  expect((await get()).status).toBe(200)
})

test('Answer lost while renewing: the login stays until GitHub says that it is over', async () => {
  const { login, get, signIn } = setup()
  await signIn()
  fake.pass(eightHours)
  const offline = { kind: 'offline', message: 'GitHub did not answer.' }
  // GitHub did nothing: the next question renews it.
  fake.change((s) => s.faults.push({ match: tokens, times: 1, act: 'drop' }, { match: tokens, times: 1, act: 503 }))
  for (const _ of [1, 2]) expect([await problem(get()), await login.login()]).toEqual([offline, 'in'])
  expect((await get()).status).toBe(200)
  // GitHub renewed it, and nobody heard the new one.
  fake.pass(eightHours)
  fake.change((s) => s.faults.push({ match: tokens, times: 1, act: 'lose' }))
  expect([await problem(get()), await login.login()]).toEqual([offline, 'in'])
  expect([await problem(get()), await login.login()]).toEqual([ended, 'out'])
})

test('Signing out ends both tokens at GitHub, and cairn says it when GitHub did not take that', async () => {
  const one = setup()
  await one.signIn()
  expect(await one.login.signOut()).toBe(true)
  expect([fake.revoked.length, fake.live(), one.box.text]).toEqual([2, [], undefined])
  const two = setup()
  await two.signIn()
  fake.change((s) => s.faults.push({ match: 'credentials/revoke', times: 1, act: 'drop' }))
  expect([await two.login.signOut(), two.box.text, await two.login.login()]).toEqual([false, undefined, 'out'])
})

test('The login is for github.com and this application only, and no error names a token', async () => {
  const { login, box, signIn } = setup()
  await signIn()
  const n = fake.log().length
  expect(await problem(login.send('gitlab.com', 'GET', 'user'))).toMatchObject({ kind: 'other-server' })
  expect(await problem(login.send('github.com', 'GET', '../login/device/code'))).toMatchObject({ kind: 'other' })
  expect(await setup(box, { clientId: 'Iv-else' }).login.login()).toBe('out')
  expect(await setup(box, { server: 'http://127.0.0.1:1' }).login.login()).toBe('out')
  // A login of GitLab does not take it over, also not by mistake.
  const gitlab = memory()
  const other = createOAuth({ clientId: 'invented', vault: gitlab.vault, server: 'http://127.0.0.1:1', openBrowser: async () => {} })
  await expect(other.takeFrom(login, '1')).rejects.toThrow('a login of another service')
  expect([gitlab.text, fake.log().length, await login.login()]).toEqual([undefined, n, 'in'])
  fake.change((s) => s.faults.push({ match: 'GET /user', times: 1, act: 'drop' }))
  const said = JSON.stringify(await problem(login.send('github.com', 'GET', 'user')))
  expect(said).toContain('did not answer')
  for (const secret of fake.secrets) expect(said).not.toContain(secret)
})

test('The real addresses: the sign-in is at github.com, and the API is at api.github.com', async () => {
  const went: string[] = []
  // No request leaves this computer: every answer comes from here.
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (address, how) => {
    went.push(`${how?.method} ${address} ${new Headers(how?.headers).has('authorization') ? 'with the login' : 'without'}`)
    if (String(address).endsWith('/device/code')) return Response.json({ device_code: 'device', user_code: 'ABCD-1234', expires_in: 900, interval: 5 })
    if (String(address).endsWith('/access_token')) return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 1 })
    return Response.json({}, { status: String(address).endsWith('/revoke') ? 202 : 200 })
  })
  const { login, clock } = setup(memory(), { server: undefined })
  const done = login.signIn()
  await clock.next()
  await done
  // This login ends within a minute, so it is renewed first.
  await login.send('github.com', 'GET', 'user')
  expect(await login.signOut()).toBe(true)
  expect(went).toEqual([
    'POST https://github.com/login/device/code without',
    'POST https://github.com/login/oauth/access_token without',
    'POST https://github.com/login/oauth/access_token without',
    'GET https://api.github.com/user with the login',
    'POST https://api.github.com/credentials/revoke without',
  ])
})

// After 307 and 308 a request goes out again with everything that was in it. After the others it becomes a GET.
test.each([301, 302, 303, 307, 308])('An answer that sends cairn to another address (%i): nothing of the login goes there', async (status) => {
  const servers: ReturnType<typeof createServer>[] = []
  const serve = async (work: RequestListener) => {
    const server = createServer(work)
    servers.push(server)
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }
  const [came, asked]: string[][] = [[], []]
  const elsewhere = await serve((request, answer) => (came.push(`${request.method} ${request.url}`), answer.end('{}')))
  let gives = false
  const server = await serve((request, answer) => {
    asked.push(request.url!)
    if (gives && request.url === '/login/device/code') return answer.end(JSON.stringify({ device_code: 'device', user_code: 'ABCD-1234' }))
    answer.writeHead(status, { Location: `${elsewhere}/else` }).end()
  })
  try {
    const { login, shown, clock } = setup(memory(), { server })
    expect(await problem(login.signIn())).toMatchObject({ kind: 'offline' })
    gives = true
    const done = problem(login.signIn())
    await clock.next()
    await vi.waitFor(() => expect(shown.at(-1)).toMatchObject({ answers: false }))
    login.stopSignIn()
    expect(await done).toMatchObject({ kind: 'cancelled' })
    // A stored login, too old and still good.
    for (const [ends, kind] of [[0, 'offline'], [Date.now() + 9e6, 'other']] as const) {
      const box = memory()
      box.text = JSON.stringify({ server, clientId: testClient, tokens: { access: 'access', refresh: 'refresh', ends } })
      const one = setup(box, { server })
      expect(await problem(one.get())).toMatchObject({ kind })
      expect(await one.login.login()).toBe('in')
      expect(await one.login.signOut()).toBe(false)
    }
    expect(new Set(asked)).toEqual(new Set(['/login/device/code', tokens, '/user', '/credentials/revoke']))
    expect(came).toEqual([])
  } finally {
    for (const one of servers) one.close().closeAllConnections()
  }
})

test('GitHub does not take a login that was just renewed: it is over, without a question whose it is', async () => {
  const { login, box, signIn } = setup()
  await signIn()
  const n = fake.log().length
  fake.change((s) => s.faults.push({ match: 'POST /graphql', times: 2, act: 401 }))
  expect(await problem(login.send('github.com', 'POST', 'graphql', { query: 'query { viewer { login } }' }))).toEqual(ended)
  expect(fake.log().slice(n).map((l) => l.path)).toEqual(['/graphql', tokens, '/graphql'])
  expect([await login.login(), box.text]).toEqual(['out', undefined])
})
