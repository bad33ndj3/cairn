import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { linkOf } from '../shared/link'
import { isMarkdown, isOpenSpec, pathOf, shortName } from '../shared/order'
import { readingOrder, type OrderedFile } from '../shared/reading-order'
import { goThrough, needsYou } from '../shared/since'
import { hasRange, isOpen, keepPlaces, threadsByFile } from '../shared/threads'
import { foldersOf } from '../shared/tree'
import { nextUnread, viewState } from '../shared/viewed'
import { carry, createWatch } from '../shared/watch'
import type { ChangedFile, Draft, Mark, Finished, Problem, Progress, ReadingPlace, Result, Review as ReviewData, Sent, Since, Snapshot } from '../shared/types'
import { Conversation } from './Conversation'
import { Count, FileTree, Tick } from './FileTree'
import { Finish } from './Finish'
import { MarkdownFile } from './MarkdownFile'
import { createFind } from './paths'
import { LevelLabel, OrderCard, OrderProblems, OutdatedOrder } from './ReadingOrder'
import { ReviewContext, when, type Editing, type ReviewActions, type Target } from './review-context'
import { anythingNew, NotNew, SinceBar, type View } from './Since'
import { Help } from './Start'

// The diff library is large. It loads when the first code file opens, so a page of text never waits for it.
const CodeFile = lazy(() => import('./CodeFile'))

/** A page the user came from, and where they were on it. */
type Visit = { path?: string; place?: ReadingPlace; scroll: number }
type Open = { path?: string; target?: Target; heading?: string; back?: Visit; visit: number }

/** The user has to do something about these. The others go away by themselves. */
const needsUser = (problem: Problem) => problem.kind === 'sign-in'
const quietNames: Partial<Record<Problem['kind'], string>> = { offline: 'GitLab does not answer. cairn keeps trying.', 'too-many': 'GitLab asks cairn to wait.' }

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
  const focus = useRef<string>(undefined)
  useEffect(() => {
    if (!focus.current) return
    const to = focus.current.split(' | ').map((s) => document.querySelector<HTMLElement>(s)).find(Boolean)
    focus.current = undefined
    to?.focus()
  })
  const show = (shown: boolean) => {
    // The current file in either view of the list.
    focus.current = shown ? '.rail [aria-current="page"] | .rail .hide-files' : '.show-files | .files-tab'
    setChoice({ wide, shown })
  }
  return [choice?.wide === wide ? choice.shown : wide, show] as const
}

const statusNames: Record<string, string> = { opened: 'Open', merged: 'Merged', closed: 'Closed', locked: 'Locked' }

export function Review({ first, onLeave }: { first: ReviewData & { note?: number }; onLeave(): void }) {
  const { ref } = first.snapshot
  /** The version on screen. A newer one waits until the user asks for it. */
  const [snapshot, setSnapshot] = useState(first.snapshot)
  const [newer, setNewer] = useState<Snapshot>()
  const [stale, setStale] = useState(first.stale)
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
    if (thread) return { path: of, target: { thread: thread.id } }
    return { path: first.progress.unchanged || snapshot.files.some((f) => pathOf(f) === first.progress.path) ? first.progress.path : undefined }
  }, [])
  const [page, setPage] = useState<Open>({ ...start, visit: 0 })
  /** The pages the user came from by following a path. */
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
    if (!stale) void window.cairn.since(ref, head).then((a) => here && setLook({ head, ...(a.ok ? { since: a.value } : { problem: a.problem }) }))
    return () => void (here = false)
  }, [head, base, snapshot.reviewed?.note, looks, !stale])
  const news = look?.head === head && anythingNew(look.since) ? look.since : undefined
  const [wanted, setWanted] = useState<View>('all')
  const view: View = news ? wanted : 'all'
  /** The files in the list. */
  const inView = useMemo(() => (view === 'since' ? files.filter((f) => news!.files.includes(pathOf(f))) : files), [files, news, view])
  const listed = files.find((f) => pathOf(f) === page.path)
  // A path can also open a file that the merge request does not change.
  const file: ChangedFile | undefined = listed ?? (page.path ? { oldPath: page.path, newPath: page.path, kind: 'changed', tooLarge: false, noLines: true, diff: '' } : undefined)

  // The place in every file, also after a restart.
  const progress = useRef<Progress>({ ...first.progress, path: start.path, last: listed ? start.path : first.progress.last ?? first.progress.path })
  const timer = useRef(0)
  const save = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = 0
    window.cairn.saveProgress(ref, progress.current)
  }, [])
  const saveSoon = (place: ReadingPlace) => {
    progress.current = { ...progress.current, places: { ...progress.current.places, [place.path]: place } }
    timer.current ||= window.setTimeout(save, 150)
  }
  useEffect(() => {
    const now = () => timer.current && save()
    addEventListener('pagehide', now)
    return () => {
      removeEventListener('pagehide', now)
      now()
    }
  }, [])

  const show = (next: Omit<Open, 'visit'>) => {
    const { path } = next
    // A file without new changes only has something to show in the other view.
    if (news && !news.files.includes(path!) && files.some((f) => pathOf(f) === path)) setWanted('all')
    const { places, last } = progress.current
    const inList = shown.current.files.some((f) => pathOf(f) === path)
    // A file outside the list has no place in the reading order, so the user goes on where they left it.
    progress.current = { places, path, last: inList ? path : last, ...(path && !inList && { unchanged: true }) }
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
  const main = useRef<HTMLElement>(null)
  const [listShown, showList] = useFileList()
  const pageNow = useRef(page)
  pageNow.current = page
  const follow = (path: string, to: Pick<Open, 'heading' | 'target'>) => {
    const from = pageNow.current.path
    const scroller = main.current!.querySelector('.page, .reader')
    // High above the code, no line is on the screen. Then the last line that was, says nothing about where the user is.
    const above = scroller?.querySelector('.code-top')
    const noLine = above && above.getBoundingClientRect().bottom >= scroller!.getBoundingClientRect().bottom
    setTrail((now) => [...now, { path: from, place: from && !noLine ? progress.current.places[from] : undefined, scroll: scroller?.scrollTop ?? 0 }])
    showNow.current({ path, ...to })
  }
  const goBack = () => {
    const back = trail[trail.length - 1]
    if (!back) return
    setTrail(trail.slice(0, -1))
    show({ path: back.path, back })
  }
  useLayoutEffect(() => {
    // A page of text goes back to its sentence. The other pages only have this.
    if (page.back && !page.back.place) main.current!.querySelector('.page')!.scrollTop = page.back.scroll
  }, [page])

  const shown = useRef(snapshot)
  shown.current = snapshot
  /** Takes over what GitLab has now, without changing the text the user reads. */
  const take = (latest: Snapshot) => {
    const now = shown.current
    const same = latest.refs.head === now.refs.head && latest.refs.base === now.refs.base
    // The files, the description and the pipeline belong to a version. The rest is the same in all versions.
    const { state, draft, title, standing, reviewed, threads } = latest
    shown.current = carry(now, same ? latest : { ...now, state, draft, title, standing, reviewed, threads: keepPlaces(now.threads, threads) })
    setSnapshot(shown.current)
    setNewer(same ? undefined : latest)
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
    setDrafts((now) => [
      ...now.flatMap((d) => {
        const s = stored.find((x) => x.id === d.id)
        if (s) return [s.pending || d.pending ? s : { ...d, state: s.state }]
        return d.id === sent || d.state === 'sending' || d.pending ? [] : [d]
      }),
      ...stored.filter((s) => s.pending && !now.some((d) => d.id === s.id)),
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
    const answer = await window.cairn.refresh(ref)
    setBusy(false)
    watch.current?.done(answer.ok ? undefined : answer.problem)
    if (!answer.ok) return setStale(answer.problem)
    works()
    setSaid('You have the latest news.')
    take(answer.value.snapshot)
    takeDrafts(answer.value.drafts)
  }
  /** In the background. The user sees the news, and not that cairn looks. */
  const glance = async () => {
    const answer = await window.cairn.look(ref)
    if (!answer.ok) {
      if (needsUser(answer.problem)) setStale((now) => (now?.kind === answer.problem.kind ? now : answer.problem))
      else setQuiet(answer.problem)
      return answer.problem
    }
    const { fetched, snapshot, drafts } = answer.value
    if (!fetched) return
    works()
    readAt(fetched)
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
    if (before) void before.then(() => window.cairn.deleteDraft(ref, id))
    else void window.cairn.deleteDraft(ref, id)
  }
  const list = useRef(drafts)
  list.current = drafts

  const inGitLab = (path: string, kind: 'blob' | 'tree') => `https://${ref.host}/${ref.project}/-/${kind}/${shown.current.refs.head}/${path.split('/').map(encodeURIComponent).join('/')}`
  const find = useMemo(() => createFind(ref, () => shown.current.refs.head), [])
  const text = useMemo<ReviewActions['text']>(() => ({
    path: '',
    image: async (url) => {
      const { refs } = shown.current
      const answer: Result<string> = await (/^https?:/i.test(url) ? window.cairn.outsideImage(url) : window.cairn.image(ref, refs.head, '', 'new', url))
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

  const actions: ReviewActions = {
    snapshot,
    order,
    drafts,
    text,
    openPage,
    goToLine: (path, line) => follow(path, { target: { line } }),
    words: (id) => texts.current.get(id) ?? '',
    begin(next) {
      const same = list.current.find((d) => !d.pending && d.kind === next.kind && d.threadId === next.threadId && d.path === next.path && d.side === next.side && d.start === next.start && d.end === next.end && d.head === next.head && (next.quote ?? '') === (d.quote ?? ''))
      const id = same?.id ?? crypto.randomUUID()
      focus.current = id
      // A field without words goes away when the user starts somewhere else.
      const empty = list.current.filter((d) => d.id !== id && !d.pending && d.kind === 'thread' && !texts.current.get(d.id)?.trim())
      empty.forEach((d) => remove(d.id))
      if (!same) texts.current.set(id, '')
      setDrafts((now) => (same ? [...now] : [...now, { ...next, id, text: '', state: 'draft' }]))
    },
    write(id, words, more) {
      texts.current.set(id, words)
      const draft: Draft = { ...(list.current.find((d) => d.id === id) ?? { id, kind: 'summary', state: 'draft' }), ...more, text: words }
      // A draft that waits for an answer stays as it is. The main process decides.
      const result = window.cairn.saveDraft(ref, draft).then((a) => (a.ok ? undefined : a.problem), () => ({ kind: 'other' as const, message: 'cairn could not save it.' }))
      saves.current.set(id, result)
      if (more) setDrafts((now) => now.map((d) => (d.id === id ? { ...d, ...more } : d)))
      return result
    },
    remove,
    async send(id, asFile) {
      const notSaved = await saves.current.get(id)
      if (notSaved) return notSaved
      const answer: Result<Sent> = await window.cairn.send(ref, id, asFile)
      if (answer.ok) {
        setSaid('Your comment is sent.')
        take(answer.value.snapshot)
        takeDrafts(answer.value.drafts, id)
        return
      }
      if (answer.problem.kind === 'sign-in') setStale(answer.problem)
      if (answer.problem.kind === 'unknown-result') setDrafts((now) => now.map((d) => (d.id === id ? { ...d, state: 'sending' } : d)))
      return answer.problem
    },
    async add(id, asFile) {
      const notSaved = await saves.current.get(id)
      if (notSaved) return notSaved
      const answer = await window.cairn.add(ref, id, asFile)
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
      if (problem && added?.here && !added.refused) setStale(problem)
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
      const answer: Result<Finished> = await window.cairn.finish(ref, shown.current.refs.head, decision, seen, anyway)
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
      const answer = await window.cairn.resolve(ref, thread.id, resolved)
      if (!answer.ok && answer.problem.kind === 'sign-in') setStale(answer.problem)
      if (!answer.ok) return answer.problem
      setSaid(resolved ? 'The thread is resolved.' : 'The thread is open again.')
      take(answer.value)
    },
    takesFocus(id) {
      if (focus.current !== id) return false
      focus.current = undefined
      return true
    },
  }

  const open = snapshot.threads.filter(isOpen).length
  const count = (path: string) => (homes.byFile.get(path) ?? []).filter(isOpen).length
  const all = files.map(pathOf)
  /** The user goes through the files that are in the list. */
  const paths = inView.map(pathOf)
  const states = useMemo(() => new Map(files.map((f) => [pathOf(f), viewState(marks[pathOf(f)], f, snapshot.refs)])), [files, marks, snapshot.refs])
  const state = (path: string) => states.get(path)
  const viewed = (path: string) => state(path) === 'viewed'
  const numberOfViewed = all.filter(viewed).length
  const next = listed && nextUnread(paths, viewed, pathOf(listed))
  const { last } = progress.current
  const goOn = last && all.includes(last) && !viewed(last) ? last : nextUnread(all, viewed, last)
  const changed = (path: string) => news!.files.includes(path)
  const nextChanged = news && (nextUnread(all, (p) => !changed(p) || viewed(p), page.path) ?? nextUnread(all, (p) => !changed(p), page.path))

  const choose = (to: View) => {
    if (to === view) return
    if (timer.current) save()
    setWanted(to)
    setSaid(to === 'since' ? 'Only the changes since your review are shown.' : 'All changes are shown.')
    // The same file stays open, at the place where the user is now.
    if (page.path) setPage((now) => ({ path: now.path, visit: now.visit + 1 }))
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
    const own = stale ? [] : snapshot.threads.filter((t) => isOpen(t) && t.notes[0].author.id === snapshot.me.id && t.place?.type === 'text' && t.place.head === head && hasRange(t.place))
    void Promise.all(own.map((t) => window.cairn.happened(ref, head, t.id).then((a) => (a.ok && a.value?.unseen ? [t.id] : [])))).then((found) => here && setUnseen(found.flat()))
    return () => void (here = false)
  }, [snapshot.threads, head, !stale])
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
  const [fileList, setFileList] = useState<'order' | 'tree'>(() => (localStorage.getItem('fileList') === 'tree' ? 'tree' : 'order'))
  const chooseList = (to: 'order' | 'tree') => {
    localStorage.setItem('fileList', to)
    setFileList(to)
  }
  /**
   * The folders the user opened or closed, for this merge request. A small one starts with all folders open,
   * a large one with only the folders of the open file, or in the conversation of the first file to read.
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

  const mark = async (path: string, on: boolean) => {
    const before = marks[path]
    const { head, base } = snapshot.refs
    const put = (value?: Mark) => setMarks(({ [path]: _, ...rest }) => (value ? { ...rest, [path]: value } : rest))
    put(on ? { head, base } : undefined)
    setMarkProblem(undefined)
    setSaid(on ? `${path} is viewed.` : `${path} is not viewed.`)
    const answer = await window.cairn.mark(ref, head, path, on)
    if (answer.ok) {
      // The fingerprint comes later. The user can have taken the mark away since.
      if (answer.value) setMarks((now) => (now[path]?.head === head && now[path].base === base ? { ...now, [path]: answer.value! } : now))
      return
    }
    put(before)
    setMarkProblem(`cairn could not remember ${on ? 'that you viewed' : 'that you did not view'} ${path}.`)
  }
  const viewedAndNext = () => {
    // A file that the merge request does not change is not a file to view.
    if (!listed) return
    if (!viewed(pathOf(listed))) void mark(pathOf(listed), true)
    // After the last file, the conversation says what is left.
    openPage(next)
  }
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    if (event.repeat || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, select, [popover]')) return
    if (event.key === 'b') goBack()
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
  const showNewer = (view?: View) => {
    if (!newer) return
    if (timer.current) save()
    if (view) setWanted(view)
    setSnapshot((shown.current = newer))
    setNewer(undefined)
    setPage((now) => ({ ...now, back: undefined }))
    if (listed && !newer.files.some((f) => pathOf(f) === page.path)) openPage(undefined)
  }
  const pending = drafts.filter((d) => d.pending).length
  const { standing } = snapshot
  const decided = standing?.approved ? 'approved this' : standing?.requested ? 'requested changes' : done && 'sent your comments'
  const [takingBack, setTakingBack] = useState(false)
  const takeBack = async () => {
    setTakingBack(true)
    const answer = await window.cairn.takeBack(ref)
    setTakingBack(false)
    if (!answer.ok) return setStale(answer.problem)
    setSaid('Your approval is taken back.')
    take(answer.value.snapshot)
    takeDrafts(answer.value.drafts)
  }
  const entry = listed && order.files.find((f) => f.file === listed)
  const before = trail[trail.length - 1]
  const showFiles = !listShown && files.length > 0 && <button className="btn-small show-files" onClick={() => showList(true)}>Files, {paths.filter(viewed).length} of {inView.length} viewed</button>
  const bar = file && (
    <div className="bar-line">
      {showFiles}
      {before && <button className="btn-small" title="Back (b)" aria-keyshortcuts="b" onClick={goBack}>‹ Back to {before.path ? shortName(before.path).name : 'the conversation'}</button>}
      {entry?.level && <LevelLabel level={entry.level} />}
      <code className="path">{pathOf(file)}</code>
      {!listed && <span className="label">Not changed</span>}
      {file.kind !== 'changed' && <span className="label">{file.kind[0].toUpperCase() + file.kind.slice(1)}</span>}
      {order.from === 'description' && entry && !entry.reasons.length && <span className="muted small">Not explained in the reading order</span>}
      {state(pathOf(file)) === 'changed' && <span className="file-changed">Changed since you viewed it</span>}
      {file.tooLarge && isMarkdown(pathOf(file)) && <span className="muted small">GitLab does not show this diff, because it is too large.</span>}
      <span className="space" />
      {listed ? <OpenFile snapshot={snapshot} file={file} /> : <button className="btn-small" onClick={() => window.cairn.openLink(inGitLab(pathOf(file), 'blob'))}>Open in GitLab</button>}
      {listed && (viewed(pathOf(file)) ? (
        <>
          <button className="btn-small viewed-label" aria-label="Viewed. Mark as not viewed" title="Mark as not viewed" onClick={() => void mark(pathOf(file), false)}><Tick />Viewed</button>
          {next && <button className="btn-small" title={next} onClick={() => openPage(next)}>Next: {shortName(next).name}</button>}
        </>
      ) : (
        <button className="btn-primary" aria-keyshortcuts="v" title={`${next ? `Then: ${next}` : 'This is the last file'} (v)`} onClick={viewedAndNext}>{next ? 'Viewed, next' : 'Viewed'}</button>
      ))}
    </div>
  )
  /** The texts of the user at a file that are not sent yet. */
  const ownAt = (path: string) => drafts.filter((d) => (d.path === path || homes.byFile.get(path)?.some((t) => t.id === d.threadId)) && texts.current.get(d.id)?.trim())
  /** The facts of a file, the same in both views of the list. The tree shows the folder itself. */
  const facts = ({ file: f, number, level, reasons }: OrderedFile, inTree = false) => {
    const path = pathOf(f)
    const { name, folder } = shortName(path)
    const threads = count(path)
    const own = ownAt(path)
    const seen = state(path)
    const unexplained = order.from === 'description' && !reasons.length
    const about = !inTree || f.kind !== 'changed' || threads > 0
    return (
      <>
        <span className="file-number">
          {seen === 'viewed' ? <><Tick /><span className="unseen">Viewed, </span></> : <span className="unseen">Not viewed, </span>}
          {number}
        </span>
        <span className="file-name">
          <span className="name cut">{inTree ? path.split('/').pop() : name}</span>
          {about && (
            <span className="file-about">
              {f.kind !== 'changed' && <span className="kind">{f.kind}{inTree ? '' : ' ·'}</span>}
              {!inTree && <span className="cut folder">{folder || 'top folder'}</span>}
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
  const row = (entry: OrderedFile) => {
    const path = pathOf(entry.file)
    return (
      <li key={path}>
        <button className={`file${viewed(path) ? ' viewed' : ''}`} aria-current={entry.file === file ? 'page' : undefined} title={path} onClick={() => openPage(path)}>
          {facts(entry)}
        </button>
      </li>
    )
  }
  // The order of the author goes before our own groups.
  const ordered = order.files.filter((f) => inView.includes(f.file))
  const about = { viewed, threads: count, pending: (path: string) => ownAt(path).filter((d) => d.pending).length }
  const groups: [string, OrderedFile[]][] = order.from === 'description'
    ? [['Reading order', ordered.filter((f) => f.reasons.length)], ['Not in the reading order, not explained', ordered.filter((f) => !f.reasons.length)]]
    : [['OpenSpec', ordered.filter((f) => isOpenSpec(f.file))], ['Other files', ordered.filter((f) => !isOpenSpec(f.file))]]

  return (
    <ReviewContext value={actions}>
      <div className="review">
        <header className="top">
          <div className="bar-line">
            <button className="btn-link back" onClick={onLeave}>‹ Merge requests</button>
            <span className="space" />
            <span className="muted small" role="status">{busy ? 'Looking for changes' : quiet && !stale && (quietNames[quiet.kind] ?? 'cairn cannot look for changes now.')}</span>
            {/* Not a status: a screen reader would say the time again and again. */}
            <span className="muted small">Read from GitLab at <time dateTime={fetched}>{when(fetched)}</time></span>
            <button className="btn-small" disabled={busy} onClick={refresh}>Refresh</button>
            <button className="btn-small" onClick={() => window.cairn.openLink(linkOf(ref))}>Open in GitLab</button>
          </div>
          <h1>{snapshot.title} <span className="muted">!{ref.iid}</span></h1>
          <p className="about">
            <span className={`status ${snapshot.state}`}>{snapshot.draft && snapshot.state === 'opened' ? 'Draft' : (statusNames[snapshot.state] ?? snapshot.state)}</span>
            <span><strong>{snapshot.author.name}</strong> wants to merge <code>{snapshot.sourceBranch}</code> into <code>{snapshot.targetBranch}</code></span>
            {/* Before the user finishes the review. Which job failed is on GitLab. */}
            {snapshot.pipeline === 'failed' && <button className="btn-link pipeline-failed" title="Open the pipelines in GitLab" onClick={() => window.cairn.openLink(`${linkOf(ref)}/pipelines`)}><Cross />Pipeline failed</button>}
            <span className="space" />
            {decided && <span className="decided" role="status">{standing?.approved && <Tick />}<strong>You</strong> {decided}</span>}
            {snapshot.standing?.approved && <button className="btn-small" disabled={takingBack} onClick={takeBack}>Take back approval</button>}
            <button className="btn finish-button" popoverTarget="finish">Finish review{pending ? ` · ${pending}` : ''}</button>
          </p>
          <nav className="tabs" aria-label="Parts of this merge request">
            <button className="tab" aria-current={!file ? 'page' : undefined} onClick={() => openPage(undefined)}>Conversation{open ? ` · ${open} open` : ''}</button>
            <button className="tab files-tab" aria-current={file ? 'page' : undefined} disabled={!inView.length} onClick={() => !file && openPage(paths[0])}>Files {inView.length}</button>
          </nav>
        </header>
        <Finish total={files.length} viewed={numberOfViewed} onNewer={() => showNewer()} />
        {newer && (
          <div className="banner" role="status">
            <p>There is a newer version of this merge request. You still read the version you opened. Text you did not send stays.</p>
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
        {snapshot.filesMissing && <div className="banner"><p>GitLab does not give all files of this merge request, because it is too large. This list is not complete.</p></div>}
        {markProblem && <div className="banner banner-danger" role="alert"><p>{markProblem}</p></div>}
        <OutdatedOrder order={order} snapshot={snapshot} />
        <SinceBar
          since={look?.head === head ? look.since : undefined}
          problem={look?.head === head && !stale ? look.problem : undefined}
          view={view}
          threads={hadThreads ? waiting.length : undefined}
          first={firstFile}
          onView={choose}
          onAgain={() => setLooks((n) => n + 1)}
          onThread={nextThread}
          onFirst={() => openPage(firstFile)}
        />
        <div className={`columns${listShown ? '' : ' no-list'}`}>
          {listShown && <nav className="rail" aria-label="Changed files">
            <div className="rail-head">
              <div className="segments" role="group" aria-label="View of the file list">
                <button className="btn-small" aria-pressed={fileList === 'order'} onClick={() => chooseList('order')}>Reading order</button>
                <button className="btn-small" aria-pressed={fileList === 'tree'} onClick={() => chooseList('tree')}>File tree</button>
              </div>
              <button className="btn-small hide-files" onClick={() => showList(false)}>Hide</button>
              {files.length > 0 && <p className="progress">{inView.length ? `${paths.filter(viewed).length} of ${inView.length} viewed` : 'No file changed'}</p>}
              {snapshot.filesMissing && <p className="progress">This list is not complete.</p>}
            </div>
            <OrderProblems order={order} />
            {fileList === 'tree' ? (
              <FileTree
                entries={ordered}
                current={listed && pathOf(listed)}
                visit={page.visit}
                about={about}
                complete={!snapshot.filesMissing}
                isOpen={folderOpen}
                onFolder={(path, open) => setFolders((now) => new Map(now).set(path, open))}
                onOpen={(path) => openPage(path)}
                file={(entry) => facts(entry, true)}
                viewed={viewed}
              />
            ) : groups.map(([name, list]) => list.length > 0 && (
              <section key={name} aria-label={name}>
                <h2>{name}</h2>
                <ul>{list.map(row)}</ul>
              </section>
            ))}
            {view === 'since' && news!.gone.length > 0 && (
              <section aria-label="No longer in this merge request">
                <h2>No longer in this merge request</h2>
                <ul className="gone-files">{news!.gone.map((path) => <li key={path} className="cut" title={path}>{shortName(path).name}</li>)}</ul>
              </section>
            )}
          </nav>}
          <main ref={main}>
            {!file ? (
              <Conversation key={snapshot.refs.head} homes={homes} files={files} target={page.target}>
                {showFiles}
                <OrderCard order={order} viewed={numberOfViewed} next={goOn} openThreads={open} pending={pending} complete={!snapshot.filesMissing} />
              </Conversation>
            ) : listed && !inView.includes(listed) ? (
              <div className="page" data-testid="page" role="region" aria-label={pathOf(file)}>
                <div className="sheet-head">{bar}</div>
                <NotNew next={nextChanged} onNext={() => openPage(nextChanged)} onAll={() => choose('all')} />
              </div>
            ) : !listed || isMarkdown(pathOf(file)) ? (
              <MarkdownFile
                key={`${snapshot.refs.head} ${snapshot.refs.base} ${pathOf(file)} ${page.visit} ${view}`}
                file={file}
                unchanged={!listed}
                reviewed={!!listed && view === 'since'}
                bar={bar}
                place={placeIn(page.back ? page.back.place : page.heading || page.target ? undefined : progress.current.places[pathOf(file)])}
                target={page.target}
                heading={page.heading}
                onPlace={keepPlace}
              />
            ) : (
              <Suspense fallback={<div className="page" data-not-searched="The file is loading."><div className="sheet-head">{bar}</div></div>}>
                <CodeFile
                  key={`${snapshot.refs.head} ${snapshot.refs.base} ${pathOf(file)} ${page.visit} ${view}`}
                  file={file}
                  reviewed={view === 'since'}
                  bar={bar}
                  place={placeIn(page.back ? page.back.place : page.target ? undefined : progress.current.places[pathOf(file)])}
                  scroll={page.back?.scroll}
                  target={page.target}
                  onPlace={keepPlace}
                />
              </Suspense>
            )}
          </main>
        </div>
        <div className="unseen" role="status">{said}</div>
        <Keys />
      </div>
    </ReviewContext>
  )
}

const Cross = () => <svg viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="8" r="6.5" /><path d="M5.8 5.8 10.2 10.2M10.2 5.8 5.8 10.2" /></svg>

function OpenFile({ snapshot, file }: { snapshot: Snapshot; file: ChangedFile }) {
  const open = async () => {
    // GitLab names the part of a file in its page by this number.
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(file.newPath)))
    window.cairn.openLink(`${linkOf(snapshot.ref)}/diffs#${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`)
  }
  return <button className="btn-small" onClick={open}>Open in GitLab</button>
}

const Keys = () => (
  <div className="panel keys-panel" id="keys" popover="auto" role="dialog" aria-label="Keys">
    <h2>Keys</h2>
    <dl className="keys">
      <dt><kbd>j</kbd> <kbd>k</kbd></dt><dd>Next or previous block or line. In code also the arrows.</dd>
      <dt><kbd>Shift</kbd> <kbd>j</kbd> <kbd>k</kbd></dt><dd>Choose more blocks or lines (also Shift and click)</dd>
      <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Old or new version, side by side</dd>
      <dt><kbd>n</kbd></dt><dd>Next change</dd>
      <dt><kbd>v</kbd></dt><dd>This file is viewed. Go to the next one.</dd>
      <dt><kbd>t</kbd></dt><dd>Next thread of yours with an answer or changed lines</dd>
      <dt><kbd>c</kbd></dt><dd>Comment on the block or line, the chosen ones or the selected text</dd>
      <dt><kbd>b</kbd></dt><dd>Back to the page you came from</dd>
      <dt><kbd>Tab</kbd></dt><dd>From a block or line to its comments</dd>
      <dt><kbd>o</kbd></dt><dd>Show or hide all old text of a document</dd>
      <dt><kbd>Cmd</kbd> <kbd>f</kbd></dt><dd>Find on this page. Then Enter or Cmd+g for the next match, with Shift for the previous one.</dd>
      <dt><kbd>Cmd</kbd> <kbd>Enter</kbd></dt><dd>Add the comment to your review</dd>
      <dt><kbd>Cmd</kbd> <kbd>Shift</kbd> <kbd>Enter</kbd></dt><dd>Send this one comment now</dd>
      <dt><kbd>Esc</kbd></dt><dd>Close the field. Your text stays.</dd>
    </dl>
    <h3>In the file tree</h3>
    <dl className="keys">
      <dt><kbd>↓</kbd> <kbd>↑</kbd></dt><dd>Next or previous row</dd>
      <dt><kbd>→</kbd></dt><dd>Open a folder, or go into it</dd>
      <dt><kbd>←</kbd></dt><dd>Close a folder, or go to the folder above</dd>
      <dt><kbd>Home</kbd> <kbd>End</kbd></dt><dd>First or last row</dd>
      <dt><kbd>Enter</kbd> <kbd>Space</kbd></dt><dd>Open the file, or open or close the folder</dd>
    </dl>
  </div>
)
