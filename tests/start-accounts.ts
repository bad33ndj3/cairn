/** Starts the main process of cairn without Electron: its accounts, and the calls that a window can make. The logins stay in memory. */
import { firstAccount, type AccountKey } from '../src/shared/account'
import type { AccountCalls } from '../src/shared/types'
import { createAccounts } from '../src/main/accounts'
import { accountCalls } from '../src/main/calls'
import type { Vault } from '../src/main/oauth'
import type { User } from './fake-gitlab'
import { testClient, type FakeOAuth } from './fake-oauth'

/** The stored logins, by folder. The first folder is ''. */
export type Logins = Map<string, string>
export const memoryVault = (logins: Logins, name: string): Vault => ({ load: async () => logins.get(name), save: async (text) => (logins.set(name, text), true), clear: async () => void logins.delete(name) })

export function startAccounts(oauth: FakeOAuth, folder: string, logins: Logins, vault = memoryVault) {
  /** The accounts that the window started again as. */
  const restarts: (AccountKey | undefined)[] = []
  const accounts = createAccounts({
    folder,
    clientId: testClient,
    vault: (at) => vault(logins, at.slice(folder.length)),
    openBrowser: async (url) => void fetch(url).catch(() => {}),
    showFace: () => {},
    startAgain: (account) => restarts.push(account),
    server: oauth.url,
  })
  let open = true
  const { asked, told } = accountCalls(accounts)
  const calls = new Map([...asked, ...told].map(({ name, work }) => [name, work]))
  const ask = <Name extends keyof AccountCalls>(account: AccountKey, name: Name, ...args: Parameters<AccountCalls[Name]>): Promise<any> => Promise.resolve().then(() => calls.get(name)!(account, ...args))
  return {
    accounts,
    restarts,
    ask,
    signIn: (user: User) => ((oauth.browser = user), accounts.signIn()),
    /** The first request of a start. When cairn sorted something, it refuses what the window asked before that, and the window starts again. */
    first: (account = firstAccount): Promise<User> =>
      ask(account, 'checkConnection').catch((error) => (error.problem?.kind === 'cancelled' ? ask(account, 'checkConnection') : Promise.reject(error))),
    async stop() {
      // Opening a merge request cleans up a moment later.
      await new Promise(setImmediate)
      if (open) accounts.close()
      open = false
    },
  }
}
export type Started = ReturnType<typeof startAccounts>
