/** What the status bar says about the connection with GitLab. */
import type { Login, Problem } from './types'

export type Connection = {
  /** `ok`: GitLab answered the last check. `warn`: cairn shows the last data it has. `out`: there is no login. */
  tone: 'ok' | 'warn' | 'out'
  text: string
  /** Say it out loud: a problem of a check that the user did not ask for, and that nothing else on the screen says. */
  announce: boolean
}

export type ConnectionFacts = {
  /** What the computer knows: `navigator.onLine`. */
  online: boolean
  login?: Login
  /** The problem of the last check of the screen, when it failed. */
  problem?: Problem
  /** The check ran by itself. A check that the user asked for shows its problem on the screen already. */
  background?: boolean
  host?: string
}

const quietWords: Partial<Record<Problem['kind'], string>> = {
  offline: 'GitLab does not answer. cairn keeps trying.',
  'too-many': 'GitLab asks cairn to wait.',
}

export function connection({ online, login, problem, background = false, host = 'gitlab.com' }: ConnectionFacts): Connection {
  if (!online) return { tone: 'warn', text: 'You are offline. You can read on.', announce: true }
  // The banner or the start screen asks to sign in. The bar only says it.
  if (problem?.kind === 'sign-in' || login === 'out') return { tone: 'out', text: `${host} · not signed in`, announce: false }
  if (problem) return { tone: 'warn', text: quietWords[problem.kind] ?? 'cairn cannot look for changes now.', announce: background }
  return { tone: 'ok', text: login ? `${host} · you` : host, announce: false }
}

/** Pending comments wait for Finish review. They are not in GitLab yet. */
export const pendingWords = (n: number) => (n === 1 ? '1 pending comment, kept on this computer' : `${n} pending comments, kept on this computer`)
