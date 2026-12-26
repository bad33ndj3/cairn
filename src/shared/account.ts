import type { Person } from './types'

/**
 * Which account on this computer: the name of its folder, or `first`. A merge request or a plain text does not fit.
 * It never changes. Main checks every key that it gets.
 */
export type AccountKey = string & { readonly accountKey: unique symbol }

/** The account in the data folder itself. It is always there, also before the first sign-in, so the window can ask at once. */
export const firstAccount = 'first' as AccountKey

/**
 * One account on this computer. `user` is not there until GitLab said whose the login is. `ended`: the user must sign in again. `out`: the user signed out,
 * or nobody ever signed in. `unsent` counts the texts of the user that are not sent.
 * `damaged`: the damaged files that cairn put aside, when there are any. They stay, because nobody can see whose texts are in them.
 */
export type Account = { key: AccountKey; host: string; user?: Person; state: 'in' | 'in-until-quit' | 'ended' | 'out'; unsent: number; damaged?: string[] }
export const isIn = ({ state }: Account) => state === 'in' || state === 'in-until-quit'
/** Everywhere except in Settings, an account that the user signed out does not count. */
export const inPlay = (accounts: Account[]) => accounts.filter((a) => a.state !== 'out')

/** Which other accounts can read a merge request. `unknown`: cairn could not look. */
export type WhoCanOpen = { can: AccountKey[]; cannot: AccountKey[]; unknown: AccountKey[] }
