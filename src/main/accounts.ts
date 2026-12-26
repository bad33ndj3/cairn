import { mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { firstAccount, inPlay, type Account, type AccountKey, type WhoCanOpen } from '../shared/account'
import { notALink, parseLink } from '../shared/link'
import type { Login, Person } from '../shared/types'
import { createFaces, type Faces } from './faces'
import { createGitLab, type SendRequest } from './gitlab'
import { createJobLogs } from './logs'
import { createOAuth, oauthHost, onlyOurHost, type OAuth, type Vault } from './oauth'
import { createOverview } from './overview'
import { fail, ProblemError } from './problem'
import { createReviews } from './reviews'
import { openStore, type Store, type StoredAccount } from './store'

/** The accounts on this computer. Only this file makes the parts that send, and each part keeps the login that it was made with. */

type Options = {
  /** The data folder of cairn. */
  folder: string
  clientId: string
  /** Where the login of a folder is. */
  vault(folder: string): Vault
  openBrowser(url: string): Promise<void>
  /** Puts the address of a sign-in on the clipboard. The screen never gets it. */
  copyAddress(url: string): Promise<void>
  /** Tells the screens of this account that somebody has another picture now, or none. */
  showFace(account: AccountKey, person: number, picture: string | null): void
  /** The list of accounts can be another one now. */
  changed(): void
  /** What is on the screen can be of someone else now, so the window must start again. With an account: as that one. */
  startAgain(account?: AccountKey): void
  /** Only tests change this. */
  server?: string
}

/** The name of a folder in `accounts/` is the forge, the host and the number of the user. cairn leaves every other folder alone. */
const folderName = /^gitlab_gitlab\.com_[1-9]\d*$/
const keyOf = (user: string) => `gitlab_${oauthHost}_${user}` as AccountKey

const nothingWritten = (what: string) => fail('other', `cairn cannot write on this computer, so ${what}. Your texts are still here. Look if the disk is full, and try again.`)
/** Writing is not a question to GitLab, so its errors have no problem that a screen can show. */
function orSay<T>(what: string, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (error instanceof ProblemError) throw error
    console.error(`cairn: storing an account failed: ${error instanceof Error ? error.message : 'unknown'}`)
    return nothingWritten(what)
  }
}

export function createAccounts({ folder, clientId, vault, openBrowser, copyAddress, showFace, changed, startAgain, server }: Options) {
  const names = () => {
    try {
      return readdirSync(join(folder, 'accounts'), { withFileTypes: true }).flatMap((f) => (f.isDirectory() && folderName.test(f.name) ? [f.name as AccountKey] : []))
    } catch {
      return []
    }
  }
  const known = new Set<unknown>([firstAccount, ...names()])
  const at = (account: AccountKey) => (account === firstAccount ? folder : join(folder, 'accounts', account))

  /** Everything of one account: its database, its login, and what asks GitLab with that login. */
  function make(account: AccountKey, store: Store, oauth: OAuth) {
    const send: SendRequest = async (...request) => {
      await ready(account)
      // The keychain can answer after that. Nobody asked yet whose login that is, so it is for the next request.
      if (stacks.get(account) === stack && !sure.has(account)) return oauth.notSignedIn()
      // These parts can still hold what is not of this account anymore.
      if (stacks.get(account) !== stack) return fail('cancelled', 'cairn sorted what it has stored. Open this merge request again.')
      return oauth.send(...request).catch((error) => {
        if (error instanceof ProblemError && error.problem.kind === 'sign-in') changed()
        throw error
      })
    }
    // It refuses every host other than gitlab.com before a request goes out.
    const gitlab = createGitLab(send, (person) => faces.hear(person))
    const faces: Faces = createFaces({ store, last: gitlab.last, server, show: (person, picture) => showFace(account, person, picture) })
    const stack = { store, oauth, asker: createGitLab(oauth.send), gitlab, faces, reviews: createReviews(gitlab, store), overview: createOverview(gitlab, store), jobLog: createJobLogs(gitlab) }
    stacks.set(account, stack)
    return stack
  }
  const stacks = new Map<AccountKey, ReturnType<typeof make>>()
  function open(account: AccountKey) {
    const now = stacks.get(account)
    if (now) return now
    const store = openStore(at(account))
    known.add(account)
    return make(account, store, createOAuth({ clientId, vault: vault(at(account)), openBrowser, server }))
  }

  /**
   * One change of who owns what at a time. Without it, a sign-in can put a new login in a folder while cairn still asks whose the old one is,
   * and then the answer about the old login counts for the new one.
   */
  let last: Promise<unknown> = Promise.resolve()
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = last.then(work)
    last = next.catch(() => {})
    return next
  }

  function who(asker: Stack['asker']) {
    asker.forgetPeople()
    return asker.me(oauthHost)
  }
  const rowOf = (person: Person, before?: StoredAccount): StoredAccount =>
    ({ forge: 'gitlab', host: oauthHost, user: String(person.id), username: person.username, name: person.name, added: before?.added ?? new Date().toISOString() })
  /**
   * The first folder is of one person for good. That is the only person who read here with an older cairn, whoever signs in now.
   * When nobody or more than one person read here, it is the first one who signs in.
   */
  function ownerOfFirst(): StoredAccount | undefined {
    const known = first.store.account()
    const reader = known ? undefined : first.store.onlyReader(oauthHost)
    return known ?? (reader && { ...rowOf(reader), signedOut: true })
  }
  const placeOf = (person: Person): AccountKey => {
    const owner = ownerOfFirst()
    const own = keyOf(String(person.id))
    return owner?.user === String(person.id) || (!owner && !known.has(own)) ? firstAccount : own
  }

  /** Set when the window must start again, after the work that is busy. */
  let again: { account?: AccountKey } | undefined
  function tellWindow(account = again?.account) {
    if (again) startAgain(account)
    again = undefined
  }

  /** An older cairn can have been here before this one started, and not after that. */
  let sorted = false
  /** `another`: someone else than the owner used the older cairn, whatever the stored versions say. */
  function sortFirst(owner: StoredAccount, another = false) {
    if ((!sorted || another) && orSay('it sends nothing yet', () => first.store.giveOwner(owner, another))) {
      first = make(firstAccount, first.store, first.oauth)
      again ??= {}
    }
    sorted = true
    deliver()
  }
  /** What someone else read goes to their folder. What cannot go there now stays aside, and the next start tries again. */
  function deliver() {
    for (const batch of first.store.aside()) {
      try {
        const key = keyOf(batch.user)
        if (!folderName.test(key)) continue
        const open = stacks.get(key)?.store
        const store = open ?? openStore(at(key))
        try {
          known.add(key)
          // This person did not sign in here, so nothing asks for them to do that.
          if (!store.account()) store.putAccount({ ...rowOf({ id: Number(batch.user), username: batch.username, name: batch.name }), signedOut: true })
          store.receive(batch, first.store.asideRows(batch.batch))
        } finally {
          if (!open) store.close()
        }
        first.store.dropAside(batch.batch)
      } catch (error) {
        console.error(`cairn: a merge request of another account waits for its folder: ${error instanceof Error ? error.message : 'unknown'}`)
      }
    }
  }

  /** The accounts whose login is known to be of their owner. */
  const sure = new Set<AccountKey>()
  /**
   * Before the first request of an account: whose login is this, and is everything in the folder of that person?
   * The login says it itself, unless an older cairn stored it. Then cairn asks GitLab.
   */
  async function settle(account: AccountKey) {
    const { store, oauth, asker } = open(account)
    // Asked once: a keychain that fails now can answer a moment later, and then this did not look whose login it is.
    const login = await oauth.login()
    const owner = account === firstAccount ? ownerOfFirst() : store.account()
    if (login !== 'out' && (!store.account() || (await oauth.user()) !== owner?.user)) {
      const person = await who(asker)
      const place = placeOf(person)
      // The user can sign out while GitLab answers. Then there was no row yet for that mark.
      const signedOut = (await oauth.login()) === 'out'
      const row: StoredAccount = { ...rowOf(person, owner), ...(signedOut && { signedOut }) }
      if (account === firstAccount && (owner || place === firstAccount)) sortFirst(place === firstAccount ? row : owner!, place !== firstAccount)
      if (place !== account) {
        if (!signedOut) {
          await moveIn(oauth, person)
          again = { account: place }
        }
        const { overview } = open(account)
        // This login made the stored list.
        overview.forget()
        store.putProjects({ ...store.projects(), open: {} })
        return
      }
      orSay('it sends nothing yet', () => store.putAccount(row))
      await oauth.belongsTo(String(person.id))
    }
    if (account === firstAccount) {
      // Signed out, by this cairn or by an older one.
      if (owner && (await oauth.user()) !== owner.user) sortFirst(owner)
      else deliver()
    }
    if (login !== 'out') sure.add(account)
  }
  const settling = new Map<AccountKey, Promise<void>>()
  function ready(account: AccountKey): Promise<void> | undefined {
    if (sure.has(account)) return
    const now = settling.get(account) ?? inTurn(() => settle(account).finally(tellWindow)).finally(() => {
      settling.delete(account)
      changed()
    })
    settling.set(account, now)
    return now
  }

  /** Gives a login to the folder of its person. The old login of that person ends after the new one is stored. */
  async function moveIn(login: OAuth, person: Person): Promise<AccountKey> {
    const account = placeOf(person)
    const { oauth } = orSay(`@${person.username} is not signed in`, () => {
      const stack = open(account)
      stack.store.putAccount(rowOf(person, stack.store.account()))
      return stack
    })
    await oauth.takeFrom(login, String(person.id))
    sure.add(account)
    return account
  }

  let signing: { done: Promise<{ account: AccountKey; login: Login; already: boolean }>; again(copy: boolean): void; stop(): void } | undefined
  /** The new login proves itself in memory first. Until GitLab said whose it is, nothing that is stored changes. */
  function signIn(copy = false) {
    if (signing) {
      // The screen that asked first can be gone. The one that asks now must see something happen too.
      signing.again(copy)
      return signing.done
    }
    let found!: (address: string) => void
    const address = new Promise<string>((done) => (found = done))
    const loose = createOAuth({
      clientId,
      vault: { load: async () => undefined, save: async () => true, clear: async () => {} },
      openBrowser: (url) => (found(url), copy ? copyAddress(url) : openBrowser(url)),
      server,
    })
    let stopped = false
    const work = async () => {
      await loose.signIn()
      try {
        const person = await who(createGitLab(loose.send))
        return await inTurn(async () => {
          if (stopped) return fail('cancelled', 'You stopped signing in.')
          // A login that an older cairn left says whose the first folder is. When it has ended, only the stored versions can say it.
          await settle(firstAccount).catch((error) => (error instanceof ProblemError && error.problem.kind === 'sign-in' ? settle(firstAccount) : Promise.reject(error)))
          const owner = first.store.account() ?? (placeOf(person) === firstAccount ? rowOf(person) : undefined)
          if (owner) sortFirst(owner)
          const place = placeOf(person)
          const already = known.has(place) && (await open(place).oauth.login()) !== 'out'
          const account = await moveIn(loose, person)
          const { gitlab, overview, reviews, faces, oauth } = open(account)
          gitlab.forgetPeople()
          overview.forget()
          reviews.forgetAhead()
          reviews.signedIn()
          faces.signedIn()
          tellWindow(account)
          return { account, login: await oauth.login(), already }
        })
      } catch (error) {
        void loose.signOut().catch(() => {})
        throw error
      }
    }
    const done = work().finally(() => {
      signing = undefined
      changed()
    })
    signing = { done, again: (copy) => void address.then(copy ? copyAddress : openBrowser).catch(() => {}), stop: () => ((stopped = true), loose.stopSignIn()) }
    return done
  }

  /** Every account with its name and its state, the oldest first. It comes from what is stored, so it is right after a restart too, and GitLab gets no question. */
  async function list(): Promise<Account[]> {
    const all = await Promise.all([...known].map(async (key) => {
      try {
        const account = key as AccountKey
        const { store, oauth } = open(account)
        const login = await oauth.login()
        const row = store.account()
        // The window gets the public fields only.
        const user = row && { id: Number(row.user), name: row.name, username: row.username }
        const state = login !== 'out' ? login : row && !row.signedOut ? 'ended' : 'out'
        return { added: row?.added ?? '', account: { key: account, host: oauthHost, ...(user && { user }), state, unsent: store.texts() } satisfies Account }
      } catch (error) {
        console.error(`cairn: an account does not open: ${error instanceof Error ? error.message : 'unknown'}`)
        return
      }
    }))
    return all.flatMap((a) => a ?? []).sort((a, b) => a.added.localeCompare(b.added)).map((a) => a.account)
  }

  async function whoCanOpen(asker: unknown, link: string): Promise<WhoCanOpen> {
    if (!known.has(asker)) throw new Error('unknown account')
    const ref = parseLink(link) ?? fail('bad-link', notALink)
    onlyOurHost(ref.host)
    const answers = await Promise.all(inPlay(await list()).filter((a) => a.key !== asker).map(async ({ key, state }) => {
      // The guarded parts of that account, so it also waits here until cairn knows whose login it is.
      const answer = state === 'ended' ? 'unknown' : await open(key).gitlab.canRead(ref).then((yes) => (yes ? 'can' : 'cannot'), () => 'unknown' as const)
      return { key, answer }
    }))
    const those = (wanted: string) => answers.flatMap(({ key, answer }) => (answer === wanted ? [key] : []))
    return { can: those('can'), cannot: those('cannot'), unknown: those('unknown') }
  }

  let first = open(firstAccount)
  // The key of the login can take a moment, and an older cairn can have left work. Start now, while the window is made.
  void ready(firstAccount)?.catch(() => {})
  return {
    /** The parts of this account. A key that cairn did not make itself gives an error, so nothing goes out. */
    of(account: unknown) {
      if (!known.has(account)) throw new Error('unknown account')
      return orSay('it cannot open this account', () => open(account as AccountKey))
    },
    list,
    whoCanOpen,
    signIn,
    stopSignIn: () => signing?.stop(),
    close() {
      for (const { store } of stacks.values()) store.close()
    },
  }
}
export type Accounts = ReturnType<typeof createAccounts>
export type Stack = ReturnType<Accounts['of']>
