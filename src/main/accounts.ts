import { firstAccount, type AccountKey } from '../shared/account'
import type { Login } from '../shared/types'
import { createFaces, type Faces } from './faces'
import { createGitLab } from './gitlab'
import { createJobLogs } from './logs'
import { createOAuth, type Vault } from './oauth'
import { createOverview } from './overview'
import { createReviews } from './reviews'
import { openStore } from './store'

/** The accounts on this computer. Only this file makes the parts that send, and each part keeps the login that it was made with. */

type Options = {
  /** The data folder of cairn. */
  folder: string
  clientId: string
  vault: Vault
  openBrowser(url: string): Promise<void>
  /** Tells the screens of this account that somebody has another picture now, or none. */
  showFace(account: AccountKey, person: number, picture: string | null): void
  /** Only tests change this. */
  server?: string
}

/** Everything of one account: its database, its login, and what asks GitLab with that login. */
function openStack(account: AccountKey, { folder, clientId, vault, openBrowser, showFace, server }: Options) {
  const store = openStore(folder)
  const oauth = createOAuth({ clientId, vault, openBrowser, server })
  // It refuses every host other than gitlab.com before a request goes out.
  const gitlab = createGitLab(oauth.send, (person) => faces.hear(person))
  const faces: Faces = createFaces({ store, last: gitlab.last, server, show: (person, picture) => showFace(account, person, picture) })
  const reviews = createReviews(gitlab, store)
  const overview = createOverview(gitlab, store)
  // The key of the login can take a moment. Ask for it now, while the window is made.
  void oauth.login().catch(() => {})
  return { store, oauth, gitlab, faces, reviews, overview, jobLog: createJobLogs(gitlab) }
}
export type Stack = ReturnType<typeof openStack>

export function createAccounts(options: Options) {
  const first = openStack(firstAccount, options)
  const stacks = new Map<unknown, Stack>([[firstAccount, first]])
  return {
    /** The parts of this account. A key that cairn did not make itself gives an error, so nothing goes out. */
    of(account: unknown): Stack {
      const stack = stacks.get(account)
      if (!stack) throw new Error('unknown account')
      return stack
    },
    async signIn(): Promise<Login> {
      const { oauth, gitlab, overview, reviews, faces } = first
      await oauth.signIn()
      gitlab.forgetPeople()
      // It can be someone else now.
      overview.forget()
      reviews.forgetAhead()
      reviews.signedIn()
      faces.signedIn()
      return oauth.login()
    },
    stopSignIn: () => first.oauth.stopSignIn(),
    close() {
      for (const { store } of stacks.values()) store.close()
    },
  }
}
export type Accounts = ReturnType<typeof createAccounts>
