import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createFakeGitHub, people as onGitHub, testClient as githubClient, type FakeGitHub, type Person } from '../../tests/fake-github'
import { createFake, link, people } from '../../tests/fake-gitlab'
import { createFakeOAuth, type FakeOAuth } from '../../tests/fake-oauth'
import { slowClock } from '../../tests/slow-clock'
import { memoryVault, startAccounts, type Logins, type Started } from '../../tests/start-accounts'
import { firstAccount, type AccountKey } from '../shared/account'
import type { SignInCode } from './github-login'

/** One computer with accounts of GitLab and GitHub, each with a fake of its own. */

const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const homeKey = 'gitlab_gitlab.com_3' as AccountKey
const robinKey = 'github_github.com_101' as AccountKey
const draft = (text: string) => ({ id: 'one', kind: 'general' as const, text, state: 'draft' as const })

let gitlab: ReturnType<typeof createFake>
let oauth: FakeOAuth
let github: FakeGitHub
let clock: ReturnType<typeof slowClock>
let folder: string
let logins: Logins
let cairn: Started
let started: Started[]
let shown: SignInCode[]
const start = (clientId = githubClient, openBrowser?: (url: string) => Promise<void>) => {
  cairn = startAccounts(oauth, folder, logins, memoryVault, openBrowser, { clientId, server: github.url, wait: clock.wait })
  started.push(cairn)
  return cairn
}
const restart = async (clientId?: string) => (await cairn.stop(), start(clientId))
/** The user asks for a code, and types it in the browser where they are signed in as this person. */
async function signInToGitHub(who: Person = onGitHub.robin) {
  github.browser = who
  const n = shown.length
  const done = cairn.accounts.signInWithCode((code) => void shown.push(code))
  done.catch(() => {})
  await clock.waits()
  github.type(shown[n].code)
  await clock.next()
  return done
}
const tokensOf = (key: AccountKey) => JSON.parse(logins.get(key === firstAccount ? '' : `/accounts/${key}`)!).tokens as { access: string; refresh: string }
const folders = () => (existsSync(join(folder, 'accounts')) ? readdirSync(join(folder, 'accounts')).sort() : [])
const problem = (work: Promise<unknown>) => work.then(() => undefined, (error) => ({ kind: error.problem?.kind, message: String(error.message) }))

beforeEach(async () => {
  gitlab = createFake({ 'src/worker.ts': { old: 'const a = 1\n', new: 'const a = 2\n' } })
  oauth = await createFakeOAuth(gitlab.folder)
  github = await createFakeGitHub()
  clock = slowClock((time) => github.pass(time / 1000))
  folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
  logins = new Map()
  started = []
  shown = []
  start()
  await cairn.signIn(people.robin)
})
afterEach(async () => {
  for (const one of started) await one.stop()
  vi.restoreAllMocks()
  // No token is in the name of a file, or in a file. The logins of these tests are in memory.
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  const all = [files.join(), ...files.map((f) => join(folder, f)).filter((f) => statSync(f).isFile()).map((f) => readFileSync(f, 'latin1'))].join()
  expect([...oauth.secrets, ...github.secrets].filter((secret) => all.includes(secret))).toEqual([])
  await oauth.close()
  await github.close()
})

test('Sign in to GitHub: the account gets a folder of its own, beside the ones of GitLab, also after a restart', async () => {
  const before = await cairn.accounts.list()
  expect(await signInToGitHub()).toEqual({ account: robinKey, login: 'in', already: false })
  const robin = { key: robinKey, host: 'github.com', user: { id: 101, name: 'Robin', username: 'robin' }, state: 'in', unsent: 0 }
  expect(await cairn.accounts.list()).toEqual([...before, robin])
  expect(folders()).toEqual([robinKey])
  await restart()
  const n = github.log().length
  expect(await cairn.accounts.list()).toEqual([...before, robin])
  expect(github.log().length).toBe(n)
  // Nothing of a review works there yet, and it says so.
  expect(await problem(cairn.ask(robinKey, 'overview'))).toEqual({ kind: 'other', message: 'cairn cannot open a pull request yet.' })
  expect(await cairn.first()).toMatchObject({ username: 'robin' })
})

test('The same number on both services is two people, and the first folder is only for GitLab', async () => {
  const same: Person = { id: people.robin.id, login: 'somebody', name: 'Somebody' }
  expect(await signInToGitHub(same)).toMatchObject({ account: 'github_github.com_1' })
  expect((await cairn.accounts.list()).map((a) => [a.key, a.user?.username])).toEqual([[firstAccount, 'robin'], ['github_github.com_1', 'somebody']])
  // Also when nobody ever signed in to GitLab.
  await cairn.stop()
  folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
  logins = new Map()
  start()
  expect(await signInToGitHub(same)).toMatchObject({ account: 'github_github.com_1' })
  expect([...logins.keys()]).toEqual(['/accounts/github_github.com_1'])
  expect(await cairn.accounts.list()).toMatchObject([{ key: firstAccount, state: 'out' }, { key: 'github_github.com_1', state: 'in' }])
  expect(await cairn.signIn(people.robin)).toMatchObject({ account: firstAccount })
})

test('This account is already here: cairn says so, and the new login takes the place of the old one', async () => {
  await signInToGitHub()
  const old = tokensOf(robinKey)
  expect(await signInToGitHub()).toEqual({ account: robinKey, login: 'in', already: true })
  expect(folders()).toEqual([robinKey])
  await vi.waitFor(() => expect(github.revoked.toSorted()).toEqual([old.access, old.refresh].toSorted()))
  expect(github.live().toSorted()).toEqual(Object.values(tokensOf(robinKey)).filter((t) => typeof t === 'string').toSorted())
  expect(await signInToGitHub(onGitHub.sam)).toEqual({ account: 'github_github.com_102', login: 'in', already: false })
})

test('A code that is too old, a user who refuses, and GitHub that does not say who it is: the accounts stay, and nothing is stored', async () => {
  await signInToGitHub()
  const before = { logins: new Map(logins), list: await cairn.accounts.list(), live: github.live() }
  for (const [act, message] of [[() => github.pass(900), 'This code is too old.'], [() => github.type(shown.at(-1)!.code, false), 'You did not give cairn access in GitHub.']] as const) {
    const done = problem(cairn.accounts.signInWithCode((code) => void shown.push(code)))
    await clock.waits()
    act()
    await clock.next()
    expect(await done).toMatchObject({ kind: 'sign-in', message: expect.stringContaining(message) })
  }
  const stopped = problem(cairn.accounts.signInWithCode((code) => void shown.push(code)))
  await clock.waits()
  cairn.accounts.stopSignIn()
  expect(await stopped).toMatchObject({ kind: 'cancelled' })
  await clock.next()
  github.change((s) => s.faults.push({ match: 'GET /user', times: 1, act: 'drop' }))
  expect(await problem(signInToGitHub(onGitHub.sam))).toEqual({ kind: 'offline', message: 'GitHub did not answer.' })
  await vi.waitFor(() => expect(github.live()).toEqual(before.live))
  expect([logins, await cairn.accounts.list(), folders()]).toEqual([before.logins, before.list, [robinKey]])
  expect(await cairn.first()).toMatchObject({ username: 'robin' })
})

test('Another screen asks for the code that waits, and a sign-in to the other service stops the first one', async () => {
  const again: SignInCode[] = []
  const one = problem(cairn.accounts.signInWithCode((code) => void shown.push(code)))
  await clock.waits()
  const other = problem(cairn.accounts.signInWithCode((code) => void again.push(code)))
  await vi.waitFor(() => expect(again).toEqual(shown))
  expect(await cairn.signIn(people.home)).toMatchObject({ account: homeKey })
  expect(await Promise.all([one, other])).toMatchObject([{ kind: 'cancelled' }, { kind: 'cancelled' }])
  await clock.next()
  expect(folders()).toEqual([homeKey])
})

test.each(['GitHub', 'GitLab'])('The user starts at one service, changes to %s, and stops: that second sign-in stops too', async (second) => {
  await cairn.stop()
  // The user never answers in the browser.
  start(githubClient, async () => {})
  const begin = {
    GitHub: () => problem(cairn.accounts.signInWithCode((code) => void shown.push(code))),
    GitLab: () => problem(cairn.accounts.signIn()),
  }
  const first = begin[second === 'GitHub' ? 'GitLab' : 'GitHub']()
  let end: unknown
  void begin[second as keyof typeof begin]().then((how) => (end = how))
  const stopped = { kind: 'cancelled', message: 'You stopped signing in.' }
  expect(await first).toEqual(stopped)
  expect(end).toBeUndefined()
  cairn.accounts.stopSignIn()
  await vi.waitFor(() => expect(end).toEqual(stopped))
  expect(folders()).toEqual([])
})

test('A login goes to one service only, while both read, renew, sign in again and sign out', async () => {
  const went: { to: string; what: string }[] = []
  const { fetch } = globalThis
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (address, how) => {
    const body = how?.body instanceof URLSearchParams ? how.body.toString() : String(how?.body ?? '')
    went.push({ to: String(address), what: [String(address), JSON.stringify([...new Headers(how?.headers)]), body].join(' ') })
    return fetch(address, how)
  })
  await signInToGitHub()
  await cairn.ask(firstAccount, 'overview')
  await cairn.ask(firstAccount, 'open', link)
  await cairn.ask(firstAccount, 'saveDraft', ref, draft('Only for GitLab'))
  await cairn.ask(firstAccount, 'send', ref, 'one', false)
  oauth.expire(people.robin)
  await cairn.ask(firstAccount, 'refresh', ref)
  await signInToGitHub()
  await cairn.signIn(people.robin)
  // A login without its number, as after a stop halfway: cairn asks whose it is before anything else. It is too old by then, so it is renewed first.
  logins.set(`/accounts/${robinKey}`, JSON.stringify({ ...JSON.parse(logins.get(`/accounts/${robinKey}`)!), user: undefined }))
  await restart()
  github.pass(28_800)
  const n = github.log().length
  // Another account can read this link only when it is on the host of the link.
  expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual({ can: [], cannot: [], unknown: [] })
  expect(github.log().length).toBe(n)
  expect(await cairn.accounts.remove(robinKey, 0)).toEqual({ told: true, gone: true })
  expect(github.log().slice(n).map((l) => `${l.what} ${l.user}`)).toEqual(['GET /user robin', 'POST /login/oauth/access_token null', 'GET /user robin', 'POST /credentials/revoke null'])
  expect(await cairn.first()).toMatchObject({ username: 'robin' })
  expect(await cairn.ask(firstAccount, 'signOut')).toBe(true)

  const withOne = (secrets: string[], to: string) => went.filter((w) => w.to.startsWith(to) && secrets.some((secret) => w.what.includes(secret) || w.what.includes(encodeURIComponent(secret)))).length
  expect(oauth.refreshes).toBe(1)
  expect([withOne(oauth.secrets, oauth.url), withOne(github.secrets, github.url)].map((n) => n > 8)).toEqual([true, true])
  expect([withOne(oauth.secrets, github.url), withOne(github.secrets, oauth.url)]).toEqual([0, 0])
  // And nowhere else.
  expect(went.filter((w) => ![oauth.url, github.url].some((url) => w.to.startsWith(`${url}/`)))).toEqual([])
  expect(github.writes()).toEqual([])
})

test('Not used for a long time: cairn asks to sign in again as that account, and an unsent text is still there', async () => {
  await signInToGitHub()
  await cairn.stop()
  // No screen can write a text for GitHub yet, so this puts one in the folder.
  const db = new DatabaseSync(join(folder, 'accounts', robinKey, 'cairn.db'))
  db.prepare('INSERT INTO draft VALUES (?, ?, ?)').run('github.com/parcels/api!12', 'one', JSON.stringify(draft('Not sent yet')))
  db.close()
  logins.set(`/accounts/${robinKey}`, JSON.stringify({ ...JSON.parse(logins.get(`/accounts/${robinKey}`)!), user: undefined }))
  start()
  github.pass(15_897_601)
  // The first question of this account. With one text that the user did not hear of, nothing goes.
  expect(await problem(cairn.accounts.remove(robinKey, 0))).toMatchObject({ kind: 'other', message: expect.stringContaining('more texts') })
  const robin = async () => (await cairn.accounts.list()).find((a) => a.key === robinKey)
  expect(await robin()).toMatchObject({ user: { username: 'robin' }, state: 'ended', unsent: 1 })
  expect((await cairn.accounts.list())[0]).toMatchObject({ key: firstAccount, state: 'in' })
  expect(await signInToGitHub()).toEqual({ account: robinKey, login: 'in', already: false })
  expect(await robin()).toMatchObject({ state: 'in', unsent: 1 })
})

test('Without a client id there is no GitHub: no request, no account in the list, and its folder stays as it is', async () => {
  await signInToGitHub()
  const list = await cairn.accounts.list()
  await cairn.stop()
  const copy = mkdtempSync(join(tmpdir(), 'cairn-store-'))
  cpSync(join(folder, 'accounts'), copy, { recursive: true })
  const n = github.log().length
  start('')
  expect(await problem(cairn.accounts.signInWithCode(() => {}))).toEqual({ kind: 'other', message: 'This cairn cannot sign in to GitHub yet.' })
  expect(await cairn.accounts.list()).toEqual(list.filter((a) => a.host === 'gitlab.com'))
  expect(() => cairn.accounts.of(robinKey)).toThrow('unknown account')
  await cairn.stop()
  const bytes = (at: string) => readdirSync(at, { recursive: true, encoding: 'utf8' }).sort().map((f) => [f, statSync(join(at, f)).isFile() && readFileSync(join(at, f), 'base64')])
  expect(bytes(join(folder, 'accounts'))).toEqual(bytes(copy))
  expect(github.log().length).toBe(n)
  start()
  expect(await cairn.accounts.list()).toEqual(list)
})

// The real code of that version also ran on such a folder, once: see the pull request of this test. This guards what it reads.
test('Older version: it finds the accounts of GitLab as they were, and nothing of GitHub where it looks', async () => {
  await cairn.signIn(people.home)
  const stored = () => {
    const row = (name: string) => {
      const db = new DatabaseSync(join(folder, name, 'cairn.db'), { readOnly: true })
      try {
        return { account: JSON.parse((db.prepare("SELECT value FROM setting WHERE name = 'account'").get() as { value: string }).value), tables: db.prepare('SELECT sql FROM sqlite_master ORDER BY name').all() }
      } finally {
        db.close()
      }
    }
    return [['', ''], [`accounts/${homeKey}`, `/accounts/${homeKey}`]].map(([at, login]) => ({ ...row(at), login: JSON.parse(logins.get(login)!) }))
  }
  const before = stored()
  await signInToGitHub()
  await restart()
  await cairn.accounts.list()
  expect(stored()).toEqual(before)
  // What 0.5.0 stores, field by field.
  for (const { account, login } of before) {
    expect(account).toMatchObject({ forge: 'gitlab', host: 'gitlab.com' })
    expect(Object.keys(account).sort()).toEqual(['added', 'forge', 'host', 'name', 'user', 'username'])
    expect([Object.keys(login).sort(), Object.keys(login.tokens).sort()]).toEqual([['clientId', 'server', 'tokens', 'user'], ['access', 'ends', 'refresh']])
  }
  // The names that 0.5.0 opens. It leaves every other folder alone.
  expect(folders().filter((name) => /^gitlab_gitlab\.com_[1-9]\d*$/.test(name))).toEqual([homeKey])
  expect(folders()).toEqual([robinKey, homeKey])
})
