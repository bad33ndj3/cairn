/** An invented gitlab.com with a sign-in, on this computer. Its tokens have a clear name, so a test can look for them. Every sign-in gives a pair of tokens of its own. */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { handle, held, people, speaksGraphql, waitOf, type User } from './fake-gitlab'

export const testClient = 'invented-client-id'

export async function createFakeOAuth(folder?: string) {
  let n = 0
  let busy = 0
  let code: { value: string; challenge: string; redirect: string; user: User } | undefined
  /** The pairs that are good now, the newest last. */
  let logins: { user: User; access: string; refresh: string; ends: number }[] = []
  const loginWith = (kind: 'access' | 'refresh', token: string | null) => logins.find((l) => l[kind] === token)
  const drop = (login: (typeof logins)[number]) => void (logins = logins.filter((l) => l !== login))
  const fake = {
    url: '',
    /** Who is signed in to GitLab in the browser. A sign-in gives the tokens of this user. */
    browser: people.robin as User,
    /** A sign-in ends the older pairs of the same user. The documentation of GitLab does not say what it does, so cairn must work with both. */
    endsOlder: false,
    /** Everything that must stay secret. */
    secrets: [] as string[],
    seconds: 7200,
    deny: false,
    /** How long GitLab thinks about a code. */
    slow: 0,
    state: undefined as string | undefined,
    refreshes: 0,
    /** The next answers of the token address. */
    tokenFaults: [] as number[],
    revoked: [] as string[],
    /** The next API request gets this address as its answer. */
    moveTo: undefined as string | undefined,
    /** GitLab gives 401 for this path, also with a good login. It does that when the user may not approve. */
    refuse: undefined as string | undefined,
    api: [] as { path: string; authorization?: string }[],
    /** Requests to the GraphQL address. */
    graphql: [] as { path: string; authorization?: string }[],
    /** The pictures of people, by their path, and everyone who asked for one. They need no login, as on gitlab.com. */
    faces: {} as Record<string, { status?: number; headers?: Record<string, string>; body?: string | Buffer }>,
    faceLog: [] as { path: string; authorization?: string; cookie?: string }[],
    /** Pictures wait for this. */
    holdFaces: undefined as Promise<unknown> | undefined,
    /** The most API requests that waited for an answer at the same time. */
    most: 0,
    /** Ends the login of one user at GitLab, as when they remove cairn there. */
    end: (user?: User) => void (logins = logins.filter((l) => l.user.id !== (user ?? fake.browser).id)),
    expire: (user?: User) => {
      for (const login of logins) if (login.user.id === (user ?? fake.browser).id) login.ends = 0
    },
    close: () => new Promise((done) => server.close(done).closeAllConnections()),
    /** A good pair of tokens, as a login that an older cairn stored. */
    mint: (user?: User) => {
      issue(user ?? fake.browser)
      const { access, refresh, ends } = logins.at(-1)!
      return { access, refresh, ends }
    },
  }
  const issue = (user: User) => {
    n++
    const pair = { access: `SECRET-access-${n}-${'x'.repeat(40)}`, refresh: `SECRET-refresh-${n}-${'x'.repeat(40)}`, ends: Date.now() + fake.seconds * 1000 }
    logins.push({ user, ...pair })
    fake.secrets.push(pair.access, pair.refresh)
    return { access_token: pair.access, refresh_token: pair.refresh, token_type: 'bearer', expires_in: fake.seconds, created_at: Math.floor(Date.now() / 1000) }
  }
  const server = createServer(async (request, answer) => {
    const parts: Buffer[] = []
    for await (const part of request) parts.push(part)
    const text = Buffer.concat(parts).toString()
    const url = new URL(request.url!, fake.url)
    const json = (status: number, value: object) => answer.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))
    if (url.pathname === '/oauth/authorize') {
      const q = url.searchParams
      const redirect = q.get('redirect_uri')!
      if (q.get('client_id') !== testClient || q.get('response_type') !== 'code' || q.get('scope') !== 'api' || q.get('code_challenge_method') !== 'S256') return json(400, { error: 'invalid_request' })
      const state = fake.state ?? q.get('state')!
      code = { value: `SECRET-code-${++n}`, challenge: q.get('code_challenge')!, redirect, user: fake.browser }
      fake.secrets.push(code.value)
      const back = new URLSearchParams(fake.deny ? { error: 'access_denied', error_description: '<b>no</b>', state } : { code: code.value, state })
      return answer.writeHead(302, { Location: `${redirect}?${back}` }).end()
    }
    if (url.pathname === '/oauth/token') {
      const q = new URLSearchParams(text)
      const fault = fake.tokenFaults.shift()
      if (fault) return json(fault, { error: 'invented' })
      if (q.get('client_id') !== testClient || q.has('client_secret')) return json(401, { error: 'invalid_client' })
      if (q.get('grant_type') === 'authorization_code') {
        const verifier = q.get('code_verifier') ?? ''
        fake.secrets.push(verifier)
        const right = code && q.get('code') === code.value && q.get('redirect_uri') === code.redirect && createHash('sha256').update(verifier).digest('base64url') === code.challenge
        const user = right ? code!.user : undefined
        code = undefined
        await new Promise((done) => setTimeout(done, fake.slow))
        if (user && fake.endsOlder) fake.end(user)
        return user ? json(200, issue(user)) : json(400, { error: 'invalid_grant' })
      }
      fake.refreshes++
      await new Promise((done) => setTimeout(done, 30))
      // As GitLab: an old refresh token no longer works.
      const old = loginWith('refresh', q.get('refresh_token'))
      if (!old) return json(400, { error: 'invalid_grant' })
      drop(old)
      return json(200, issue(old.user))
    }
    if (url.pathname === '/oauth/revoke') {
      const token = new URLSearchParams(text).get('token')!
      fake.revoked.push(token)
      const login = loginWith('access', token) ?? loginWith('refresh', token)
      if (login) drop(login)
      return json(200, {})
    }
    if (url.pathname.startsWith('/uploads/')) {
      fake.faceLog.push({ path: request.url!, authorization: request.headers.authorization, cookie: request.headers.cookie })
      await fake.holdFaces
      const { status = 200, headers, body = '' } = fake.faces[url.pathname] ?? { status: 404 }
      return answer.writeHead(status, headers).end(body)
    }
    const graphql = url.pathname === '/api/graphql'
    if (graphql || url.pathname.startsWith('/api/v4/')) {
      const { authorization } = request.headers
      const path = request.url!.slice(graphql ? '/api/'.length : '/api/v4/'.length)
      ;(graphql ? fake.graphql : fake.api).push({ path, authorization })
      if (graphql && !(folder && speaksGraphql(folder))) return json(404, {})
      busy++
      fake.most = Math.max(fake.most, busy)
      answer.once('close', () => busy--)
      const login = loginWith('access', authorization?.replace(/^Bearer /, '') ?? null)
      if (!login || authorization !== `Bearer ${login.access}` || login.ends < Date.now()) return json(401, { error: 'invalid_token' })
      if (fake.refuse === path) return json(401, { message: '401 Unauthorized' })
      // At most 20 seconds, and not after the test removed the folder.
      for (let n = 0; n < 400 && folder && held(folder, path); n++) await new Promise((done) => setTimeout(done, 50))
      const slow = folder ? waitOf(folder) : 0
      if (slow) await new Promise((done) => setTimeout(done, slow))
      if (fake.moveTo) {
        const to = fake.moveTo
        fake.moveTo = undefined
        return answer.writeHead(301, { Location: to }).end()
      }
      const real = folder ? handle(folder, request.method!, path, text ? JSON.parse(text) : undefined, login.user) : { status: 200, headers: { 'X-Test': 'yes' }, body: JSON.stringify({ path, method: request.method, body: text, user: login.user.username }) }
      if (!real) return request.socket.destroy()
      return answer.writeHead(real.status, real.headers).end(real.body)
    }
    json(404, {})
  })
  // Node closes a silent connection after 5 seconds. A test that holds the database longer then lost its next request, on a slow Mac.
  server.keepAliveTimeout = 60_000
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return fake
}
export type FakeOAuth = Awaited<ReturnType<typeof createFakeOAuth>>
