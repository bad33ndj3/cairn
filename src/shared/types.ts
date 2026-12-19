/** Types that main, preload and renderer share. */
import type { Change } from './lines'
import type { Updates } from './updates'
import type { LineHit } from './search'
import type { Group } from './overview'

export type MrRef = { host: string; project: string; iid: number }

/** The three commits that GitLab uses for one version of a merge request. */
export type Refs = { base: string; start: string; head: string }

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
  /** Marked as generated in `.gitattributes`. */
  generated?: boolean
}

/** The user viewed a file in this version. `print` is missing when GitLab did not answer. */
export type Mark = { head: string; base: string; print?: string }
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
}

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
  /** `back`: a comment on a removed line, and that line is in the file again. */
  kind: 'same' | 'changed' | 'removed' | 'back'
  side: Side
  before: Excerpt
  /** The lines as they are now. For removed lines, the line that stands there now. Missing when the file is gone. */
  now?: Excerpt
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
  /** Another mark in GitLab means that something changed since. Missing in a version that an older cairn stored. */
  mark?: string
  /** When cairn fetched it. */
  fetched: string
}

export type Decision = 'comment' | 'approve' | 'request'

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
  /** The version these lines belong to. */
  head?: string
  quote?: string
  /** `sending` means: it left this computer, and no answer came yet. */
  state: 'draft' | 'sending'
  /** The exact text that was sent, to find it again. */
  sent?: { body: string; afterNote: number }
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

export type Progress = {
  /** The file that was open. Undefined means the conversation. */
  path?: string
  /** The open file is not a part of the merge request. */
  unchanged?: boolean
  /** The last file of the merge request that was open, also when another page is open now. */
  last?: string
  places: Record<string, ReadingPlace>
}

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
  next: string
  /** Steps with level high. Undefined without a reading order. */
  high?: number
  viewed?: number
  files?: number
}
/** `missing` names the projects that did not answer. */
export type Overview = { items: OverviewItem[]; checked: string; missing: string[] }

export type Review = { snapshot: Snapshot; drafts: Draft[]; progress: Progress; marks: Marks; stale?: Problem }

export type FileText = {
  old?: string
  /** Not there for a deleted file, and for an unchanged file that is not text. */
  new?: string
  /** For a spec file of an OpenSpec change: the current spec. Without `text`, there is none yet. */
  current?: { path: string; text?: string; problem?: Problem }
  /** `old` is the text as the user reviewed it, and not the text of the target branch. */
  reviewed?: boolean
  /** For each other version that a comment was written on: what changed since, or null when it cannot be read. */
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

/** Everything the screens can ask. There is no path or method of GitLab in it. */
export type CairnApi = {
  login(): Promise<Result<Login>>
  /** Opens the browser, and answers when the user is back. */
  signIn(): Promise<Result<Login>>
  stopSignIn(): void
  /** False: GitLab did not confirm that the login has ended there. */
  signOut(): Promise<Result<boolean>>
  recent(): Promise<Result<Recent[]>>
  /** The merge requests that wait for the user. Only for gitlab.com. */
  overview(): Promise<Result<Overview>>
  open(link: string): Promise<Result<Review & { note?: number }>>
  refresh(ref: MrRef): Promise<Result<Sent>>
  /** Is there news? For looking in the background: it never writes to GitLab. */
  look(ref: MrRef): Promise<Result<Looked>>
  /** With `reviewed`, the old text is the one of the last review. Ask `since` first. */
  file(ref: MrRef, head: string, path: string, reviewed: boolean): Promise<Result<FileText>>
  /** What is new since the last review of the user. Null when there was none. */
  since(ref: MrRef, head: string): Promise<Result<Since | null>>
  /** Null when cairn cannot read the version that the thread was written on. */
  happened(ref: MrRef, head: string, threadId: string): Promise<Result<Happened | null>>
  /** What stands at these paths in the repository. A path that does not exist is not in the answer. */
  find(ref: MrRef, head: string, paths: string[]): Promise<Result<Record<string, 'file' | 'folder'>>>
  sizes(ref: MrRef, head: string, path: string): Promise<Result<FileSizes>>
  image(ref: MrRef, head: string, path: string, side: Side, source: string): Promise<Result<string>>
  outsideImage(url: string): Promise<Result<string>>
  saveDraft(ref: MrRef, draft: Draft): Promise<Result<null>>
  deleteDraft(ref: MrRef, id: string): Promise<Result<null>>
  send(ref: MrRef, id: string, asFile: boolean): Promise<Result<Sent>>
  /** Makes a text part of the review, or gives GitLab the new words of a pending comment. Without a connection it stays here. */
  add(ref: MrRef, id: string, asFile: boolean): Promise<Result<Added>>
  /** Sends the comments in `seen`, and then the summary and the decision. `head` is the version on screen. */
  finish(ref: MrRef, head: string, decision: Decision, seen: Seen[], anyway: boolean): Promise<Result<Finished>>
  takeBack(ref: MrRef): Promise<Result<Sent>>
  copy(text: string): Promise<Result<null>>
  resolve(ref: MrRef, threadId: string, resolved: boolean): Promise<Result<Snapshot>>
  saveProgress(ref: MrRef, progress: Progress): void
  /** Marks a file as viewed in the version `head`, or takes the mark away. */
  mark(ref: MrRef, head: string, path: string, viewed: boolean): Promise<Result<Mark | null>>
  /** Lines with these words in all changed files of the version `head`. It reads the files that it does not have yet, in the background. */
  searchText(ref: MrRef, head: string, words: string): Promise<Result<TextSearch>>
  /** Reads no more files for a text search. */
  stopSearch(ref: MrRef): void
  openLink(url: string): void
  /** The state of updates, and whether the user asked. */
  updates(): Promise<Result<Updates>>
  /** Calls `listener` at every change of the state. Gives back the function that stops it. */
  onUpdates(listener: (updates: Updates) => void): () => void
  /** Quits, puts the ready version in place, and opens cairn again. */
  restartNow(): void
  /** The release page of cairn in the browser. The screen never gets the address. */
  openReleases(): void
}
