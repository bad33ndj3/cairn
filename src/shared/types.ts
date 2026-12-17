/** Types that main, preload and renderer share. */
import type { Change } from './lines'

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
}

export type Thread = {
  id: string
  resolvable: boolean
  resolved: boolean
  resolvedBy?: string
  notes: Note[]
  place?: ThreadPlace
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
  /** The state of the latest pipeline, such as `failed`. Missing when there is none. */
  pipeline?: string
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

export type Recent = { ref: MrRef; title: string; path?: string; opened: string }

export type Review = { snapshot: Snapshot; drafts: Draft[]; progress: Progress; marks: Marks; stale?: Problem }

export type FileText = {
  old?: string
  /** Not there for a deleted file, and for an unchanged file that is not text. */
  new?: string
  /** For a spec file of an OpenSpec change: the current spec. Without `text`, there is none yet. */
  current?: { path: string; text?: string; problem?: Problem }
  /** For each other version that a comment was written on: what changed since, or null when it cannot be read. */
  since: Record<string, Change[] | null>
  /** For each thread on another version: the lines it was written on. */
  was?: Record<string, string>
}

/** In bytes. A side is missing when the file is not there. */
export type FileSizes = { old?: number; new?: number }

export type ProblemKind =
  | 'bad-link'
  | 'not-installed'
  | 'no-login'
  /** The login of cairn itself is missing or has ended. */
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

export type Problem = { kind: ProblemKind; message: string; host?: string }

export type Result<T> = { ok: true; value: T } | { ok: false; problem: Problem }

export type Sent = { snapshot: Snapshot; drafts: Draft[] }
/** `problem`: what did not work. The rest is done. */
export type Added = Sent & { problem?: Problem }
/** `decided` is false when the summary and the decision still wait. */
export type Finished = Added & { total: number; refused: string[]; decided: boolean }

/** The login on gitlab.com. `glab` means that cairn has no login of its own. Tokens are never part of a message. */
export type Login = 'glab' | 'out' | 'in' | 'in-until-quit'

/** Everything the screens can ask. There is no path or method of GitLab in it. */
export type CairnApi = {
  login(): Promise<Result<Login>>
  /** Opens the browser, and answers when the user is back. */
  signIn(): Promise<Result<Login>>
  stopSignIn(): void
  /** False: GitLab did not confirm that the login has ended there. */
  signOut(): Promise<Result<boolean>>
  recent(): Promise<Result<Recent[]>>
  open(link: string): Promise<Result<Review & { note?: number }>>
  refresh(ref: MrRef): Promise<Result<Sent>>
  file(ref: MrRef, head: string, path: string): Promise<Result<FileText>>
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
  openLink(url: string): void
}
