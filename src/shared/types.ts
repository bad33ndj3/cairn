/** Types that main, preload and renderer share. */
import type { Account, AccountKey, WhoCanOpen } from './account'
import type { MergeFacts } from './checks'
import type { Change } from './lines'
import type { Updates } from './updates'
import type { LineHit } from './search'
import type { Group, Status } from './overview'
import type { ProjectChoice } from './settings'

export type MrRef = { host: string; project: string; iid: number }

/** The three commits that GitLab uses for one version of a merge request. */
export type Refs = { base: string; start: string; head: string }
/** Names one version. When the merge request goes to another target branch, the head stays the same, and the base and the changes are others. */
export type VersionId = Pick<Refs, 'head' | 'base'>

export type Side = 'old' | 'new'

export type ChangedFile = {
  oldPath: string
  newPath: string
  kind: 'new' | 'deleted' | 'renamed' | 'changed'
  /** GitLab does not show this diff. */
  tooLarge: boolean
  /** GitLab has no lines to put a comment on: the diff is too large, or the file only got another name. */
  noLines: boolean
  /** The diff of GitLab. Empty when GitLab leaves it out. */
  diff: string
  /** The same for every version with the same added and removed lines. Missing when it is not known yet. */
  print?: string
  /** The mode before and after, when it changed. */
  modes?: [string, string]
  /** The mode of a new file. It is not a part of `print`, or every new file that was viewed before cairn knew this would count as changed. */
  mode?: string
  /** Marked as generated in `.gitattributes`. */
  generated?: boolean
}

/**
 * The user viewed a file in this version. `print` is missing when GitLab did not answer.
 * `as`: the user did not open this file, but read the same edit on the page of this path.
 * `mode`: of a new file. It is missing in a mark that an older cairn made.
 */
export type Mark = { head: string; base: string; print?: string; as?: string; mode?: string }
/** One mark for each path. */
export type Marks = Record<string, Mark>

export type Person = { id: number; name: string; username: string }

export type Note = { id: number; author: Person; body: string; created: string }

/** Where a thread stands, as GitLab says it. */
export type ThreadPlace = {
  type: 'text' | 'file'
  oldPath: string
  newPath: string
  side: Side
  /** 0 when the thread is on the whole file. */
  start: number
  end: number
  head: string
  /** Not there in a thread that an older cairn stored. */
  base?: string
}

export type Thread = {
  id: string
  resolvable: boolean
  resolved: boolean
  resolvedBy?: string
  notes: Note[]
  place?: ThreadPlace
  /** The number of the last note of GitLab that says: the lines of this thread changed. */
  changed?: number
}

export type Commit = {
  id: string
  title: string
  message: string
  /** When the author wrote it. A rebase keeps this. */
  written: string
  /** The name the author gave git. Missing in a version that an older cairn stored. */
  author?: string
}

/** What one commit changed. `added` and `removed` are missing when GitLab left out a diff. */
export type CommitChanges = { files: string[]; added?: number; removed?: number }

/** One pipeline in the list of a merge request, newest first. `status` and `source` are the words of GitLab, such as `failed` and `merge_request_event`. */
export type PipelineRow = { id: number; sha: string; status: string; source: string; created: string }

/** One job of a pipeline. `started` is missing when it never ran. */
export type Job = { id: number; name: string; stage: string; status: string; allowFailure: boolean; seconds?: number; started?: string }

/** One pipeline with its jobs, in the order GitLab made them. */
export type PipelineDetail = { id: number; seconds?: number; jobs: Job[] }

/** `tone` comes from the colour that the job gave the line. */
export type LogLine = { text: string; tone?: 'danger' | 'success' }

/** A part of the log of a job: lines `from` up to `from + lines.length` of `total`. `cut`: the start of a very large log is left out. */
export type JobLog = { lines: LogLine[]; from: number; total: number; cut?: boolean }

/** A decision of the user: approved, asked for changes, or sent comments as a review. */
export type Reviewed = { note: number; at: string }

/** What is new since the last review of the user. */
export type Since = {
  /** The new commits, oldest first. Empty when the author only changed earlier commits. */
  commits: Commit[]
  /** The files with other changes than in the review. */
  files: string[]
  /** Files that were in the merge request, and are not anymore. */
  gone: string[]
  /** Why cairn can only show all changes. */
  missing?: string
}

/** Some lines, with their first and last number. `more` is the number of lines that are left out. */
export type Excerpt = { start: number; end: number; text: string; more?: number }

/** What happened to the lines of a thread since it was written. */
export type Happened = {
  /** `back`: a comment on a removed line, and that line is in the file again. `gone`: the old text of another target branch does not have this removed line. */
  kind: 'same' | 'changed' | 'removed' | 'back' | 'gone'
  side: Side
  before: Excerpt
  /** The lines as they are now. For removed lines, the line that stands there now. Missing when the file is gone. */
  now?: Excerpt
  /** Where the same old lines stand now, after another target branch. */
  old?: { start: number; end: number }
  /** The commit that changed them, or the target branch. Missing when cairn cannot tell. */
  by?: Commit | 'target'
  /** GitLab wrote nothing about it in the thread, and it happened after the last words of the user there. */
  unseen?: true
}

/** One complete version of a merge request. */
export type Snapshot = {
  ref: MrRef
  projectId: number
  title: string
  description: string
  state: string
  draft: boolean
  author: Person
  sourceBranch: string
  targetBranch: string
  webUrl: string
  created: string
  refs: Refs
  /** The last commit of the target branch. Not there in a version that an older cairn stored. */
  target?: string
  /** All commits, newest first. Only fetched when the reading order names another commit than the latest. */
  commits?: string[]
  files: ChangedFile[]
  /** GitLab does not list every file of a very large merge request. */
  filesMissing: boolean
  threads: Thread[]
  me: Person
  /** What the user may decide. Missing when GitLab did not say it. */
  standing?: Standing
  /** The last decision of the user that GitLab knows. */
  reviewed?: Reviewed
  /** The highest number of all notes, also of the news that GitLab writes. Missing in a version that an older cairn stored. */
  lastNote?: number
  /** The state of the latest pipeline, such as `failed`. Missing when there is none. */
  pipeline?: string
  /** What GitLab says about merging, for the Checks card. Missing in a version that an older cairn stored. */
  merge?: MergeFacts
  /** Another mark in GitLab means that something changed since. Missing in a version that an older cairn stored. */
  mark?: string
  /** When cairn fetched it. */
  fetched: string
}

export type Decision = 'comment' | 'approve' | 'request'

/** What the user chose in the Merge dialog. `whenReady`: GitLab merges when the pipeline passes. */
export type HowToMerge = { target: string; squash: boolean; deleteBranch: boolean; whenReady: boolean }

export type Standing = {
  approved: boolean
  /** Asking for changes needs the same permission. */
  mayApprove: boolean
  /** The user asked for changes before. GitLab only keeps this for a reviewer. */
  requested: boolean
  /** Request changes stops the merge. */
  blocks: boolean
}

/** `summary` is the text that goes with the decision. There is one for each merge request. */
export type DraftKind = 'thread' | 'reply' | 'general' | 'summary'

/** Text that is not sent yet. It stays on this computer. */
export type Draft = {
  id: string
  kind: DraftKind
  text: string
  /** The thread that a reply belongs to. */
  threadId?: string
  path?: string
  side?: Side
  start?: number
  end?: number
  /** The version these lines belong to. A text that an older cairn stored can be without `base`. */
  head?: string
  base?: string
  quote?: string
  /** `sending` means: it left this computer, and no answer came yet. */
  state: 'draft' | 'sending'
  /**
   * What was sent, to find it again. The user can change the text and choose more lines after that.
   * `text` is what the user typed, and `position` the place in the words of GitLab. What cairn 0.3.2 sent is without both.
   */
  sent?: { body: string; afterNote: number; text?: string; position?: object }
  /** Part of the review. It also is a private draft in GitLab, and goes out when the review is sent. */
  pending?: boolean
  /** GitLab has no lines at this place, so it goes on the whole file. */
  asFile?: boolean
  /** Only on this computer: GitLab does not have these words yet. */
  here?: boolean
  /** Why GitLab did not take it. It is still pending. */
  refused?: string
}

/** A pending comment as the user saw it in the list. */
export type Seen = { id: string; text: string }

/** A place in a file that survives another window size and a restart. */
export type ReadingPlace = {
  path: string
  side: Side
  startLine: number
  endLine: number
  /** Characters from the start of the block. */
  textOffset: number
  /** A few words from this offset on. */
  quote: string
  /** For a place in old text: the line of the new text that stands there. The other view has other old text. */
  near?: number
  /** Distance from the text to the top of the window, in pixels. */
  top: number
}

/** Text of a document that stays above the code. Others wrote it. */
export type Pin = {
  path: string
  /** The version in which cairn last saw this text. */
  head: string
  /** `section`: a heading with its own text. */
  kind: 'section' | 'blocks' | 'sentences'
  /** The blocks or sentences, as a reader sees them. */
  parts: string[]
  start: number
  end: number
  /** The heading above it, or its own. */
  under?: { text: string; line: number }
  /** The merge request does not change the file. With the same base, its text stays the same. */
  unchanged?: string
  folded?: boolean
}

export type Progress = {
  /** The file that was open. Undefined means the conversation. */
  path?: string
  /** The open file is not a part of the merge request. */
  unchanged?: boolean
  /** Not only this file was open, but the page of all files with the same edit. */
  together?: boolean
  /** The last file of the merge request that was open, also when another page is open now. */
  last?: string
  places: Record<string, ReadingPlace>
  /** Where the user stopped in the conversation, when that was the last page. An older cairn did not store it. */
  talk?: { scroll: number; talk?: TalkPlace }
  pin?: Pin
}

/** A place in the conversation. The height of the page above it can be another one the next time, so a number of pixels says too little. */
export type TalkPlace = { thread: string; top: number }

/** A tab of an open merge request. Title: text of others. `at`: its place in the row, also between the tabs of other accounts. */
export type StoredTab = { ref: MrRef; title: string; at: number }

/** `viewed` and `files` come from the stored version, and are absent when it is gone. */
export type Recent = { ref: MrRef; title: string; path?: string; opened: string; viewed?: number; files?: number }

/** One merge request in the overview. Title and author come from others: text only. */
export type OverviewItem = {
  ref: MrRef
  title: string
  author: Person
  draft: boolean
  /** When it last changed, as GitLab says. */
  updated: string
  group: Group
  /** GitLab did not say yet whose turn it is. The group is not known then. */
  checking?: true
  next: string
  /** Steps with level high. Undefined without a reading order. */
  high?: number
  /** The reading order was written for another commit than the latest. */
  olderOrder?: true
  viewed?: number
  files?: number
}
/** `missing` names the projects that did not answer. */
export type Overview = {
  items: OverviewItem[]
  checked: string
  missing: string[]
  /** The statuses that are known already, by `keyOf`. */
  states?: Record<string, Status | null>
}

/** `unsure`: this comes from this computer (`stored`), or the parts that the page can do without are still on their way (`part`). `confirm` gives what GitLab has now. */
export type Review = { snapshot: Snapshot; drafts: Draft[]; progress: Progress; marks: Marks; unsure?: 'stored' | 'part' }

export type FileText = {
  old?: string
  /** Not there for a deleted file, and for an unchanged file that is not text. */
  new?: string
  /** For a spec file of an OpenSpec change: the current spec. Without `text`, there is none yet. */
  current?: { path: string; text?: string; problem?: Problem }
  /** `old` is the text as the user reviewed it, and not the text of the target branch. */
  reviewed?: boolean
  /** For each other text that a comment was written on, by the name that `otherVersions` gives it: what changed since, or null when it cannot be read. */
  since: Record<string, Change[] | null>
}

/** A line of a changed file with the words. `deleted`: the merge request deletes this file, so the line is old text. */
export type TextLine = LineHit & { path: string; deleted?: true }

/** The answer of a text search in all changed files of one version. */
export type TextSearch = {
  /** At most 500, in the reading order. */
  lines: TextLine[]
  /** All lines with the words, also the ones that are not in `lines`. */
  total: number
  /** The files that were searched, and all changed files. */
  searched: number
  files: number
  /** Files that cairn does not search, with the reason. */
  skipped: { path: string; reason: string }[]
  /** Files that cairn cannot read without a connection. It tries again. */
  offline: number
  /** cairn still reads files. Ask again for more. */
  reading: boolean
  /** The login ended. cairn reads no more files until the user signs in again. */
  problem?: Problem
}

/** In bytes. A side is missing when the file is not there. */
export type FileSizes = { old?: number; new?: number }

export type ProblemKind =
  | 'bad-link'
  /** cairn works with gitlab.com only for now. */
  | 'other-server'
  /** The login of cairn is missing or has ended. */
  | 'sign-in'
  | 'cancelled'
  | 'no-access'
  | 'not-allowed'
  | 'offline'
  | 'too-many'
  | 'refused'
  | 'refused-line'
  | 'unknown-result'
  /** There is a version that the user did not read yet. */
  | 'newer'
  /** cairn cannot do or show this now. The website of GitLab still can. */
  | 'only-in-gitlab'
  /** The pending comments are not the ones that the user saw. */
  | 'other-list'
  | 'other'

/** `wait`: GitLab asked cairn to wait this many seconds. */
export type Problem = { kind: ProblemKind; message: string; host?: string; wait?: number }

export type Result<T> = { ok: true; value: T } | { ok: false; problem: Problem }

export type Sent = { snapshot: Snapshot; drafts: Draft[] }
/** `fetched` is the moment of the look. The rest is only there when something changed. Empty: the user did something in between, and that answer counts. */
export type Looked = { fetched?: string } & Partial<Sent>
/** `problem`: what did not work. The rest is done. */
export type Added = Sent & { problem?: Problem }
/** `decided` is false when the summary and the decision still wait. */
export type Finished = Added & { total: number; refused: string[]; decided: boolean }

/** The login on gitlab.com. Tokens are never part of a message. */
export type Login = 'out' | 'in' | 'in-until-quit'

/** `told`: GitLab confirmed that the login ended. `gone`: false when files are still on the disk. The next start of cairn removes those. */
export type Removed = { told: boolean; gone: boolean }

/** What belongs to the app, and not to an account. */
export type AppCalls = {
  /** Every account on this computer, the oldest first. It asks GitLab nothing. */
  accounts(): Promise<Result<Account[]>>
  /** Calls `listener` when that list can be another one now. */
  onAccounts(listener: () => void): void
  /**
   * Opens the browser, and answers when the user is back. The browser decides who it is, so it can be another account than the one on the screen.
   * With `copy`, the address goes to the clipboard and the browser stays closed. While a sign-in waits, both use the address of that one.
   * `already`: this account was signed in before.
   */
  signIn(copy?: boolean): Promise<Result<{ account: AccountKey; login: Login; already: boolean }>>
  stopSignIn(): void
  /** Removes everything of this account from this computer. `unsent`: how many unsent texts the user was told about. With more of them, nothing goes. A problem means that the account is still there. */
  removeAccount(account: AccountKey, unsent: number): Promise<Result<Removed>>
  /** Asks GitLab which other accounts can read this merge request. Nothing of the merge request comes back, and nothing is stored. */
  whoCanOpen(account: AccountKey, link: string): Promise<Result<WhoCanOpen>>
  /** Calls `listener` when somebody has another picture now in this account, or none. */
  onFace(listener: (account: AccountKey, person: number, picture: string | null) => void): void
  copy(text: string): Promise<Result<null>>
  openLink(url: string): void
  /** The state of updates, and whether the user asked. */
  updates(): Promise<Result<Updates>>
  /** Calls `listener` at every change of the state. Gives back the function that stops it. */
  onUpdates(listener: (updates: Updates) => void): () => void
  /** What "Check for Updates…" in the menu does. The quiet line says what it finds. */
  checkForUpdates(): void
  /** Quits, puts the ready version in place, and opens cairn again. */
  restartNow(): void
  /** The release page of cairn in the browser. The screen never gets the address. */
  openReleases(): void
  /** The color behind the page. */
  windowColor(color: string): void
}

/** What belongs to one account. */
export type AccountCalls = {
  /** False: GitLab did not confirm that the login has ended there. */
  signOut(): Promise<Result<boolean>>
  /** Another account is on the screen now. What was read ahead for this one goes. */
  leave(): void
  recent(): Promise<Result<Recent[]>>
  /** The tabs of the time before. Only asked while the experiment is on. */
  tabs(): Promise<Result<StoredTab[]>>
  saveTabs(tabs: StoredTab[]): void
  /** The merge requests that wait for the user. Only for gitlab.com. */
  overview(): Promise<Result<Overview>>
  /** The first rows of the check that runs now, before the details of each one. Null when there are none. */
  overviewSoon(): Promise<Result<Overview | null>>
  /** The last list on this computer, with its statuses. `checked` says when GitLab gave it. Null after signing out. */
  lastOverview(): Promise<Result<Overview | null>>
  /** The newest list is on the screen, and the user can see it. cairn may read its first merge requests ahead. */
  listShown(): void
  /** One status per merge request of the last overview, by `keyOf`. Null: nothing to say. It asks each merge request on its own, so it comes after the list. */
  overviewStates(): Promise<Result<Record<string, Status | null>>>
  open(link: string): Promise<Result<Review & { note?: number }>>
  /** After `open` gave something that is not sure: what GitLab has now. */
  confirm(ref: MrRef): Promise<Result<Sent>>
  refresh(ref: MrRef): Promise<Result<Sent>>
  /** Is there news? For looking in the background: it never writes to GitLab. */
  look(ref: MrRef): Promise<Result<Looked>>
  /** With `reviewed`, the old text is the one of the last review. Ask `since` first. */
  file(ref: MrRef, at: VersionId, path: string, reviewed: boolean): Promise<Result<FileText>>
  /** What is new since the last review of the user. Null when there was none. */
  since(ref: MrRef, at: VersionId): Promise<Result<Since | null>>
  /** Reads these files in the background, for when the user goes on. */
  readAhead(ref: MrRef, at: VersionId, paths: string[]): void
  /** The own threads with changed lines that GitLab wrote nothing about. */
  unseen(ref: MrRef, at: VersionId): Promise<Result<string[]>>
  /**
   * Null when cairn cannot read the version that the thread was written on. `asked`: the user opened this comment. Otherwise its card looks
   * by itself, and a click goes first.
   */
  happened(ref: MrRef, at: VersionId, threadId: string, asked: boolean): Promise<Result<Happened | null>>
  /** What stands at these paths in the repository. A path that does not exist is not in the answer. */
  find(ref: MrRef, at: VersionId, paths: string[]): Promise<Result<Record<string, 'file' | 'folder'>>>
  sizes(ref: MrRef, at: VersionId, path: string): Promise<Result<FileSizes>>
  image(ref: MrRef, at: VersionId, path: string, side: Side, source: string): Promise<Result<string>>
  /** The picture, or its address when it is at another website than `url`. */
  outsideImage(url: string): Promise<Result<string>>
  /** The picture of a person that is on this computer, by the number of the person. It never waits for GitLab. */
  face(person: number): Promise<Result<string | null>>
  saveDraft(ref: MrRef, draft: Draft): Promise<Result<null>>
  deleteDraft(ref: MrRef, id: string): Promise<Result<null>>
  send(ref: MrRef, id: string, asFile: boolean): Promise<Result<Sent>>
  /** Makes a text part of the review, or gives GitLab the new words of a pending comment. Without a connection it stays here. */
  add(ref: MrRef, id: string, asFile: boolean): Promise<Result<Added>>
  /** Sends the comments in `seen`, and then the summary and the decision. `at` is the version on screen. */
  finish(ref: MrRef, at: VersionId, decision: Decision, seen: Seen[], anyway: boolean): Promise<Result<Finished>>
  takeBack(ref: MrRef): Promise<Result<Sent>>
  /** Only after a click in the Merge dialog. `at` is the version on screen: with another head commit in GitLab, nothing merges. */
  merge(ref: MrRef, at: VersionId, how: HowToMerge): Promise<Result<Added>>
  resolve(ref: MrRef, threadId: string, resolved: boolean): Promise<Result<Snapshot>>
  saveProgress(ref: MrRef, progress: Progress): void
  /** The new text of a changed file, only when this computer can tell. This never asks GitLab. */
  knownText(ref: MrRef, at: VersionId, path: string): Promise<Result<string | null>>
  /** Marks files as viewed in this version, or takes the marks away. `as`: the page with the same edit that the user read instead of these files. It gives the marks that count. */
  mark(ref: MrRef, at: VersionId, paths: string[], viewed: boolean, as?: string): Promise<Result<Marks>>
  /** Lines with these words in all changed files of this version. It reads the files that it does not have yet, in the background. */
  searchText(ref: MrRef, at: VersionId, words: string): Promise<Result<TextSearch>>
  /** Reads no more files for a text search. */
  stopSearch(ref: MrRef): void
  /** The commits of the merge request, newest first. Read only. */
  commitList(ref: MrRef): Promise<Result<Commit[]>>
  /** The files and lines that one commit of the merge request changed. */
  commitChanges(ref: MrRef, sha: string): Promise<Result<CommitChanges>>
  /** The pipelines of the merge request, newest first. Read only. */
  pipelines(ref: MrRef): Promise<Result<PipelineRow[]>>
  /** One pipeline with its jobs. */
  pipeline(ref: MrRef, id: number): Promise<Result<PipelineDetail>>
  /** The end of the log of a job: the lines before `before`, or the last ones. Never all of a large log at once. */
  jobLog(ref: MrRef, job: number, before?: number): Promise<Result<JobLog>>
  /** The projects of the last list of merge requests, with the ones that are off. */
  projects(): Promise<Result<ProjectChoice[]>>
  /** Turns a project on or off. Its merge requests leave or join the list at the next check. */
  chooseProject(name: string, on: boolean): Promise<Result<ProjectChoice[]>>
  /** Asks GitLab who is signed in, without the remembered answer. */
  checkConnection(): Promise<Result<Person>>
}

type PerAccount<Calls> = { [Name in keyof Calls]: Calls[Name] extends (...args: infer Args) => infer Answer ? (account: AccountKey, ...args: Args) => Answer : never }
/** Everything the screens can ask. There is no path or method of GitLab in it. A call of an account names it first: without one it does not compile. */
export type CairnApi = AppCalls & PerAccount<AccountCalls>
