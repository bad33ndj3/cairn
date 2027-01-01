import { createContext, use, useSyncExternalStore } from 'react'
import { firstAccount, inPlay, isIn, type Account, type AccountKey } from '../shared/account'
import type { AccountCalls } from '../shared/types'
import { wordsOf, type Words } from '../shared/words'

/** The account of a part of the page. Every screen is inside one, so there is no account to fall back on. */
export const AccountContext = createContext<AccountKey>(undefined as never)
export const useAccount = () => use(AccountContext)
/** The words of the service of this part of the page. Every account is of GitLab now. */
export const useWords = (): Words => wordsOf.gitlab

// Main starts the page again as another account when it finds out that the login is of someone else.
const asked = new URLSearchParams(location.search).get('account')
if (asked) localStorage.setItem('account', asked)
/** `chosen`: the account of the list. It is known before main gives the list of accounts. Main looks up every key, so a wrong one opens nothing. */
let now: { chosen: AccountKey; all?: Account[] } = { chosen: (localStorage.getItem('account') ?? firstAccount) as AccountKey }
const listeners = new Set<() => void>()
function put(next: typeof now) {
  now = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const chosenAccount = () => now.chosen
export const useChosen = () => useSyncExternalStore(subscribe, chosenAccount)
/** The list of now, for after an answer of main. */
export const accountsNow = () => now.all ?? []
/** Undefined until main gave the list. */
export const useAccounts = () => useSyncExternalStore(subscribe, () => now.all)
/** What main knows of the account of this part of the page. */
export function useMe(): Account | undefined {
  const here = useAccount()
  return useAccounts()?.find((a) => a.key === here)
}
/** The user name for beside everything that sends: "@robin". Undefined with one account, because then there is nobody to mix up. */
export function useNamed(): string | undefined {
  const user = useMe()?.user
  return inPlay(useAccounts() ?? []).length > 1 && user ? `@${user.username}` : undefined
}

/** The list becomes the one of this account. An open merge request stays with its own. */
export function choose(account: AccountKey, all = now.all) {
  if (account !== now.chosen) {
    callsOf(now.chosen).leave()
    localStorage.setItem('account', account)
  }
  put({ chosen: account, all })
}
/** The chosen account can be gone or signed out. Then the list is of one that is signed in, and otherwise of one whose login ended. */
function stillGood(all: Account[]): AccountKey {
  const mine = inPlay(all)
  const known = (mine.length ? mine : all).find((a) => a.key === now.chosen)
  return known?.key ?? (mine.find(isIn) ?? mine[0] ?? all[0])?.key ?? firstAccount
}
let asks = 0
let newest = 0
/** Asks main for the accounts, and gives them when every screen has them. */
export async function askAccounts(): Promise<Account[]> {
  const own = ++asks
  const answer = await window.cairn.accounts()
  // An answer that comes after the answer to a later question knows less.
  if (answer.ok && own > newest) {
    newest = own
    choose(stillGood(answer.value), answer.value)
  }
  return accountsNow()
}
window.cairn.onAccounts(() => void askAccounts())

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
