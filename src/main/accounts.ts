import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { firstAccount, inPlay, type Account, type AccountKey, type WhoCanOpen } from '../shared/account'
import { notALink, parseLink } from '../shared/link'
import type { Login, Person, Removed } from '../shared/types'
import { wordsOf } from '../shared/words'
import { createFaces, type Faces } from './faces'
import { createGitHub, githubHost, githubWords } from './github'
import { createGitHubLogin, type GitHubOptions, type SignInCode } from './github-login'
import { createGitLab, type SendRequest } from './gitlab'
import { createJobLogs } from './logs'
import { createOAuth, oauthHost, onlyOurHost, type OAuth, type Vault } from './oauth'
import { createOverview } from './overview'
import { fail, ProblemError } from './problem'
import { createReviews } from './reviews'
import { damagedIn, dropRemoved, moveAway, openStore, type Store, type StoredAccount } from './store'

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
  /** Without a client id, cairn does not know GitHub: no sign-in starts there, and its folders stay as they are. */
  github?: GitHubOptions
}

type Forge = StoredAccount['forge']
const hostOf: Record<Forge, string> = { gitlab: oauthHost, github: githubHost }
/** The name of a folder in `accounts/` is the forge, the host and the number of the user. cairn leaves every other folder alone. */
const folderName = /^(?:gitlab_gitlab\.com|github_github\.com)_[1-9]\d*$/
const keyOf = (forge: Forge, user: string) => `${forge}_${hostOf[forge]}_${user}` as AccountKey
/** The first folder is only for GitLab, because an older cairn uses the login that it finds there. */
const forgeOf = (account: AccountKey): Forge => (account.startsWith('github_') ? 'github' : 'gitlab')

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

/** The same for a removal, where another program can also be the cause. */
function orStay(work: () => void) {
  try {
    work()
  } catch (error) {
    if (error instanceof ProblemError) throw error
    console.error(`cairn: removing an account failed: ${error instanceof Error ? error.message : 'unknown'}`)
    fail('other', 'Nothing is removed. Another program can have the data of cairn open, or the disk can be full. Look at that, and try again.')
  }
}

export function createAccounts({ folder, clientId, vault, openBrowser, copyAddress, showFace, changed, startAgain, server, github }: Options) {
  const usable = (name: string) => folderName.test(name) && (forgeOf(name as AccountKey) !== 'github' || !!github?.clientId)
  const names = () => {
    try {
      return readdirSync(join(folder, 'accounts'), { withFileTypes: true }).flatMap((f) => (f.isDirectory() && usable(f.name) ? [f.name as AccountKey] : []))
    } catch {
      return []
    }
  }
  const known = new Set<unknown>([firstAccount, ...names()])
  const at = (account: AccountKey) => (account === firstAccount ? folder : join(folder, 'accounts', account))

  const loginOf = (forge: Forge, vault: Vault, show?: (code: SignInCode) => void) =>
    forge === 'github' ? createGitHubLogin({ clientId: '', ...github, vault, show }) : createOAuth({ clientId, vault, openBrowser, server })

  /** Everything of one account: its database, its login, and what asks its service with that login. An account of GitHub can only say who it is yet. */
  function make(account: AccountKey, store: Store, oauth: OAuth) {
    const stack = forgeOf(account) === 'github' ? { store, oauth, asker: createGitHub(oauth.send) } : gitlabParts(account, store, oauth)
    stacks.set(account, stack)
    return stack
  }
  function gitlabParts(account: AccountKey, store: Store, oauth: OAuth) {
    const send: SendRequest = async (...request) => {
      await ready(account)
      // The keychain can answer after that. Nobody asked yet whose login that is, so it is for the next request.
      if (stacks.get(account) === stack && !sure.has(account)) return oauth.notSignedIn()
      // These parts can still hold what is not of this account anymore.
      if (stacks.get(account) !== stack) return fail('cancelled', `cairn sorted what it has stored. Open this ${gitlab.words.thing} again.`)
      const answer = await oauth.send(...request).catch((error) => {
        if (error instanceof ProblemError && error.problem.kind === 'sign-in') changed()
        throw error
      })
      // Nothing that comes now has a place.
      if (!store.isOpen()) return fail('cancelled', 'You removed this account from this computer.')
      return answer
    }
    // It refuses every host other than gitlab.com before a request goes out.
    const gitlab = createGitLab(send, (person) => faces.hear(person))
    const faces: Faces = createFaces({ store, last: gitlab.last, server, show: (person, picture) => showFace(account, person, picture) })
    const own = createGitLab(oauth.send)
    const asker = { me: () => (own.forgetPeople(), own.me(oauthHost)) }
    const stack = { store, oauth, asker, gitlab, faces, reviews: createReviews(gitlab, store), overview: createOverview(gitlab, store), jobLog: createJobLogs(gitlab) }
    return stack
  }
  const stacks = new Map<AccountKey, ReturnType<typeof make>>()
  function open(account: AccountKey) {
    const now = stacks.get(account)
    if (now) return now
    const store = openStore(at(account))
    known.add(account)
    return make(account, store, loginOf(forgeOf(account), vault(at(account))))
  }

  /** The parts that read and send reviews. Only GitLab has them yet. */
  function reviewing(account: AccountKey) {
    const stack = open(account)
    return 'gitlab' in stack ? stack : fail('other', `cairn cannot open a ${githubWords.thing} yet.`, githubHost)
  }

  /** The account in the data folder itself. What waits for the folder of someone else is there too. */
  const first = () => open(firstAccount)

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

  const rowOf = (forge: Forge, person: Person, before?: StoredAccount): StoredAccount =>
    ({ forge, host: hostOf[forge], user: String(person.id), username: person.username, name: person.name, added: before?.added ?? new Date().toISOString() })
  /**
   * The first folder is of one person for good. That is the only person who read here with an older cairn, whoever signs in now.
   * When nobody or more than one person read here, it is the first one who signs in.
   */
  function ownerOfFirst(): StoredAccount | undefined {
    const { store } = first()
    const known = store.account()
    const reader = known ? undefined : store.onlyReader(oauthHost)
    return known ?? (reader && { ...rowOf('gitlab', reader), signedOut: true })
  }
  const placeOf = (forge: Forge, person: Person): AccountKey => {
    const own = keyOf(forge, String(person.id))
    // The same number is someone else there.
    if (forge !== 'gitlab') return own
    const owner = ownerOfFirst()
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
    if ((!sorted || another) && orSay('it sends nothing yet', () => first().store.giveOwner(owner, another))) {
      const { store, oauth } = first()
      make(firstAccount, store, oauth)
      again ??= {}
    }
    sorted = true
    deliver()
  }
  /** What someone else read goes to their folder. What cannot go there now stays aside, and the next start tries again. */
  function deliver() {
    const from = first().store
    for (const batch of from.aside()) {
      try {
        const key = keyOf('gitlab', batch.user)
        if (!folderName.test(key)) continue
        const open = stacks.get(key)?.store
        const store = open ?? openStore(at(key))
        try {
          known.add(key)
          // This person did not sign in here, so nothing asks for them to do that.
          if (!store.account()) store.putAccount({ ...rowOf('gitlab', { id: Number(batch.user), username: batch.username, name: batch.name }), signedOut: true })
          store.receive(batch, from.asideRows(batch.batch))
        } finally {
          if (!open) store.close()
        }
        from.dropAside(batch.batch)
      } catch (error) {
        console.error(`cairn: a ${wordsOf.gitlab.thing} of another account waits for its folder: ${error instanceof Error ? error.message : 'unknown'}`)
      }
    }
  }

  /** The accounts whose login is known to be of their owner. */
  const sure = new Set<AccountKey>()
  /**
   * Before the first request of an account: whose login is this, and is everything in the folder of that person?
   * The login says it itself, unless an older cairn stored it. Then cairn asks its service.
   */
  async function settle(account: AccountKey): Promise<void> {
    // The user removed it while this waited for its turn.
    if (!known.has(account)) return
    const forge = forgeOf(account)
    const { store, oauth, asker } = open(account)
    // Asked once: a keychain that fails now can answer a moment later, and then this did not look whose login it is.
    const login = await oauth.login()
    const owner = account === firstAccount ? ownerOfFirst() : store.account()
    if (login !== 'out' && (!store.account() || (await oauth.user()) !== owner?.user)) {
      const person = await asker.me()
      const place = placeOf(forge, person)
      // The user can sign out while the service answers. Then there was no row yet for that mark.
      const signedOut = (await oauth.login()) === 'out'
      const row: StoredAccount = { ...rowOf(forge, person, owner), ...(signedOut && { signedOut }) }
      if (account === firstAccount && (owner || place === firstAccount)) sortFirst(place === firstAccount ? row : owner!, place !== firstAccount)
      if (place !== account) {
        if (!signedOut) {
          await moveIn(forge, oauth, person)
          again = { account: place }
        }
        const stack = open(account)
        // This login made the stored list.
        if ('overview' in stack) stack.overview.forget()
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
  /** A login that has ended says nothing anymore. Then the stored versions say whose the folder is. */
  const settleAnyway = (account: AccountKey) => settle(account).catch((error) => (error instanceof ProblemError && error.problem.kind === 'sign-in' ? settle(account) : Promise.reject(error)))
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
  async function moveIn(forge: Forge, login: OAuth, person: Person): Promise<AccountKey> {
    const account = placeOf(forge, person)
    const { oauth } = orSay(`@${person.username} is not signed in`, () => {
      const stack = open(account)
      stack.store.putAccount(rowOf(forge, person, stack.store.account()))
      return stack
    })
    await oauth.takeFrom(login, String(person.id))
    sure.add(account)
    return account
  }

  type SignedIn = { account: AccountKey; login: Login; already: boolean }
  /** One sign-in at a time. `again` is for a screen that asks for the same one, when the screen that asked first is gone. */
  let signing: { done: Promise<SignedIn>; stop(): void; gitlab?: { again(copy: boolean): void }; github?: { again(show: (code: SignInCode) => void): void } } | undefined

  /** The new login proves itself in memory first. Until the service said whose it is, nothing that is stored changes. */
  function prove(forge: Forge, loose: OAuth, me: () => Promise<Person>) {
    // The user chose another service. A browser that still answers for the first one gives nothing anymore.
    signing?.stop()
    let stopped = false
    const work = async (): Promise<SignedIn> => {
      await loose.signIn()
      try {
        const person = await me()
        return await inTurn(async () => {
          if (stopped) return fail('cancelled', 'You stopped signing in.')
          if (forge === 'gitlab') {
            // A login that an older cairn left says whose the first folder is.
            await settleAnyway(firstAccount)
            const owner = first().store.account() ?? (placeOf(forge, person) === firstAccount ? rowOf(forge, person) : undefined)
            if (owner) sortFirst(owner)
          }
          const place = placeOf(forge, person)
          const already = known.has(place) && (await open(place).oauth.login()) !== 'out'
          const account = await moveIn(forge, loose, person)
          const stack = open(account)
          if ('gitlab' in stack) {
            stack.gitlab.forgetPeople()
            stack.overview.forget()
            stack.reviews.forgetAhead()
            stack.reviews.signedIn()
            stack.faces.signedIn()
          }
          tellWindow(account)
          return { account, login: await stack.oauth.login(), already }
        })
      } catch (error) {
        void loose.signOut().catch(() => {})
        throw error
      }
    }
    const own: NonNullable<typeof signing> = {
      done: work().finally(() => {
        if (signing === own) signing = undefined
        changed()
      }),
      stop: () => ((stopped = true), loose.stopSignIn()),
    }
    return (signing = own)
  }
  const inMemory = (): Vault => ({ load: async () => undefined, save: async () => true, clear: async () => {} })

  function signIn(copy = false) {
    if (signing?.gitlab) {
      // The screen that asked first can be gone. The one that asks now must see something happen too.
      signing.gitlab.again(copy)
      return signing.done
    }
    let found!: (address: string) => void
    const address = new Promise<string>((done) => (found = done))
    const loose = createOAuth({ clientId, vault: inMemory(), openBrowser: (url) => (found(url), copy ? copyAddress(url) : openBrowser(url)), server })
    const own = prove('gitlab', loose, () => createGitLab(loose.send).me(oauthHost))
    own.gitlab = { again: (copy) => void address.then(copy ? copyAddress : openBrowser).catch(() => {}) }
    return own.done
  }
  /** Signs in to GitHub. `show` gets the code that the user types there, and hears whether GitHub answers. It opens nothing by itself. */
  async function signInWithCode(show: (code: SignInCode) => void): Promise<SignedIn> {
    if (!github?.clientId) return fail('other', `This cairn cannot sign in to ${githubWords.name} yet.`, githubHost)
    if (signing?.github) {
      signing.github.again(show)
      return signing.done
    }
    let code: SignInCode | undefined
    const loose = loginOf('github', inMemory(), (now) => show((code = now)))
    const own = prove('github', loose, createGitHub(loose.send).me)
    own.github = {
      again(next) {
        show = next
        if (code) show(code)
      },
    }
    return own.done
  }

  /** Every account with its name and its state, the oldest first. It comes from what is stored, so it is right after a restart too, and no service gets a question. */
  async function list(): Promise<Account[]> {
    const damaged = damagedIn(folder)
    const all = await Promise.all([...known].map(async (key) => {
      try {
        const account = key as AccountKey
        const { store, oauth } = open(account)
        const login = await oauth.login()
        const row = store.account()
        // The window gets the public fields only.
        const user = row && { id: Number(row.user), name: row.name, username: row.username }
        const state = login !== 'out' ? login : row && !row.signedOut ? 'ended' : 'out'
        return { added: row?.added ?? '', account: { key: account, host: hostOf[forgeOf(account)], ...(user && { user }), state, unsent: store.texts(), ...(damaged.length && { damaged }) } satisfies Account }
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
    const answers = await Promise.all(inPlay(await list()).filter((a) => a.key !== asker && a.host === ref.host && known.has(a.key)).map(async ({ key, state }) => {
      // The guarded parts of that account, so it also waits here until cairn knows whose login it is.
      const answer = state === 'ended' ? 'unknown' : await reviewing(key).gitlab.canRead(ref).then((yes) => (yes ? 'can' : 'cannot'), () => 'unknown' as const)
      return { key, answer }
    }))
    const those = (wanted: string) => answers.flatMap(({ key, answer }) => (answer === wanted ? [key] : []))
    return { can: those('can'), cannot: those('cannot'), unknown: those('unknown') }
  }

  /**
   * Removes everything of one account from this computer, and ends its login. `unsent` is the number of texts that the question named: with more of them, nothing goes.
   * First comes everything that can fail, and an error means that the account is still there. Then its files leave cairn in one step, and only those are ever removed.
   */
  function remove(asked: unknown, unsent: number): Promise<Removed> {
    const account = asked as AccountKey
    return inTurn(async () => {
      if (!known.has(account)) throw new Error('unknown account')
      if (!sure.has(account)) await settleAnyway(account)
      if (again) return fail('cancelled', 'cairn sorted what it has stored. Look at the account again before you remove it.')
      deliver()
      const waits = first().store.aside().find((a) => account === firstAccount || keyOf('gitlab', a.user) === account)
      if (waits) return fail('other', `What @${waits.username} read here cannot go to the folder of that account now, so nothing is removed. Look if the disk is full, and try again.`)
      const stack = open(account)
      const { store, oauth } = stack
      const whenAlone = (work = () => {}) => orStay(() => store.alone(() => {
        if (store.texts() > unsent) fail('other', 'There are more texts now that you did not send. Nothing is removed.')
        work()
      }))
      whenAlone()
      let gone = true
      const told = await oauth.signOutWith(() => {
        // Something can be written while the login goes, so it looks again. The database is still open, because on a full disk cairn could not open it again.
        whenAlone(() => moveAway(folder, account === firstAccount ? join(folder, 'cairn.db') : at(account)))
        store.close()
        stacks.delete(account)
        sure.delete(account)
        if (account !== firstAccount) known.delete(account)
        try {
          if ('faces' in stack) stack.faces.forget()
        } catch {
          // The screens heard it. The stored pictures left with the database.
        }
        gone = dropRemoved(folder)
      })
      return { told, gone }
    }).finally(() => (tellWindow(), changed()))
  }

  dropRemoved(folder)
  first()
  // The key of the login can take a moment, and an older cairn can have left work. Start now, while the window is made.
  void ready(firstAccount)?.catch(() => {})
  return {
    /** The parts of this account. A key that cairn did not make itself gives an error, so nothing goes out. */
    of(account: unknown) {
      if (!known.has(account)) throw new Error('unknown account')
      return orSay('it cannot open this account', () => reviewing(account as AccountKey))
    },
    list,
    whoCanOpen,
    remove,
    signIn,
    signInWithCode,
    stopSignIn: () => signing?.stop(),
    close() {
      for (const { store } of stacks.values()) store.close()
    },
  }
}
export type Accounts = ReturnType<typeof createAccounts>
export type Stack = ReturnType<Accounts['of']>
