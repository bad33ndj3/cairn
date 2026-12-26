import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { createFake, people, project } from '../../tests/fake-gitlab'
import { createFakeOAuth, testClient, type FakeOAuth } from '../../tests/fake-oauth'
import { createOAuth, type Vault } from './oauth'

let fake: FakeOAuth
let other: Awaited<ReturnType<typeof createFakeOAuth>>
beforeEach(async () => {
  fake = await createFakeOAuth()
  other = await createFakeOAuth()
})
afterEach(() => Promise.all([fake.close(), other.close()]))

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo
      s.close(() => done(port))
    })
  })
/** A vault in memory, that writes down what happened. */
function memory(works = true) {
  const v = { text: undefined as string | undefined, saves: 0, before: async () => {} }
  const vault: Vault = {
    load: async () => v.text,
    save: async (text) => {
      await v.before()
      v.saves++
      if (works) v.text = text
      return works
    },
    clear: async () => void (v.text = undefined),
  }
  return Object.assign(v, { vault })
}
async function setup(more: Partial<Parameters<typeof createOAuth>[0]> = {}, box = memory()) {
  const port = await freePort()
  const pages: { status: number; text: string }[] = []
  const visit = async (url: string) => {
    const answer = await fetch(url)
    pages.push({ status: answer.status, text: await answer.text() })
  }
  const oauth = createOAuth({ clientId: testClient, vault: box.vault, server: fake.url, port, openBrowser: async (url) => void visit(url).catch(() => {}), ...more })
  return { oauth, box, port, pages, get: (path = 'user') => oauth.send('gitlab.com', 'GET', path) }
}
const problem = (work: Promise<unknown>) => work.then(() => undefined, (error) => ({ kind: error.problem?.kind, message: String(error.message) }))

describe('sign in', () => {
  test('two local logins can wait for a browser at the same time', async () => {
    const urls: string[] = []
    const options = { port: undefined, openBrowser: async (url: string) => void urls.push(url) }
    const a = await setup(options)
    const b = await setup(options)
    const both = Promise.allSettled([a.oauth.signIn(), b.oauth.signIn()])
    try {
      await expect.poll(() => urls.length).toBe(2)
      const ports = urls.map((url) => new URL(new URL(url).searchParams.get('redirect_uri')!).port)
      expect(new Set(ports).size).toBe(2)
      expect(ports).not.toContain('0')
    } finally {
      a.oauth.stopSignIn()
      b.oauth.stopSignIn()
      await both
    }
  })
  test('a good login is stored and used', async () => {
    const { oauth, box, get, port, pages } = await setup()
    expect(await oauth.login()).toBe('out')
    expect(await problem(get())).toMatchObject({ kind: 'sign-in' })
    await oauth.signIn()
    expect(await oauth.login()).toBe('in')
    await expect.poll(() => pages).toEqual([{ status: 200, text: expect.stringContaining('You are signed in') }])
    const answer = await get('projects/a%2Fb?page=2')
    expect(JSON.parse(answer.body.toString())).toMatchObject({ path: 'projects/a%2Fb?page=2', method: 'GET' })
    expect(answer.headers.get('x-test')).toBe('yes')
    const post = await oauth.send('gitlab.com', 'POST', 'notes', { body: 'é' })
    expect(JSON.parse(post.body.toString()).body).toBe('{"body":"é"}')
    // The address is open only while signing in.
    await expect(fetch(`http://127.0.0.1:${port}/callback`)).rejects.toThrow()
    const later = await setup({}, box)
    expect(await later.oauth.login()).toBe('in')
    expect((await later.get()).status).toBe(200)
  })
  test('Sign-in that does not finish: an answer with the wrong state is not used, and the right one still works', async () => {
    let address = ''
    const { oauth, port } = await setup({ openBrowser: async (url) => void (address = url) })
    const done = oauth.signIn()
    await expect.poll(() => address).not.toBe('')
    for (const query of ['code=stolen&state=guess', 'code=stolen', 'error=access_denied&state=']) {
      const wrong = await fetch(`http://127.0.0.1:${port}/callback?${query}`)
      expect([wrong.status, await wrong.text()]).toEqual([400, expect.not.stringContaining('stolen')])
    }
    expect((await fetch(`http://127.0.0.1:${port}/else`)).status).toBe(404)
    expect(await oauth.login()).toBe('out')
    await fetch(address)
    await done
    expect(await oauth.login()).toBe('in')
  })
  test('Sign-in that does not finish: the user says no', async () => {
    fake.deny = true
    const { oauth, pages } = await setup()
    expect(await problem(oauth.signIn())).toEqual({ kind: 'sign-in', message: 'You did not give cairn access in GitLab.' })
    await expect.poll(() => pages[0]).toMatchObject({ status: 400, text: expect.not.stringContaining('<b>') })
    fake.deny = false
    await oauth.signIn()
    expect(await oauth.login()).toBe('in')
  })
  test('Sign-in that does not finish: no answer in time, and stopping', async () => {
    const { oauth } = await setup({ limit: 40, openBrowser: async () => {} })
    expect(await problem(oauth.signIn())).toMatchObject({ kind: 'sign-in', message: expect.stringContaining('too long') })
    const slow = await setup({ openBrowser: async () => {} })
    const done = problem(slow.oauth.signIn())
    slow.oauth.stopSignIn()
    expect(await done).toMatchObject({ kind: 'cancelled' })
    expect(await slow.oauth.login()).toBe('out')
  })
  test('stopping while GitLab answers leaves no login behind', async () => {
    fake.slow = 300
    const { oauth, box } = await setup()
    const done = problem(oauth.signIn())
    // The code and the verifier: GitLab now works on the tokens.
    await expect.poll(() => fake.secrets.length).toBe(2)
    oauth.stopSignIn()
    expect(await done).toMatchObject({ kind: 'cancelled' })
    await expect.poll(() => fake.revoked.length).toBe(2)
    expect([await oauth.login(), box.text]).toEqual(['out', undefined])
    const issued = fake.secrets.filter((s) => /access|refresh/.test(s))
    expect(fake.revoked.sort()).toEqual(issued.sort())
  })
  test('the port is in use', async () => {
    const { oauth, port } = await setup()
    const busy = createServer().listen(port, '127.0.0.1')
    expect(await problem(oauth.signIn())).toMatchObject({ kind: 'sign-in', message: expect.stringContaining(`port ${port}`) })
    await new Promise((done) => busy.close(done))
    await oauth.signIn()
    expect(await oauth.login()).toBe('in')
  })
  test('two clicks are one sign-in', async () => {
    let opened = 0
    const { oauth } = await setup({ openBrowser: async (url) => void (opened++, fetch(url)) })
    await Promise.all([oauth.signIn(), oauth.signIn()])
    expect(opened).toBe(1)
  })
  test('No safe place for the login: it is only in memory', async () => {
    const { oauth, box, get } = await setup({}, memory(false))
    await oauth.signIn()
    expect(await oauth.login()).toBe('in-until-quit')
    expect((await get()).status).toBe(200)
    expect(box.text).toBeUndefined()
  })
  test('a login that cannot be read now is read again at the next request', async () => {
    const { oauth, box } = await setup()
    await oauth.signIn()
    let fails = 1
    const again = await setup({}, { ...box, vault: { ...box.vault, load: async () => (fails-- > 0 ? Promise.reject(new Error('locked')) : box.text) } })
    expect(await again.oauth.login()).toBe('out')
    expect(await again.oauth.login()).toBe('in')
  })
  test('a stored login of another server or application is not used', async () => {
    const { oauth, box } = await setup()
    await oauth.signIn()
    expect(await (await setup({ server: other.url }, box)).oauth.login()).toBe('out')
    expect(await (await setup({ clientId: 'else' }, box)).oauth.login()).toBe('out')
    expect(other.api).toEqual([])
  })
})

describe('refresh', () => {
  const six = (get: (path: string) => Promise<{ status: number }>) => Promise.all(Array.from({ length: 6 }, (_, i) => get(`n/${i}`).then((a) => a.status)))
  test('six requests at once refresh one time, before the end', async () => {
    fake.seconds = 30
    const { oauth, get, box } = await setup()
    await oauth.signIn()
    fake.seconds = 7200
    expect(await six(get)).toEqual(Array(6).fill(200))
    expect(fake.refreshes).toBe(1)
    expect(JSON.parse(box.text!).tokens.access).toBe(fake.secrets.at(-2))
  })
  test('six requests at once refresh one time, after GitLab ended the token early', async () => {
    const { oauth, get } = await setup()
    await oauth.signIn()
    fake.expire()
    expect(await six(get)).toEqual(Array(6).fill(200))
    expect(fake.refreshes).toBe(1)
  })
  test('the new pair is stored before it is used', async () => {
    const { oauth, get, box } = await setup()
    await oauth.signIn()
    fake.expire()
    const seen = fake.api.length
    box.before = async () => {
      await new Promise((done) => setTimeout(done, 30))
      expect(fake.api.slice(seen).some((r) => r.authorization!.includes(fake.secrets.at(-2)!))).toBe(false)
    }
    await get()
    expect(box.saves).toBe(2)
  })
  test('a refresh that GitLab refuses asks to sign in, and removes the tokens', async () => {
    const { oauth, get, box } = await setup()
    await oauth.signIn()
    fake.end()
    const all = await Promise.all(Array.from({ length: 6 }, () => problem(get())))
    for (const p of all) expect(p).toMatchObject({ kind: 'sign-in' })
    for (const p of [...all, await problem(get())]) expect(p!.message).toContain('has ended')
    expect([fake.refreshes, box.text, await oauth.login()]).toEqual([1, undefined, 'out'])
  })
  test('a 401 because the user may not approve does not sign the user out', async () => {
    const { oauth, box } = await setup()
    await oauth.signIn()
    fake.refuse = 'projects/1/merge_requests/2/approve'
    expect((await oauth.send('gitlab.com', 'POST', fake.refuse, { sha: 'a' })).status).toBe(401)
    expect([await oauth.login(), JSON.parse(box.text!).tokens.access]).toEqual(['in', fake.secrets.at(-2)])
    fake.end()
    expect(await problem(oauth.send('gitlab.com', 'POST', fake.refuse, { sha: 'a' }))).toMatchObject({ kind: 'sign-in' })
    expect(await oauth.login()).toBe('out')
  })
  test('a refresh without a clear answer keeps the login', async () => {
    const { oauth, get } = await setup()
    await oauth.signIn()
    fake.expire()
    fake.tokenFaults = [503]
    expect(await problem(get())).toMatchObject({ kind: 'offline' })
    expect(await oauth.login()).toBe('in')
    expect((await get()).status).toBe(200)
  })
})

describe('the token goes only to GitLab', () => {
  test('GitLab sends the request elsewhere: a project that moved is followed, another host is not', async () => {
    const { oauth, get } = await setup()
    await oauth.signIn()
    fake.moveTo = `${fake.url}/api/v4/projects/7`
    expect(JSON.parse((await get('projects/a')).body.toString()).path).toBe('projects/7')
    for (const to of [`${other.url}/api/v4/projects/7`, `${fake.url}/else`, '//example.com/api/v4/']) {
      fake.moveTo = to
      expect(await problem(get())).toMatchObject({ kind: 'other' })
    }
    fake.moveTo = `${fake.url}/api/v4/projects/7`
    expect(await problem(oauth.send('gitlab.com', 'POST', 'notes', {}))).toMatchObject({ kind: 'other' })
    expect(other.api).toEqual([])
  })
  test('another GitLab server gets no request, signed in or not', async () => {
    const { oauth } = await setup()
    const other = (method: 'GET' | 'POST') => problem(oauth.send('gitlab.example.com', method, 'projects/a', method === 'POST' ? {} : undefined))
    expect(await other('GET')).toMatchObject({ kind: 'other-server', message: expect.stringContaining('gitlab.com only for now') })
    await oauth.signIn()
    const [api, refreshes] = [fake.api.length, fake.refreshes]
    for (const method of ['GET', 'POST'] as const) expect(await other(method)).toMatchObject({ kind: 'other-server' })
    expect([fake.api.length, fake.refreshes]).toEqual([api, refreshes])
  })
  test('a path cannot leave the API', async () => {
    const { oauth, get } = await setup()
    await oauth.signIn()
    const before = fake.api.length
    for (const path of ['../../oauth/token', 'projects/../user', 'projects/%2e%2e/user', 'a\\b']) expect(await problem(get(path))).toMatchObject({ kind: 'other' })
    expect(fake.api.length).toBe(before)
  })
  test('no error names a token', async () => {
    const { oauth, get } = await setup()
    await oauth.signIn()
    await fake.close()
    const p = await problem(get())
    expect(p).toMatchObject({ kind: 'offline' })
    for (const secret of fake.secrets) expect(JSON.stringify(p)).not.toContain(secret)
  })
})

describe('sign out', () => {
  test('ends the login at GitLab and here', async () => {
    const { oauth, box, get } = await setup()
    await oauth.signIn()
    const [access, refresh] = fake.secrets.slice(-2)
    expect(await oauth.signOut()).toBe(true)
    expect(fake.revoked.sort()).toEqual([access, refresh].sort())
    expect([box.text, await oauth.login()]).toEqual([undefined, 'out'])
    expect(await problem(get())).toMatchObject({ kind: 'sign-in' })
  })
  test('without a connection, the tokens here are gone and the user knows that GitLab did not confirm', async () => {
    const { oauth, box } = await setup()
    await oauth.signIn()
    await fake.close()
    expect(await oauth.signOut()).toBe(false)
    expect([box.text, await oauth.login()]).toEqual([undefined, 'out'])
  })
  test('Login that cannot be read: GitLab was not told, and the answer says so', async () => {
    const box = memory()
    const { oauth } = await setup({ vault: { ...box.vault, load: () => Promise.reject(new Error('locked')) } })
    expect(await oauth.signOut()).toBe(false)
    expect(fake.revoked).toEqual([])
    // Without a login there is nothing to tell.
    expect(await (await setup()).oauth.signOut()).toBe(true)
  })
})

describe('two users', () => {
  /** Robin and then Sam sign in. After that, the browser and `state.me` name different people. */
  async function two(server: FakeOAuth) {
    const robin = await setup({ server: server.url })
    await robin.oauth.signIn()
    server.browser = people.sam
    const sam = await setup({ server: server.url })
    await sam.oauth.signIn()
    return { robin, sam }
  }
  type Login = Awaited<ReturnType<typeof setup>>
  const read = async (login: Login, path = 'user') => {
    const answer = await login.get(path)
    return { status: answer.status, body: JSON.parse(answer.body.toString()) }
  }

  test('a renewal, an end, an expiry and a sign-out touch one user', async () => {
    const { robin, sam } = await two(fake)
    const who = async (login: Login) => (await read(login)).body.user
    expect([await who(robin), await who(sam)]).toEqual(['robin', 'sam'])
    fake.expire(people.robin)
    expect([await who(robin), await who(sam), fake.refreshes]).toEqual(['robin', 'sam', 1])
    fake.end(people.sam)
    expect(await problem(sam.get())).toMatchObject({ kind: 'sign-in' })
    expect(await who(robin)).toBe('robin')
    await sam.oauth.signIn()
    expect(await robin.oauth.signOut()).toBe(true)
    expect(await who(sam)).toBe('sam')
  })

  test('two sign-ins of one user are two logins, and each ends alone', async () => {
    const [older, newer, third] = [await setup(), await setup(), await setup()]
    await older.oauth.signIn()
    await newer.oauth.signIn()
    expect([(await older.get()).status, (await newer.get()).status]).toEqual([200, 200])
    fake.expire()
    await older.get()
    await newer.get()
    expect(fake.refreshes).toBe(2)
    await older.oauth.signOut()
    expect((await newer.get()).status).toBe(200)
    // GitLab may also end the older one by itself.
    fake.endsOlder = true
    await third.oauth.signIn()
    expect(await problem(newer.get())).toMatchObject({ kind: 'sign-in' })
    expect((await third.get()).status).toBe(200)
  })

  test('GitLab counts the requests of each user apart', async () => {
    const gitlab = createFake({ 'a.ts': { new: 'x\n' } })
    const served = await createFakeOAuth(gitlab.folder)
    try {
      const { robin, sam } = await two(served)
      gitlab.change((s) => void (s.rate = { limit: 2, seconds: 60 }))
      const statuses = async (login: Login) => [(await login.get()).status, (await login.get()).status, (await login.get()).status]
      expect(await statuses(sam)).toEqual([200, 200, 429])
      expect(await statuses(robin)).toEqual([200, 200, 429])
    } finally {
      await served.close()
    }
  })

  test('the fake GitLab takes the user from the login that it received', async () => {
    const gitlab = createFake({ 'a.ts': { new: 'x\n' } })
    const served = await createFakeOAuth(gitlab.folder)
    try {
      const { robin, sam } = await two(served)
      const mr = `projects/${project.id}/merge_requests/12`
      const send = (login: Login, path: string, body: object = {}) => login.oauth.send('gitlab.com', 'POST', `${mr}/${path}`, body)

      expect((await fetch(`${served.url}/api/v4/user`, { headers: { Authorization: 'Bearer guess' } })).status).toBe(401)
      expect([(await read(sam)).body, (await read(robin)).body]).toEqual([people.sam, people.robin])
      await send(sam, 'notes', { body: 'From Sam' })
      await send(robin, 'notes', { body: 'From Robin' })
      expect(gitlab.log().map((l) => l.user)).toEqual(['sam', 'robin', 'sam', 'robin'])
      expect(gitlab.state.discussions.map((d) => d.notes[0].author.username)).toEqual(['sam', 'robin'])

      await send(sam, 'draft_notes', { note: 'Pending of Sam' })
      const [draft] = (await read(sam, `${mr}/draft_notes`)).body
      expect(draft.author_id).toBe(people.sam.id)
      expect((await read(robin, `${mr}/draft_notes`)).body).toEqual([])
      expect((await robin.oauth.send('gitlab.com', 'PUT', `${mr}/draft_notes/${draft.id}/publish`)).status).toBe(404)
      await send(robin, 'draft_notes/bulk_publish', { ids: [draft.id] })
      expect(gitlab.state.drafts).toHaveLength(1)

      await send(sam, 'approve')
      expect((await read(sam, `${mr}/approvals`)).body).toMatchObject({ user_has_approved: true, approved_by: [{ user: people.sam }] })
      expect((await read(robin, `${mr}/approvals`)).body.user_has_approved).toBe(false)

      // Sam wrote the merge request. Each user gets their own lists, also from GraphQL.
      gitlab.change((s) => void (s.graphql = true))
      const mine = 'merge_requests?state=opened&scope=created_by_me'
      const graphql = `graphql?query=${encodeURIComponent('query { queryComplexity { score limit } currentUser { username authoredMergeRequests(first: 5) { nodes { iid } } } }')}`
      expect([(await read(sam, mine)).body.length, (await read(robin, mine)).body.length]).toEqual([1, 0])
      expect((await read(sam, graphql)).body.data.currentUser).toMatchObject({ username: 'sam', authoredMergeRequests: { nodes: [{ iid: '12' }] } })
      expect((await read(robin, graphql)).body.data.currentUser).toMatchObject({ username: 'robin', authoredMergeRequests: { nodes: [] } })

      // A closed project is not there for that user, by number and by path, and it takes no write.
      gitlab.change((s) => void (s.closed = { sam: [project.path] }))
      for (const path of [mr, `projects/${encodeURIComponent(project.path)}/merge_requests/12`]) {
        expect([(await read(sam, path)).status, (await read(robin, path)).status]).toEqual([404, 200])
      }
      expect((await read(sam, mine)).body).toEqual([])
      expect((await read(sam, graphql)).body.data.currentUser.authoredMergeRequests.nodes).toEqual([])
      expect((await send(sam, 'notes', { body: 'Too late' })).status).toBe(404)
      expect(gitlab.state.discussions.flatMap((d) => d.notes).map((n) => n.body)).not.toContain('Too late')
    } finally {
      await served.close()
    }
  })
})

describe('one login takes over from another', () => {
  const stored = (text: string | undefined) => JSON.parse(text!) as { user?: string; tokens: { refresh: string } }
  /** The account that is there, and a new login that is only in memory. */
  async function two(box = memory()) {
    const own = await setup({}, box)
    await own.oauth.signIn()
    await own.oauth.belongsTo('1')
    const loose = await setup()
    await loose.oauth.signIn()
    return { own, loose, box }
  }

  test('the number of the user stays with the login through a renewal, and goes with it', async () => {
    const { own, box } = await two()
    expect(stored(box.text).user).toBe('1')
    fake.expire()
    expect((await own.get()).status).toBe(200)
    expect(stored(box.text).user).toBe('1')
    expect(await (await setup({}, box)).oauth.user()).toBe('1')
    // A login from the browser can be of someone else, so nobody asked for its number yet.
    await own.oauth.signIn()
    expect(await own.oauth.user()).toBeUndefined()
    expect(stored(box.text).user).toBeUndefined()
    await own.oauth.signOut()
    expect(await own.oauth.user()).toBeUndefined()
    await own.oauth.belongsTo('1')
    expect(box.text).toBeUndefined()
  })

  test('it waits for a renewal, stores the new pair, and only then ends the old one', async () => {
    const { own, loose, box } = await two()
    const next = stored(loose.box.text).tokens.refresh
    fake.expire()
    // The request starts a renewal of the old pair. The renewed pair is the one that ends.
    const asked = own.get()
    await expect.poll(() => fake.refreshes).toBe(1)
    let endedBefore = -1
    box.before = async () => {
      if (endedBefore < 0 && fake.refreshes) endedBefore = fake.revoked.length
    }
    await own.oauth.takeFrom(loose.oauth, '1')
    expect((await asked).status).toBe(200)
    expect(endedBefore).toBe(0)
    expect(stored(box.text)).toMatchObject({ user: '1', tokens: { refresh: next } })
    await expect.poll(() => fake.revoked.length).toBe(2)
    expect(fake.revoked).not.toContain(next)
    expect([await own.oauth.login(), await loose.oauth.login()]).toEqual(['in', 'out'])
    expect(await problem(loose.get())).toMatchObject({ kind: 'sign-in' })
    // `expire` above also hit the new pair, so this is a renewal of that one.
    expect((await own.get()).status).toBe(200)
  })

  test('a stored pair that cannot be read back does not count: the old one stays', async () => {
    const { own, loose, box } = await two()
    const old = stored(box.text).tokens.refresh
    const { save } = box.vault
    let n = 0
    // The first save says that it worked, and it did not.
    box.vault.save = async (text) => (n++ ? save(text) : true)
    await own.oauth.takeFrom(loose.oauth, '1')
    expect(stored(box.text).tokens.refresh).toBe(old)
    await expect.poll(() => fake.revoked.length).toBe(2)
    expect(fake.revoked).not.toContain(old)
    expect((await own.get()).status).toBe(200)
  })

  test('without an old pair and without a safe place, the login works until cairn stops', async () => {
    const own = await setup({}, memory(false))
    const loose = await setup()
    await loose.oauth.signIn()
    await own.oauth.takeFrom(loose.oauth, '1')
    expect(await own.oauth.login()).toBe('in-until-quit')
    expect((await own.get()).status).toBe(200)
    expect(fake.revoked).toEqual([])
  })

  test('a login that is empty gives nothing, and changes nothing', async () => {
    const { own, box } = await two()
    const before = box.text
    expect(await problem(own.oauth.takeFrom((await setup()).oauth, '3'))).toMatchObject({ kind: 'sign-in' })
    expect(box.text).toBe(before)
    expect(await own.oauth.user()).toBe('1')
  })
})
