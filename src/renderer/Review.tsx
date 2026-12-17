import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { linkOf } from '../shared/link'
import { isMarkdown, orderFiles, pathOf, shortName } from '../shared/order'
import { isOpen, keepPlaces, threadsByFile } from '../shared/threads'
import type { ChangedFile, Draft, Problem, Progress, ReadingPlace, Result, Review as ReviewData, Sent, Snapshot } from '../shared/types'
import { Conversation } from './Conversation'
import { MarkdownFile } from './MarkdownFile'
import { createFind } from './paths'
import { ReviewContext, when, type ReviewActions } from './review-context'
import { Help } from './Start'
import { Composer, ThreadCard } from './Threads'

/** A page the user came from, and where they were on it. */
type Visit = { path?: string; place?: ReadingPlace; scroll: number }
type Open = { path?: string; thread?: string; heading?: string; back?: Visit; visit: number }

const states: Record<string, string> = { opened: 'Open', merged: 'Merged', closed: 'Closed', locked: 'Locked' }

export function Review({ first, onLeave }: { first: ReviewData & { note?: number }; onLeave(): void }) {
  const { ref } = first.snapshot
  /** The version on screen. A newer one waits until the user asks for it. */
  const [snapshot, setSnapshot] = useState(first.snapshot)
  const [newer, setNewer] = useState<Snapshot>()
  const [stale, setStale] = useState(first.stale)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState(() => first.drafts.filter((d) => d.text.trim()))
  const [said, setSaid] = useState('')
  const texts = useRef(new Map(first.drafts.map((d) => [d.id, d.text])))
  const saves = useRef(new Map<string, Promise<Problem | undefined>>())
  const focus = useRef<string>(undefined)

  const start = useMemo(() => {
    const thread = snapshot.threads.find((t) => t.notes.some((n) => n.id === first.note))
    const of = thread && [...threadsByFile([thread], snapshot.files).byFile.keys()][0]
    if (thread) return { path: of, thread: thread.id }
    return { path: first.progress.unchanged || snapshot.files.some((f) => pathOf(f) === first.progress.path) ? first.progress.path : undefined }
  }, [])
  const [page, setPage] = useState<Open>({ ...start, visit: 0 })
  /** The pages the user came from by following a path. */
  const [trail, setTrail] = useState<Visit[]>([])
  const files = useMemo(() => orderFiles(snapshot.files), [snapshot.files])
  const homes = useMemo(() => threadsByFile(snapshot.threads, snapshot.files), [snapshot.threads, snapshot.files])
  const listed = files.find((f) => pathOf(f) === page.path)
  // A path can also open a file that the merge request does not change.
  const file: ChangedFile | undefined = listed ?? (page.path ? { oldPath: page.path, newPath: page.path, kind: 'changed', tooLarge: false, noLines: true, diff: '' } : undefined)

  // The place in every file, also after a restart.
  const progress = useRef<Progress>({ ...first.progress, path: start.path })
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
    progress.current = { places: progress.current.places, path, ...(path && !shown.current.files.some((f) => pathOf(f) === path) && { unchanged: true }) }
    save()
    setPage((now) => ({ ...next, visit: now.visit + 1 }))
  }
  const openPage = useCallback((path: string | undefined, thread?: string) => {
    setTrail([])
    show({ path, thread })
  }, [])
  const main = useRef<HTMLElement>(null)
  const pageNow = useRef(page)
  pageNow.current = page
  const follow = (path: string, heading?: string) => {
    const from = pageNow.current.path
    setTrail((now) => [...now, { path: from, place: from ? progress.current.places[from] : undefined, scroll: main.current!.querySelector('.page')?.scrollTop ?? 0 }])
    show({ path, heading })
  }
  const goBack = () => {
    const back = trail[trail.length - 1]
    if (!back) return
    setTrail(trail.slice(0, -1))
    show({ path: back.path, back })
  }
  useLayoutEffect(() => {
    if (page.back && !page.path) main.current!.querySelector('.page')!.scrollTop = page.back.scroll
  }, [page])
  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    if (event.key !== 'b' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, select, [popover]')) return
    goBack()
  }
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])

  const shown = useRef(snapshot)
  shown.current = snapshot
  /** Takes over what GitLab has now, without changing the text the user reads. */
  const take = (latest: Snapshot) => {
    const now = shown.current
    if (latest.refs.head === now.refs.head && latest.refs.base === now.refs.base) {
      setSnapshot(latest)
      setNewer(undefined)
    } else {
      setSnapshot({ ...now, threads: keepPlaces(now.threads, latest.threads), fetched: latest.fetched })
      setNewer(latest)
    }
  }
  /** The main process knows which texts arrived. The words on screen can be newer, so they stay. */
  const takeDrafts = (stored: Draft[], sent?: string) =>
    setDrafts((now) => now.flatMap((d) => {
      const s = stored.find((x) => x.id === d.id)
      if (s) return [{ ...d, state: s.state }]
      return d.id === sent || d.state === 'sending' ? [] : [d]
    }))

  const lastLook = useRef(Date.now())
  const refresh = async () => {
    if (busy) return
    setBusy(true)
    lastLook.current = Date.now()
    const answer = await window.cairn.refresh(ref)
    setBusy(false)
    if (!answer.ok) return setStale(answer.problem)
    setStale(undefined)
    take(answer.value.snapshot)
    takeDrafts(answer.value.drafts)
  }
  const again = useRef(refresh)
  again.current = refresh
  useEffect(() => {
    const look = () => Date.now() - lastLook.current > 60_000 && again.current()
    addEventListener('focus', look)
    return () => removeEventListener('focus', look)
  }, [])

  const remove = (id: string) => {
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
        else follow(target.path, target.heading)
      })
    },
    find,
  }), [])

  const actions: ReviewActions = {
    snapshot,
    drafts,
    text,
    openPage,
    words: (id) => texts.current.get(id) ?? '',
    begin(next) {
      const same = list.current.find((d) => d.kind === next.kind && d.threadId === next.threadId && d.path === next.path && d.side === next.side && d.start === next.start && d.end === next.end && d.head === next.head && (next.quote ?? '') === (d.quote ?? ''))
      const id = same?.id ?? crypto.randomUUID()
      focus.current = id
      // A field without words goes away when the user starts somewhere else.
      const empty = list.current.filter((d) => d.id !== id && d.kind === 'thread' && !texts.current.get(d.id)?.trim())
      empty.forEach((d) => remove(d.id))
      if (!same) texts.current.set(id, '')
      setDrafts((now) => (same ? [...now] : [...now, { ...next, id, text: '', state: 'draft' }]))
    },
    write(id, words, more) {
      texts.current.set(id, words)
      const draft = { ...list.current.find((d) => d.id === id)!, ...more, text: words }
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
  const next = listed && files[files.indexOf(listed) + 1]
  const before = trail[trail.length - 1]
  const bar = file && (
    <div className="bar-line">
      {before && <button className="btn-small" title="Back (b)" aria-keyshortcuts="b" onClick={goBack}>‹ Back to {before.path ? shortName(before.path).name : 'the conversation'}</button>}
      <code className="path">{pathOf(file)}</code>
      {!listed && <span className="label">Not changed</span>}
      {file.kind !== 'changed' && <span className="label">{file.kind[0].toUpperCase() + file.kind.slice(1)}</span>}
      {file.tooLarge && <span className="muted small">GitLab does not show this diff, because it is too large.</span>}
      <span className="space" />
      {listed ? <OpenFile snapshot={snapshot} file={file} /> : <button className="btn-small" onClick={() => window.cairn.openLink(inGitLab(pathOf(file), 'blob'))}>Open in GitLab</button>}
      {next && <button className="btn-small" onClick={() => openPage(pathOf(next))}>Next: {shortName(pathOf(next)).name}</button>}
    </div>
  )
  const row = (f: ChangedFile) => {
    const path = pathOf(f)
    const { name, folder } = shortName(path)
    const threads = count(path)
    const unsent = drafts.some((d) => (d.path === path || homes.byFile.get(path)?.some((t) => t.id === d.threadId)) && texts.current.get(d.id)?.trim())
    return (
      <li key={path}>
        <button className="file" aria-current={f === file ? 'page' : undefined} title={path} onClick={() => openPage(path)}>
          <span className="file-name">
            <span className="cut">{name}</span>
            <span className="muted small cut folder">{folder || 'top folder'}</span>
          </span>
          {unsent && <span className="label" title="You have text here that is not sent">Not sent</span>}
          {f.kind !== 'changed' && <span className="muted small">{f.kind}</span>}
          {threads > 0 && <Count n={threads} />}
        </button>
      </li>
    )
  }
  const texted = files.filter((f) => isMarkdown(pathOf(f)))
  const others = files.filter((f) => !isMarkdown(pathOf(f)))

  return (
    <ReviewContext value={actions}>
      <div className="review">
        <header className="top">
          <div className="bar-line">
            <button className="btn-link back" onClick={onLeave}>‹ Merge requests</button>
            <span className="space" />
            <span className="muted small" role="status">{busy ? 'Looking for changes' : `Read from GitLab at ${when(snapshot.fetched)}`}</span>
            <button className="btn-small" disabled={busy} onClick={refresh}>Refresh</button>
            <button className="btn-small" onClick={() => window.cairn.openLink(linkOf(ref))}>Open in GitLab</button>
          </div>
          <h1>{snapshot.title} <span className="muted">!{ref.iid}</span></h1>
          <p className="about">
            <span className={`status ${snapshot.state}`}>{snapshot.draft && snapshot.state === 'opened' ? 'Draft' : (states[snapshot.state] ?? snapshot.state)}</span>
            <span><strong>{snapshot.author.name}</strong> wants to merge <code>{snapshot.sourceBranch}</code> into <code>{snapshot.targetBranch}</code></span>
          </p>
          <nav className="tabs" aria-label="Parts of this merge request">
            <button className="tab" aria-current={!file ? 'page' : undefined} onClick={() => openPage(undefined)}>Conversation{open ? ` · ${open} open` : ''}</button>
            <button className="tab" aria-current={file ? 'page' : undefined} disabled={!files.length} onClick={() => !file && openPage(pathOf(files[0]))}>Files {files.length}</button>
          </nav>
        </header>
        {newer && (
          <div className="banner" role="status">
            <p>There is a newer version of this merge request. You still read the version you opened. Text you did not send stays.</p>
            <button
              className="btn"
              onClick={() => {
                if (timer.current) save()
                setSnapshot(newer)
                setNewer(undefined)
                setPage((now) => ({ ...now, back: undefined }))
                if (listed && !newer.files.some((f) => pathOf(f) === page.path)) openPage(undefined)
              }}
            >
              Show the newer version
            </button>
          </div>
        )}
        {stale && (
          ['no-login', 'not-installed', 'sign-in'].includes(stale.kind) ? <Help problem={stale} again={refresh} /> : (
            <div className="banner banner-danger" role="alert">
              <p>{stale.message} You read the version of {when(snapshot.fetched)}.</p>
              <button className="btn" onClick={refresh}>Try again</button>
            </div>
          )
        )}
        {snapshot.filesMissing && <div className="banner"><p>GitLab does not give all files of this merge request, because it is too large. This list is not complete.</p></div>}
        <div className="columns">
          <nav className="rail" aria-label="Changed files">
            {texted.length > 0 && <h2>Documents</h2>}
            <ul>{texted.map(row)}</ul>
            {others.length > 0 && <h2>Other files</h2>}
            <ul>{others.map(row)}</ul>
          </nav>
          <main ref={main}>
            {!file ? (
              <Conversation key={snapshot.refs.head} homes={homes} files={files} target={page.thread} />
            ) : !listed || isMarkdown(pathOf(file)) ? (
              <MarkdownFile
                key={`${snapshot.refs.head} ${snapshot.refs.base} ${pathOf(file)} ${page.visit}`}
                file={file}
                unchanged={!listed}
                bar={bar}
                place={page.back ? page.back.place : page.heading || page.thread ? undefined : progress.current.places[pathOf(file)]}
                thread={page.thread}
                heading={page.heading}
                onPlace={saveSoon}
              />
            ) : (
              <div className="page" key={pathOf(file)}>
                <div className="sheet-head">{bar}</div>
                <div className="doc empty">
                  <p>cairn does not show the changes in this kind of file yet. Open it in GitLab to read them.</p>
                </div>
                {(homes.byFile.get(pathOf(file)) ?? []).length > 0 && (
                  <section className="above" aria-label="Comments on this file">
                    <h2>Comments on this file</h2>
                    {homes.byFile.get(pathOf(file))!.map((t) => <ThreadCard key={t.id} thread={t} where={t.place!.start ? `${t.place!.side === 'old' ? 'Old line' : 'Line'} ${t.place!.start === t.place!.end ? '' : `${t.place!.start} to `}${t.place!.end}` : 'On the whole file'} />)}
                  </section>
                )}
              </div>
            )}
          </main>
        </div>
        <div className="unseen" role="status">{said}</div>
        <Keys />
      </div>
    </ReviewContext>
  )
}

export const Count = ({ n }: { n: number }) => (
  <span className="count" title={`${n} open ${n === 1 ? 'thread' : 'threads'}`}>
    <svg viewBox="0 0 16 16" aria-hidden><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z" /></svg>
    <span className="unseen">Open threads: </span>{n}
  </span>
)

function OpenFile({ snapshot, file }: { snapshot: Snapshot; file: ChangedFile }) {
  const open = async () => {
    // GitLab names the part of a file in its page by this number.
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(file.newPath)))
    window.cairn.openLink(`${linkOf(snapshot.ref)}/diffs#${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`)
  }
  return <button className="btn-small" onClick={open}>Open in GitLab</button>
}

const Keys = () => (
  <div className="panel" id="keys" popover="auto" role="dialog" aria-label="Keys">
    <h2>Keys</h2>
    <dl className="keys">
      <dt><kbd>j</kbd> <kbd>k</kbd></dt><dd>Next or previous block</dd>
      <dt><kbd>Shift</kbd> <kbd>j</kbd> <kbd>k</kbd></dt><dd>Choose more blocks (also Shift and click)</dd>
      <dt><kbd>n</kbd></dt><dd>Next change</dd>
      <dt><kbd>c</kbd></dt><dd>Comment on the block, the chosen blocks or the selected text</dd>
      <dt><kbd>b</kbd></dt><dd>Back to the page you came from</dd>
      <dt><kbd>Tab</kbd></dt><dd>From a block to its comments</dd>
      <dt><kbd>o</kbd></dt><dd>Show or hide all old text</dd>
      <dt><kbd>Cmd</kbd> <kbd>Enter</kbd></dt><dd>Send the comment</dd>
      <dt><kbd>Esc</kbd></dt><dd>Close the field. Your text stays.</dd>
    </dl>
  </div>
)
