/**
 * Which account on this computer: the name of its folder, or `first`. A merge request or a plain text does not fit.
 * It never changes. Main checks every key that it gets.
 */
export type AccountKey = string & { readonly accountKey: unique symbol }

/** The account in the data folder itself. It is always there, also before the first sign-in, so the window can ask at once. */
export const firstAccount = 'first' as AccountKey
