import { createContext, use } from 'react'
import { firstAccount, type AccountKey } from '../shared/account'
import type { AccountCalls } from '../shared/types'

/** The account of a part of the page. Every screen is inside one, so there is no account to fall back on. */
export const AccountContext = createContext<AccountKey>(undefined as never)
export const useAccount = () => use(AccountContext)

// Main starts the page again as another account when it finds out that the login is of someone else.
const asked = new URLSearchParams(location.search).get('account')
if (asked) localStorage.setItem('account', asked)
/** The account of this page: the one that signed in last. Main looks up every key, so a wrong one opens nothing. */
export const pageAccount = (localStorage.getItem('account') ?? firstAccount) as AccountKey
/** The whole page starts again, so nothing that it kept of one account shows as the other one. */
export function showAccount(account: AccountKey) {
  localStorage.setItem('account', account)
  history.replaceState(null, '', location.pathname)
  location.reload()
}

const made = new Map<AccountKey, AccountCalls>()
/** The calls of one account. The same account always gives the same object. */
export function callsOf(account: AccountKey): AccountCalls {
  const calls = made.get(account) ?? (Object.fromEntries(Object.entries(window.cairn).map(([name, call]) =>
    [name, (...args: unknown[]) => (call as (...args: unknown[]) => unknown)(account, ...args)])) as unknown as AccountCalls)
  made.set(account, calls)
  return calls
}
/** What a screen can ask, as the account it is in. */
export const useCairn = () => callsOf(useAccount())
