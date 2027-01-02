import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { onlyGitLabCom } from '../shared/link'
import type { Login } from '../shared/types'
import { wordsOf } from '../shared/words'
import type { Answer, Method, SendRequest } from './gitlab'
import { fail, ProblemError } from './problem'

/**
 * The login of cairn itself: the rules that are the same for every service, and below them what only GitLab does.
 * Only this file holds the tokens. The part of a service sees them while it asks, renews or ends them. They never go into a message, an error or a log.
 */

/** Names the application on gitlab.com. It is public, not a secret. */
export const clientId = '32f3c51e5ee62f796719bad8671d0a52a83d110e4a6df77cfb3d98ef18c0896a'
export const oauthHost = 'gitlab.com'
/** Each GitLab server needs an OAuth application of its own, so other servers come later. Nothing goes out for them. */
export const onlyOurHost = (host: string) => host === oauthHost || fail('other-server', onlyGitLabCom, host)

/** Keeps text on this computer, encrypted. It answers false when it cannot do that safely. */
export type Vault = { load(): Promise<string | undefined>; save(text: string): Promise<boolean>; clear(): Promise<void> }

type Options = {
  clientId: string
  vault: Vault
  openBrowser(url: string): Promise<void>
  /** Only tests change these. */
  server?: string
  port?: number
  limit?: number
}
export type Tokens = { access: string; refresh: string; ends: number }
/** What differs between services. */
export type LoginService = {
  /** For the texts. */
  name: string
  host: string
  clientId: string
  /** Where the login is from. A stored login of another server or application is not used. */
  server: string
  /** Gives an error for every other host. */
  onlyHost(host: string): unknown
  /** The REST API. A redirect is only followed to an address that starts with this. */
  api: string
  /** Where a request goes. For GitLab that is also GraphQL, which is not below `api`. */
  addressOf(method: Method, path: string): string
  /** What every request has, apart from the login. */
  headers: Record<string, string>
  /** Gives 401 also when the login is good and the user may not do this. */
  refusesWith401: boolean
  /** Lets the user sign in. `take` stores the login, or ends it and answers false when nobody waits for it anymore. `stopped` fails when the user stops. */
  ask(take: (next: Tokens) => Promise<boolean>, stopped: Promise<never>): Promise<void>
  /** A `sign-in` problem means that the service refused, and then the login is over. After any other problem the login stays. */
  renew(refresh: string): Promise<Tokens>
  /** Answers whether the service confirmed it. */
  end(old: Tokens): Promise<boolean>
}
/** How one login gives its tokens to another one. Only this file can ask for it, so no other file ever holds a token. */
const given = new WeakMap<object, { server: string; look(): Promise<Tokens | undefined>; forget(): Promise<void> }>()

const random = () => randomBytes(32).toString('base64url')
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function createLogin(service: LoginService, vault: Vault) {
  const { name, host, clientId, server, api } = service
  const askAgain = (message: string): never => fail('sign-in', message, host)
  const ended = () => askAgain(`Your login on ${host} has ended. Sign in again. Text you did not send stays.`)
  const noAnswer = () => fail('offline', `${name} did not answer.`)
  let tokens: Tokens | undefined
  /** The number of the user that the login is of. A login that an older cairn stored does not have it. */
  let owner: string | undefined
  let kept = true
  /** The service ended the login. This stays true until the user signs in or out. */
  let over = false
  let loading: Promise<void> | undefined
  /** The one change of the tokens that is busy: a renewal, or tokens from another login. A request waits for it. */
  let refreshing: Promise<Tokens> | undefined
  let signing: { done: Promise<void>; stop(): void } | undefined

  // Tokens of another server or application are of no use here, and must not go to this one.
  const load = () =>
    (loading ??= vault.load().then((text) => {
      if (!text || tokens) return
      const stored = JSON.parse(text)
      if (stored.server === server && stored.clientId === clientId) [tokens, owner] = [stored.tokens, stored.user]
    // A keychain that does not answer now (locked, busy) may answer at the next request.
    }).catch(() => void (loading = undefined)))

  const save = (tokens: Tokens, user: string | undefined) => vault.save(JSON.stringify({ server, clientId, tokens, user })).catch(() => false)
  async function keep(next: Tokens) {
    kept = await save(next, owner)
    // The old pair no longer works, so it must not stay behind.
    if (!kept) await vault.clear().catch(() => {})
    tokens = next
    over = false
    return next
  }
  async function forget() {
    tokens = owner = undefined
    await vault.clear()
  }

  /** A refresh ends both old tokens. So there is one at a time, and the new pair is stored before anyone uses it. */
  const refresh = () =>
    (refreshing ??= (async () => {
      try {
        return await keep(await service.renew(tokens!.refresh))
      } catch (error) {
        if (!(error instanceof ProblemError) || error.problem.kind !== 'sign-in') throw error
        await forget()
        over = true
        return ended()
      }
    })().finally(() => (refreshing = undefined)))

  /** Waits until nothing else changes the tokens. */
  async function change(work: () => Promise<Tokens>) {
    while (refreshing) await refreshing.catch(() => {})
    return (refreshing = work().finally(() => (refreshing = undefined)))
  }

  const notSignedIn = () => (over ? ended() : askAgain(`You are not signed in to ${host}.`))
  async function current(): Promise<Tokens> {
    await load()
    if (refreshing) return refreshing
    if (!tokens) return notSignedIn()
    return tokens.ends - Date.now() < 60_000 ? refresh() : tokens
  }

  function signIn(): Promise<void> {
    if (signing) return signing.done
    let stop!: (error: unknown) => void
    const stopped = new Promise<never>((_, no) => (stop = no))
    stopped.catch(() => {})
    let waits = true
    const take = async (next: Tokens) => {
      // The user stopped while the service was answering.
      if (!waits) return await service.end(next), false
      await load()
      // It can be someone else now.
      owner = undefined
      await keep(next)
      return true
    }
    const done = service.ask(take, stopped).finally(() => {
      waits = false
      signing = undefined
    })
    signing = {
      done,
      stop() {
        waits = false
        stop(new ProblemError({ kind: 'cancelled', message: 'You stopped signing in.' }))
      },
    }
    return done
  }

  /** Answers false when the service did not confirm, or when the stored login could not be read, so the service was not told. The tokens on this computer are gone in both cases. */
  async function signOut(): Promise<boolean> {
    await load()
    await refreshing?.catch(() => {})
    const asked = tokens && service.end(tokens)
    const read = !!loading
    over = false
    await forget()
    return (await asked) ?? read
  }
  /** Signs out as a part of something larger. When `work` fails, the login is back. The service hears it after that, because nothing brings it back there. */
  async function signOutWith(work: () => void): Promise<boolean> {
    await load()
    await refreshing?.catch(() => {})
    const [old, user, read] = [tokens, owner, !!loading]
    try {
      await forget()
      work()
    } catch (error) {
      owner = user
      if (old) await keep(old)
      throw error
    }
    return old ? service.end(old) : read
  }

  const headersOf = (login: Tokens) => ({ ...service.headers, Authorization: `Bearer ${login.access}` })
  const send: SendRequest = async (to, method, path, body, read) => {
    service.onlyHost(to)
    let address = service.addressOf(method, path)
    // A path such as `projects/..` would end up at another place than the one that was asked for.
    if (new URL(address).href !== address) return fail('other', 'cairn cannot make an address for this.')
    let login = await current()
    for (let turn = 0, again = false; ; turn++) {
      const answer = await fetch(address, {
        method,
        headers: { ...headersOf(login), ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(120_000),
      }).catch(noAnswer)
      if (answer.status === 401) {
        if (again) {
          // GitLab gives the same answer when the user may not approve. Then the login is still good.
          const user = service.refusesWith401 && method === 'POST' && (await fetch(`${api}user`, { headers: headersOf(login), redirect: 'manual', signal: AbortSignal.timeout(30_000) }).catch(noAnswer))
          if (user && user.ok) return { status: 401, headers: new Map(answer.headers), body: Buffer.from(await answer.arrayBuffer().catch(noAnswer)) }
          await forget()
          over = true
          return ended()
        }
        again = true
        // Another request may have refreshed it in the meantime.
        login = tokens && tokens.access !== login.access ? tokens : await (tokens ? refresh() : current())
        continue
      }
      if (answer.status >= 300 && answer.status < 400) {
        // A service does this for a project that moved. The token never goes to another place.
        const next = new URL(answer.headers.get('location') ?? '', address).href
        if (!['GET', 'HEAD'].includes(method) || turn > 3 || !next.startsWith(api)) return fail('other', `${name} sent cairn to another address. cairn does not follow it.`)
        address = next
        continue
      }
      if (read) return { status: answer.status, headers: new Map(answer.headers), ...await read(answer).catch(noAnswer) }

      const bytes = await answer.arrayBuffer().catch(noAnswer)
      return { status: answer.status, headers: new Map(answer.headers), body: Buffer.from(bytes) } satisfies Answer
    }
  }

  const oauth = {
    send,
    signIn,
    stopSignIn: () => signing?.stop(),
    signOut,
    signOutWith,
    notSignedIn,
    async login(): Promise<Login> {
      await load()
      return !tokens ? 'out' : kept ? 'in' : 'in-until-quit'
    },
    /** The number of the user, when cairn asked the service for it since the login began. */
    async user(): Promise<string | undefined> {
      await load()
      return owner
    },
    /** Writes the number beside the tokens. When that does not work, the login stays as it is, and the next start asks the service again. */
    async belongsTo(user: string) {
      await load()
      if (!tokens) return
      await change(async () => {
        if (!tokens) return ended()
        owner = user
        await save(tokens, user)
        return tokens
      })
    },
    /**
     * Takes over the tokens of another login, which is empty after that. The new pair is on the disk before the old one ends.
     * When this computer cannot store the new pair, an old one stays and the new one ends. Without an old one, the new one works until cairn stops.
     */
    async takeFrom(other: object, user: string) {
      const from = given.get(other)!
      if (from.server !== server) throw new Error('a login of another service')
      const next = await from.look()
      if (!next) return askAgain('The login is gone. Sign in again.')
      await load()
      await change(async () => {
        const old = tokens?.refresh === next.refresh ? undefined : tokens
        // What is read back is what the next start finds.
        const stored = (await save(next, user)) && !!(await vault.load().catch(() => undefined))?.includes(next.refresh)
        const stays = old && !stored
        if (stays) await save(old, owner)
        else [tokens, owner, kept, over] = [next, user, stored, false]
        await from.forget()
        const useless = stays ? next : old
        if (useless) void service.end(useless)
        return tokens!
      })
    },
  }
  given.set(oauth, {
    server,
    async look() {
      await load()
      await refreshing?.catch(() => {})
      return tokens
    },
    forget,
  })
  return oauth
}
export type OAuth = ReturnType<typeof createLogin>

function page(answer: ServerResponse, status: number, text: string) {
  answer.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    Connection: 'close',
  })
  answer.end(`<!doctype html><html lang="en"><title>cairn</title><body style="font: 18px system-ui; margin: 20vh auto; max-width: 32em"><h1>cairn</h1><p>${text}</p></body></html>`)
}

/** GitLab: the browser comes back to this computer with a code (PKCE). */
export const createOAuth = ({ vault, ...options }: Options) => createLogin(gitlabLogin(options), vault)

function gitlabLogin({ clientId, openBrowser, server = `https://${oauthHost}`, port = server === `https://${oauthHost}` ? 47823 : 0, limit = 5 * 60_000 }: Omit<Options, 'vault'>): LoginService {
  const { name } = wordsOf.gitlab
  const askAgain = (message: string): never => fail('sign-in', message, oauthHost)
  const noAnswer = () => fail('offline', `${name} did not answer.`)
  let redirect = `http://127.0.0.1:${port}/callback`

  const post = (path: string, fields: Record<string, string>) =>
    fetch(`${server}/oauth/${path}`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, ...fields }), redirect: 'manual', signal: AbortSignal.timeout(30_000) }).catch(noAnswer)

  async function askTokens(fields: Record<string, string>): Promise<Tokens> {
    const answer = await post('token', { redirect_uri: redirect, ...fields })
    if (answer.status === 429 || answer.status >= 500) return fail('offline', `${name} has a problem (HTTP ${answer.status}).`)
    const t = answer.status === 200 ? await answer.json().catch(() => undefined) : undefined
    if (typeof t?.access_token !== 'string' || typeof t.refresh_token !== 'string') return askAgain(`${name} did not accept the login. Sign in again.`)
    return { access: t.access_token, refresh: t.refresh_token, ends: Date.now() + (Number(t.expires_in) || 7200) * 1000 }
  }

  const revoke = async (old: Tokens) => {
    const asked = [post('revoke', { token: old.refresh, token_type_hint: 'refresh_token' }), post('revoke', { token: old.access })]
    return (await Promise.all(asked.map((p) => p.then((a) => a.status === 200, () => false)))).every(Boolean)
  }

  /** Opens the browser and waits for the one answer that belongs to this sign-in. */
  async function wait(listener: Server, take: (next: Tokens) => Promise<boolean>, stopped: Promise<never>): Promise<void> {
    const [state, verifier] = [random(), random()]
    const answered = new Promise<void>((done, stop) => {
      let used = false
      listener.on('request', async (request, answer) => {
        const url = new URL(request.url ?? '/', redirect)
        if (request.method !== 'GET' || url.pathname !== '/callback' || request.headers.host !== new URL(redirect).host) return page(answer, 404, 'There is nothing here.')
        // Any page in the browser can call this address. Only GitLab knows the state.
        if (used || !same(url.searchParams.get('state') ?? '', state)) return page(answer, 400, 'This answer does not belong to the sign-in that cairn started. Go back to cairn and try again.')
        used = true
        try {
          const code = url.searchParams.get('code')
          if (!code) askAgain(`You did not give cairn access in ${name}.`)
          const next = await askTokens({ grant_type: 'authorization_code', code: code!, code_verifier: verifier })
          if (!(await take(next))) return
          answer.on('close', done)
          page(answer, 200, 'You are signed in. You can close this page and go back to cairn.')
        } catch (error) {
          answer.on('close', () => stop(error))
          page(answer, 400, 'You are not signed in. Go back to cairn to see why.')
        }
      })
    })
    answered.catch(() => {})
    await new Promise<void>((done, stop) => {
      listener.once('error', stop)
      listener.listen(port, '127.0.0.1', done)
    }).catch(() => askAgain(`Another program uses port ${port} of this computer. cairn needs it for a moment to sign in. Close that program and try again.`))
    // Local sign-ins get a free port, even when two worktrees sign in at once.
    const address = listener.address()
    if (address && typeof address !== 'string') redirect = `http://127.0.0.1:${address.port}/callback`
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', state, scope: 'api', code_challenge: challenge, code_challenge_method: 'S256' })
    await openBrowser(`${server}/oauth/authorize?${query}`).catch(() => askAgain('cairn could not open your browser.'))
    await Promise.race([answered, stopped])
  }

  return {
    name,
    host: oauthHost,
    clientId,
    server,
    onlyHost: onlyOurHost,
    api: `${server}/api/v4/`,
    // The only address outside the REST API, and only to ask: https://docs.gitlab.com/api/graphql/
    addressOf: (method, path) => (method === 'GET' && path.startsWith('graphql?') ? `${server}/api/${path}` : `${server}/api/v4/${path}`),
    headers: {},
    refusesWith401: true,
    async ask(take, stopped) {
      const listener = createServer()
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new ProblemError({ kind: 'sign-in', message: 'cairn waited too long for an answer from your browser. Try again.', host: oauthHost })), limit)
      })
      const noMore = Promise.race([stopped, late])
      // It can come while the browser still opens, and nobody listens to it then.
      noMore.catch(() => {})
      try {
        await wait(listener, take, noMore)
      } finally {
        clearTimeout(timer)
        listener.close()
        listener.closeAllConnections()
      }
    },
    renew: (refresh) => askTokens({ grant_type: 'refresh_token', refresh_token: refresh }),
    end: revoke,
  }
}
