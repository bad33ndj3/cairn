import { createContext, use } from 'react'
import type { AccountKey } from '../shared/account'
import type { AccountCalls } from '../shared/types'

/** The account of a part of the page. Every screen is inside one, so there is no account to fall back on. */
export const AccountContext = createContext<AccountKey>(undefined as never)
export const useAccount = () => use(AccountContext)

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
