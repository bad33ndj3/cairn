import type { Person } from '../shared/types'
import type { Words } from '../shared/words'
import type { Answer, SendRequest } from './gitlab'
import { fail, ProblemError } from './problem'

/** Every question to GitHub. */

export const githubHost = 'github.com'
/** They go to `wordsOf` in words.ts when cairn opens a link of GitHub: each service there has an example in the message about an unknown link. */
export const githubWords: Words = { name: 'GitHub', thing: 'pull request', sign: '#' }
const { name } = githubWords

const unreadable = () => fail('other', `${name} gave an answer that cairn cannot read.`, githubHost)

/** `sign-in` and "no answer" come from the login. The words of GitHub can have text of others, so they are not in the message. */
function problemOf({ status, headers }: Answer): never {
  const wait = Number(headers.get('retry-after'))
  // https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#exceeding-the-rate-limit
  if (status === 429 || (status === 403 && (wait > 0 || headers.get('x-ratelimit-remaining') === '0'))) {
    throw new ProblemError({ kind: 'too-many', message: `${name} got too many requests. Try again later.`, host: githubHost, ...(wait > 0 && { wait }) }, status)
  }
  if (status >= 500) throw new ProblemError({ kind: 'offline', message: `${name} has a problem (HTTP ${status}).`, host: githubHost }, status)
  throw new ProblemError({ kind: 'refused', message: `${name} refused this (HTTP ${status}).`, host: githubHost }, status)
}

export function createGitHub(send: SendRequest) {
  return {
    /** Whose login this is: https://docs.github.com/en/rest/users/users#get-the-authenticated-user */
    async me(): Promise<Person> {
      const answer = await send(githubHost, 'GET', 'user')
      if (answer.status !== 200) return problemOf(answer)
      let user: { id?: unknown; login?: unknown; name?: unknown } | null
      try {
        user = JSON.parse(answer.body.toString('utf8'))
      } catch {
        return unreadable()
      }
      // The number names the folder of this account, so a strange one is no person.
      const { id, login, name: full } = user ?? {}
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || typeof login !== 'string' || !login) return unreadable()
      return { id, username: login, name: typeof full === 'string' && full ? full : login }
    },
  }
}
