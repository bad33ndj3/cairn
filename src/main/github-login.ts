import { githubHost, githubWords } from './github'
import { createLogin, type LoginService, type Tokens, type Vault } from './oauth'
import { fail, ProblemError } from './problem'

/**
 * The sign-in of GitHub: the user types a code on its website (device flow). See decision 1 in openspec/changes/github-reviews/design.md.
 * https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
 * The rules for a login are in oauth.ts. Here is only what GitHub does in its own way.
 */

/**
 * THE PLACE FOR THE CLIENT ID of the GitHub App of cairn. It is public, and there is no secret.
 * Empty: the app is not registered yet. Then cairn starts no sign-in at GitHub, and leaves its folders alone.
 */
export const githubClientId: string = ''

/** Where the user types the code. cairn names this address, and never one from an answer. */
export const codePage = `https://${githubHost}/login/device`
/** The version of the REST API. tests/github-api.json has the same one, and the fake GitHub refuses another. */
const apiVersion = '2026-03-10'

/** What the screen shows while cairn waits for the user. `answers` is false while GitHub does not answer: the code stays good. */
export type SignInCode = { code: string; page: string; answers: boolean }

export type GitHubOptions = {
  clientId: string
  /** Only tests change these. `server` is github.com and its API in one. `wait` is in milliseconds. */
  server?: string
  wait?(time: number): Promise<unknown>
}
type Options = GitHubOptions & {
  vault: Vault
  /** The code is there, or GitHub stopped or started answering. A login that is only used shows nothing. */
  show?(code: SignInCode): void
}

export const createGitHubLogin = ({ vault, ...options }: Options) => createLogin(githubLogin(options), vault)

const { name } = githubWords
const signInAgain = (message: string): never => fail('sign-in', message, githubHost)
const noAnswer = () => fail('offline', `${name} did not answer.`, githubHost)
const tooOld = () => signInAgain('This code is too old. Ask for a new one.')
/** In milliseconds. Without a number that makes sense, the one that the documentation names. */
const timeOf = (seconds: unknown, usual: number) => (typeof seconds === 'number' && seconds > 0 ? seconds : usual) * 1000

function githubLogin({ clientId, server, wait = (time) => new Promise((done) => setTimeout(done, time)), show = () => {} }: Omit<Options, 'vault'>): LoginService {
  if (!clientId) throw new Error('cairn has no client id for GitHub')
  const web = server ?? `https://${githubHost}`
  const api = `${server ?? 'https://api.github.com'}/`
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': apiVersion, 'User-Agent': 'cairn' }

  /** One question about a login. GitHub says no with the status 200 and an `error`. An answer without JSON says nothing about the login, so it counts as no answer. */
  async function post(path: string, fields: Record<string, string>): Promise<Record<string, unknown>> {
    const answer = await fetch(`${web}/login/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'User-Agent': headers['User-Agent'] },
      body: new URLSearchParams({ client_id: clientId, ...fields }),
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    }).catch(noAnswer)
    const said: unknown = answer.status === 429 || answer.status >= 500 ? undefined : await answer.json().catch(() => undefined)
    return said && typeof said === 'object' ? (said as Record<string, unknown>) : noAnswer()
  }
  /** The new login in an answer, when there is one. */
  const tokensIn = ({ access_token: access, refresh_token: refresh, expires_in: life }: Record<string, unknown>): Tokens | undefined =>
    typeof access === 'string' && typeof refresh === 'string' ? { access, refresh, ends: Date.now() + timeOf(life, 8 * 60 * 60) } : undefined

  return {
    name,
    host: githubHost,
    clientId,
    server: web,
    onlyHost: (host) => host === githubHost || fail('other-server', `This login is only for ${githubHost}.`, host),
    api,
    addressOf: (_, path) => api + path,
    headers,
    // It says 403 or 404 then.
    refusesWith401: false,

    async ask(take, stopped) {
      const given = await Promise.race([post('device/code', {}), stopped])
      if (given.error === 'device_flow_disabled') return signInAgain(`${name} does not let cairn sign in with a code now. Look if there is a newer cairn.`)
      const { device_code: device, user_code: code } = given
      if (typeof device !== 'string' || typeof code !== 'string') return signInAgain(`${name} gave no code. Try again.`)
      const ends = Date.now() + timeOf(given.expires_in, 15 * 60)
      let pause = timeOf(given.interval, 5)
      let waits = true
      let answers = true
      const tell = () => waits && show({ code, page: codePage, answers })

      const untilSignedIn = async () => {
        for (;;) {
          // After "stop" it ends here, so nothing asks about this code anymore.
          await Promise.race([wait(pause), stopped])
          if (Date.now() >= ends) return tooOld()
          const said = await post('oauth/access_token', { device_code: device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }).catch((error) => {
            if (!(error instanceof ProblemError) || error.problem.kind !== 'offline') throw error
          })
          const tokens = said && tokensIn(said)
          if (tokens) return void (await take(tokens))
          if (answers !== !!said) {
            answers = !!said
            tell()
          }
          switch (said?.error) {
            case undefined:
            case 'authorization_pending':
              break
            case 'slow_down':
              pause = timeOf(said!.interval, pause / 1000 + 5)
              break
            case 'access_denied':
              return signInAgain(`You did not give cairn access in ${name}.`)
            case 'expired_token':
              return tooOld()
            default:
              return signInAgain(`${name} did not accept the login. Ask for a new code.`)
          }
        }
      }
      tell()
      try {
        await Promise.race([untilSignedIn(), stopped])
      } finally {
        waits = false
      }
    },

    /**
     * Without a secret: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
     * Not measured yet (M7 in design.md). When GitHub wants a secret after all, it refuses here, and the user signs in again every 8 hours.
     */
    async renew(refresh) {
      const said = await post('oauth/access_token', { grant_type: 'refresh_token', refresh_token: refresh })
      if (typeof said.error !== 'string' || said.error === 'slow_down') return tokensIn(said) ?? noAnswer()
      return signInAgain(`${name} did not accept the login. Sign in again.`)
    },

    /** Takes both tokens, without a login and without a secret. 202 means that GitHub accepted it: https://docs.github.com/en/rest/credentials/revoke */
    async end({ access, refresh }) {
      const answer = await fetch(`${api}credentials/revoke`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ credentials: [access, refresh] }),
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      }).catch(() => undefined)
      return answer?.status === 202
    },
  }
}
