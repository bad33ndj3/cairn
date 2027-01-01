import type { AccountCalls } from '../shared/types'
import { choose, projectChoices } from '../shared/settings'
import type { Accounts, Stack } from './accounts'
import * as check from './check'
import { oauthHost } from './oauth'

/** What a screen can ask of an account. Every call names the account first. */

type Work = (stack: Stack, ...args: unknown[]) => unknown
/** The calls without an answer. */
type Told = { [Name in keyof AccountCalls]: ReturnType<AccountCalls[Name]> extends void ? Name : never }[keyof AccountCalls]

// A call that is in the type and not here does not compile.
const asked: Record<Exclude<keyof AccountCalls, Told>, Work> = {
  signOut: async ({ store, faces, overview, reviews, oauth, gitlab }) => {
    faces.forget()
    overview.forget()
    reviews.forgetAhead()
    const sure = await oauth.signOut()
    try {
      store.putSignedOut()
      store.dropTabs()
    } catch {
      // The login is gone, and that is what counts. Without the mark, this account only asks to sign in again.
    }
    // An answer that was on its way.
    overview.forget()
    reviews.forgetAhead()
    gitlab.forgetPeople()
    return sure
  },
  recent: ({ reviews }) => reviews.recent(),
  tabs: ({ store }) => store.tabs(),
  overview: ({ overview }) => overview(),
  overviewStates: ({ overview }) => overview.states(),
  overviewSoon: ({ overview }) => overview.soon(),
  lastOverview: async ({ oauth, overview }) => ((await oauth.login()) === 'out' ? null : overview.last()),
  open: ({ reviews }, link) => reviews.begin(check.text(link)),
  confirm: ({ reviews }, ref) => reviews.confirm(check.ref(ref)),
  refresh: ({ reviews }, ref) => reviews.refresh(check.ref(ref)),
  look: ({ reviews }, ref) => reviews.look(check.ref(ref)),
  file: ({ reviews }, ref, at, path, reviewed) => reviews.file(check.ref(ref), check.version(at), check.text(path), check.yes(reviewed)),
  since: ({ reviews }, ref, at) => reviews.since(check.ref(ref), check.version(at)),
  unseen: ({ reviews }, ref, at) => reviews.unseen(check.ref(ref), check.version(at)),
  happened: ({ reviews }, ref, at, thread, asked) => reviews.happened(check.ref(ref), check.version(at), check.id(thread), check.yes(asked)),
  find: ({ reviews }, ref, at, paths) => reviews.find(check.ref(ref), check.version(at), check.paths(paths)),
  sizes: ({ reviews }, ref, at, path) => reviews.sizes(check.ref(ref), check.version(at), check.text(path)),
  image: ({ reviews }, ref, at, path, side, source) => reviews.image(check.ref(ref), check.version(at), check.text(path), check.side(side), check.text(source)),
  outsideImage: ({ reviews }, url) => reviews.outsideImage(check.website(url)),
  face: ({ faces }, person) => faces.picture(check.number(person)),
  saveDraft: ({ reviews }, ref, draft) => reviews.saveDraft(check.ref(ref), check.draft(draft)),
  deleteDraft: ({ reviews }, ref, id) => reviews.deleteDraft(check.ref(ref), check.id(id)),
  send: ({ reviews }, ref, id, asFile) => reviews.send(check.ref(ref), check.id(id), check.yes(asFile)),
  add: ({ reviews }, ref, id, asFile) => reviews.add(check.ref(ref), check.id(id), check.yes(asFile)),
  finish: ({ reviews }, ref, at, decision, seen, anyway) => reviews.finish(check.ref(ref), check.version(at), check.decision(decision), check.seen(seen), check.yes(anyway)),
  takeBack: ({ reviews }, ref) => reviews.takeBack(check.ref(ref)),
  merge: ({ reviews }, ref, at, how) => reviews.merge(check.ref(ref), check.version(at), check.howToMerge(how)),
  resolve: ({ reviews }, ref, thread, resolved) => reviews.resolve(check.ref(ref), check.id(thread), check.yes(resolved)),
  mark: ({ reviews }, ref, at, paths, viewed, as) => reviews.mark(check.ref(ref), check.version(at), check.files(paths), check.yes(viewed), as === undefined ? undefined : check.text(as)),
  searchText: ({ reviews }, ref, at, words) => reviews.searchText(check.ref(ref), check.version(at), check.words(words)),
  knownText: async ({ reviews }, ref, at, path) => reviews.knownText(check.ref(ref), check.version(at), check.text(path)),
  projects: ({ store }) => projectChoices(store.projects()),
  chooseProject: ({ store }, name, on) => {
    store.putProjects(choose(store.projects(), check.text(name, 1000), check.yes(on)))
    return projectChoices(store.projects())
  },
  checkConnection: ({ gitlab }) => {
    gitlab.forgetPeople()
    return gitlab.me(oauthHost)
  },
  // Commits and pipelines only read.
  commitList: ({ gitlab }, ref) => gitlab.commits(check.ref(ref)),
  commitChanges: ({ gitlab }, ref, sha) => gitlab.commitChanges(check.ref(ref), check.id(sha)),
  pipelines: ({ gitlab }, ref) => gitlab.pipelines(check.ref(ref)),
  pipeline: ({ gitlab }, ref, id) => gitlab.pipeline(check.ref(ref), check.number(id)),
  jobLog: ({ jobLog }, ref, job, before) => jobLog(check.ref(ref), check.number(job), check.maybeLine(before)),
}
const told: Record<Told, Work> = {
  leave: ({ reviews }) => reviews.forgetAhead(),
  // The screen says when the list is on it. A hidden window reads nothing ahead.
  listShown: ({ reviews, overview }) => reviews.visitAhead(overview.top()),
  readAhead: ({ reviews }, ref, at, paths) => reviews.readAhead(check.ref(ref), check.version(at), check.paths(paths)),
  stopSearch: ({ reviews }, ref) => reviews.stopSearch(check.ref(ref)),
  saveTabs: ({ store }, tabs) => store.putTabs(check.tabs(tabs)),
  saveProgress: ({ reviews }, ref, progress) => reviews.saveProgress(check.ref(ref), check.progress(progress)),
}

/** The calls as they come from a screen. The account is looked up before anything else happens. */
export function accountCalls(accounts: Pick<Accounts, 'of'>) {
  const from = <Name extends string>(table: Record<Name, Work>) =>
    (Object.keys(table) as Name[]).map((name) => ({ name, work: (account: unknown, ...args: unknown[]) => table[name](accounts.of(account), ...args) }))
  return { asked: from(asked), told: from(told) }
}
