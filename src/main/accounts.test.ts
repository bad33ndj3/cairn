import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createFake, link } from '../../tests/fake-gitlab'
import { createFakeOAuth, testClient, type FakeOAuth } from '../../tests/fake-oauth'
import { firstAccount } from '../shared/account'
import type { CairnApi, MrRef } from '../shared/types'
import { createAccounts, type Accounts } from './accounts'
import { accountCalls } from './calls'

let oauth: FakeOAuth
let accounts: Accounts
let gitlab: ReturnType<typeof createFake>
beforeEach(async () => {
  gitlab = createFake({ 'src/worker.ts': { old: 'const a = 1\n', new: 'const a = 2\n' } })
  oauth = await createFakeOAuth(gitlab.folder)
  let kept: string | undefined
  accounts = createAccounts({
    folder: mkdtempSync(join(tmpdir(), 'cairn-store-')),
    clientId: testClient,
    vault: { load: async () => kept, save: async (text) => ((kept = text), true), clear: async () => void (kept = undefined) },
    openBrowser: async (url) => void fetch(url).catch(() => {}),
    showFace: () => {},
    server: oauth.url,
  })
  expect(await accounts.signIn()).toBe('in')
})
afterEach(async () => {
  accounts.close()
  await oauth.close()
})

const calls = () => Object.values(accountCalls(accounts)).flat()
const ref: MrRef = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }

// This goes over the calls that `main.ts` gives to the window. A call that is missing there does not compile.
test('A call without a good account: every call gives an error, and nothing goes out', async () => {
  const before = oauth.api.length + oauth.graphql.length
  expect(calls().length).toBeGreaterThan(35)
  for (const { name, work } of calls()) {
    // The last one is a call as it was before there were accounts.
    for (const wrong of [[] as unknown[], [undefined, ref], ['second', ref], ['../', ref], ['first/../first', ref], [['first'], ref], ['__proto__', ref], [ref]]) {
      expect(() => work(wrong[0], ...wrong.slice(1)), `${name}(${JSON.stringify(wrong)})`).toThrow('unknown account')
    }
  }
  expect(oauth.api.length + oauth.graphql.length).toBe(before)
  expect(gitlab.writes()).toEqual([])
})

test('With its account, the same call does its work with the login of that account', async () => {
  const ask = (name: string, ...args: unknown[]) => calls().find((c) => c.name === name)!.work(firstAccount, ...args)
  expect(await ask('checkConnection')).toMatchObject({ username: 'robin' })
  expect(await ask('open', link)).toMatchObject({ snapshot: { ref } })
  expect(await ask('recent')).toHaveLength(1)
  expect(new Set(gitlab.log().map((l) => l.user))).toEqual(new Set(['robin']))
  expect(await ask('signOut')).toBe(true)
  expect(await ask('login')).toBe('out')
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
