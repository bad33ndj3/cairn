import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from 'react'
import { useCairn, useWords } from './account'
import { BarEnd } from './BarTools'
import { viewOf } from '../shared/code'
import { linkOf } from '../shared/link'
import { modeWords } from '../shared/files'
import { isMarkdown, pathOf, shortName } from '../shared/order'
import { readingOrder, reasonsFor, type OrderedFile } from '../shared/reading-order'
import { fileGroups, largeReviewThreshold } from '../shared/file-groups'
import { cutMiddle, lineCounts, turnOf, unanswered, type Tone, type TurnKind } from '../shared/header'
import { verdictOf } from '../shared/checks'
import { mergeAction } from '../shared/merge'
import { ago } from '../shared/overview'
import { noEdits, sameEdits } from '../shared/same-edit'
import { goThrough, needsYou } from '../shared/since'
import { bodyOf, isOpen, keepPlaces, threadsByFile } from '../shared/threads'
import { nameOf, sameRefs } from '../shared/refs'
import { lookup } from '../shared/table'
import { foldersOf } from '../shared/tree'
import { nextUnread, viewState, withMarks } from '../shared/viewed'
import { carry, createWatch } from '../shared/watch'
import type { ChangedFile, Commit, Draft, FileText, HowToMerge, Finished, Problem, PipelineRow, Progress, ReadingPlace, Result, Review as ReviewData, Sent, Since, Snapshot, TalkPlace } from '../shared/types'
import { diagramKeyLines, keyLines, tabKeyLines, treeKeyLines, useOffer, type KeyLine } from './actions'
import { Commits } from './Commits'
import { Conversation, talkPlace } from './Conversation'
import { CopyButton } from './CopyButton'
import { FileIcon } from './FileIcon'
import { FileList } from './FileList'
import { Count, FileTree, Tick } from './FileTree'
import { Finish } from './Finish'
import { MergeDialog } from './Merge'
import { useScreenFacts } from './facts'
import { useStored } from './look'
import { MarkdownFile } from './MarkdownFile'
import { PinStrip, usePin } from './Pin'
import { Pipelines } from './Pipelines'
import { findFromLine, forgetLine } from './page-search'
import { createFind } from './paths'
import { LevelLabel, NoOrder, OrderCard, OrderProblems, OutdatedOrder, TopReasons } from './ReadingOrder'
import { EditLines, groupTitle, groupWords, SameBottom, SameTop } from './SameEdit'
import { LiveContext, NoteContext, ReviewContext, when, type Editing, type LiveReview, type ReviewActions, type Target } from './review-context'
import { anythingNew, NotNew, SinceBar, type View } from './Since'
import { Help } from './Start'
import { useTabsOn } from './tabs'

// The diff library is large. It loads after the first page is there, so a page of text never waits for it.
type Code = typeof import('./CodeFile')
let code: Code | undefined
const loadCode = () => import('./CodeFile').then(async (found) => {
  await found.linesReady()
  return (code = found)
})
/** Not with `lazy`: React keeps the fallback of a `Suspense` for 300 ms, also when the part is there sooner. */
function CodeFile({ loading, ...props }: ComponentProps<Code['default']> & { loading: ReactNode }) {
  const [Part, setPart] = useState(() => code?.default)
  useEffect(() => {
    if (!Part) loadCode().then((found) => setPart(() => found.default), (error) => setPart(() => { throw error }))
  }, [])
  return Part ? <Part {...props} /> : loading
}
const WarmColors = lazy(() => loadCode().then((code) => ({ default: code.WarmColors })))

/** A page the user came from, and where they were on it. */
type Visit = { path?: string; together?: boolean; part?: Part; place?: ReadingPlace; scroll: number; talk?: TalkPlace }
/** `part`: the Commits or Pipelines tab, instead of the conversation. `together`: the page of the files with the same edit as `path`. */
type Open = { path?: string; together?: boolean; target?: Target; heading?: string; back?: Visit; part?: Part; visit: number }
type Part = 'commits' | 'pipelines'

const noDrafts: Draft[] = []

/** The user has to do something about these. The others go away by themselves. */
const needsUser = (problem: Problem) => problem.kind === 'sign-in'

const wideWindow = matchMedia('(min-width: 1201px)')
/** A wide window shows the file list. A narrow one gives the text the room. A choice counts only for the width it was made in. */
function useFileList() {
  const [wide, setWide] = useState(wideWindow.matches)
  const [choice, setChoice] = useState<{ wide: boolean; shown: boolean }>()
  useEffect(() => {
    const change = () => setWide(wideWindow.matches)
    wideWindow.addEventListener('change', change)
    return () => wideWindow.removeEventListener('change', change)
  }, [])
  // Focus goes to the button that brings it back, never to a part that is gone.
  // Only after the drawing of this choice. The effects of an earlier drawing can still run after the click, and they find the old screen.
  const focus = useRef<string>(undefined)
  useEffect(() => {
    if (!focus.current) return
    const to = focus.current.split(' | ').map((s) => document.querySelector<HTMLElement>(s)).find(Boolean)
    focus.current = undefined
    to?.focus()
  }, [choice])
  const show = (shown: boolean) => {
    // The current file in either view of the list.
    focus.current = shown ? '.rail [aria-current="page"] | .rail .hide-files' : '.show-files | .files-tab'
    setChoice({ wide, shown })
  }
  return [choice?.wide === wide ? choice.shown : wide, show] as const
}

/** The user does something. A place that comes back scrolls by itself, so scrolling is not in this list. */
const onTouch = (then: () => void, signal: AbortSignal) => {
  for (const name of ['pointerdown', 'keydown', 'wheel', 'click', 'input']) addEventListener(name, then, { capture: true, passive: true, signal })
}

const statusNames: Record<string, string> = { opened: 'Open', merged: 'Merged', closed: 'Closed', locked: 'Locked' }

export function Review({ first, onLeave, onShow, onMissing }: {
  first: ReviewData & { note?: number }
  onLeave(): void
  /** Settings can lie over the review. A button of the bars that changes it brings it back. */
  onShow(): void
  /** GitLab does not give this merge request anymore. */
  onMissing(): void
}) {
  const cairn = useCairn()
  const { ref } = first.snapshot
  const service = useWords()
  /** The version on screen. A newer one waits until the user asks for it. */
  const [snapshot, setSnapshot] = useState(first.snapshot)
  const [incoming, setIncoming] = useState<Snapshot>()
  /** cairn still looks whether the newer version can come by itself. Until then the user does not hear of it. */
  const [comparing, setComparing] = useState(false)
  const newer = comparing ? undefined : incoming
  const [stale, setStale] = useState<Problem>()
  /** GitLab did not confirm yet that this is the newest version. Until then, cairn asks nothing else about a stored one. */
  const [unsure, setUnsure] = useState(first.unsure)
  const sure = unsure !== 'stored' && !stale
  /** Looking in the background does not work now. That is only a few words, because the user did not ask for it. */
  const [quiet, setQuiet] = useState<Problem>()
  /** The last time that GitLab answered, also when nothing was new. */
  const [fetched, setFetched] = useState(first.snapshot.fetched)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState(() => first.drafts.filter((d) => d.text.trim()))
  const [said, setSaid] = useState('')
  const texts = useRef(new Map(first.drafts.map((d) => [d.id, d.text])))
  const saves = useRef(new Map<string, Promise<Problem | undefined>>())
  const focus = useRef<string>(undefined)
  const [editing, setEditing] = useState<Editing>()
  /** The last review is sent. */
  const [done, setDone] = useState(false)

  const start = useMemo(() => {
    const thread = snapshot.threads.find((t) => t.notes.some((n) => n.id === first.note))
    const of = thread && [...threadsByFile([thread], snapshot.files).byFile.keys()][0]
    if (thread) return { path: of, target: { thread: thread.id, note: first.note } }
    return { path: first.progress.unchanged || snapshot.files.some((f) => pathOf(f) === first.progress.path) ? first.progress.path : undefined, together: first.progress.together }
  }, [])
  const [page, setPage] = useState<Open>({ ...start, visit: 0, ...(!start.path && !start.target && { back: first.progress.talk }) })
  /** The pages the user came from, by a path or by Search anything. */
  const [trail, setTrail] = useState<Visit[]>([])
  const order = useMemo(() => readingOrder(snapshot.description, snapshot.files), [snapshot.description, snapshot.files])
  const files = useMemo(() => order.files.map((f) => f.file), [order])
  const [marks, setMarks] = useState(first.marks)
  const [markProblem, setMarkProblem] = useState<string>()
  const homes = useMemo(() => threadsByFile(snapshot.threads, snapshot.files), [snapshot.threads, snapshot.files])

  /** What is new since the last review. It comes after the page, so that opening never waits for it. */
  const [look, setLook] = useState<{ head: string; since?: Since | null; problem?: Problem }>()
  /** Goes up when the user sends a review here, or wants cairn to look again. */
  const [looks, setLooks] = useState(0)
  const { head, base } = snapshot.refs
  useEffect(() => {
    let here = true
    // Without GitLab there is no answer. After the next refresh there is.
    if (sure) void cairn.since(ref, snapshot.refs).then((a) => {
      if (!here) return
      setLook({ head, ...(a.ok ? { since: a.value } : { problem: a.problem }) })
      if (a.ok) goToNews(a.value)
    })
    return () => void (here = false)
  }, [head, base, snapshot.reviewed?.note, looks, sure])
  /** The commits and pipelines, for the counts of their tabs. They come after the page, and only read. */
  const [commits, setCommitList] = useState<{ of: string; list?: Commit[]; problem?: Problem }>()
  // Another target branch can have some of the commits already, and the head stays the same then.
  const version = nameOf(snapshot.refs)
  const commitList = commits?.of === version ? commits : undefined
  const [pipes, setPipes] = useState<{ list?: PipelineRow[]; problem?: Problem }>()
  const [pipelineRefresh, setPipelineRefresh] = useState(0)
  const [partAgain, setPartAgain] = useState(0)
  useEffect(() => {
    let here = true
    if (sure) void cairn.commitList(ref).then((a) => here && setCommitList({ of: version, ...(a.ok ? { list: a.value } : { problem: a.problem }) }))
    return () => void (here = false)
  }, [version, partAgain, sure])
  useEffect(() => {
    let here = true
    // A new state of the latest pipeline comes with a look. Then the list has news too.
    if (sure) void cairn.pipelines(ref).then((a) => here && setPipes((now) => (a.ok ? { list: a.value } : { problem: a.problem, list: now?.list })))
    return () => void (here = false)
  }, [head, snapshot.pipeline, pipelineRefresh, partAgain, sure])
  // Without GitLab, the review as a whole tries again.
  const againPart = () => (stale ? void refresh() : setPartAgain((n) => n + 1))
  const news = look?.head === head && anythingNew(look.since) ? look.since : undefined
  const [wanted, setWanted] = useState<View>('all')
  const view: View = news ? wanted : 'all'
  /** The files in the list. */
  const inView = useMemo(() => (view === 'since' ? files.filter((f) => news!.files.includes(pathOf(f))) : files), [files, news, view])
  /** Files with the same edit. The changes since a review are only known per file, so there every file is on its own. */
  const edits = useMemo(() => (view === 'since' ? noEdits : sameEdits(fileGroups(order.files, order.from === 'description', order.files.length > largeReviewThreshold))), [order, view])
  /** The group of the open file, and whether the page of the group is open. */
  const mates = page.path === undefined ? undefined : edits.of(page.path)
  const group = page.together ? mates : undefined
  const pagePath = group?.first ?? page.path
  const listed = files.find((f) => pathOf(f) === pagePath)
  // A path can also open a file that the merge request does not change.
  const file: ChangedFile | undefined = listed ?? (page.path ? { oldPath: page.path, newPath: page.path, kind: 'changed', tooLarge: false, noLines: true, diff: '' } : undefined)

  // The place in every file, also after a restart.
  const progress = useRef<Progress>({ ...first.progress, path: start.path, together: start.together, last: listed ? start.path : first.progress.last ?? first.progress.path })
  const timer = useRef(0)
  const save = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = 0
    // The place in the conversation is only worked out when it is stored: with 500 threads that takes a moment.
    const talk = main.current?.querySelector('.conversation')
    if (talk && !progress.current.path) progress.current = { ...progress.current, talk: talk.scrollTop ? { scroll: talk.scrollTop, talk: talkPlace(talk) } : undefined }
    cairn.saveProgress(ref, progress.current)
  }, [])
  const pinned = usePin(snapshot, first.progress.pin, (pin) => {
    progress.current = { ...progress.current, pin }
    save()
  })
  const saveLater = () => void (timer.current ||= window.setTimeout(save, 150))
  const saveSoon = (place: ReadingPlace) => {
    progress.current = { ...progress.current, places: { ...progress.current.places, [place.path]: place } }
    saveLater()
  }
  // A layout effect: when the review goes, the conversation is still on the page, so its last place can be read.
  useLayoutEffect(() => {
    const now = () => timer.current && save()
    addEventListener('pagehide', now)
    return () => {
      removeEventListener('pagehide', now)
      now()
    }
  }, [])

  const show = (next: Omit<Open, 'visit'>) => {
    const { path, together } = next
    // A file without new changes only has something to show in the other view.
    if (news && !news.files.includes(path!) && files.some((f) => pathOf(f) === path)) setWanted('all')
    const { places, last, pin } = progress.current
    const inList = shown.current.files.some((f) => pathOf(f) === path)
    // A file outside the list has no place in the reading order, so the user goes on where they left it.
    progress.current = { places, pin, path, ...(together && { together }), last: inList ? path : last, ...(path && !inList && { unchanged: true }) }
    save()
    setPage((now) => ({ ...next, visit: now.visit + 1 }))
  }
  // These stay the same function, and always use the latest view.
  const showNow = useRef(show)
  showNow.current = show
  const openPage = useCallback((path: string | undefined, target?: Target) => {
    setTrail([])
    showNow.current({ path, target })
  }, [])
  /** Goes on in the reading order. The first file of a group stands for the group. */
  const openStop = (path: string | undefined) => {
    setTrail([])
    show({ path, together: !!path && edits.of(path)?.first === path })
  }
  const openPart = (part: Part) => {
    setTrail([])
    show({ part })
  }
  const main = useRef<HTMLElement>(null)
  const [listShown, showList] = useFileList()
  const pageNow = useRef(page)
  pageNow.current = page
  const follow = (path: string, to: Pick<Open, 'heading' | 'target' | 'together'>) => {
    const { path: from, together, part } = pageNow.current
    const scroller = main.current!.querySelector('.page, .reader')
    // High above the code, no line is on the screen. Then the last line that was, says nothing about where the user is.
    const above = scroller?.querySelector('.code-top')
    const noLine = above && above.getBoundingClientRect().bottom >= scroller!.getBoundingClientRect().bottom
    setTrail((now) => [...now, { path: from, together, part, place: from && !noLine ? lookup(progress.current.places, from) : undefined, scroll: scroller?.scrollTop ?? 0, ...(!from && scroller?.scrollTop && { talk: talkPlace(scroller) }) }])
    showNow.current({ path, ...to })
  }
  const goToPin = () => {
    if (pinned.pin && pinned.line !== undefined) follow(pinned.pin.path, { target: { line: pinned.line } })
  }
  const goBack = () => {
    const back = trail[trail.length - 1]
    if (!back) return
    // The line of a text result can still be on its way. Its words belong to the page that the user leaves.
    forgetLine()
    setTrail(trail.slice(0, -1))
    show({ path: back.path, together: back.together, part: back.part, back })
  }
  useLayoutEffect(() => {
    // A page of text goes back to its sentence. The other pages only have this.
    if (page.back && !page.back.place && !page.back.talk) main.current!.querySelector('.page')!.scrollTop = page.back.scroll
  }, [page])

  const shown = useRef(snapshot)
  shown.current = snapshot
  const isOther = (now: Snapshot, latest: Snapshot) => !sameRefs(now.refs, latest.refs)
  const incomingNow = useRef<Snapshot>(undefined)
  const keepIncoming = (latest?: Snapshot) => setIncoming((incomingNow.current = latest))
  /** Takes over what GitLab has now, without changing the text the user reads. */
  const take = (latest: Snapshot) => {
    const now = shown.current
    const same = !isOther(now, latest)
    // Keep the files on screen. Checks always reads the complete latest snapshot.
    const { state, draft, title, standing, reviewed, threads } = latest
    shown.current = carry(now, same ? latest : { ...now, state, draft, title, standing, reviewed, threads: keepPlaces(now.threads, threads) })
    setSnapshot(shown.current)
    keepIncoming(same ? undefined : latest)
    readAt(latest.fetched)
  }
  const readAt = (at: string) => setFetched((now) => (at > now ? at : now))
  const removed = useRef(new Set<string>())
  const editingNow = useRef(editing)
  editingNow.current = editing
  /**
   * The main process knows which texts arrived, and what is pending now, also in GitLab.
   * The words in a field can be newer, so they stay.
   */
  const takeDrafts = (all: Draft[], sent?: string) => {
    const stored = all.filter((d) => !removed.current.has(d.id))
    for (const s of stored) if (s.pending && s.id !== editingNow.current?.id) texts.current.set(s.id, s.text)
    // GitLab did not answer about the summary, and now it turns out to be there. Its field stays open, so its words go here.
    for (const d of list.current) {
      if (d.kind === 'summary' && d.state === 'sending' && !stored.some((s) => s.id === d.id) && bodyOf({ ...d, text: texts.current.get(d.id) ?? '' }, false) === d.sent?.body) texts.current.delete(d.id)
    }
    setDrafts((now) => [
      ...now.flatMap((d) => {
        const s = stored.find((x) => x.id === d.id)
        if (s) return [s.pending || d.pending ? s : { ...d, state: s.state, sent: s.sent }]
        return d.id === sent || d.state === 'sending' || d.pending ? [] : [d]
      }),
      ...stored.filter((s) => (s.pending || (s.kind === 'summary' && s.state === 'sending')) && !now.some((d) => d.id === s.id)),
    ])
  }

  const watch = useRef<ReturnType<typeof createWatch>>(undefined)
  /** GitLab answers again. */
  const works = () => {
    setStale(undefined)
    setQuiet(undefined)
    // What is new since the review can have failed for the same reason.
    if (quiet) setLooks((n) => n + 1)
  }
  const refresh = async () => {
    if (busy) return
    setBusy(true)
    setSaid('')
    const answer = await cairn.refresh(ref)
    setBusy(false)
    watch.current?.done(answer.ok ? undefined : answer.problem)
    if (!answer.ok) return setStale(answer.problem)
    works()
    setPipelineRefresh((n) => n + 1)
    setSaid('You have the latest news.')
    take(answer.value.snapshot)
    takeDrafts(answer.value.drafts)
  }
  /** The user did something here since the page opened. */
  const touched = useRef(false)
  /** Does the page on the screen look the same in both versions? In doubt it does not, and then the user chooses when the newer version comes. */
  const looksSame = async (now: Snapshot, latest: Snapshot, drafts: Draft[]) => {
    const { path, part, target, together } = pageNow.current
    if (touched.current || part || target || latest.description !== now.description) return false
    if (!path) return true
    // The file of last time. A pinned text and text that is not sent belong to the version on the screen.
    if (together || progress.current.pin || list.current.length || drafts.length) return false
    const file = (s: Snapshot) => s.files.find((f) => pathOf(f) === path)
    const about = (s: Snapshot) => JSON.stringify([file(s), threadsByFile(s.threads, s.files).byFile.get(path)])
    const open = file(latest)
    // Two pictures can be the same as text. A file that is too large for a diff can be a picture too.
    if (!open || ['binary', 'too-large'].includes(viewOf(open)) || about(now) !== about(latest)) return false
    const text = ({ old, new: now, current }: FileText) => JSON.stringify([old, now, current])
    // The news does not wait long for this: with a slow GitLab, the user chooses.
    return Promise.race([
      Promise.all([now, latest].map(({ refs }) => cairn.file(ref, refs, path, false))).then(([a, b]) =>
        // A picture in the text can be another one while its address is the same.
        a.ok && b.ok && text(a.value) === text(b.value) && !(isMarkdown(path) && text(b.value).includes('!['))),
      new Promise<false>((done) => setTimeout(done, 1000, false)),
    ])
  }
  /** What this computer had is on the screen. Now what GitLab has. */
  const confirm = async () => {
    const answer = await cairn.confirm(ref)
    // The user can have left while GitLab answered.
    if (left.current) return
    if (answer.ok) {
      const { snapshot: latest, drafts } = answer.value
      const before = shown.current
      setComparing(isOther(before, latest))
      // At once, as every answer: they come in order, so nothing older can replace what the user does from here on.
      take(latest)
      takeDrafts(drafts)
      const same = isOther(before, latest) && await looksSame(before, latest, drafts)
      if (left.current) return
      setComparing(false)
      // The user can have done something meanwhile, or a look can have brought a version that cairn did not compare.
      if (same && !touched.current && incomingNow.current === latest) {
        setSnapshot((shown.current = latest))
        keepIncoming()
      }
    }
    setUnsure(undefined)
    watch.current?.done(answer.ok ? undefined : answer.problem)
    if (!answer.ok) return answer.problem.kind === 'no-access' ? onMissing() : setStale(answer.problem)
  }
  const left = useRef(false)
  const confirmNow = useRef(confirm)
  confirmNow.current = confirm
  useEffect(() => {
    left.current = false
    if (!first.unsure) return
    const stop = new AbortController()
    onTouch(() => void (touched.current = true), stop.signal)
    // The page goes first.
    const timer = setTimeout(() => void confirmNow.current().finally(() => stop.abort()))
    return () => {
      left.current = true
      clearTimeout(timer)
      stop.abort()
    }
  }, [])
  /** In the background. The user sees the news, and not that cairn looks. */
  const glance = async () => {
    const answer = await cairn.look(ref)
    if (!answer.ok) {
      if (needsUser(answer.problem)) setStale((now) => (now?.kind === answer.problem.kind ? now : answer.problem))
      else setQuiet(answer.problem)
      return answer.problem
    }
    const { fetched, snapshot, drafts } = answer.value
    if (!fetched) return
    works()
    readAt(fetched)
    // A running job can add lines without changing the merge request.
    if (page.part === 'pipelines' && pipes?.list?.some((row) => row.status === 'running')) setPipelineRefresh((n) => n + 1)
    if (snapshot) take(snapshot)
    if (drafts) takeDrafts(drafts)
  }
  const glanceNow = useRef(glance)
  glanceNow.current = glance
  useEffect(() => {
    const own = (watch.current = createWatch(() => glanceNow.current(), () => document.visibilityState === 'visible'))
    const { wake, stop } = own
    document.addEventListener('visibilitychange', wake)
    addEventListener('focus', wake)
    addEventListener('online', wake)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('focus', wake)
      removeEventListener('online', wake)
      stop()
    }
  }, [])

  const remove = (id: string) => {
    removed.current.add(id)
    setDrafts((now) => now.filter((d) => d.id !== id))
    texts.current.delete(id)
    const before = saves.current.get(id)
    saves.current.delete(id)
    if (before) void before.then(() => cairn.deleteDraft(ref, id))
    else void cairn.deleteDraft(ref, id)
  }
  const list = useRef(drafts)
  list.current = drafts

  const inGitLab = (path: string, kind: 'blob' | 'tree') => `https://${ref.host}/${ref.project}/-/${kind}/${shown.current.refs.head}/${path.split('/').map(encodeURIComponent).join('/')}`
  const find = useMemo(() => createFind(cairn, ref, () => shown.current.refs), [])
  const text = useMemo<ReviewActions['text']>(() => ({
    path: '',
    image: async (url) => {
      const { refs } = shown.current
      const answer: Result<string> = await (/^https?:/i.test(url) ? cairn.outsideImage(url) : cairn.image(ref, refs, '', 'new', url))
      if (!answer.ok) throw new Error(answer.problem.message)
      return answer.value
    },
    go: (target) => {
      if (target.kind === 'website') return window.cairn.openLink(target.url)
      if (target.kind === 'heading') return
      void find([target.path]).catch(() => undefined).then((found) => {
        // cairn has no page for a folder. GitLab has one.
        if (found?.kind === 'folder') window.cairn.openLink(inGitLab(target.path, 'tree'))
        else follow(target.path, { heading: target.heading })
      })
    },
    find,
  }), [])

  const answers = useRef(new Map<string, Draft[]>())
  answers.current = useMemo(() => {
    const next = new Map<string, Draft[]>()
    for (const d of drafts) if (d.threadId) next.set(d.threadId, [...(next.get(d.threadId) ?? []), d])
    for (const [id, own] of next) next.set(id, carry(answers.current.get(id) ?? own, own))
    return next
  }, [drafts])
  const actions: ReviewActions = {
    snapshot,
    order,
    drafts,
    answersIn: (thread) => answers.current.get(thread) ?? noDrafts,
    text,
    pinned,
    openPage,
    goToLine: (path, line) => follow(path, { target: { line } }),
    words: (id) => texts.current.get(id) ?? '',
    begin(next) {
      const same = list.current.find((d) => !d.pending && d.kind === next.kind && d.threadId === next.threadId && d.path === next.path && d.side === next.side && d.start === next.start && d.end === next.end && sameRefs(d, next) && (next.quote ?? '') === (d.quote ?? ''))
      const id = same?.id ?? crypto.randomUUID()
      focus.current = id
      // A field without words goes away when the user starts somewhere else.
      const empty = list.current.filter((d) => d.id !== id && !d.pending && d.kind === 'thread' && !texts.current.get(d.id)?.trim())
      empty.forEach((d) => remove(d.id))
      if (!same) texts.current.set(id, '')
      setDrafts((now) => (same ? [...now] : [...now, { ...next, id, text: '', state: 'draft' }]))
    },
    write(id, words, more) {
      const otherMark = !!texts.current.get(id)?.trim() !== !!words.trim()
      texts.current.set(id, words)
      const draft: Draft = { ...(list.current.find((d) => d.id === id) ?? { id, kind: 'summary', state: 'draft' }), ...more, text: words }
      // A draft that waits for an answer stays as it is. The main process decides.
      const result = cairn.saveDraft(ref, draft).then((a) => (a.ok ? undefined : a.problem), () => ({ kind: 'other' as const, message: 'cairn could not save it.' }))
      saves.current.set(id, result)
      // The list says "Not sent" beside a file with words. The other keys do not draw the review again.
      if (more || otherMark) setDrafts((now) => now.map((d) => (d.id === id ? { ...d, ...more } : d)))
      return result
    },
    remove,
    async send(id, asFile) {
      const notSaved = await saves.current.get(id)
      if (notSaved) return notSaved
      const words = texts.current.get(id)
      const answer: Result<Sent> = await cairn.send(ref, id, asFile)
      if (answer.ok) {
        setSaid('Your comment is sent.')
        take(answer.value.snapshot)
        // After another page the field is open again, and the user can have typed on.
        takeDrafts(answer.value.drafts, texts.current.get(id) === words ? id : undefined)
        return
      }
      if (answer.problem.kind === 'sign-in') setStale(answer.problem)
      if (answer.problem.kind === 'unknown-result') setDrafts((now) => now.map((d) => (d.id === id ? { ...d, state: 'sending' } : d)))
      return answer.problem
    },
    async add(id, asFile) {
      const notSaved = await saves.current.get(id)
      if (notSaved) return notSaved
      const answer = await cairn.add(ref, id, asFile)
      if (!answer.ok) return answer.problem
      const { snapshot, drafts, problem } = answer.value
      const added = drafts.find((d) => d.id === id)
      setSaid(added?.here ? 'Your comment is pending. It is only on this computer.' : 'Your comment is pending.')
      if (editingNow.current?.id === id) {
        focus.current = `${editingNow.current.inList ? 'list' : 'page'} card ${id}`
        setEditing((editingNow.current = undefined))
      }
      take(snapshot)
      takeDrafts(drafts)
      // The card itself says what is wrong with this comment. The rest is about the connection.
      // Offline, the status bar already says it: reading and writing go on without a banner.
      if (problem && added?.here && !added.refused) (navigator.onLine ? setStale : setQuiet)(problem)
    },
    editing,
    edit(next) {
      // GitLab gets the words of the one that was open.
      if (editing && editing.id !== next.id && texts.current.get(editing.id)?.trim()) void actions.add(editing.id, list.current.find((d) => d.id === editing.id)?.asFile === true)
      focus.current = next.inList ? `list ${next.id}` : next.id
      setEditing((editingNow.current = next))
    },
    async finish(decision, anyway) {
      const notSaved = (await Promise.all(saves.current.values())).find(Boolean)
      if (notSaved) return { ok: false, problem: notSaved }
      setDone(false)
      const seen = list.current.filter((d) => d.pending).map((d) => ({ id: d.id, text: texts.current.get(d.id) ?? d.text }))
      const answer: Result<Finished> = await cairn.finish(ref, shown.current.refs, decision, seen, anyway)
      if (!answer.ok) {
        if (answer.problem.kind === 'sign-in') setStale(answer.problem)
        return answer
      }
      const { snapshot, drafts, decided, problem } = answer.value
      setEditing((editingNow.current = undefined))
      take(snapshot)
      takeDrafts(drafts, 'summary')
      if (problem?.kind === 'sign-in') setStale(problem)
      setDone(decided)
      if (decided) {
        setWanted('all')
        setLooks((n) => n + 1)
      }
      if (decided) texts.current.delete('summary')
      return answer
    },
    async resolve(thread, resolved) {
      const answer = await cairn.resolve(ref, thread.id, resolved)
      if (!answer.ok && answer.problem.kind === 'sign-in') setStale(answer.problem)
      if (!answer.ok) return answer.problem
      setSaid(resolved ? 'The thread is resolved.' : 'The thread is open again.')
      take(answer.value)
    },
    async copy(text, words) {
      // Empty first, so the same words twice are also said twice.
      setSaid('')
      const { ok } = await window.cairn.copy(text)
      setSaid(ok ? words : 'cairn could not copy it.')
      return ok
    },
    takesFocus(id) {
      if (focus.current !== id) return false
      focus.current = undefined
      return true
    },
  }

  // Cards of a long list look at the newest actions themselves, and draw again only for what is theirs.
  const actionsNow = useRef(actions)
  actionsNow.current = actions
  const listeners = useRef(new Set<() => void>())
  const live = useMemo<LiveReview>(() => ({
    now: () => actionsNow.current,
    subscribe: (listener) => (listeners.current.add(listener), () => void listeners.current.delete(listener)),
  }), [])
  useLayoutEffect(() => {
    for (const listener of listeners.current) listener()
  })

  const open = snapshot.threads.filter(isOpen).length
  const count = (path: string) => (homes.byFile.get(path) ?? []).filter(isOpen).length
  const all = files.map(pathOf)
  /** The user goes through the files that are in the list. */
  const paths = inView.map(pathOf)
  const states = useMemo(() => new Map(files.map((f) => [pathOf(f), viewState(lookup(marks, pathOf(f)), f, snapshot.refs)])), [files, marks, snapshot.refs])
  const state = (path: string) => states.get(path)
  /** The page with the same edit that the user read instead of this file. */
  const readAs = (path: string) => lookup(marks, path)?.as
  const viewed = (path: string) => state(path) === 'viewed'
  const numberOfViewed = all.filter(viewed).length
  /** The pages of the reading order: a group stands once, at the place of its first file. */
  const stops = paths.filter((path) => (edits.of(path)?.first ?? path) === path)
  const read = (stop: string) => edits.of(stop)?.paths.every(viewed) ?? viewed(stop)
  const stopOf = (path: string) => edits.of(path)?.first ?? path
  const own = listed && pathOf(listed)
  // After one file of a group, the user goes on with the rest of it.
  const next = own && (!group && mates?.paths.some((path) => path !== own && !viewed(path)) ? mates.first : nextUnread(stops, read, stopOf(own)))
  const wordsOf = (stop: string) => {
    const group = edits.of(stop)
    return group ? groupWords(group) : shortName(stop).name
  }
  const { last } = progress.current
  const goOnFile = last && all.includes(last) && !viewed(last) ? last : nextUnread(all, viewed, last)
  const goOn = goOnFile && stopOf(goOnFile)
  const changed = (path: string) => news!.files.includes(path)
  const unreadChanged = ({ files }: Since) => nextUnread(all, (p) => !files.includes(p) || viewed(p), page.path)
  const anyChanged = (since: Since) => unreadChanged(since) ?? nextUnread(all, (p) => !since.files.includes(p), page.path)
  const nextChanged = news && anyChanged(news)
  /** The user asked for what is new on this visit, before cairn knew which files that are. */
  const wantsNews = useRef<{ visit: number; readsOn?: boolean }>(undefined)
  const goToNews = (since: Since | null) => {
    const { path, visit } = pageNow.current
    const asked = wantsNews.current
    wantsNews.current = undefined
    if (asked?.visit !== visit || !path || !anythingNew(since) || since.files.includes(path)) return
    // The user reads on in this file. The bar has the way to the other one.
    if (asked.readsOn) return setWanted('all')
    const to = anyChanged(since)
    if (to) openPage(to)
  }

  const choose = (to: View) => {
    if (to === view) return
    if (timer.current) save()
    setWanted(to)
    setSaid(to === 'since' ? 'Only the changes since your review are shown.' : 'All changes are shown.')
    // The same file stays open, at the place where the user is now.
    if (page.path) setPage((now) => ({ path: now.path, together: now.together, visit: now.visit + 1 }))
    else if (to === 'since' && nextChanged) openPage(nextChanged)
  }
  /** Both views have the same new text, but not the same old text. */
  const placeIn = (p: ReadingPlace | undefined): ReadingPlace | undefined => (view !== 'since' || p?.side !== 'old' ? p : p.near === undefined ? undefined : { ...p, side: 'new', startLine: p.near, endLine: p.near, textOffset: 0, quote: '' })
  const keepPlace = (p: ReadingPlace) => {
    const place = placeIn(p)
    if (place) saveSoon(place)
  }

  // The threads of the user with news, one after another.
  const through = useMemo(() => goThrough(snapshot.threads, files), [snapshot.threads, files])
  /** Threads with changed lines that GitLab wrote nothing about. */
  const [unseen, setUnseen] = useState<string[]>([])
  useEffect(() => {
    let here = true
    if (sure) void cairn.unseen(ref, snapshot.refs).then((a) => here && setUnseen((now) => carry(now, a.ok ? a.value : [])))
    return () => void (here = false)
  }, [snapshot.threads, head, base, sure])
  const waiting = through.filter((t) => needsYou(unseen.includes(t.id) ? { ...t, changed: Infinity } : t, snapshot.me, drafts))
  const [hadThreads, setHadThreads] = useState(false)
  if (waiting.length && !hadThreads) setHadThreads(true)
  const lastThread = useRef<string>(undefined)
  const nextThread = () => {
    const at = through.findIndex((t) => t.id === lastThread.current)
    const next = [...through.slice(at + 1), ...through.slice(0, at + 1)].find((t) => waiting.includes(t))
    if (!next) return
    lastThread.current = next.id
    openPage([...homes.byFile].find(([, list]) => list.includes(next))?.[0], { thread: next.id })
  }
  const firstFile = news ? nextUnread(all, (p) => !changed(p) || viewed(p)) : nextUnread(all, viewed)

  /** Reading order or file tree. One choice on this computer, for every merge request. */
  const [fileList, chooseList] = useStored('fileList', ['order', 'tree'])
  /**
   * The folders the user opened or closed, for this merge request. A small one starts with all folders open,
   * a large one with only the folders of the open file, or of the first file to read when the conversation opens.
   */
  const [folders, setFolders] = useState(() => new Map(foldersOf(start.path ?? firstFile ?? '').map((path) => [path, true])))
  const folderOpen = (path: string) => folders.get(path) ?? files.length <= 50
  // The folders of a file that opens, open too. That happens before the screen is drawn, so the tree can show its row at once.
  const [opened, setOpened] = useState<string>()
  const visitKey = `${page.visit} ${page.path}`
  if (opened !== visitKey) {
    setOpened(visitKey)
    const closed = page.path ? foldersOf(page.path).filter((path) => !folderOpen(path)) : []
    if (closed.length) setFolders((now) => new Map([...now, ...closed.map((path) => [path, true] as const)]))
  }

  // The files that come next are read while the user reads this one. Of a file behind a button, its own text too.
  const [here] = listed && ['too-large', 'generated'].includes(viewOf(listed)) ? [pathOf(listed)] : []
  const soon = listed ? next : goOn
  const later = soon && nextUnread(stops, (stop) => read(stop) || stop === (own && stopOf(own)), soon)
  /** The file that is chosen in Search anything. It goes first. */
  const aimed = useRef<string>(undefined)
  const readSoon = () => {
    if (sure && document.visibilityState === 'visible') cairn.readAhead(ref, snapshot.refs, [aimed.current, here, soon, later].filter((path) => path !== undefined))
  }
  useEffect(() => {
    // Someone who goes on at once does not read this file, and the next one is asked anyway.
    const timer = setTimeout(readSoon, 50)
    return () => clearTimeout(timer)
  }, [sure, head, base, here, soon, later])
  // The part for code is large. It is there before the first code file opens.
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWarm(true), 300)
    return () => clearTimeout(timer)
  }, [])
  /** One file for each kind of code, for the languages to have ready. */
  const kinds = useMemo(() => [...new Map(files.map((f) => [pathOf(f).split('.').pop(), pathOf(f).split('/').pop()!])).values()].filter((name) => !isMarkdown(name)).slice(0, 4), [files])

  /** `as`: the page of the group that the user read, instead of each of these files. */
  const mark = async (paths: string[], on: boolean, as?: string) => {
    const before = marks
    const { head, base } = snapshot.refs
    const put = (value: Parameters<typeof withMarks>[2]) => setMarks((now) => withMarks(now, paths, value))
    put(() => (on ? { head, base, ...(as !== undefined && { as }) } : undefined))
    setMarkProblem(undefined)
    const name = paths.length === 1 ? paths[0] : `${paths.length} files`
    setSaid(`${name} ${paths.length === 1 ? 'is' : 'are'} ${on ? 'viewed' : 'not viewed'}.`)
    const answer = await cairn.mark(ref, snapshot.refs, paths, on, as)
    if (answer.ok) {
      // The fingerprint comes later. The user can have taken the mark away since.
      setMarks((now) => withMarks(now, Object.keys(answer.value), (path) => {
        const [mark, stored] = [lookup(now, path), lookup(answer.value, path)]
        return stored?.print && mark && sameRefs(mark, { head, base }) ? { ...mark, ...stored } : mark
      }))
      return
    }
    put((path) => lookup(before, path))
    setMarkProblem(`cairn could not remember ${on ? 'that you viewed' : 'that you did not view'} ${name}.`)
  }
  /** The view has nothing of this file, so the page only says that. */
  const notNew = !!listed && !inView.includes(listed)
  const viewedAndNext = () => {
    // A file that the merge request does not change is not a file to view.
    if (!own) return
    // Its text is not on the screen, so it does not count as viewed.
    if (notNew) return nextChanged ? openPage(nextChanged) : undefined
    const left = group ? group.paths.filter((path) => !viewed(path)) : viewed(own) && !readAs(own) ? [] : [own]
    if (left.length) void mark(left, true, group?.first)
    // After the last file, the conversation says what is left.
    openStop(next)
  }
  /** A file that the user opened and viewed on its own keeps that mark, unless there is no other mark to take away. */
  const notViewed = () => {
    if (!own) return
    const paths = group?.paths ?? [own]
    const together = paths.filter(readAs)
    void mark(together.length ? together : paths, false)
  }
  /**
   * A file that comes in draws its bar again, and more buttons can move the others. If that happens while the mouse button is down,
   * the browser drops the click. Then the new button with the same name gets it, if the user let go where the old one was.
   */
  const pressed = useRef<{ button: HTMLButtonElement; box: DOMRect; visit: number }>(undefined)
  const press = (event: PointerEvent) => {
    const button = event.button === 0 ? (event.target as HTMLElement).closest<HTMLButtonElement>('.sheet-head button') : null
    pressed.current = button ? { button, box: button.getBoundingClientRect(), visit: page.visit } : undefined
  }
  const release = ({ clientX: x, clientY: y }: PointerEvent) => {
    const from = pressed.current
    pressed.current = undefined
    if (!from || from.button.isConnected || from.visit !== page.visit) return
    if (x < from.box.left || x > from.box.right || y < from.box.top || y > from.box.bottom) return
    const buttons = main.current!.querySelectorAll<HTMLButtonElement>('.sheet-head button')
    ;[...buttons].find((b) => b.textContent === from.button.textContent && b.ariaLabel === from.button.ariaLabel)?.click()
  }
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    if (main.current?.closest('[inert]')) return
    if (event.repeat || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, select, [popover]')) return
    if (event.key === 'b') goBack()
    else if (event.key === 'p' && aboveCode) goToPin()
    else if (event.key === 'v') viewedAndNext()
    else if (event.key === 't') nextThread()
    else return
    event.preventDefault()
  }
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  useEffect(() => forgetLine, [])
  useOffer({
    actions: {
      'viewed-next': !!listed && !notNew && viewedAndNext,
      'next-thread': waiting.length > 0 && nextThread,
      pinned: pinned.line !== undefined && page.path !== pinned.pin!.path && goToPin,
      back: trail.length > 0 && goBack,
      finish: () => document.getElementById('finish')?.showPopover(),
      'open-in-gitlab': () => window.cairn.openLink(linkOf(ref)),
      refresh: () => void refresh(),
      conversation: (!!file || !!page.part) && (() => openPage(undefined)),
      'merge-requests': onLeave,
      keys: !!file && (() => document.getElementById('keys')?.showPopover()),
    },
    review: {
      ref,
      at: snapshot.refs,
      files: files.map((f) => ({ path: pathOf(f), viewed: viewed(pathOf(f)), deleted: f.kind === 'deleted' })),
      incomplete: snapshot.filesMissing,
      // The file on the screen is no step to go back from.
      openFile: (path) => (path === page.path ? show({ path }) : follow(path, {})),
      aim(path) {
        if (aimed.current === path) return
        aimed.current = path
        if (path) readSoon()
      },
      openLine(path, line, deleted, words) {
        follow(path, { target: { line, ...(deleted && { side: 'old' as const }) } })
        findFromLine(words)
      },
    },
  })
  const showNewer = (view?: View) => {
    if (!newer) return
    if (timer.current) save()
    if (view) setWanted(view)
    if (view === 'since') {
      const asked: typeof wantsNews.current = (wantsNews.current = { visit: page.visit })
      const stop = new AbortController()
      onTouch(() => {
        asked.readsOn = true
        stop.abort()
      }, stop.signal)
    }
    setSnapshot((shown.current = newer))
    keepIncoming()
    setPage((now) => ({ ...now, back: undefined }))
    if (listed && !newer.files.some((f) => pathOf(f) === page.path)) openPage(undefined)
  }
  const pending = drafts.filter((d) => d.pending).length
  const { standing } = snapshot
  const mine = snapshot.author.id === snapshot.me.id
  const turn = turnOf({
    state: snapshot.state,
    draft: snapshot.draft,
    mine,
    author: snapshot.author.name,
    approved: !!standing?.approved,
    requested: !!standing?.requested,
    sent: done,
    reviewed: !!snapshot.reviewed,
    news: news && { commits: news.commits.length },
    newer: !!newer,
    filesLeft: all.length - numberOfViewed,
    pending,
    threads: mine ? unanswered(snapshot.threads, snapshot.me) : waiting.length,
    ready: !!snapshot.merge && verdictOf({ merge: snapshot.merge, pipeline: snapshot.pipeline, draft: snapshot.draft }).kind === 'ready',
  }, service)
  /** The user decided, and nothing came after it. While cairn does not know what is new, the review is not over. */
  const settled = (turn.kind === 'approved' || turn.kind === 'author') && look?.head === head && !look.problem && !look.since?.missing && !news && !pending
  const now = newer ?? snapshot
  const mergeable = !!now.merge && mergeAction({ merge: now.merge, pipeline: now.pipeline, draft: now.draft, state: now.state }) === 'merge'
  const lines = useMemo(() => lineCounts(snapshot.files, !snapshot.filesMissing), [snapshot.files, snapshot.filesMissing])
  const numbers = useMemo(() => new Map(order.files.map((f) => [pathOf(f.file), f.number])), [order])
  const [takingBack, setTakingBack] = useState(false)
  const takeBack = async () => {
    setTakingBack(true)
    const answer = await cairn.takeBack(ref)
    setTakingBack(false)
    if (!answer.ok) return setStale(answer.problem)
    setSaid('Your approval is taken back.')
    take(answer.value.snapshot)
    takeDrafts(answer.value.drafts)
  }
  /** Only from the Merge dialog. The head on screen goes along: with a newer one in GitLab, nothing merges. */
  const merge = async (how: HowToMerge): Promise<Problem | undefined> => {
    const answer = await cairn.merge(ref, shown.current.refs, how)
    if (!answer.ok) {
      if (answer.problem.kind === 'sign-in') setStale(answer.problem)
      return answer.problem
    }
    const { snapshot: latest, drafts, problem } = answer.value
    take(latest)
    takeDrafts(drafts)
    if (problem?.kind === 'sign-in') setStale(problem)
    if (!problem) setSaid(latest.state === 'merged' ? 'It is merged.' : `${service.name} merges it when the pipeline passes.`)
    return problem
  }
  /** On a page of code, the pinned text stands below the name of the file. */
  const aboveCode = !!pinned.pin && !!file && !isMarkdown(pathOf(file)) && group?.kind !== 'moved'
  const entry = listed && order.files.find((f) => f.file === listed)
  const before = trail[trail.length - 1]
  const showFiles = !listShown && files.length > 0 && <button className="btn-small show-files" onClick={() => showList(true)}>Files, {paths.filter(viewed).length} of {inView.length} viewed</button>
  const viewButtons = own && ((group ? read(own) : viewed(own)) ? (
    <>
      <button
        className="btn-small viewed-label"
        aria-label={`${!group && readAs(own) ? 'Viewed as the same edit' : 'Viewed'}. Mark ${group ? 'these files ' : ''}as not viewed`}
        title={!group && readAs(own) ? `You read this edit once, at ${readAs(own)}. Mark as not viewed` : `Mark ${group ? `these ${group.paths.length} files ` : ''}as not viewed`}
        onClick={notViewed}
      ><Tick />{!group && readAs(own) ? 'Viewed as the same edit' : 'Viewed'}</button>
      {next && <button className="btn-small" title={next} onClick={() => openStop(next)}>Next: {wordsOf(next)}</button>}
    </>
  ) : !notNew && (
    <button className="btn-primary" aria-keyshortcuts="v" title={`${next ? `Then: ${edits.of(next) ? wordsOf(next) : next}` : 'This is the last file'} (v)`} onClick={viewedAndNext}>{group ? `${group.paths.length} files viewed` : 'Viewed'}{next ? ', next' : ''}</button>
  ))
  const beside = own ? edits.beside(own) : undefined
  /** From a single file to the page of the edit that it has, or nearly has. */
  const toGroup = (to = mates ?? beside?.group) => !group && to && <button className="btn-small" onClick={() => follow(to.first, { together: true })}>{beside?.word === 'differs' ? 'Differs from' : beside?.word === 'not compared' ? 'Not compared with' : 'Same as'} {to.paths.length} files</button>
  const bar = file && <>{group ? (
    <div className="bar-line">
      {showFiles}
      {before && <button className="btn-small" title="Back (b)" aria-keyshortcuts="b" onClick={goBack}>‹ Back to {before.path ? shortName(before.path).name : `the ${before.part ?? 'conversation'}`}</button>}
      <h2 className="same-title">{groupTitle(group)}</h2>
      {group.paths.some((path) => state(path) === 'changed') && <span className="file-changed">Changed since you viewed it</span>}
    </div>
  ) : (
    <div className="bar-line">
      {showFiles}
      {before && <button className="btn-small" title="Back (b)" aria-keyshortcuts="b" onClick={goBack}>‹ Back to {before.together ? 'the same edit' : before.path ? shortName(before.path).name : `the ${before.part ?? 'conversation'}`}</button>}
      {entry?.level && <LevelLabel level={entry.level} />}
      <span className="path-line">
        <code className="path" title={pathOf(file)}>
          {pathOf(file).split('/').map((part, i) => <span key={i}>{i > 0 && <span className="path-divider">/</span>}{part}</span>)}
        </code>
        <CopyButton name="Copy file path" text={pathOf(file)} said={`${pathOf(file)} is copied.`} />
      </span>
      {!listed && <span className="label">Not changed</span>}
      {file.kind !== 'changed' && <span className="label">{file.kind[0].toUpperCase() + file.kind.slice(1)}</span>}
      {modeWords(file) && <span className="label">{modeWords(file)}</span>}
      {order.from === 'description' && entry && !entry.reasons.length && <span className="muted small">Not explained in the reading order</span>}
      {state(pathOf(file)) === 'changed' && <span className="file-changed">Changed since you viewed it</span>}
      {file.tooLarge && isMarkdown(pathOf(file)) && <span className="muted small">{service.name} does not show this diff, because it is too large.</span>}
    </div>
  )}{group ? <BarEnd view={viewButtons} /> : <BarEnd extra={toGroup()} view={viewButtons} open={listed ? <OpenFile snapshot={snapshot} file={file} /> : <button className="btn-small" onClick={() => window.cairn.openLink(inGitLab(pathOf(file), 'blob'))}>Open in {service.name}</button>} />}{aboveCode && <PinStrip pinned={pinned} onGo={goToPin} />}</>
  const openMember = (path: string) => follow(path, {})
  /** The texts of the user at a file that are not sent yet. */
  const ownAt = (path: string) => drafts.filter((d) => (d.path === path || homes.byFile.get(path)?.some((t) => t.id === d.threadId)) && texts.current.get(d.id)?.trim())
  /** The facts of a file in the tree. The tree shows the folder itself. The reading order has its own rows (FileList). */
  const facts = ({ file: f, number, level, reasons }: OrderedFile) => {
    const path = pathOf(f)
    const threads = count(path)
    const own = ownAt(path)
    const seen = state(path)
    const unexplained = order.from === 'description' && !reasons.length
    const word = edits.beside(path)?.word
    const same = seen === 'viewed' && !!readAs(path)
    const about = f.kind !== 'changed' || threads > 0 || same || (word && word !== 'apart')
    return (
      <>
        <span className="file-number">
          {seen === 'viewed' ? <><Tick /><span className="unseen">Viewed, </span></> : <span className="unseen">Not viewed, </span>}
          {number}
        </span>
        <FileIcon path={path} />
        <span className="file-name">
          <span className="name cut">{path.split('/').pop()}</span>
          {about && (
            <span className="file-about">
              {f.kind !== 'changed' && <span className="kind">{f.kind}</span>}
              {word && word !== 'apart' && <span className="differs">{word}</span>}
              {same && <span>Viewed as the same edit</span>}
              {threads > 0 && <Count n={threads} />}
            </span>
          )}
          {unexplained && <span className="not-explained">not explained</span>}
          {seen === 'changed' && <span className="file-changed">Changed since you viewed it</span>}
          {own.some((d) => d.pending) && <span className="file-changed" title="A comment here waits for your review">Pending</span>}
          {own.some((d) => !d.pending) && <span className="file-changed" title="You have text here that is not sent">Not sent</span>}
        </span>
        {level && <LevelLabel level={level} />}
      </>
    )
  }
  // The order of the author goes before our own groups.
  const ordered = order.files.filter((f) => inView.includes(f.file))
  const about = { viewed, threads: count, pending: (path: string) => ownAt(path).filter((d) => d.pending).length }
  const rowFacts = {
    viewed,
    same: (path: string) => !!readAs(path),
    changed: (path: string) => state(path) === 'changed',
    threads: count,
    comments: (path: string) => !!homes.byFile.get(path)?.length || ownAt(path).length > 0,
    pending: (path: string) => ownAt(path).some((d) => d.pending),
    notSent: (path: string) => ownAt(path).some((d) => !d.pending),
  }
  const high = ordered.filter((f) => f.level === 'high').length
  /** What the user must know about the reading order, above the list and beside the conversation. */
  const orderState = <>
    <OutdatedOrder order={order} snapshot={snapshot} />
    <NoOrder order={order} />
    <OrderProblems order={order} />
  </>
  const gone = view === 'since' && news!.gone.length > 0 && (
    <section aria-label={`No longer in this ${service.thing}`}>
      <h2>No longer in this {service.thing}</h2>
      <ul className="gone-files">{news!.gone.map((path) => <li key={path} className="cut" title={path}>{shortName(path).name}</li>)}</ul>
    </section>
  )
  const navigation = file && listShown && <nav className="rail" aria-label="Changed files">
    <div className="rail-head">
      <div className="seg" role="group" aria-label="View of the file list">
        <button aria-pressed={fileList === 'order'} onClick={() => chooseList('order')}>Reading order</button>
        <button aria-pressed={fileList === 'tree'} onClick={() => chooseList('tree')}>File tree</button>
      </div>
      <button className="btn-small hide-files" onClick={() => showList(false)}>Hide</button>
      {files.length > 0 && (
        <div className="rail-count">
          <p className="progress">{inView.length ? `${paths.filter(viewed).length} of ${inView.length} viewed` : 'No file changed'}</p>
          {high > 0 && <p className="rail-high">{high} high</p>}
        </div>
      )}
      {snapshot.filesMissing && <p className="progress">This list is not complete.</p>}
    </div>
    {orderState}
    {fileList === 'tree' ? (
      <FileTree
        entries={ordered}
        current={listed && pathOf(listed)}
        visit={page.visit}
        about={about}
        complete={!snapshot.filesMissing}
        isOpen={folderOpen}
        onFolder={(path, open) => setFolders((now) => new Map(now).set(path, open))}
        onOpen={openPage}
        file={facts}
        viewed={viewed}
      />
    ) : (
      <FileList
        files={ordered}
        total={files.length}
        current={listed && pathOf(listed)}
        together={!!group}
        edits={edits}
        explained={order.from === 'description'}
        facts={rowFacts}
        onOpen={(path, together) => (together ? openStop(path) : openPage(path))}
      />
    )}
    {gone}
  </nav>

  // The way back and Open in GitLab are in the band. The last check, its problem, the pipeline and pending comments are in the status bar.
  useScreenFacts({
    checked: fetched,
    checking: busy || !!unsure,
    stored: unsure === 'stored',
    problem: stale ?? quiet,
    // A problem of a refresh that the user asked for has its own banner.
    background: !stale && !!quiet,
    refresh: () => (onShow(), void refresh()),
    review: { name: `${ref.project}${service.sign}${ref.iid}`, title: snapshot.title, back: onLeave, openInGitLab: () => window.cairn.openLink(linkOf(ref)) },
    pending,
    // Before the user finishes the review. Which job failed is in the Pipelines tab.
    pipelineFailed: (newer ?? snapshot).pipeline === 'failed' ? () => (onShow(), openPart('pipelines')) : undefined,
  })

  return (
    <LiveContext value={live}><ReviewContext value={actions}><NoteContext value={page.target && 'thread' in page.target ? page.target.note : undefined}>
      <div className="review">
        <header className="top">
          <div className="title-line">
            <h1 title={snapshot.title}>{snapshot.title} <span className="muted">{service.sign}{ref.iid}</span></h1>
            {mine && snapshot.state === 'opened' && !snapshot.draft && <button className="btn" onClick={() => window.cairn.openLink(linkOf(ref))}>Back to draft in {service.name}</button>}
            <CopyButton className="btn" name={`Copy link to this ${service.thing}`} label="Copy link" text={linkOf(ref)} said={`The link to this ${service.thing} is copied.`} />
            <button className="btn finish-button" popoverTarget="finish">Finish review{pending ? ` · ${pending} pending` : ''}</button>
          </div>
          <div className="about">
            <p className="wants">
              <strong>{snapshot.draft && snapshot.state === 'opened' ? 'Draft' : (lookup(statusNames, snapshot.state) ?? snapshot.state)}</strong>
              {' · '}<strong>{mine ? 'You' : snapshot.author.name}</strong> {snapshot.state !== 'opened' ? 'asked' : mine ? 'want' : 'wants'} to merge <code className="branch" title={snapshot.sourceBranch}>{cutMiddle(snapshot.sourceBranch)}</code> into <code className="branch" title={snapshot.targetBranch}>{cutMiddle(snapshot.targetBranch)}</code>
              {' · '}opened <time dateTime={snapshot.created}>{ago(snapshot.created)}</time>
            </p>
            <CopyButton name="Copy source branch name" text={snapshot.sourceBranch} said={`${snapshot.sourceBranch} is copied.`} />
            <span className="space" />
            <p className={`turn ${turn.tone}`}><TurnIcon tone={turn.tone} kind={turn.kind} />{turn.text}</p>
            {standing?.approved && <button className="btn-small" disabled={takingBack} onClick={takeBack}>Take back approval</button>}
          </div>
          <nav className="tabs" aria-label={`Parts of this ${service.thing}`}>
            <button className="tab" data-word={`Conversation ${open} open`} aria-current={!file && !page.part ? 'page' : undefined} onClick={() => openPage(undefined)}>Conversation <span className="tab-count">{open} open</span></button>
            <button className="tab files-tab" data-word={`Files ${inView.length}`} aria-current={file ? 'page' : undefined} disabled={!inView.length} onClick={() => !file && openStop(stops[0])}>Files <span className="tab-count">{inView.length}</span></button>
            <button className="tab commits-tab" data-word={`Commits ${commitList?.list?.length ?? ''}`} aria-current={page.part === 'commits' ? 'page' : undefined} onClick={() => openPart('commits')}>Commits{commitList?.list && <> <span className="tab-count">{commitList.list.length}</span></>}</button>
            <button className="tab pipelines-tab" data-word={`Pipelines ${pipes?.list?.length ?? ''}`} aria-current={page.part === 'pipelines' ? 'page' : undefined} onClick={() => openPart('pipelines')}>Pipelines{pipes?.list && <> <span className="tab-count">{pipes.list.length}</span></>}</button>
            {lines && <span className="line-counts" title={`${lines.added} lines added, ${lines.removed} removed`}><span className="added">+{lines.added}</span> <span className="removed">−{lines.removed}</span></span>}
          </nav>
        </header>
        <Finish total={files.length} viewed={numberOfViewed} onNewer={() => showNewer()} />
        <MergeDialog key={snapshot.refs.head} snapshot={snapshot} newer={!!newer} onMerge={merge} onNewer={() => showNewer()} />
        {newer && (
          <div className="banner" role="status">
            <p>There is a newer version of this {service.thing}. You still read the version you opened. Text you did not send stays.</p>
            {/* For a user who reviewed before: the other view then opens with only the new changes. */}
            {look?.since && <button className="btn" onClick={() => showNewer('since')}>Show what is new since your review</button>}
            <button className="btn" onClick={() => showNewer()}>Show the newer version</button>
          </div>
        )}
        {stale && (
          needsUser(stale) ? <Help problem={stale} again={refresh} /> : (
            <div className="banner banner-danger" role="alert">
              <p>{stale.message} You read the version of {when(fetched)}.{pending > 0 && ' Your pending comments are kept on this computer.'}</p>
              <button className="btn" onClick={refresh}>Try again</button>
            </div>
          )
        )}
        {snapshot.filesMissing && <div className="banner"><p>{service.name} does not give all files of this {service.thing}, because it is too large. This list is not complete.</p></div>}
        {markProblem && <div className="banner banner-danger" role="alert"><p>{markProblem}</p></div>}
        {/* With the list hidden, the warning stands above the file. The conversation has it beside the button that starts the order. */}
        {!listShown && (file || page.part) && <div className="review-state"><OutdatedOrder order={order} snapshot={snapshot} /></div>}
        <SinceBar
          since={look?.head === head ? look.since : undefined}
          problem={look?.head === head && !stale ? look.problem : undefined}
          view={view}
          threads={hadThreads ? waiting.length : undefined}
          first={firstFile}
          changed={news && own && view === 'all' && !changed(own) ? unreadChanged(news) : undefined}
          onView={choose}
          onChanged={(path) => {
            setWanted('since')
            openPage(path)
          }}
          onAgain={() => setLooks((n) => n + 1)}
          onThread={nextThread}
          onFirst={() => (news ? openPage(firstFile) : openStop(firstFile && stopOf(firstFile)))}
        />
        <div className={`columns${navigation ? '' : ' no-list'}`}>
          {navigation}
          <main ref={main} onPointerDownCapture={press} onPointerUpCapture={release}>
            {page.part === 'commits' ? (
              <Commits
                mr={ref}
                commits={commitList?.list}
                problem={commitList?.problem ?? (commitList ? undefined : stale)}
                lines={lines}
                files={files.length}
                numbers={numbers}
                onAgain={againPart}
                onFile={(path) => openPage(path)}
              />
            ) : page.part === 'pipelines' ? (
              <Pipelines mr={ref} rows={pipes?.list} problem={pipes?.problem ?? (pipes ? undefined : stale)} commits={commitList?.list} onAgain={againPart} />
            ) : !file ? (
              <Conversation checks={newer ?? snapshot} key={snapshot.refs.head} homes={homes} files={files} unread={files.length - numberOfViewed} target={page.target} back={page.back?.talk} onScroll={saveLater}>
                <OrderCard order={order} viewed={numberOfViewed} next={goOn} together={goOn && edits.of(goOn) && wordsOf(goOn)} onNext={() => openStop(goOn)} openThreads={open} pending={pending} complete={!snapshot.filesMissing} settled={settled ? turn.text : undefined} quiet={mergeable} onLeave={onLeave} />
                {orderState}
                {/* With no file left to show, the Files tab is off. */}
                {!inView.length && gone}
              </Conversation>
            ) : notNew ? (
              <div className="page" data-testid="page" role="region" aria-label={pathOf(file)}>
                <div className="sheet-head">{bar}</div>
                <NotNew next={nextChanged} onNext={() => openPage(nextChanged)} onAll={() => choose('all')} />
              </div>
            ) : group?.kind === 'moved' ? (
              <div className="page" key={`${group.first} ${page.visit}`} data-testid="page" role="region" aria-label={groupTitle(group)}>
                <div className="sheet-head">{bar}</div>
                <SameTop group={group} onOpen={openMember} />
                <TopReasons reasons={reasonsFor(order, group.first).top} />
                <SameBottom group={group} viewed={viewed} onOpen={openMember} />
              </div>
            ) : !listed || (isMarkdown(pathOf(file)) && !group) ? (
              <MarkdownFile
                key={`${nameOf(snapshot.refs)} ${pathOf(file)} ${page.visit} ${view}`}
                file={file}
                unchanged={!listed}
                reviewed={!!listed && view === 'since'}
                bar={bar}
                place={placeIn(page.back ? page.back.place : page.heading || page.target ? undefined : lookup(progress.current.places, pathOf(file)))}
                target={page.target}
                heading={page.heading}
                onPlace={keepPlace}
              />
            ) : (
              <CodeFile
                loading={<div className="page" data-not-searched="The file is loading."><div className="sheet-head">{bar}</div></div>}
                key={`${nameOf(snapshot.refs)} ${pathOf(file)} ${page.visit} ${view}`}
                file={file}
                reviewed={view === 'since'}
                bar={bar}
                together={group && { name: groupTitle(group), top: <SameTop group={group} onOpen={openMember} />, bottom: <SameBottom group={group} viewed={viewed} onOpen={openMember} />, lines: <EditLines lines={group.lines} /> }}
                place={placeIn(page.back ? page.back.place : page.target ? undefined : lookup(progress.current.places, pathOf(file)))}
                scroll={page.back?.scroll}
                target={page.target}
                onPlace={keepPlace}
              />
            )}
          </main>
        </div>
        <div className="unseen" role="status">{said}</div>
        <Keys />
        {warm && kinds.length > 0 && <Suspense><WarmColors names={kinds} /></Suspense>}
      </div>
    </NoteContext></ReviewContext></LiveContext>
  )
}

/** The icons of the design: a clock when someone has to act, a tick for success, a dash when it is over. */
function TurnIcon({ tone, kind }: { tone: Tone; kind: TurnKind }) {
  const d = tone === 'success' ? 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7' : kind === 'closed' ? 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8' : 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
}

function OpenFile({ snapshot, file }: { snapshot: Snapshot; file: ChangedFile }) {
  const service = useWords()
  const open = async () => {
    // GitLab names the part of a file in its page by this number.
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(file.newPath)))
    window.cairn.openLink(`${linkOf(snapshot.ref)}/diffs#${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`)
  }
  return <button className="btn-small" onClick={open}>Open in {service.name}</button>
}

/** The keys come from the same list as the actions of Search anything. */
const KeyList = ({ lines }: { lines: KeyLine[] }) => (
  <dl className="keys">
    {lines.map((line) => (
      <Fragment key={line.keys.join(' ')}>
        <dt>{line.keys.map((key, i) => <Fragment key={key}>{i > 0 && ' '}<kbd>{key}</kbd></Fragment>)}</dt>
        <dd>{line.about}</dd>
      </Fragment>
    ))}
  </dl>
)

const Keys = () => {
  const service = useWords()
  return (
    <div className="panel keys-panel" id="keys" popover="auto" role="dialog" aria-label="Keys">
      <h2>Keys</h2>
      <KeyList lines={keyLines(service)} />
      {useTabsOn() && (
        <>
          <h3>In the tabs</h3>
          <KeyList lines={tabKeyLines} />
        </>
      )}
      <h3>In the file tree</h3>
      <KeyList lines={treeKeyLines} />
      <h3>In a diagram</h3>
      <KeyList lines={diagramKeyLines} />
    </div>
  )
}
