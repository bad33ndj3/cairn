import { Fragment, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { linkOf } from '../shared/link'
import { ago } from '../shared/overview'
import { pathOf, shortName } from '../shared/order'
import { withoutCairnBlock } from '../shared/reading-order'
import { isOpen, type threadsByFile } from '../shared/threads'
import type { ChangedFile, Snapshot } from '../shared/types'
import { useWords } from './account'
import { Text } from './render'
import { onOtherOldText } from '../shared/refs'
import { lineName, ofVersion, outdatedName, selectorOf, spotIn, useReview, when, type Target } from './review-context'
import { ChecksCard, NotSentCard } from './Checks'
import { placeOf } from './Finish'
import { drawNow, many, NearContext, useNear } from './near'
import { drawnUnits, unitOf, usePartlyDrawn } from './page-search'
import { Avatar, Composer, ThreadCard, threadWords } from './Threads'

/** A place in the conversation. The height of the page above it can be another one the next time, so a number of pixels says too little. */
export type TalkPlace = { thread: string; top: number }
export function talkPlace(page: Element): TalkPlace | undefined {
  const { top, bottom } = page.getBoundingClientRect()
  for (const card of page.querySelectorAll<HTMLElement>('[data-thread]')) {
    const box = card.getBoundingClientRect()
    if (box.bottom > top) return box.top < bottom ? { thread: card.dataset.thread!, top: box.top - top } : undefined
  }
}

/**
 * The description as a page, the threads and the comments. Beside it: the reading order and the Checks card.
 * `children` goes on top of the side column.
 */
export function Conversation({ checks, homes, files, unread, target, back, children }: {
  checks: Snapshot
  /** Files not viewed yet, for the Merge button. */
  unread?: number
  homes: ReturnType<typeof threadsByFile>
  files: ChangedFile[]
  target?: Target
  /** The user comes back: this thread stood this far below the top of the page. */
  back?: TalkPlace
  children?: ReactNode
}) {
  const { snapshot, drafts, begin, text, openPage } = useReview()
  const service = useWords()
  const refused = drafts.filter((d) => d.pending && d.refused)
  const mine = snapshot.author.id === snapshot.me.id
  const box = useRef<HTMLDivElement>(null)
  const description = withoutCairnBlock(snapshot.description)
  const general = drafts.filter((d) => d.kind === 'general')
  // Text on a file that is no longer in the merge request must not disappear.
  const lost = drafts.filter((d) => d.kind === 'thread' && !files.some((f) => pathOf(f) === d.path))
  const answers = drafts.filter((d) => d.kind === 'reply' && !snapshot.threads.some((t) => t.id === d.threadId))
  const long = snapshot.threads.length > many
  const near = useNear(long, box, () => {
    const order = [...files.flatMap((f) => homes.byFile.get(pathOf(f)) ?? []), ...homes.elsewhere, ...homes.general].map((t) => t.id)
    const wanted = target && 'thread' in target ? order.indexOf(target.thread) : back ? order.indexOf(back.thread) : -1
    // The ones that fill the first screen, and the one that the user goes to with its neighbours.
    return new Set([...order.slice(0, 6), ...(wanted < 0 ? [] : order.slice(Math.max(0, wanted - 6), wanted + 7))])
  })
  useEffect(() => {
    const card = target && !('line' in target) && box.current?.querySelector<HTMLElement>(selectorOf(target))
    if (!card) return
    card.querySelector<HTMLElement>('.one-line[aria-expanded="false"]')?.click()
    card.focus({ preventScroll: true })
    spotIn(card, target).scrollIntoView({ block: 'center' })
  }, [target])
  // Until the user moves, the thread stays where it was. The cards around it are still being drawn.
  useLayoutEffect(() => {
    const page = box.current!
    const card = back && page.querySelector(`[data-thread="${CSS.escape(back.thread)}"]`)
    if (!card) return
    const stop = new AbortController()
    for (const name of ['wheel', 'pointerdown', 'keydown']) addEventListener(name, () => stop.abort(), { capture: true, passive: true, signal: stop.signal })
    let left = 30
    const put = () => {
      if (stop.signal.aborted) return
      const now = page.querySelector(`[data-thread="${CSS.escape(back.thread)}"]`)
      if (now) page.scrollTop += now.getBoundingClientRect().top - page.getBoundingClientRect().top - back.top
      if (left--) requestAnimationFrame(put)
    }
    put()
    return () => stop.abort()
  }, [back])
  // The browser keeps the text in place when a comment arrives above it. When a message appears above the whole page, it does not.
  useEffect(() => {
    const page = box.current!
    let { top } = page.getBoundingClientRect()
    const observer = new ResizeObserver(() => {
      const now = page.getBoundingClientRect().top
      if (page.scrollTop) page.scrollTop += now - top
      top = now
    })
    observer.observe(page)
    return () => observer.disconnect()
  }, [])
  const withThreads = files.filter((f) => homes.byFile.has(pathOf(f)))
  // The first screen goes first. The places of the other threads come right after it.
  const [whole, setWhole] = useState(!long || !!target || !!back)
  useEffect(() => {
    if (whole) return
    const timer = setTimeout(() => startTransition(() => setWhole(true)))
    return () => clearTimeout(timer)
  }, [])
  const started = whole ? withThreads : withThreads.slice(0, 3)
  return (
    <NearContext value={near}><div className="page steady conversation" ref={box} data-testid="conversation">
      {long && <SearchAll box={box} />}
      <div className="talk">
        <div className="talk-main">
          <NotSentCard
            refused={refused}
            name={(d) => {
              const { name, path, full } = placeOf(d, snapshot)
              return { name, full, open: () => openPage(path, d.kind === 'reply' && snapshot.threads.some((t) => t.id === d.threadId) ? { thread: d.threadId! } : { draft: d.id }) }
            }}
          />
          <section className="description" aria-label="Description">
            <p className="opened">
              <Avatar person={snapshot.author} />
              <span><strong>{mine ? 'You' : snapshot.author.name}</strong> opened this <time dateTime={snapshot.created} title={when(snapshot.created)}>{ago(snapshot.created)}</time></span>
              {mine && <button className="btn-link edit" onClick={() => window.cairn.openLink(`${linkOf(snapshot.ref)}/edit`)}>Edit in {service.name}</button>}
            </p>
            {description ? <Text text={description} c={text} /> : <p className="muted">There is no description.</p>}
          </section>
          {withThreads.length > 0 && (
            <section aria-label="Threads in files">
              <h2>Threads in files</h2>
              {started.map((f) => {
                const path = pathOf(f)
                const threads = whole ? homes.byFile.get(path)! : homes.byFile.get(path)!.slice(0, 6)
                return (
                  <Fragment key={path}>
                    <button className="btn-link" title={path} onClick={() => openPage(path, { thread: (threads.find(isOpen) ?? threads[0]).id })}>{shortName(path).name}</button>
                    {threads.map((t) => <ThreadCard key={t.id} thread={t} lines={f} where={onOtherOldText(t.place!, snapshot.refs) ? outdatedName(`old ${lineName(t.place!.start, t.place!.end)}`) : lineName(t.place!.start, t.place!.end)} />)}
                  </Fragment>
                )
              })}
            </section>
          )}
          {(homes.elsewhere.length > 0 || lost.length > 0 || answers.length > 0) && (
            <section aria-label="Comments on files that are gone">
              <h2>Comments on files that are no longer in this {service.thing}</h2>
              {homes.elsewhere.map((t) => <ThreadCard key={t.id} thread={t} where={`${t.place!.newPath}${t.place!.start ? `, ${lineName(t.place!.start, t.place!.end)}${ofVersion(t.place!, snapshot.refs)}` : ''}`} />)}
              {[...lost, ...answers].map((d) => (
                <div className="card card-body" key={d.id}>
                  <p className="muted small">{d.path ? `${d.path}, ${lineName(d.start!, d.end!)}${d.start ? ofVersion(d, snapshot.refs) : ''}` : 'Answer in a thread that is gone'}</p>
                  <Composer draft={d} label="Comment that is not sent" />
                </div>
              ))}
            </section>
          )}
          <section aria-label="Comments">
            <h2>Comments</h2>
            {whole && homes.general.map((t) => <ThreadCard key={t.id} thread={t} />)}
            {general.map((d) => <div className="card card-body" key={d.id}><Composer draft={d} label="General comment" /></div>)}
            {general.every((d) => d.pending) && <button className="btn" onClick={() => begin({ kind: 'general' })}>Write a comment</button>}
          </section>
        </div>
        <aside className="talk-side" aria-label="Reading and merging">
          {children}
          <ChecksCard snapshot={checks} mine={mine} unread={unread} />
        </aside>
      </div>
    </div></NearContext>
  )
}

/** The search knows the words of every thread, also of the ones that are not drawn yet. */
function SearchAll({ box }: { box: RefObject<HTMLDivElement | null> }) {
  const { snapshot } = useReview()
  const threads = useMemo(() => new Map(snapshot.threads.map((t) => [`thread:${t.id}`, t])), [snapshot.threads])
  const waits = (key: string) => key.startsWith('thread:') && box.current!.querySelector(`[data-later][data-thread="${CSS.escape(key.slice('thread:'.length))}"]`)
  const later = () => new Set([...box.current!.querySelectorAll<HTMLElement>('[data-later]')].map((e) => `thread:${e.dataset.thread}`))
  // Reading the words of all threads takes a moment. It happens while the user reads, a few at a time.
  useEffect(() => {
    let next = 0
    let timer = 0
    const some = (deadline: IdleDeadline) => {
      while (next < snapshot.threads.length && deadline.timeRemaining() > 4) threadWords(snapshot.threads[next++], snapshot.me.id)
      if (next < snapshot.threads.length) timer = requestIdleCallback(some)
    }
    timer = requestIdleCallback(some)
    return () => cancelIdleCallback(timer)
  }, [snapshot.threads])
  usePartlyDrawn({
    units() {
      const missing = later()
      return drawnUnits(box.current!).map((u) => (missing.has(u.key) ? { key: u.key, text: threadWords(threads.get(u.key)!, snapshot.me.id) } : unitOf(u)))
    },
    drawn() {
      const missing = later()
      return drawnUnits(box.current!).filter((u) => !missing.has(u.key))
    },
    bring(key) {
      const card = waits(key)
      if (!card) return true
      card.scrollIntoView({ block: 'center' })
      drawNow(card)
      return true
    },
  })
  return null
}
