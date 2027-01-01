/** What the status bar says about the connection with GitLab. */
import { isIn, type Account } from './account'
import type { Problem } from './types'
import { wordsOf } from './words'

/**
 * The service that cairn reads, as the bar names it. Every sentence of the bar takes the name from here.
 * Today there is one. A second one, such as GitHub, is another value of this type.
 */
export type Service = { host: string; name: string }
export const gitlab: Service = { host: 'gitlab.com', name: wordsOf.gitlab.name }

export type Connection = {
  /** `ok`: GitLab answered the last check. `warn`: cairn shows the last data it has. `out`: there is no login. */
  tone: 'ok' | 'warn' | 'out'
  text: string
  /** The service and the account, such as "gitlab.com · @robin". Always there, next to the words of a problem. */
  account: string
  /** Say it out loud: a problem of a check that the user did not ask for, and that nothing else on the screen says. */
  announce: boolean
}

export type ConnectionFacts = {
  /** What the computer knows: `navigator.onLine`. */
  online: boolean
  /** The account of the screen. Undefined until main gave it. */
  me?: Account
  /** The problem of the last check of the screen, when it failed. */
  problem?: Problem
  /** The check ran by itself. A check that the user asked for shows its problem on the screen already. */
  background?: boolean
  service?: Service
}

const quietWords: Partial<Record<Problem['kind'], (name: string) => string>> = {
  offline: (name) => `${name} does not answer. cairn keeps trying.`,
  'too-many': (name) => `${name} asks cairn to wait.`,
}
/** A check that the user asked for is running. */
export const checkingWords = ({ name }: Service = gitlab) => `Checking ${name}…`

export function connection({ online, me, problem, background = false, service = gitlab }: ConnectionFacts): Connection {
  const { host, name } = service
  const out = problem?.kind === 'sign-in' || (!!me && !isIn(me))
  const account = out ? `${host} · not signed in` : me?.user ? `${host} · @${me.user.username}` : host
  if (!online) return { tone: 'warn', text: 'You are offline. You can read on.', account, announce: true }
  // The banner or the start screen asks to sign in. The bar only says it.
  if (out) return { tone: 'out', text: account, account, announce: false }
  if (problem) return { tone: 'warn', text: quietWords[problem.kind]?.(name) ?? 'cairn cannot look for changes now.', account, announce: background }
  return { tone: 'ok', text: account, account, announce: false }
}

/** Pending comments wait for Finish review. They are not in GitLab yet. */
export const pendingWords = (n: number) => (n === 1 ? '1 pending comment, kept on this computer' : `${n} pending comments, kept on this computer`)
/** The short form for the bar while there is a connection. The long form is its tooltip. */
export const pendingShort = (n: number) => (n === 1 ? '1 pending comment' : `${n} pending comments`)
