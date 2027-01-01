import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, StatementSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createFake, link, people } from '../../tests/fake-gitlab'
import { createFakeOAuth, testClient, type FakeOAuth } from '../../tests/fake-oauth'
import { memoryVault, startAccounts, type Logins, type Started } from '../../tests/start-accounts'
import { firstAccount, type AccountKey } from '../shared/account'
import type { CairnApi, MrRef } from '../shared/types'
import { accountCalls } from './calls'
import { setAside, StoreError } from './store'

const { robin, home } = people
const homeKey = 'gitlab_gitlab.com_3' as AccountKey
const ref: MrRef = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }

let oauth: FakeOAuth
let gitlab: ReturnType<typeof createFake>
let folder: string
let logins: Logins
let cairn: Started
let started: Started[] = []
let said: unknown[][] = []
const start = (vault = memoryVault, openBrowser?: (url: string) => Promise<void>) => {
  cairn = startAccounts(oauth, folder, logins, vault, openBrowser)
  started.push(cairn)
  return cairn
}
beforeEach(async () => {
  gitlab = createFake({ 'src/worker.ts': { old: 'const a = 1\n', new: 'const a = 2\n' } })
  oauth = await createFakeOAuth(gitlab.folder)
  folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
  logins = new Map()
  started = []
  said = []
  for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation((...words) => void said.push(words))
  expect(await start().signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
})
afterEach(async () => {
  for (const one of started) await one.stop()
  await oauth.close()
  vi.restoreAllMocks()
  // Whatever a test did: no token in a log, in the name of a file, or in a file that is not a login.
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  const all = [JSON.stringify(said), files.join(), ...files.map((f) => join(folder, f)).filter((f) => statSync(f).isFile()).map((f) => readFileSync(f, 'latin1'))].join()
  expect(oauth.secrets.length).toBeGreaterThan(2)
  expect(oauth.secrets.filter((secret) => all.includes(secret))).toEqual([])
})

const calls = () => Object.values(accountCalls(cairn.accounts)).flat()
const tokenOf = (name = '') => JSON.parse(logins.get(name)!).tokens.refresh as string
const names = () => (existsSync(join(folder, 'accounts')) ? readdirSync(join(folder, 'accounts')) : [])
const text = (words: string) => ({ id: 'one', kind: 'general' as const, text: words, state: 'draft' as const })
const textsOf = async (account = firstAccount) => (await cairn.ask(account, 'open', link)).drafts.map((d: { text: string }) => d.text)

// This goes over the calls that `main.ts` gives to the window. A call that is missing there does not compile.
test('A call without a good account: every call gives an error, and nothing goes out', async () => {
  const before = oauth.api.length + oauth.graphql.length
  expect(calls().length).toBeGreaterThan(35)
  for (const { name, work } of calls()) {
    // The last one is a call as it was before there were accounts.
    for (const wrong of [[] as unknown[], [undefined, ref], ['second', ref], ['../', ref], ['first/../first', ref], [homeKey, ref], [['first'], ref], ['__proto__', ref], [ref]]) {
      expect(() => work(wrong[0], ...wrong.slice(1)), `${name}(${JSON.stringify(wrong)})`).toThrow('unknown account')
    }
  }
  expect(oauth.api.length + oauth.graphql.length).toBe(before)
  expect(gitlab.writes()).toEqual([])
  expect(names()).toEqual([])
})

test('Tabs that are not tabs: an error, and nothing is stored', async () => {
  const { work } = accountCalls(cairn.accounts).told.find((c) => c.name === 'saveTabs')!
  const good = { ref, title: 'Send failed parcels again', at: 1 }
  for (const wrong of [undefined, {}, [7], [{ ...good, ref: 7 }], [{ ...good, title: { a: 1 } }], [{ ...good, at: 'x' }], [good, {}]]) expect(() => work(firstAccount, wrong), JSON.stringify(wrong)).toThrow()
  expect(await cairn.ask(firstAccount, 'tabs')).toEqual([])
  work(firstAccount, [{ ...good, more: 'not stored' }])
  expect(await cairn.ask(firstAccount, 'tabs')).toEqual([good])
})

test('With its account, the same call does its work with the login of that account', async () => {
  expect(await cairn.ask(firstAccount, 'checkConnection')).toMatchObject({ username: 'robin' })
  expect(await cairn.ask(firstAccount, 'open', link)).toMatchObject({ snapshot: { ref } })
  expect(await cairn.ask(firstAccount, 'recent')).toHaveLength(1)
  expect(new Set(gitlab.log().map((l) => l.user))).toEqual(new Set(['robin']))
  expect(await cairn.ask(firstAccount, 'signOut')).toBe(true)
  expect(await cairn.login(firstAccount)).toBe('out')
})

test('What happened to a comment: the screen says whether the user opened it, and nothing else', async () => {
  const at = { head: 'a'.repeat(40), base: 'b'.repeat(40) }
  for (const wrong of [undefined, 'yes', 1, null]) await expect((async () => cairn.ask(firstAccount, 'happened', ref, at, 'one', wrong as never))()).rejects.toThrow('unexpected message')
})

describe('A login proves itself before it takes a place', () => {
  test('a second account gets its own folder, and both work after a restart', async () => {
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in', already: false })
    expect(names()).toEqual([homeKey])
    await cairn.stop()
    start()
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(oauth.revoked).toEqual([])
  })

  test('GitLab does not say who it is: nothing is stored, the new login ends, and the old one stays', async () => {
    const before = new Map(logins)
    gitlab.change((s) => s.faults.push({ match: 'user', times: 1, act: 'drop' }))
    await expect(cairn.signIn(home)).rejects.toThrow('GitLab did not answer.')
    expect(logins).toEqual(before)
    expect(names()).toEqual([])
    await vi.waitFor(() => expect(oauth.revoked).toHaveLength(2))
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    // And the user can try again.
    expect(await cairn.signIn(home)).toMatchObject({ account: homeKey })
  })

  test.each([false, true])('This account is already here: the new login takes the place of the old one (GitLab ends the old one: %s)', async (endsOlder) => {
    await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Not sent yet'))
    const old = tokenOf()
    oauth.endsOlder = endsOlder
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: true })
    expect(names()).toEqual([])
    expect(tokenOf()).not.toBe(old)
    await vi.waitFor(() => expect(oauth.revoked).toContain(old))
    await cairn.ask(firstAccount, 'send', ref, 'one', false)
    expect(gitlab.writes()).toMatchObject([{ user: 'robin', body: { body: 'Not sent yet' } }])
    await cairn.stop()
    expect(await start().first()).toMatchObject({ username: 'robin' })
  })

  test('The second sign-in fails: refused, or stopped by the user. The first account stays', async () => {
    const before = new Map(logins)
    oauth.deny = true
    await expect(cairn.signIn(home)).rejects.toThrow('You did not give cairn access in GitLab.')
    oauth.deny = false
    oauth.slow = 100
    const stopped = cairn.signIn(home)
    setTimeout(() => cairn.accounts.stopSignIn(), 60)
    await expect(stopped).rejects.toThrow('You stopped signing in.')
    // Stopped so late that GitLab already gave the login.
    oauth.slow = 0
    gitlab.change((s) => (s.hold = 'user'))
    const late = cairn.signIn(home)
    late.catch(() => {})
    const asked = oauth.api.length
    await vi.waitFor(() => expect(oauth.api.length).toBe(asked + 1))
    cairn.accounts.stopSignIn()
    gitlab.change((s) => (s.hold = undefined))
    await expect(late).rejects.toThrow('You stopped signing in.')
    expect(logins).toEqual(before)
    expect(names()).toEqual([])
    await cairn.stop()
    expect(await start().first()).toMatchObject({ username: 'robin' })
  })

  test('this computer cannot store the second login: it works until cairn stops, and the first one stays', async () => {
    await cairn.stop()
    start((all, name) => ({ ...memoryVault(all, name), ...(name && { save: async () => false }) }))
    const before = new Map(logins)
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in-until-quit', already: false })
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(logins).toEqual(before)
    await cairn.stop()
    start()
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect(await cairn.login(homeKey)).toBe('out')
  })

  test('this computer cannot store a new login of the same person: the old one stays', async () => {
    await cairn.stop()
    let full = false
    start((all, name) => ({ ...memoryVault(all, name), save: async (text) => !full && (all.set(name, text), true) }))
    await cairn.first()
    const old = tokenOf()
    full = true
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: true })
    expect(tokenOf()).toBe(old)
    await vi.waitFor(() => expect(oauth.revoked).toHaveLength(2))
    expect(oauth.revoked).not.toContain(old)
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
  })

  test('Another user name: it is the same account, with its unsent texts, under the new name', async () => {
    await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Not sent yet'))
    await cairn.ask(firstAccount, 'signOut')
    gitlab.change((s) => (s.me = { ...robin, username: 'robin-new' }))
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(await textsOf()).toEqual(['Not sent yet'])
    expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ user: '1', username: 'robin-new' })
    expect(names()).toEqual([])
  })

  // At each write and each request, cairn is gone: no write and no request after it does anything.
  test.each([['a second account', home, homeKey], ['the same person again', robin, firstAccount]])('cairn stops during a sign-in of %s: the first account is signed in after a restart, and no text is lost', async (_, who, key) => {
    await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Not sent yet'))
    await cairn.stop()
    const { run } = StatementSync.prototype
    const { exec } = DatabaseSync.prototype
    const { fetch } = globalThis
    let done = false
    let n = 0
    for (; !done; n++) {
      expect(n).toBeLessThan(80)
      let left = Infinity
      const alive = () => left-- > 0
      const step = () => {
        if (!alive()) throw new Error('cairn is gone')
      }
      start((all, name) => {
        const real = memoryVault(all, name)
        return { load: real.load, save: async (text) => (step(), real.save(text)), clear: async () => (step(), real.clear()) }
      })
      await cairn.first()
      left = n
      vi.spyOn(StatementSync.prototype, 'run').mockImplementation(function (this: StatementSync, ...args) {
        step()
        return run.apply(this, args as never)
      })
      vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
        step()
        return exec.call(this, sql)
      })
      // The request to the authorize address is of the browser, and that one goes on.
      vi.spyOn(globalThis, 'fetch').mockImplementation((address, how) => (String(address).includes('/oauth/authorize') || String(address).includes('/callback') || alive() ? fetch(address, how) : new Promise(() => {})))
      const signing = cairn.signIn(who).then(() => (done = left >= 0), () => {})
      await vi.waitFor(() => expect(done || left < 0).toBe(true), { interval: 2 })
      await Promise.race([signing, new Promise((done) => setTimeout(done, 15))])
      vi.mocked(StatementSync.prototype.run).mockRestore()
      vi.mocked(DatabaseSync.prototype.exec).mockRestore()
      vi.mocked(globalThis.fetch).mockRestore()
      await cairn.stop()
      start()
      expect(await cairn.first(), `stop ${n}`).toMatchObject({ username: 'robin' })
      expect(await textsOf(), `stop ${n}`).toEqual(['Not sent yet'])
      // The other one works, or can be added again.
      const there = who === robin || (names().includes(homeKey) && (await cairn.login(homeKey)) === 'in')
      if (!there) expect(await cairn.signIn(who)).toEqual({ account: key, login: 'in', already: false })
      expect(await cairn.first(key)).toMatchObject({ username: who.username })
      expect(names()).toEqual(who === robin ? [] : [homeKey])
      await cairn.stop()
      if (who === home) logins.delete(`/accounts/${homeKey}`)
    }
    expect(n).toBeGreaterThan(5)
  }, 60_000)
})

test('GitLab says "too many requests" to the question who it is: the next request waits as long as GitLab asked', async () => {
  await cairn.stop()
  // Without the number, cairn asks. That is how an older cairn stored a login.
  logins.set('', JSON.stringify({ ...JSON.parse(logins.get('')!), user: undefined }))
  gitlab.change((s) => s.faults.push({ match: 'user', times: 4, act: 429, wait: 1 }))
  start()
  await expect(cairn.first()).rejects.toMatchObject({ problem: { kind: 'too-many' } })
  const from = Date.now()
  expect(await cairn.first()).toMatchObject({ username: 'robin' })
  expect(Date.now() - from).toBeGreaterThan(900)
}, 15_000)

describe('Each login on its own', () => {
  beforeEach(async () => void (await cairn.signIn(home)))

  test('Both logins are renewed: each once, and both requests get their answer', async () => {
    oauth.expire(robin)
    oauth.expire(home)
    const answers = await Promise.all([firstAccount, homeKey, firstAccount, homeKey].map((account) => cairn.ask(account, 'overview').then(() => cairn.first(account))))
    expect(answers.map((a) => a.username)).toEqual(['robin', 'robin-home', 'robin', 'robin-home'])
    expect(oauth.refreshes).toBe(2)
    // The number stays with the new tokens, so the next start asks nothing.
    await cairn.stop()
    const n = oauth.api.length
    start()
    await cairn.first()
    await cairn.first(homeKey)
    expect(oauth.api.slice(n)).toHaveLength(2)
  })

  test('Too many requests: cairn waits for the account that GitLab said it to, and the other one still reads', async () => {
    gitlab.change((s) => s.faults.push({ match: 'user', times: 1, act: 429, wait: 2 }))
    const from = Date.now()
    const mine = cairn.ask(firstAccount, 'checkConnection').then(() => 'robin')
    await vi.waitFor(() => expect(gitlab.log().at(-1)).toMatchObject({ user: 'robin', path: 'user' }))
    const other = cairn.ask(homeKey, 'open', link).then(() => 'robin-home')
    expect(await Promise.race([mine, other])).toBe('robin-home')
    expect(await mine).toBe('robin')
    expect(Date.now() - from).toBeGreaterThan(1900)
  })

  test('One login ends: the other one reads and sends without interruption', async () => {
    await cairn.ask(firstAccount, 'open', link)
    oauth.end(home)
    const [mine, other] = await Promise.allSettled([cairn.ask(firstAccount, 'refresh', ref), cairn.first(homeKey)])
    expect(mine.status).toBe('fulfilled')
    expect(other).toMatchObject({ status: 'rejected', reason: { problem: { kind: 'sign-in' } } })
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Still robin'))
    await cairn.ask(firstAccount, 'send', ref, 'one', false)
    expect(gitlab.writes()).toMatchObject([{ user: 'robin' }])
    expect([await cairn.login(firstAccount), await cairn.login(homeKey)]).toEqual(['in', 'out'])
  })

  test('Same merge request with two accounts: a pending comment and a viewed file stay with their owner', async () => {
    const { snapshot } = await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'mark', ref, snapshot.refs, ['src/worker.ts'], true)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Pending of robin'))
    await cairn.ask(firstAccount, 'add', ref, 'one', false)
    const opened = await cairn.ask(homeKey, 'open', link)
    const now = await cairn.ask(homeKey, 'confirm', ref)
    expect([opened.drafts, now.drafts, opened.marks]).toEqual([[], [], {}])
    await cairn.ask(homeKey, 'finish', ref, snapshot.refs, 'approve', [], true)
    expect(gitlab.state.approvals.by).toMatchObject([{ username: 'robin-home' }])
    expect(gitlab.state.drafts).toHaveLength(1)
    expect(gitlab.state.discussions.flatMap((d) => d.notes).filter((x: any) => !x.system)).toEqual([])
    expect(await textsOf()).toEqual(['Pending of robin'])
  })

  test('Private code: what one account read is not shown as the other one, with and without a connection', async () => {
    gitlab.change((s) => (s.closed = { robin: ['parcels/api'] }))
    await cairn.ask(homeKey, 'open', link)
    await expect(cairn.ask(firstAccount, 'open', link)).rejects.toMatchObject({ problem: { kind: 'no-access' } })
    gitlab.change((s) => (s.cut = true))
    await expect(cairn.ask(firstAccount, 'open', link)).rejects.toMatchObject({ problem: { kind: 'offline' } })
    expect(await cairn.ask(firstAccount, 'recent')).toEqual([])
    expect(await cairn.ask(homeKey, 'recent')).toHaveLength(1)
  })

  test('Sign out of one account: the other one stays, and its texts come back', async () => {
    await cairn.ask(homeKey, 'open', link)
    await cairn.ask(homeKey, 'saveDraft', ref, text('Of robin-home'))
    expect(await cairn.ask(homeKey, 'signOut')).toBe(true)
    expect(cairn.accounts.of(homeKey).store.account()).toMatchObject({ signedOut: true })
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect(await textsOf()).toEqual([])
    await cairn.signIn(home)
    expect(cairn.accounts.of(homeKey).store.account()!.signedOut).toBeUndefined()
    expect(await textsOf(homeKey)).toEqual(['Of robin-home'])
  })
})

describe('The list of accounts', () => {
  const list = async () => (await cairn.accounts.list()).map((a) => [a.key, a.user?.username, a.state])

  test('One account, and nobody', async () => {
    const n = oauth.api.length
    expect(await cairn.accounts.list()).toEqual([{ key: firstAccount, host: 'gitlab.com', user: { id: 1, name: 'Robin', username: 'robin' }, state: 'in', unsent: 0 }])
    await cairn.ask(firstAccount, 'signOut')
    expect(await list()).toEqual([[firstAccount, 'robin', 'out']])
    expect(oauth.api.length).toBe(n)
    await cairn.stop()
    folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
    logins = new Map()
    start()
    expect(await cairn.accounts.list()).toEqual([{ key: firstAccount, host: 'gitlab.com', state: 'out', unsent: 0 }])
  })

  test('Name that is not known yet: the list says it as soon as GitLab did', async () => {
    await cairn.stop()
    logins.set('', JSON.stringify({ ...JSON.parse(logins.get('')!), user: undefined }))
    folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
    gitlab.change((s) => s.faults.push({ match: 'user', times: 1, act: 'drop' }))
    start()
    expect(await list()).toEqual([[firstAccount, undefined, 'in']])
    const n = cairn.changes()
    await cairn.first().catch(() => cairn.first())
    expect(cairn.changes()).toBeGreaterThan(n)
    expect(await list()).toEqual([[firstAccount, 'robin', 'in']])
  })

  test('Two accounts, in the order in which they came, also after a restart. It asks GitLab nothing', async () => {
    const n = cairn.changes()
    await cairn.signIn(home)
    expect(cairn.changes()).toBeGreaterThan(n)
    expect(await list()).toEqual([[firstAccount, 'robin', 'in'], [homeKey, 'robin-home', 'in']])
    await cairn.stop()
    start()
    await cairn.first()
    const before = oauth.api.length
    expect(await list()).toEqual([[firstAccount, 'robin', 'in'], [homeKey, 'robin-home', 'in']])
    expect(oauth.api.length).toBe(before)
  })

  test('One login ends: the list says it at once and after a restart, and signing out is something else', async () => {
    await cairn.signIn(home)
    oauth.end(home)
    const n = cairn.changes()
    await expect(cairn.first(homeKey)).rejects.toMatchObject({ problem: { kind: 'sign-in' } })
    expect(cairn.changes()).toBeGreaterThan(n)
    expect(await list()).toEqual([[firstAccount, 'robin', 'in'], [homeKey, 'robin-home', 'ended']])
    await cairn.stop()
    start()
    expect(await list()).toEqual([[firstAccount, 'robin', 'in'], [homeKey, 'robin-home', 'ended']])
    await cairn.ask(homeKey, 'signOut')
    expect(await list()).toEqual([[firstAccount, 'robin', 'in'], [homeKey, 'robin-home', 'out']])
  })

  test('What signing out leaves: the list counts the texts that are not sent', async () => {
    await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('One'))
    await cairn.ask(firstAccount, 'saveDraft', ref, { ...text('Two'), id: 'two' })
    await cairn.ask(firstAccount, 'add', ref, 'two', false)
    await cairn.ask(firstAccount, 'saveDraft', ref, { ...text('  '), id: 'empty' })
    await cairn.ask(firstAccount, 'saveDraft', ref, { ...text('Sent'), id: 'three' })
    await cairn.ask(firstAccount, 'send', ref, 'three', false)
    expect(await cairn.accounts.list()).toMatchObject([{ unsent: 2 }])
    await cairn.ask(firstAccount, 'signOut')
    expect(await cairn.accounts.list()).toMatchObject([{ state: 'out', unsent: 2 }])
  })

  test('A database that does not open is not in the list, and the other account is', async () => {
    await cairn.signIn(home)
    await cairn.stop()
    writeFileSync(join(folder, 'accounts', homeKey, 'cairn.db'), 'broken'.repeat(1000))
    start()
    expect(await list()).toEqual([[firstAccount, 'robin', 'in']])
  })
})

describe('Add an account', () => {
  test('Address in a private window: the browser does not open, and the address gives the account that is there', async () => {
    const signing = cairn.accounts.signIn(true)
    await vi.waitFor(() => expect(cairn.copied).toHaveLength(1))
    expect(oauth.secrets.filter((secret) => cairn.copied[0].includes(secret))).toEqual([])
    await cairn.openCopied(home)
    expect(await signing).toEqual({ account: homeKey, login: 'in', already: false })
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
  })

  test('Copy after the browser opened: it is the address of the same sign-in', async () => {
    const opened: string[] = []
    await cairn.stop()
    start(memoryVault, async (url) => void opened.push(url))
    const signing = cairn.accounts.signIn()
    await vi.waitFor(() => expect(opened).toHaveLength(1))
    const again = cairn.accounts.signIn(true)
    await vi.waitFor(() => expect(cairn.copied).toEqual(opened))
    await cairn.openCopied(home)
    expect(await signing).toEqual({ account: homeKey, login: 'in', already: false })
    expect(await again).toEqual(await signing)
  })

  test('Open the browser again: a sign-in that still waits gives the same address', async () => {
    const opened: string[] = []
    await cairn.stop()
    start(memoryVault, async (url) => void opened.push(url))
    const signing = cairn.accounts.signIn()
    await vi.waitFor(() => expect(opened).toHaveLength(1))
    // The user left Settings, came back, and asks again.
    const again = cairn.accounts.signIn()
    await vi.waitFor(() => expect(opened).toHaveLength(2))
    expect(opened[1]).toBe(opened[0])
    expect(cairn.copied).toEqual([])
    oauth.browser = home
    await fetch(opened[1])
    expect(await signing).toEqual({ account: homeKey, login: 'in', already: false })
    expect(await again).toEqual(await signing)
  })

  test('This account is already here: cairn says so, there is no second one, and it still reads and sends', async () => {
    await cairn.ask(firstAccount, 'open', link)
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Not sent yet'))
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: true })
    expect(await cairn.accounts.list()).toHaveLength(1)
    expect(await textsOf()).toEqual(['Not sent yet'])
    await cairn.ask(firstAccount, 'send', ref, 'one', false)
    expect(gitlab.writes()).toMatchObject([{ user: 'robin' }])
    // An ended login and a login that is gone are not "already here".
    oauth.end(robin)
    await expect(cairn.first()).rejects.toMatchObject({ problem: { kind: 'sign-in' } })
    expect(await cairn.signIn(robin)).toMatchObject({ already: false })
    await cairn.ask(firstAccount, 'signOut')
    expect(await cairn.signIn(robin)).toMatchObject({ already: false })
  })
})

describe('Which account opens a link', () => {
  const asks = () => gitlab.log().filter((l) => l.path === 'projects/parcels%2Fapi/merge_requests/12')
  beforeEach(async () => {
    await cairn.signIn(home)
    gitlab.change((s) => (s.closed = { robin: ['parcels/api'] }))
  })

  test('Another account has access: one question, and nothing is stored', async () => {
    const n = gitlab.log().length
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual({ can: [homeKey], cannot: [], unknown: [] })
    expect(gitlab.log().slice(n)).toMatchObject([{ user: 'robin-home', method: 'GET', path: 'projects/parcels%2Fapi/merge_requests/12' }])
    expect(asks()).toHaveLength(1)
    const { store } = cairn.accounts.of(homeKey)
    expect([store.snapshot('gitlab.com/parcels/api!12'), store.recent()]).toEqual([undefined, []])
  })

  test('No account has access', async () => {
    gitlab.change((s) => (s.closed = { robin: ['parcels/api'], 'robin-home': ['parcels/api'] }))
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual({ can: [], cannot: [homeKey], unknown: [] })
  })

  test('An account that cannot answer: no connection, a problem at GitLab, or a login that ended', async () => {
    const unknown = { can: [], cannot: [], unknown: [homeKey] }
    for (const act of ['drop', 500, 403] as const) {
      gitlab.change((s) => s.faults.push({ match: 'merge_requests/12', times: 1, act }))
      expect(await cairn.accounts.whoCanOpen(firstAccount, link), String(act)).toEqual(unknown)
    }
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual({ can: [homeKey], cannot: [], unknown: [] })
    oauth.end(home)
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual(unknown)
    const n = oauth.api.length
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual(unknown)
    expect(oauth.api.length).toBe(n)
  })

  test('An account that the user signed out is not asked, and not named', async () => {
    await cairn.ask(homeKey, 'signOut')
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toEqual({ can: [], cannot: [], unknown: [] })
    expect(asks()).toEqual([])
  })

  test('A wrong link or another server: no question goes out', async () => {
    await expect(cairn.accounts.whoCanOpen(firstAccount, 'nothing')).rejects.toMatchObject({ problem: { kind: 'bad-link' } })
    await expect(cairn.accounts.whoCanOpen(firstAccount, 'https://git.example.com/a/b/-/merge_requests/1')).rejects.toMatchObject({ problem: { kind: 'other-server' } })
    await expect(cairn.accounts.whoCanOpen('../', link)).rejects.toThrow('unknown account')
    expect(asks()).toEqual([])
  })

  test('Until cairn knows whose the login of the other account is, that account reads nothing', async () => {
    await cairn.stop()
    // Someone else's login is in this folder, as when a backup came back.
    const wrong = oauth.mint(robin)
    logins.set(`/accounts/${homeKey}`, JSON.stringify({ ...JSON.parse(logins.get(`/accounts/${homeKey}`)!), user: undefined, tokens: wrong }))
    start()
    await cairn.first()
    gitlab.change((s) => (s.closed = {}))
    const n = gitlab.log().length
    expect(await cairn.accounts.whoCanOpen(firstAccount, link)).toMatchObject({ can: [] })
    expect(gitlab.log().slice(n).map((l) => l.path)).toEqual(['user'])
  })
})

test('Account that the user leaves: what was read ahead is forgotten', async () => {
  const { reviews } = cairn.accounts.of(firstAccount)
  const forget = vi.spyOn(reviews, 'forgetAhead')
  await cairn.ask(firstAccount, 'leave')
  expect(forget).toHaveBeenCalledOnce()
})

// Only `npm run types` checks this. Nothing here runs.
export function doesNotCompile(cairn: CairnApi) {
  void cairn.recent(firstAccount)
  // @ts-expect-error A call without an account.
  void cairn.recent()
  // @ts-expect-error A plain text is not an account.
  void cairn.recent('first')
  // @ts-expect-error A merge request is not an account.
  void cairn.refresh(ref)
}

describe('Remove everything of an account', () => {
  const remove = (account: AccountKey, unsent: number) => cairn.accounts.remove(account, unsent)
  const done = { told: true, gone: true }
  const of = { [firstAccount]: 'robin', [homeKey]: 'home' } as Record<AccountKey, string>
  /** Everything that an account can store. Its words name the account. */
  async function use(account: AccountKey) {
    const { snapshot } = await cairn.ask(account, 'open', link)
    await cairn.ask(account, 'file', ref, snapshot.refs, 'src/worker.ts', false)
    await cairn.ask(account, 'mark', ref, snapshot.refs, ['src/worker.ts'], true)
    await cairn.ask(account, 'saveDraft', ref, text(`Text of ${of[account]}`))
    await cairn.ask(account, 'saveProgress', ref, { places: {}, path: 'src/worker.ts' })
    await cairn.ask(account, 'overview')
    cairn.accounts.of(account).store.putFaces([[2, { path: `/face-of-${of[account]}`, picture: 'data:image/png;base64,AAAA', checked: 1 }]])
  }
  const rowsOf = (at: string) => {
    const db = new DatabaseSync(join(at, 'cairn.db'), { readOnly: true })
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    const rows = Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all()]))
    db.close()
    return rows
  }
  const homeAt = (at = folder) => join(at, 'accounts', homeKey)
  const wordsIn = (at: string, words: string) => readdirSync(at, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(at, f)).isFile() && readFileSync(join(at, f)).includes(words))
  const own = (at = folder) => readdirSync(at).filter((f) => !/^(cairn\.db.*|accounts)$/.test(f))
  const seen = async (one = cairn) => (await one.accounts.list()).filter((a) => a.user).map((a) => [a.key, a.state, a.unsent])
  const both = [[firstAccount, 'in', 1], [homeKey, 'in', 1]]

  const real = { ...fs }
  const changing = ['mkdirSync', 'renameSync', 'rmSync', 'writeFileSync'] as const
  /** Runs this before every change of a file, with the name of the change. It can throw, as a full disk does. */
  function beforeEveryChange(work: (name: string, path: string) => void) {
    for (const name of changing) (fs as any)[name] = (...args: unknown[]) => (work(name, String(args[0])), (real as any)[name](...args))
    syncBuiltinESMExports()
  }
  const asBefore = () => (Object.assign(fs, Object.fromEntries(changing.map((name) => [name, real[name]]))), syncBuiltinESMExports())
  afterEach(asBefore)

  beforeEach(async () => {
    await cairn.signIn(home)
    await use(firstAccount)
    await use(homeKey)
  })

  test('The first account: its rows, its words and its login are gone, and the other account is unchanged', async () => {
    const other = rowsOf(homeAt())
    const login = tokenOf()
    // Things of Chromium and of the updater stand in the same folder.
    mkdirSync(join(folder, 'update'))
    writeFileSync(join(folder, 'Preferences'), '{}')
    expect(wordsIn(folder, 'Text of robin')).not.toEqual([])
    expect(await remove(firstAccount, 1)).toEqual(done)
    expect(oauth.revoked).toContain(login)
    expect([...logins.keys()]).toEqual([`/accounts/${homeKey}`])
    for (const words of ['Text of robin', 'face-of-robin', '"robin"']) expect(wordsIn(folder, words), words).toEqual([])
    expect(own().sort()).toEqual(['Preferences', 'update'])
    expect(rowsOf(homeAt())).toEqual(other)
    expect(await textsOf(homeKey)).toEqual(['Text of home'])
    expect(await seen()).toEqual([both[1]])
    // It does not come back, and the next one who signs in there starts empty.
    await cairn.stop()
    start()
    await cairn.first(homeKey)
    expect(await seen()).toEqual([both[1]])
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(await cairn.ask(firstAccount, 'recent')).toEqual([])
    expect(await textsOf()).toEqual([])
  })

  test('Another account: its folder is gone, and the first one is unchanged', async () => {
    const other = rowsOf(folder)
    expect(await remove(homeKey, 1)).toEqual(done)
    expect([names(), own()]).toEqual([[], []])
    expect([...logins.keys()]).toEqual([''])
    expect(rowsOf(folder)).toEqual(other)
    expect(await textsOf()).toEqual(['Text of robin'])
    expect(() => cairn.accounts.of(homeKey)).toThrow('unknown account')
    await expect(remove(homeKey, 1)).rejects.toThrow('unknown account')
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in', already: false })
    expect(await textsOf(homeKey)).toEqual([])
  })

  test('An account that is signed out, and GitLab does not confirm', async () => {
    await cairn.ask(homeKey, 'signOut')
    expect(await remove(homeKey, 1)).toEqual(done)
    expect(names()).toEqual([])
    const { fetch } = globalThis
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => (String(url).includes('/revoke') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, options)))
    expect(await remove(firstAccount, 1)).toEqual({ told: false, gone: true })
    vi.unstubAllGlobals()
    expect(await seen()).toEqual([])
  })

  test('Login that cannot be read: GitLab was not told, and cairn does not say that it was', async () => {
    await cairn.stop()
    start((all, name) => ({ ...memoryVault(all, name), load: async () => (name ? all.get(name) : Promise.reject(new Error('locked'))) }))
    const before = oauth.revoked.length
    expect(await remove(firstAccount, 1)).toEqual({ told: false, gone: true })
    expect(oauth.revoked).toHaveLength(before)
    expect([...logins.keys()]).toEqual([`/accounts/${homeKey}`])
  })

  test('More texts than the question said: nothing goes', async () => {
    await cairn.ask(firstAccount, 'saveDraft', ref, { ...text('One more'), id: 'two' })
    await expect(remove(firstAccount, 1)).rejects.toThrow('There are more texts now that you did not send. Nothing is removed.')
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect(await textsOf()).toEqual(['Text of robin', 'One more'])
  })
  test('More texts than the question said, written while the login goes: nothing goes, and the login is back', async () => {
    await cairn.stop()
    let late = () => {}
    start((all, name) => ({ ...memoryVault(all, name), clear: async () => (late(), void all.delete(name)) }))
    await cairn.first()
    late = () => cairn.accounts.of(firstAccount).store.putDraft('gitlab.com/parcels/api!12', { ...text('Written now'), id: 'two' })
    await expect(remove(firstAccount, 1)).rejects.toThrow('There are more texts now')
    late = () => {}
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect([logins.size, await textsOf()]).toEqual([2, ['Text of robin', 'Written now']])
  })

  test.each([firstAccount, homeKey])('Another program has the database open: nothing changes, and a text of after that stays (%s)', async (account) => {
    const at = account === firstAccount ? folder : homeAt()
    const before = [rowsOf(at), [...logins]]
    for (const holds of ['SELECT 1 FROM draft', 'BEGIN IMMEDIATE']) {
      const program = new DatabaseSync(join(at, 'cairn.db'))
      program.exec(holds)
      await expect(remove(account, 1), holds).rejects.toThrow('Nothing is removed. Another program can have the data of cairn open, or the disk can be full.')
      program.close()
    }
    expect([rowsOf(at), [...logins]]).toEqual(before)
    expect(await seen()).toEqual(both)
    await cairn.ask(account, 'saveDraft', ref, { ...text('Written after the error'), id: 'two' })
    await cairn.stop()
    start()
    await cairn.first(account)
    expect(await textsOf(account)).toEqual([`Text of ${of[account]}`, 'Written after the error'])
    expect(await remove(account, 2)).toEqual(done)
  })

  test.each([firstAccount, homeKey])('Another program starts to write while the login goes, or before the next try: nothing is removed (%s)', async (account) => {
    const file = join(account === firstAccount ? folder : homeAt(), 'cairn.db')
    await cairn.stop()
    let program: DatabaseSync | undefined
    const write = () => {
      program = new DatabaseSync(file)
      program.exec("BEGIN IMMEDIATE; INSERT INTO draft VALUES ('other', 'other', '{}')")
    }
    let late = write
    start((all, name) => ({ ...memoryVault(all, name), clear: async () => (late(), void all.delete(name)) }))
    await cairn.first(account)
    await expect(remove(account, 1)).rejects.toThrow('Nothing is removed.')
    program!.exec("DELETE FROM draft WHERE mr = 'other'; COMMIT")
    program!.close()
    late = () => {}
    beforeEveryChange((name) => {
      if (name === 'renameSync') throw new Error('ENOSPC')
    })
    await expect(remove(account, 1)).rejects.toThrow('Nothing is removed.')
    asBefore()
    write()
    await expect(remove(account, 1)).rejects.toThrow('Nothing is removed.')
    program!.exec('ROLLBACK')
    program!.close()
    expect(await seen()).toEqual(both)
    expect(await remove(account, 1)).toEqual(done)
  })
  test.each([firstAccount, homeKey])('Another program that writes during the move, or after it, gets an error: its words never go without one (%s)', async (account) => {
    const program = new DatabaseSync(join(account === firstAccount ? folder : homeAt(), 'cairn.db'))
    const write = () => {
      try {
        program.exec("INSERT INTO draft VALUES ('other', 'other', '{}')")
        return 'written'
      } catch (error) {
        return (error as Error).message
      }
    }
    const said: string[] = []
    beforeEveryChange((name) => void (name === 'rmSync' || said.push(write())))
    expect(await remove(account, 1)).toEqual(done)
    asBefore()
    said.push(write())
    program.close()
    expect(said).toEqual(['database is locked', 'database is locked', 'attempt to write a readonly database'])
  })

  test.each([firstAccount, homeKey])('A file or the login cannot go: whatever fails, the account is still there and works (%s)', async (account) => {
    await cairn.stop()
    let locked = false
    start((all, name) => ({ ...memoryVault(all, name), clear: async () => (locked ? Promise.reject(new Error('locked')) : void all.delete(name)) }))
    await cairn.first(account)
    const before = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => !/-(wal|shm)$/.test(f)).sort()
    locked = true
    await expect(remove(account, 1)).rejects.toThrow('locked')
    locked = false
    for (let n = 1; ; n++) {
      let count = 0
      beforeEveryChange((name) => {
        // After the last move, only the files that are out of cairn go.
        if (name !== 'rmSync' && ++count === n) throw new Error('ENOSPC')
      })
      const answer = await remove(account, 1).catch((error) => error.message)
      asBefore()
      if (typeof answer !== 'string') break
      expect(answer).toContain('Nothing is removed.')
      expect(await cairn.first(account), `change ${n}`).toMatchObject({ username: account === firstAccount ? 'robin' : 'robin-home' })
      expect(await seen(), `change ${n}`).toEqual(both)
      expect(readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => !/-(wal|shm)$|^removed-\d$/.test(f)).sort(), `change ${n}`).toEqual(before)
      expect(n).toBeLessThan(4)
    }
    expect(await seen()).toEqual(both.filter(([key]) => key !== account))
  })

  test.each([firstAccount, homeKey])('Open merge request with a request that is still busy: it brings nothing back (%s)', async (account) => {
    gitlab.change((s) => (s.hold = 'merge_requests/12'))
    const asked = oauth.api.length
    const busy = [cairn.ask(account, 'refresh', ref), cairn.ask(account, 'pipelines', ref)].map((p) => p.then((value) => value.problem?.kind ?? 'fine', (error) => error.problem?.kind ?? error.message))
    await vi.waitFor(() => expect(oauth.api.length).toBeGreaterThan(asked))
    expect(await remove(account, 1)).toEqual(done)
    gitlab.change((s) => (s.hold = undefined))
    expect(await Promise.all(busy)).toEqual(['cancelled', 'cancelled'])
    // What the page of that merge request still writes when it goes.
    for (const late of [() => cairn.ask(account, 'saveDraft', ref, text('Late')), () => cairn.ask(account, 'saveProgress', ref, { places: {} })]) await expect(late()).rejects.toThrow()
    await new Promise(setImmediate)
    expect(wordsIn(folder, `Text of ${of[account]}`)).toEqual([])
    if (account === homeKey) expect(names()).toEqual([])
    expect(logins.size).toBe(1)
  })

  test('Request that waits until cairn knows whose the folder is, and parts that somebody still holds: the folder does not come back', async () => {
    await cairn.stop()
    start()
    const held = cairn.accounts.of(homeKey)
    const gone = remove(homeKey, 1)
    const late = cairn.ask(homeKey, 'overview').then((o) => o.problem?.kind, (error) => error.problem?.kind)
    expect(await gone).toEqual(done)
    expect(await late).toBe('cancelled')
    await expect(held.gitlab.me('gitlab.com')).rejects.toThrow()
    expect(names()).toEqual([])
    expect([...logins.keys()]).toEqual([''])
  })

  /** As a start leaves it when the folder of robin-home cannot be written. */
  function textForHome() {
    const db = new DatabaseSync(join(folder, 'cairn.db'))
    db.exec('CREATE TABLE aside (batch TEXT, user TEXT, username TEXT, person TEXT, mr TEXT, part TEXT, name TEXT, value TEXT, opened INTEGER)')
    db.prepare("INSERT INTO aside VALUES ('b1', '3', 'robin-home', 'Robin', 'gitlab.com/parcels/api!13', 'draft', 'waits', ?, NULL)").run(JSON.stringify({ ...text('Waits for home'), id: 'waits' }))
    db.close()
  }
  test('Damaged files stay, because a text of another account can be in them: the list names each one', async () => {
    await cairn.stop()
    textForHome()
    writeFileSync(join(folder, 'cairn.db'), readFileSync(join(folder, 'cairn.db')).fill(0, 0, 100))
    expect(() => start()).toThrow(StoreError)
    const aside = setAside(folder)
    start()
    await cairn.first()
    expect((await cairn.accounts.list()).map((a) => a.damaged)).toEqual([[aside], [aside]])
    expect(await remove(firstAccount, 0)).toEqual(done)
    expect(await remove(homeKey, 1)).toEqual(done)
    expect(own()).toEqual(['damaged-1'])
    expect(wordsIn(folder, 'Waits for home')).toEqual(['damaged-1/cairn.db'])
  })

  describe('Text that waits for another person', () => {
    let good: Buffer
    async function wait() {
      await cairn.stop()
      textForHome()
      good = readFileSync(join(homeAt(), 'cairn.db'))
      writeFileSync(join(homeAt(), 'cairn.db'), 'broken'.repeat(1000))
      start()
      await cairn.first()
      expect(rowsOf(folder).aside).toHaveLength(1)
    }
    test('the account where it waits: nothing goes until the text is in the folder of its person', async () => {
      await wait()
      const before = [rowsOf(folder), [...logins]]
      await expect(remove(firstAccount, 1)).rejects.toThrow('What @robin-home read here cannot go to the folder of that account now, so nothing is removed.')
      expect([rowsOf(folder), [...logins]]).toEqual(before)
      writeFileSync(join(homeAt(), 'cairn.db'), good)
      expect(await remove(firstAccount, 1)).toEqual(done)
      expect(await seen()).toEqual([[homeKey, 'in', 2]])
      expect(wordsIn(folder, 'Text of robin')).toEqual([])
    })
    test('its person: the text goes to its folder first, and is counted then', async () => {
      await wait()
      writeFileSync(join(homeAt(), 'cairn.db'), good)
      await expect(remove(homeKey, 1)).rejects.toThrow('There are more texts now')
      expect(await remove(homeKey, 2)).toEqual(done)
      expect(rowsOf(folder).aside).toEqual([])
      expect(names()).toEqual([])
    })
  })

  test.each([firstAccount, homeKey])('Stop halfway a removal: the account is whole or gone, and what comes in its place stays (%s)', async (account) => {
    await cairn.stop()
    const stops: { at: string; folder: string; logins: Logins }[] = []
    let copying = false
    const stop = (at: string) => {
      if (copying) return
      copying = true
      const to = mkdtempSync(join(tmpdir(), 'cairn-store-'))
      cpSync(folder, to, { recursive: true, filter: (from) => !from.endsWith('-shm') })
      stops.push({ at, folder: to, logins: new Map(logins) })
      copying = false
    }
    start((all, name) => ({ ...memoryVault(all, name), clear: async () => (stop('before the login goes'), all.delete(name), stop('after the login went')) }))
    await cairn.first(account)
    beforeEveryChange((name, path) => stop(`before ${name} ${path.slice(folder.length)}`))
    expect(await remove(account, 1)).toEqual(done)
    asBefore()
    stop('at the end')
    // Half of the files that are out of cairn are gone.
    const { at: last, ...moved } = stops.findLast(({ at }) => at.startsWith('before rmSync'))!
    const half = mkdtempSync(join(tmpdir(), 'cairn-store-'))
    cpSync(moved.folder, half, { recursive: true })
    rmSync(join(half, 'removed-1', account === firstAccount ? 'cairn.db' : `${homeKey}/cairn.db`))
    stops.push({ at: `halfway ${last}`, folder: half, logins: moved.logins })
    expect(stops.map(({ at }) => at)).toEqual([
      'before the login goes', 'after the login went', 'before mkdirSync /removed-1',
      `before renameSync ${account === firstAccount ? '/cairn.db' : `/accounts/${homeKey}`}`, 'before rmSync /removed-1', 'at the end', 'halfway before rmSync /removed-1',
    ])

    const other = both.find(([key]) => key !== account)!
    const found: string[] = []
    for (const one of stops) {
      const place = account === firstAccount ? one.folder : homeAt(one.folder)
      const whole = existsSync(join(place, 'cairn.db')) && wordsIn(place, `Text of ${of[account]}`).length > 0
      // cairn 0.3.2 only knows the first folder. It writes there after the stop, in what is there or in a new file.
      const old = new DatabaseSync(join(one.folder, 'cairn.db'))
      old.exec('CREATE TABLE IF NOT EXISTS draft (mr TEXT, id TEXT, value TEXT, PRIMARY KEY (mr, id))')
      old.prepare('INSERT INTO draft VALUES (?, ?, ?)').run('gitlab.com/parcels/api!12', 'later', JSON.stringify({ ...text('Written after the stop'), id: 'later' }))
      old.close()
      for (const turn of [1, 2]) {
        const next = startAccounts(oauth, one.folder, one.logins)
        started.push(next)
        const where = `${one.at}, start ${turn}`
        const more = (key: unknown) => (key === firstAccount ? 2 : 1)
        const mine = [account, one.logins.has(account === firstAccount ? '' : `/accounts/${homeKey}`) ? 'in' : 'ended', more(account)]
        const list = await seen(next)
        expect(list.find(([key]) => key === account), where).toEqual(whole ? mine : undefined)
        expect(list.find(([key]) => key === other[0]), where).toEqual([other[0], 'in', more(other[0])])
        expect(wordsIn(one.folder, 'Written after the stop'), where).not.toEqual([])
        expect(wordsIn(one.folder, `Text of ${of[account]}`).length > 0, where).toBe(whole)
        expect(own(one.folder).filter((f) => f.startsWith('removed')), where).toEqual([])
        await next.stop()
      }
      found.push(whole ? 'whole' : 'gone')
    }
    expect(found).toEqual(['whole', 'whole', 'whole', 'whole', 'gone', 'gone', 'gone'])
  })

  test('First start: the data folder is not there yet, and nothing has to be removed', async () => {
    await cairn.stop()
    rmSync(folder, { recursive: true })
    logins.clear()
    start()
    expect(await cairn.accounts.list()).toMatchObject([{ key: firstAccount, state: 'out', unsent: 0 }])
  })

  test('Files that cannot be removed now: cairn says so, does not open them, and the next start removes them', async () => {
    beforeEveryChange((name) => {
      if (name === 'rmSync') throw new Error('EACCES')
    })
    expect(await remove(homeKey, 1)).toEqual({ told: true, gone: false })
    expect(await remove(firstAccount, 1)).toEqual({ told: true, gone: false })
    asBefore()
    expect(await seen()).toEqual([])
    expect(own()).toEqual(['removed-1', 'removed-2'])
    await cairn.stop()
    start()
    expect(own()).toEqual([])
    expect(await seen()).toEqual([])
  })
})
