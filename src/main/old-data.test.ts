import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, StatementSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createFake, people, type User } from '../../tests/fake-gitlab'
import { createFakeOAuth } from '../../tests/fake-oauth'
import { memoryVault, startAccounts, type Started } from '../../tests/start-accounts'
import { firstAccount, type AccountKey } from '../shared/account'
import { goesAlong, type StoredDraft } from '../shared/pending'
import type { Draft, MrRef } from '../shared/types'
import beforeAccounts from './two-users-before-accounts.json'
import of032 from './two-users-of-0.3.2.json'

/**
 * What an older cairn stored, and who gets it. The two files hold what the real code of 0.3.2, and the code right before accounts, wrote
 * for two people on one computer: @robin and @robin-home. The words of each text say who wrote it, and in which state it is.
 * !12 is of robin and !13 of robin-home. !14 is of robin-home, so long ago that its version is gone.
 * robin-home wrote in !15, and after that robin opened it.
 */

type Old = Pick<typeof of032, 'tables' | 'login'> & { rows: Record<string, Record<string, string | number | null>[]>; gitlab: Record<string, { drafts: unknown[]; discussions: unknown[] }> }
type Row = Record<string, string | number | null>
const olds: [string, Old][] = [['0.3.2', of032 as unknown as Old], ['the version before accounts', beforeAccounts as unknown as Old]]
const { robin, home } = people
const homeKey = 'gitlab_gitlab.com_3' as AccountKey
const iids = [12, 13, 14, 15]
const keyOf = (iid: number) => `gitlab.com/parcels/api!${iid}`
const refOf = (iid: number): MrRef => ({ host: 'gitlab.com', project: 'parcels/api', iid })
const lines = (word: string, change?: string) => Array.from({ length: 12 }, (_, i) => `${i === 4 && change ? change : `${word}(${i + 1})`}\n`).join('')
const files = { 'src/a.ts': { old: lines('a'), new: lines('a', 'changed()') }, 'src/b.ts': { old: lines('b'), new: lines('b', 'other()') } }
const by = (user: User) => new RegExp(`by ${user.username}$`)

const ends: (() => unknown)[] = []
const computers: { folder: string; oauth: Awaited<ReturnType<typeof createFakeOAuth>> }[] = []
const logs = () => (['log', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name))
beforeEach(() => void logs())
afterEach(async () => {
  const said = JSON.stringify(logs().map((spy) => spy.mock.calls))
  vi.restoreAllMocks()
  for (const end of ends.splice(0).reverse()) await end()
  // Whatever a test did: no token in a log, in the name of a file, or in a file. The logins of these tests are in memory.
  for (const { folder, oauth } of computers.splice(0)) {
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    const all = [said, files.join(), ...files.map((f) => join(folder, f)).filter((f) => statSync(f).isFile()).map((f) => readFileSync(f, 'latin1'))].join()
    expect(oauth.secrets.filter((secret) => all.includes(secret))).toEqual([])
  }
})

/** One computer with what an older cairn left on it, and one GitLab. */
async function computer(old: Old, signedIn: User | undefined, change: (rows: Old['rows']) => void = () => {}) {
  const gitlab = createFake(files)
  const oauth = await createFakeOAuth(gitlab.folder)
  ends.push(oauth.close)
  /** GitLab has one merge request at a time. Each keeps its own pending comments and threads. */
  const kept: Old['gitlab'] = structuredClone(old.gitlab)
  let now = 0
  const turnTo = (iid: number) => {
    if (now) kept[now] = { drafts: gitlab.state.drafts, discussions: gitlab.state.discussions }
    now = iid
    gitlab.change((s) => Object.assign(s, structuredClone(kept[iid]), { mr: { ...s.mr, iid, title: `Parcels of !${iid}`, web_url: `https://gitlab.com/parcels/api/-/merge_requests/${iid}` } }))
  }
  turnTo(12)

  const folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
  const rows = structuredClone(old.rows)
  change(rows)
  const db = new DatabaseSync(join(folder, 'cairn.db'))
  db.exec('PRAGMA journal_mode = WAL')
  for (const table of old.tables) db.exec(table)
  for (const [table, list] of Object.entries(rows)) for (const row of list) db.prepare(`INSERT INTO ${table} (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row))
  db.close()
  /** The stored logins, by folder. */
  const logins = new Map<string, string>()
  const oldLogin = (user: User) => JSON.stringify({ ...old.login, server: oauth.url, tokens: oauth.mint(user) })
  if (signedIn) logins.set('', oldLogin(signedIn))
  /** Every word that everyone can read or that waits in GitLab, with its writer, in all merge requests. */
  const inGitLab = () => {
    turnTo(now)
    return (Object.values(kept) as { drafts: any[]; discussions: any[] }[]).flatMap(({ drafts, discussions }) => [
      ...drafts.map((d) => ({ user: Object.values(people).find((p) => p.id === d.author_id)!.username, text: d.note as string })),
      ...discussions.flatMap((d) => d.notes).filter((n: any) => !n.system).map((n: any) => ({ user: n.author.username as string, text: n.body as string })),
    ])
  }
  computers.push({ folder, oauth })
  return { gitlab, oauth, folder, logins, rows, turnTo, inGitLab, oldLogin }
}
type Computer = Awaited<ReturnType<typeof computer>>

/** Starts cairn on it. */
function start(c: Computer, folder = c.folder, logins = c.logins, vault = memoryVault) {
  const cairn = startAccounts(c.oauth, folder, logins, vault)
  ends.push(cairn.stop)
  return cairn
}

/** Everything that a user can lose: each text and mark in the first folder, in what waits there, and in every other folder. */
function look(folder: string) {
  const texts: { where: string; iid: number; text: string; draft: StoredDraft }[] = []
  const all: Record<string, Row[]> = {}
  const accounts = join(folder, 'accounts')
  for (const where of ['', ...(existsSync(accounts) ? readdirSync(accounts) : [])]) {
    const file = join(where ? join(accounts, where) : folder, 'cairn.db')
    if (!existsSync(file)) continue
    const db = new DatabaseSync(file)
    const add = (where: string, row: Row) => {
      const draft = JSON.parse(row.value as string) as StoredDraft
      if (!draft.gone) texts.push({ where, iid: Number(String(row.mr).split('!')[1]), text: draft.text, draft })
    }
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) {
      const rows = db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all() as Row[]
      all[`${where} ${name}`] = rows
      if (name === 'draft') for (const row of rows) add(where, row)
      if (name === 'aside') for (const row of rows) if (row.part === 'draft') add('aside', row)
    }
    db.close()
  }
  return { texts, all }
}
const words = (texts: { iid: number; text: string }[]) => texts.map((t) => `!${t.iid} ${t.text}`).sort()
const oldWords = (c: Computer) => c.rows.draft.map((row) => ({ iid: Number(String(row.mr).split('!')[1]), ...(JSON.parse(row.value as string) as StoredDraft) })).filter((d) => !d.gone)
const where = (folder: string, iid: number) => [...new Set(look(folder).texts.filter((t) => t.iid === iid).map((t) => t.where))]

/** All that a user and cairn itself can do with a merge request, up to a finished review. */
async function useAll(c: Computer, cairn: Started, account: AccountKey) {
  const { ask } = cairn
  await cairn.first(account)
  for (const iid of iids) {
    c.turnTo(iid)
    const ref = refOf(iid)
    const opened = await ask(account, 'open', `https://gitlab.com/parcels/api/-/merge_requests/${iid}`)
    const { refs } = opened.snapshot
    await ask(account, 'confirm', ref)
    await ask(account, 'refresh', ref)
    c.gitlab.change((s) => (s.mr.title += '.'))
    await ask(account, 'look', ref)
    await ask(account, 'readAhead', ref, refs, ['src/b.ts'])
    await ask(account, 'overview')
    await ask(account, 'listShown')
    const { drafts } = await ask(account, 'refresh', ref)
    // As the screen does: every comment of the review, with the words on the screen.
    const seen = (drafts as Draft[]).filter((d) => d.pending || d.kind === 'summary').map(({ id, text }) => ({ id, text }))
    if (seen.length) await ask(account, 'finish', ref, refs, 'comment', seen, true)
  }
}
/** Every word that GitLab got, with who sent it. */
const sent = (c: Computer) => c.gitlab.writes().flatMap(({ user, body }) => (body?.note ?? body?.body ? [{ user, text: String(body.note ?? body.body) }] : []))

/** No word is of someone else than the person whose name it has. The words of a text end with that name. */
function nobodyMixedUp(c: Computer) {
  const all = [...sent(c), ...c.inGitLab()]
  expect(all.length).toBeGreaterThan(8)
  expect(all.filter((w) => !w.text.endsWith(`by ${w.user}`))).toEqual([])
}

/** Only what robin did in !12, and !14 as if robin wrote it long ago. It has no stored version, a summary, and comments that GitLab does not have in these words. */
const long = (rows: Old['rows']) =>
  Object.keys(rows).forEach((t) => (rows[t] = rows[t].filter((r) => !r.mr || r.mr === keyOf(12) || r.mr === keyOf(14)).map((r) => (r.mr === keyOf(14) ? { ...r, value: String(r.value).replaceAll('robin-home', 'robin') } : r))))
const goAlong = (c: Computer) => words(look(c.folder).texts.filter((t) => goesAlong(t.draft)))
const nobodyMixedUpYet = (c: Computer) => expect(c.inGitLab().filter((w) => !w.text.endsWith(`by ${w.user}`))).toEqual([])

describe.each(olds)('Two users before the update, as %s stored it', (_, old) => {
  test('a merge request goes with the person who read it last, and no text is lost or there twice', async () => {
    const c = await computer(old, robin)
    const cairn = start(c)
    await cairn.first()
    expect((await cairn.ask(firstAccount, 'recent')).map((r: any) => r.ref.iid)).toEqual([12, 15])
    await cairn.stop()
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
    expect(iids.map((iid) => where(c.folder, iid))).toEqual([[''], [homeKey], [''], ['']])
    // Every other row of !13 is there too, exactly as it was.
    const { all } = look(c.folder)
    for (const table of ['content', 'viewed', 'progress', 'recent']) {
      const own = c.rows[table].filter((r) => r.mr === keyOf(13))
      expect(own.length).toBeGreaterThan(0)
      expect(all[`${homeKey} ${table}`]).toEqual(own)
      expect(all[` ${table}`].filter((r) => r.mr === keyOf(13))).toEqual([])
      const keep = (r: Row) => r.mr !== keyOf(13) && !(table === 'recent' && r.mr === keyOf(14))
      expect(all[` ${table}`]).toEqual(c.rows[table].filter(keep))
    }
    expect(all[' aside']).toEqual([])
    // The window starts again once, because it can show !13.
    expect(cairn.restarts).toEqual([undefined])
    // Nobody signed in as robin-home here.
    expect(JSON.parse(String(all[`${homeKey} setting`].find((r) => r.name === 'account')!.value))).toMatchObject({ user: '3', username: 'robin-home', signedOut: true })
    expect([...c.logins.keys()]).toEqual([''])
  })

  test('Text without a known owner: it stays as a text, and nothing in it goes to GitLab', async () => {
    const c = await computer(old, robin)
    const cairn = start(c)
    await useAll(c, cairn, firstAccount)
    nobodyMixedUp(c)
    expect(new Set(c.gitlab.log().map((l) => l.user))).toEqual(new Set(['robin']))
    const { texts } = look(c.folder)
    for (const iid of [14, 15]) {
      const left = texts.filter((t) => t.iid === iid && t.where === '')
      expect(left.map((t) => t.text)).toEqual(expect.arrayContaining(['Only here', 'New words', 'Never came', 'Never left', 'Sent and stopped', 'Summary'].map((w) => `${w} by robin-home`)))
      expect(left.filter((t) => t.draft.pending || t.draft.kind === 'summary')).toEqual([])
    }
  })

  test('it comes back when the other person signs in, and then their words go out as them only', async () => {
    const c = await computer(old, robin)
    const cairn = start(c)
    await useAll(c, cairn, firstAccount)
    const before = look(c.folder).texts.filter((t) => t.where === '')
    await cairn.ask(firstAccount, 'signOut')
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in', already: false })
    const n = c.gitlab.log().length
    await useAll(c, cairn, homeKey)
    expect(new Set(c.gitlab.log().slice(n).map((l) => l.user))).toEqual(new Set(['robin-home']))
    nobodyMixedUp(c)
    // What robin had did not change.
    expect(look(c.folder).texts.filter((t) => t.where === '')).toEqual(before)
    expect(look(c.folder).texts.filter((t) => t.where === homeKey && by(robin).test(t.text))).toEqual([])
    // A click sends such a text, as the person who clicks.
    c.turnTo(13)
    await cairn.ask(homeKey, 'refresh', refOf(13))
    const id = look(c.folder).texts.find((t) => t.where === homeKey && t.text === 'Never left by robin-home')!.draft.id
    await cairn.ask(homeKey, 'send', refOf(13), id, false)
    expect(sent(c).at(-1)).toMatchObject({ user: 'robin-home', text: expect.stringMatching(/Never left by robin-home$/) })
  })

  test('the other way around: the last login was of robin-home', async () => {
    const c = await computer(old, home)
    const cairn = start(c)
    await useAll(c, cairn, firstAccount)
    nobodyMixedUp(c)
    expect(new Set(c.gitlab.log().map((l) => l.user))).toEqual(new Set(['robin-home']))
    expect(iids.slice(0, 2).map((iid) => where(c.folder, iid).includes(''))).toEqual([false, true])
    expect(where(c.folder, 12)).toEqual(['gitlab_gitlab.com_1'])
  })

  test('nothing goes out before cairn knows whose login it is, also when every call comes at once', async () => {
    const c = await computer(old, robin)
    c.gitlab.change((s) => (s.hold = 'user'))
    const cairn = start(c)
    const all = [...iids.map((iid) => cairn.ask(firstAccount, 'open', `https://gitlab.com/parcels/api/-/merge_requests/${iid}`)), cairn.ask(firstAccount, 'overview')].map((p) => p.catch(() => {}))
    // What is stored can be read already, also !13. What was asked about it must not go on as robin.
    expect(await cairn.ask(firstAccount, 'open', 'https://gitlab.com/parcels/api/-/merge_requests/13')).toMatchObject({ unsure: 'stored', snapshot: { me: home } })
    const of13 = cairn.ask(firstAccount, 'confirm', refOf(13))
    of13.catch(() => {})
    await vi.waitFor(() => expect(c.oauth.api.length).toBe(1))
    await new Promise((done) => setTimeout(done, 100))
    expect(c.oauth.api.map((r) => r.path)).toEqual(['user'])
    // And nothing moved.
    expect(look(c.folder).all[' draft']).toHaveLength(c.rows.draft.length)
    c.gitlab.change((s) => (s.hold = undefined))
    await Promise.all(all)
    await expect(of13).rejects.toMatchObject({ problem: { kind: 'cancelled' } })
    nobodyMixedUp(c)
    expect(look(c.folder).all[' content'].filter((r) => r.mr === keyOf(13))).toEqual([])
  })

  test('Stop halfway: after a stop at any write, the next start gives the same result', async () => {
    const c = await computer(old, robin)
    const stops: { folder: string; logins: Map<string, string>; now: ReturnType<typeof look> }[] = []
    const stop = () => {
      // What is on the disk at this moment, with the open databases, is what a stop leaves.
      const folder = mkdtempSync(join(tmpdir(), 'cairn-store-'))
      cpSync(c.folder, folder, { recursive: true, filter: (from) => !from.endsWith('-shm') })
      stops.push({ folder, logins: new Map(c.logins), now: undefined as never })
    }
    const { run } = StatementSync.prototype
    const { exec } = DatabaseSync.prototype
    vi.spyOn(StatementSync.prototype, 'run').mockImplementation(function (this: StatementSync, ...args) {
      stop()
      return run.apply(this, args as never)
    })
    vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
      stop()
      return exec.call(this, sql)
    })
    const cairn = start(c)
    await cairn.first()
    await cairn.stop()
    vi.restoreAllMocks()
    stop()
    const strip = ({ all, texts }: ReturnType<typeof look>) => ({
      texts: texts.map(({ where, iid, draft }) => ({ where, iid, draft })),
      all: Object.fromEntries(Object.entries(all).map(([name, rows]) => [name, rows.map((r) => (r.name === 'account' ? { ...r, value: String(r.value).replace(/"added":"[^"]*"/, '') } : { ...r, name: String(r.name).replace(/^received:.*/, 'received') }))])),
    })
    const result = strip(look(c.folder))
    expect(stops.length).toBeGreaterThan(40)
    for (const [n, one] of stops.entries()) {
      // Right after the stop, every text is still there.
      const half = words(look(one.folder).texts)
      expect([...new Set(half)], `stop ${n}`).toEqual(words(oldWords(c)))
      const next = start(c, one.folder, one.logins)
      await next.first()
      await next.stop()
      expect(strip(look(one.folder)), `stop ${n}`).toEqual(result)
    }
  })
})

describe('When this computer does not work along', () => {
  const [, old] = olds[1]
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})

  /** SQLite gives a real "disk is full" when a database may not get more pages. */
  function fullDisk(only: (file: string) => boolean) {
    const { prepare } = DatabaseSync.prototype
    const full = new WeakSet<DatabaseSync>()
    let on = true
    vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql) {
      if (on && !full.has(this) && only(this.location() ?? '')) {
        full.add(this)
        const { page_count } = prepare.call(this, 'PRAGMA page_count').get() as { page_count: number }
        prepare.call(this, `PRAGMA max_page_count = ${page_count}`).get()
      }
      return prepare.call(this, sql)
    })
    return () => (on = false)
  }

  test('a full disk: cairn starts, sends nothing, and keeps every text until there is room', async () => {
    const c = await computer(old, robin)
    fullDisk(() => true)
    const said = quiet()
    const cairn = start(c)
    await expect(cairn.ask(firstAccount, 'open', `https://gitlab.com/parcels/api/-/merge_requests/12`).then(() => cairn.ask(firstAccount, 'refresh', refOf(12)))).rejects.toThrow('cairn cannot write on this computer')
    expect(await cairn.ask(firstAccount, 'recent')).toHaveLength(4)
    await cairn.stop()
    expect(c.gitlab.writes()).toEqual([])
    expect(look(c.folder).all[' draft']).toEqual(c.rows.draft)
    expect(said).toHaveBeenCalled()
    vi.restoreAllMocks()
    const next = start(c)
    await next.first()
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
    expect(where(c.folder, 13)).toEqual([homeKey])
  })

  test.each([
    ['is full', () => {
      fullDisk((file) => file.includes('accounts'))
      return () => {}
    }],
    ['has no rights', (folder: string) => {
      mkdirSync(join(folder, 'accounts'), { mode: 0o500 })
      return () => chmodSync(join(folder, 'accounts'), 0o700)
    }],
    ['is a file', (folder: string) => {
      writeFileSync(join(folder, 'accounts'), '')
      return () => rmSync(join(folder, 'accounts'))
    }],
    ['has a database that does not open', (folder: string) => {
      mkdirSync(join(folder, 'accounts', homeKey), { recursive: true })
      writeFileSync(join(folder, 'accounts', homeKey, 'cairn.db'), 'this is not a database, but it is long enough to look at. '.repeat(100))
      return () => rmSync(join(folder, 'accounts', homeKey, 'cairn.db'))
    }],
  ])('the folder of the other person %s: robin works on, and the texts wait', async (_, breakIt) => {
    const c = await computer(old, robin)
    const repair = breakIt(c.folder)
    const said = quiet()
    const cairn = start(c)
    await cairn.first()
    expect((await cairn.ask(firstAccount, 'recent')).map((r: any) => r.ref.iid)).toEqual([12, 15])
    await useAll(c, cairn, firstAccount)
    expect(c.gitlab.writes().length).toBeGreaterThan(0)
    nobodyMixedUp(c)
    await cairn.stop()
    const of13 = (texts: { iid: number; text: string }[]) => words(texts.filter((t) => t.iid === 13))
    vi.restoreAllMocks()
    const waiting = new DatabaseSync(join(c.folder, 'cairn.db'))
    expect((waiting.prepare("SELECT count(*) AS n FROM aside WHERE part = 'draft'").get() as { n: number }).n).toBeGreaterThan(5)
    waiting.close()
    expect(said.mock.calls.flat().join()).not.toMatch(/SECRET|robin/)
    repair()
    const next = start(c)
    await next.first()
    expect(where(c.folder, 13)).toEqual([homeKey])
    expect(of13(look(c.folder).texts)).toEqual(of13(oldWords(c)))
    expect(look(c.folder).all[' aside']).toEqual([])
  })

  test('the copy cannot be read back: the rows stay where they are', async () => {
    const c = await computer(old, robin)
    const { prepare, exec } = DatabaseSync.prototype
    // The copy is written, and what the second connection reads is something else.
    const writers = new WeakSet<DatabaseSync>()
    vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
      writers.add(this)
      return exec.call(this, sql)
    })
    vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql) {
      return prepare.call(this, writers.has(this) ? sql : sql.replace('SELECT value', "SELECT value || ' ' AS value"))
    })
    const said = quiet()
    const cairn = start(c)
    await cairn.first()
    await cairn.stop()
    expect(said.mock.calls.flat().join()).toContain('A row that was written is not there')
    vi.restoreAllMocks()
    expect(where(c.folder, 13)).toContain('aside')
    const next = start(c)
    await next.first()
    await next.stop()
    expect(where(c.folder, 13)).toEqual([homeKey])
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
  })

  test('the rows are in both places, and the other person works on: the next start changes nothing of theirs', async () => {
    const c = await computer(old, robin)
    const { prepare } = DatabaseSync.prototype
    vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql) {
      if (sql.startsWith('DELETE FROM aside')) throw new Error('disk I/O error')
      return prepare.call(this, sql)
    })
    quiet()
    const cairn = start(c)
    await cairn.first()
    await cairn.signIn(home)
    c.turnTo(13)
    const { drafts } = await cairn.ask(homeKey, 'open', 'https://gitlab.com/parcels/api/-/merge_requests/13')
    const one = (drafts as Draft[]).find((d) => d.text === 'Only here by robin-home')!
    await cairn.ask(homeKey, 'saveDraft', refOf(13), { ...one, text: 'Changed by robin-home' })
    await cairn.ask(homeKey, 'deleteDraft', refOf(13), (drafts as Draft[]).find((d) => d.text === 'Never left by robin-home')!.id)
    await cairn.stop()
    vi.restoreAllMocks()
    const before = look(c.folder).texts.filter((t) => t.where === homeKey)
    const next = start(c)
    await next.first()
    await next.stop()
    expect(where(c.folder, 13)).toEqual([homeKey])
    expect(look(c.folder).texts.filter((t) => t.where === homeKey)).toEqual(before)
  })

  test('two starts right after each other: the second one waits, and nothing is there twice', async () => {
    const c = await computer(old, robin)
    const [one, two] = [start(c), start(c)]
    await Promise.all([one.first(), two.first()])
    await one.stop()
    await two.stop()
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
    expect(where(c.folder, 13)).toEqual([homeKey])
  })
})

describe('Update with one user', () => {
  /** Only what robin did. */
  const alone = (rows: Old['rows']) => Object.keys(rows).forEach((t) => (rows[t] = rows[t].filter((r) => !r.mr || r.mr === keyOf(12))))

  test.each(olds)('%s: still signed in, and nothing that is stored changes', async (_, old) => {
    const c = await computer(old, robin, alone)
    const cairn = start(c)
    expect(await cairn.login(firstAccount)).toBe('in')
    await cairn.first()
    await cairn.ask(firstAccount, 'projects')
    await cairn.stop()
    const { all } = look(c.folder)
    for (const [table, rows] of Object.entries(c.rows)) expect(all[` ${table}`].filter((r) => r.name !== 'account')).toEqual(rows)
    expect(Object.keys(all).sort()).toEqual(Object.keys(c.rows).map((t) => ` ${t}`).sort())
    expect(existsSync(join(c.folder, 'accounts'))).toBe(false)
    expect(cairn.restarts).toEqual([])
    // One question, only at the first start.
    expect(c.oauth.api.map((r) => r.path)).toEqual(['user', 'user'])
    const again = start(c)
    await again.first()
    expect(c.oauth.api).toHaveLength(3)
  })

  test.each(olds)('%s: text of long ago, without a stored version, stays in the review, also after signing in again', async (_, old) => {
    const c = await computer(old, robin, long)
    expect(goAlong(c).filter((w) => w.startsWith('!14')).length).toBeGreaterThan(3)
    const cairn = start(c)
    await cairn.first()
    c.oauth.end(robin)
    await expect(cairn.first()).rejects.toMatchObject({ problem: { kind: 'sign-in' } })
    await cairn.stop()
    const again = start(c)
    expect(await again.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    await again.stop()
    expect(look(c.folder).all[' draft']).toEqual(c.rows.draft)
    expect(look(c.folder).all[' recent']).toEqual(c.rows.recent)
    expect([...cairn.restarts, ...again.restarts]).toEqual([])
  })

  test('Update without a connection: everything can be read, and nothing is sent before cairn knows who it is', async () => {
    const c = await computer(olds[0][1], robin, alone)
    const { url } = c.oauth
    const real = globalThis.fetch
    const tried: string[] = []
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (address) => {
      tried.push(String(address))
      throw new TypeError('fetch failed')
    })
    const cairn = start(c)
    expect(await cairn.login(firstAccount)).toBe('in')
    expect(await cairn.ask(firstAccount, 'recent')).toHaveLength(1)
    expect((await cairn.ask(firstAccount, 'lastOverview')).items).toHaveLength(1)
    const opened = await cairn.ask(firstAccount, 'open', 'https://gitlab.com/parcels/api/-/merge_requests/12')
    expect(opened).toMatchObject({ unsure: 'stored', snapshot: { title: 'Parcels of !12' } })
    await expect(cairn.ask(firstAccount, 'confirm', refOf(12))).rejects.toMatchObject({ problem: { kind: 'offline' } })
    await cairn.ask(firstAccount, 'saveDraft', refOf(12), { id: 'offline', kind: 'general', text: 'Offline by robin', state: 'draft' })
    expect(new Set(tried)).toEqual(new Set([`${url}/api/v4/user`]))
    spy.mockRestore()
    expect(globalThis.fetch).toBe(real)
    await cairn.ask(firstAccount, 'refresh', refOf(12))
    expect(c.oauth.api[0].path).toBe('user')
    expect(words(look(c.folder).texts)).toContain('!12 Offline by robin')
    expect(look(c.folder).texts.find((t) => t.text === 'Never left by robin')!.draft).toMatchObject({ pending: true, remote: expect.anything() })
  })

  test('Signed out at the update: the first one who signs in gets the folder', async () => {
    const c = await computer(olds[0][1], undefined, alone)
    const cairn = start(c)
    expect(await cairn.login(firstAccount)).toBe('out')
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(existsSync(join(c.folder, 'accounts'))).toBe(false)
    expect((await cairn.ask(firstAccount, 'recent'))).toHaveLength(1)
  })

  test.each(olds)('%s: Signed out at the update, and someone else signs in first: all of it stays with the only person who read here', async (_, old) => {
    const c = await computer(old, undefined, long)
    const cairn = start(c)
    expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in', already: false })
    expect(await cairn.ask(homeKey, 'recent')).toEqual([])
    expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ username: 'robin', signedOut: true })
    // That someone uses cairn now does not mean that they wrote in the older one. So the texts of robin stay in the review.
    expect(look(c.folder).all[' draft']).toEqual(c.rows.draft)
    expect(look(c.folder).all[' recent']).toEqual(c.rows.recent)
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(cairn.accounts.of(firstAccount).store.account()!.signedOut).toBeUndefined()
    expect(cairn.restarts).toEqual([])
  })

  test.each(olds)('%s: Login of someone else at the update, and only robin read here: robin keeps the folder, and no text goes out by itself', async (_, old) => {
    const c = await computer(old, home, long)
    const cairn = start(c)
    await vi.waitFor(() => expect(cairn.restarts).toEqual([homeKey]))
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ username: 'robin', signedOut: true })
    // Someone else used the older cairn too, so nothing says who wrote what.
    expect(goAlong(c)).toEqual([])
    expect(await cairn.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
    expect([12, 14].map((iid) => where(c.folder, iid))).toEqual([[''], ['']])
    expect((await cairn.ask(firstAccount, 'recent')).map((r: any) => r.ref.iid)).toEqual((c.rows.recent as Row[]).map((r) => Number(String(r.mr).split('!')[1])).sort())
    const n = c.gitlab.writes().length
    c.turnTo(14)
    await cairn.ask(firstAccount, 'open', 'https://gitlab.com/parcels/api/-/merge_requests/14')
    await cairn.ask(firstAccount, 'refresh', refOf(14))
    expect(c.gitlab.writes()).toHaveLength(n)
  })

  test('someone else signs out while cairn asks whose login it is: nothing of them stays, and robin keeps the folder', async () => {
    const c = await computer(olds[0][1], home, long)
    c.gitlab.change((s) => (s.hold = 'user'))
    const cairn = start(c)
    await vi.waitFor(() => expect(c.oauth.api).toHaveLength(1))
    await cairn.ask(firstAccount, 'signOut')
    c.gitlab.change((s) => (s.hold = undefined))
    await vi.waitFor(() => expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ username: 'robin', signedOut: true }))
    await cairn.login(firstAccount)
    expect([c.logins.size, existsSync(join(c.folder, 'accounts')), goAlong(c)]).toEqual([0, false, []])
    expect(cairn.restarts).toEqual([undefined])
  })

  test('signing out while cairn asks whose login it is: the folder knows its owner, and that they signed out', async () => {
    const c = await computer(olds[0][1], robin, long)
    c.gitlab.change((s) => (s.hold = 'user'))
    const cairn = start(c)
    await vi.waitFor(() => expect(c.oauth.api).toHaveLength(1))
    await cairn.ask(firstAccount, 'signOut')
    c.gitlab.change((s) => (s.hold = undefined))
    await vi.waitFor(() => expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ username: 'robin', signedOut: true }))
    expect(await cairn.login(firstAccount)).toBe('out')
    await cairn.stop()
    expect(c.logins.size).toBe(0)
    expect(look(c.folder).all[' draft']).toEqual(c.rows.draft)
    const next = start(c)
    await next.login(firstAccount)
    expect(next.accounts.of(firstAccount).store.account()).toMatchObject({ signedOut: true })
  })
})

describe('Keychain that does not answer at once', () => {
  const [, old] = olds[1]
  /** The first `times` questions for the login of the first folder fail. */
  const locked = (times: number): typeof memoryVault => (logins, name) => {
    const real = memoryVault(logins, name)
    return { ...real, load: async () => (name === '' && times-- > 0 ? Promise.reject(new Error('locked')) : real.load()) }
  }

  test.each([0, 1, 2, 3, 4, 5, 6])('%i times no answer: nothing of robin goes out with the login of someone else that an older cairn left', async (times) => {
    const c = await computer(old, robin)
    const one = start(c)
    await one.first()
    await one.stop()
    c.logins.set('', c.oldLogin(home))
    const n = c.gitlab.log().length
    const cairn = start(c, c.folder, c.logins, locked(times))
    for (let turn = 0; turn < 4; turn++) {
      for (const iid of [12, 15]) {
        c.turnTo(iid)
        const { snapshot } = await cairn.ask(firstAccount, 'open', `https://gitlab.com/parcels/api/-/merge_requests/${iid}`)
        const tried = await Promise.allSettled([cairn.ask(firstAccount, 'confirm', refOf(iid)), cairn.ask(firstAccount, 'refresh', refOf(iid))])
        expect(tried.map((t) => t.status)).toEqual(['rejected', 'rejected'])
        await cairn.ask(firstAccount, 'finish', refOf(iid), snapshot.refs, 'approve', [], true).catch(() => {})
      }
    }
    // The only question with that login is whose it is, and it went to its own folder.
    expect(new Set(c.gitlab.log().slice(n).map((l) => `${l.method} ${l.path}`))).toEqual(new Set(['GET user']))
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    nobodyMixedUp(c)
  })

  test('the same, and all that is there says robin: no text of robin goes out by itself after that', async () => {
    const c = await computer(old, robin, long)
    const one = start(c)
    await one.first()
    await one.stop()
    expect(goAlong(c).length).toBeGreaterThan(3)
    c.logins.set('', c.oldLogin(home))
    const cairn = start(c, c.folder, c.logins, locked(2))
    await vi.waitFor(async () => expect(await cairn.first()).toBeTruthy()).catch(() => {})
    expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(goAlong(c)).toEqual([])
    expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
  })

  test.each([1, 2, 3])('%i times no answer, one user: cairn asks whose login it is as soon as the login is there', async (times) => {
    const c = await computer(old, robin)
    const cairn = start(c, c.folder, c.logins, locked(times))
    await vi.waitFor(async () => expect(await cairn.first()).toMatchObject({ username: 'robin' }))
    expect(c.oauth.api[0].path).toBe('user')
    expect(JSON.parse(c.logins.get('')!).user).toBe('1')
    expect(cairn.accounts.of(firstAccount).store.account()).toMatchObject({ user: '1' })
    expect(cairn.accounts.of(firstAccount).store.account()!.signedOut).toBeUndefined()
    nobodyMixedUpYet(c)
  })
})

test('GitLab did not answer at the start, and someone else signs in: the login that was there stays with its folder', async () => {
  const c = await computer(olds[0][1], robin)
  c.gitlab.change((s) => s.faults.push({ match: 'user', times: 1, act: 'drop' }))
  const cairn = start(c)
  await vi.waitFor(() => expect(c.oauth.api).toHaveLength(1))
  expect(await cairn.signIn(home)).toEqual({ account: homeKey, login: 'in', already: false })
  expect(await cairn.first()).toMatchObject({ username: 'robin' })
  expect(await cairn.first(homeKey)).toMatchObject({ username: 'robin-home' })
  expect(c.oauth.revoked).toEqual([])
  expect(iids.map((iid) => where(c.folder, iid))).toEqual([[''], [homeKey], [''], ['']])
  expect(words(look(c.folder).texts)).toEqual(words(oldWords(c)))
})

describe('Back to an older cairn', () => {
  const [, old] = olds[1]
  /** What an older cairn does: it knows only the first folder, and stores a login without a number. */
  const older = (c: Computer, work: (db: DatabaseSync) => void) => {
    const db = new DatabaseSync(join(c.folder, 'cairn.db'))
    work(db)
    db.close()
  }

  test.each(olds)('Older version: %s finds its tables, its login and the texts of the first account', async (_, old) => {
    const c = await computer(old, robin)
    const cairn = start(c)
    await cairn.first()
    await cairn.signIn(home)
    await cairn.stop()
    const db = new DatabaseSync(join(c.folder, 'cairn.db'))
    const tables = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table'").all() as { sql: string }[]).map((t) => t.sql)
    db.close()
    // More tables do not hurt it. Another form of one that it uses does.
    expect(tables).toEqual(expect.arrayContaining(old.tables))
    expect(readdirSync(c.folder).sort()).toEqual(['accounts', 'cairn.db'])
    const { server, clientId, tokens } = JSON.parse(c.logins.get('')!)
    expect({ server, clientId }).toEqual({ server: c.oauth.url, clientId: old.login.clientId })
    expect(Object.keys(tokens).sort()).toEqual(['access', 'ends', 'refresh'])
    expect(words(look(c.folder).texts.filter((t) => t.where === ''))).toEqual(words(oldWords(c).filter((t) => t.iid !== 13)))
  })

  test('Someone else signed in on the older version: that login goes to them, and nothing of robin goes out', async () => {
    const c = await computer(old, robin)
    const one = start(c)
    await one.first()
    await one.stop()
    c.logins.set('', c.oldLogin(home))
    older(c, (db) => {
      for (const table of ['content', 'draft', 'viewed', 'progress', 'recent']) for (const row of old.rows[table].filter((r) => r.mr === keyOf(13))) db.prepare(`INSERT INTO ${table} VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row))
    })
    const before = look(c.folder).texts
    const n = c.gitlab.log().length
    // The list of that login, with the names of its projects. robin turned one off.
    older(c, (db) => db.prepare("INSERT OR REPLACE INTO setting VALUES ('projects', ?)").run(JSON.stringify({ open: { 'home/secret-garden': 2 }, off: ['parcels/old'] })))
    const two = start(c)
    await vi.waitFor(() => expect(two.restarts).toEqual([homeKey]))
    expect(await two.login(firstAccount)).toBe('out')
    expect(await two.login(homeKey)).toBe('in')
    expect(await two.ask(firstAccount, 'lastOverview')).toBeNull()
    expect(await two.ask(firstAccount, 'projects')).toEqual([{ name: 'parcels/old', open: 0, on: false }])
    await two.first(homeKey)
    // Both the words of before and those of the older version are there. The same words are there once.
    expect(new Set(words(look(c.folder).texts))).toEqual(new Set(words(before)))
    expect(look(c.folder).texts.filter((t) => t.where === '' && t.iid === 13)).toEqual([])
    await useAll(c, two, homeKey)
    expect(new Set(c.gitlab.log().slice(n).map((l) => l.user))).toEqual(new Set(['robin-home']))
    nobodyMixedUp(c)
    // The list that was made with that login is gone from the first folder.
    expect(look(c.folder).all[' setting'].map((row) => row.name)).not.toContain('overview')
    // robin signs in again, in the first folder.
    expect(await two.signIn(robin)).toEqual({ account: firstAccount, login: 'in', already: false })
  })

  test('robin signs in while cairn still asks whose the old login is: each login ends up in its own folder', async () => {
    const c = await computer(old, robin)
    const one = start(c)
    await one.first()
    await one.stop()
    c.logins.set('', c.oldLogin(home))
    // The first question gets its answer last.
    const { fetch } = globalThis
    let answer = () => {}
    const slow = new Promise<void>((done) => (answer = done))
    let asked = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (address, how) => {
      const wait = String(address).endsWith('/user') && !asked++
      const got = await fetch(address, how)
      if (wait) await slow
      return got
    })
    const two = start(c)
    await vi.waitFor(() => expect(asked).toBe(1))
    const signing = two.signIn(robin)
    await new Promise((done) => setTimeout(done, 300))
    answer()
    expect(await signing).toEqual({ account: firstAccount, login: 'in', already: false })
    expect(await two.first()).toMatchObject({ username: 'robin' })
    expect(await two.first(homeKey)).toMatchObject({ username: 'robin-home' })
    expect(['', `/accounts/${homeKey}`].map((name) => JSON.parse(c.logins.get(name)!).user)).toEqual(['1', '3'])
  })

  test('the same summary with other words: both stay', async () => {
    const c = await computer(old, robin)
    const one = start(c)
    await one.first()
    await one.ask(firstAccount, 'signOut')
    await one.signIn(home)
    c.turnTo(13)
    await one.ask(homeKey, 'open', 'https://gitlab.com/parcels/api/-/merge_requests/13')
    await one.ask(homeKey, 'saveDraft', refOf(13), { id: 'summary', kind: 'summary', text: 'A newer summary by robin-home', state: 'draft' })
    await one.ask(homeKey, 'signOut')
    await one.stop()
    older(c, (db) => {
      for (const table of ['content', 'draft']) for (const row of old.rows[table].filter((r) => r.mr === keyOf(13) && (table === 'content' || r.id === 'summary'))) db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?)`).run(row.mr, (row.id ?? row.name)!, String(row.value).replace('Summary by', 'Another summary by'))
    })
    const two = start(c)
    await vi.waitFor(() => expect(where(c.folder, 13)).toEqual([homeKey]))
    await two.stop()
    const texts = look(c.folder).texts.filter((t) => t.iid === 13 && /ummary/.test(t.text))
    expect(texts.map((t) => [t.text, t.draft.kind]).sort()).toEqual([['A newer summary by robin-home', 'summary'], ['Another summary by robin-home', 'general'], ['Summary by robin-home', 'general']])
  })

  test('Another server: cairn does not touch what it keeps of it', async () => {
    const other = (rows: Old['rows']) => {
      for (const t of ['content', 'draft', 'viewed', 'progress', 'recent']) rows[t].push(...rows[t].filter((r) => r.mr === keyOf(13)).map((r) => ({ ...r, mr: 'gitlab.example.com/parcels/api!13' })))
    }
    const c = await computer(old, robin, other)
    const cairn = start(c)
    await cairn.first()
    const left = (rows: Row[]) => rows.filter((r) => String(r.mr).startsWith('gitlab.example.com'))
    for (const t of ['content', 'draft', 'viewed', 'progress', 'recent']) expect(left(look(c.folder).all[` ${t}`])).toEqual(left(c.rows[t]))
  })

  test('the new folder and its files are only for this user', async () => {
    const c = await computer(old, robin)
    const umask = process.umask(0)
    try {
      const cairn = start(c)
      await cairn.first()
      cairn.accounts.of(homeKey)
      const rights = (path: string) => statSync(join(c.folder, path)).mode & 0o777
      expect(['accounts', `accounts/${homeKey}`].map(rights)).toEqual([0o700, 0o700])
      expect(['cairn.db', `accounts/${homeKey}/cairn.db`].map(rights)).toEqual([0o600, 0o600])
    } finally {
      process.umask(umask)
    }
  })
})
