import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, StatementSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createFake, link, people } from '../../tests/fake-gitlab'
import { createFakeOAuth, type FakeOAuth } from '../../tests/fake-oauth'
import { memoryVault, startAccounts, type Logins, type Started } from '../../tests/start-accounts'
import { firstAccount, type AccountKey } from '../shared/account'
import type { CairnApi, MrRef } from '../shared/types'
import { accountCalls } from './calls'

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
const start = (vault = memoryVault) => {
  cairn = startAccounts(oauth, folder, logins, vault)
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
  expect(await start().signIn(robin)).toEqual({ account: firstAccount, login: 'in' })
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

test('With its account, the same call does its work with the login of that account', async () => {
  expect(await cairn.ask(firstAccount, 'checkConnection')).toMatchObject({ username: 'robin' })
  expect(await cairn.ask(firstAccount, 'open', link)).toMatchObject({ snapshot: { ref } })
  expect(await cairn.ask(firstAccount, 'recent')).toHaveLength(1)
  expect(new Set(gitlab.log().map((l) => l.user))).toEqual(new Set(['robin']))
  expect(await cairn.ask(firstAccount, 'signOut')).toBe(true)
  expect(await cairn.ask(firstAccount, 'login')).toBe('out')
})

describe('A login proves itself before it takes a place', () => {
  test('a second account gets its own folder, and both work after a restart', async () => {
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in' })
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
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in' })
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
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in-until-quit' })
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(logins).toEqual(before)
    await cairn.stop()
    start()
    expect(await cairn.first()).toMatchObject({ username: 'robin' })
    expect(await cairn.ask(homeKey, 'login')).toBe('out')
  })

  test('this computer cannot store a new login of the same person: the old one stays', async () => {
    await cairn.stop()
    let full = false
    start((all, name) => ({ ...memoryVault(all, name), save: async (text) => !full && (all.set(name, text), true) }))
    await cairn.first()
    const old = tokenOf()
    full = true
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in' })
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
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in' })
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
      const there = who === robin || (names().includes(homeKey) && (await cairn.ask(homeKey, 'login')) === 'in')
      if (!there) expect(await cairn.signIn(who)).toEqual({ account: key, login: 'in' })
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

  test('One login ends: the other one reads and sends without interruption', async () => {
    await cairn.ask(firstAccount, 'open', link)
    oauth.end(home)
    const [mine, other] = await Promise.allSettled([cairn.ask(firstAccount, 'refresh', ref), cairn.first(homeKey)])
    expect(mine.status).toBe('fulfilled')
    expect(other).toMatchObject({ status: 'rejected', reason: { problem: { kind: 'sign-in' } } })
    await cairn.ask(firstAccount, 'saveDraft', ref, text('Still robin'))
    await cairn.ask(firstAccount, 'send', ref, 'one', false)
    expect(gitlab.writes()).toMatchObject([{ user: 'robin' }])
    expect([await cairn.ask(firstAccount, 'login'), await cairn.ask(homeKey, 'login')]).toEqual(['in', 'out'])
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
