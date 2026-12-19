import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { pathOf, shortName } from '../shared/order'
import { withoutCairnBlock } from '../shared/reading-order'
import { isOpen, type threadsByFile } from '../shared/threads'
import type { ChangedFile } from '../shared/types'
import { Text } from './render'
import { lineName, selectorOf, useReview, when, type Target } from './review-context'
import { Avatar, Composer, ThreadCard } from './Threads'

export function Conversation({ homes, files, target, children }: { homes: ReturnType<typeof threadsByFile>; files: ChangedFile[]; target?: Target; children?: ReactNode }) {
  const { snapshot, drafts, begin, text, openPage } = useReview()
  const box = useRef<HTMLDivElement>(null)
  const description = withoutCairnBlock(snapshot.description)
  const general = drafts.filter((d) => d.kind === 'general')
  // Text on a file that is no longer in the merge request must not disappear.
  const lost = drafts.filter((d) => d.kind === 'thread' && !files.some((f) => pathOf(f) === d.path))
  const answers = drafts.filter((d) => d.kind === 'reply' && !snapshot.threads.some((t) => t.id === d.threadId))
  useEffect(() => {
    const card = target && !('line' in target) && box.current?.querySelector<HTMLElement>(selectorOf(target))
    if (!card) return
    card.querySelector<HTMLElement>('.one-line[aria-expanded="false"]')?.click()
    card.focus({ preventScroll: true })
    card.scrollIntoView({ block: 'center' })
  }, [target])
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
  return (
    <div className="page steady" ref={box} data-testid="conversation">
      <div className="talk">
        <section className="card" aria-label="Description">
          <header className="card-head">
            <Avatar person={snapshot.author} />
            <strong>{snapshot.author.name}</strong>
            <time className="muted small">{when(snapshot.created)}</time>
          </header>
          <div className="card-body">{description ? <Text text={description} c={text} /> : <p className="muted">There is no description.</p>}</div>
        </section>
        {children}
        {withThreads.length > 0 && (
          <section aria-label="Threads in files">
            <h2>Threads in files</h2>
            {withThreads.map((f) => {
              const path = pathOf(f)
              const threads = homes.byFile.get(path)!
              return (
                <Fragment key={path}>
                  <button className="btn-link" title={path} onClick={() => openPage(path, { thread: (threads.find(isOpen) ?? threads[0]).id })}>{shortName(path).name}</button>
                  {threads.map((t) => <ThreadCard key={t.id} thread={t} where={lineName(t.place!.start, t.place!.end)} />)}
                </Fragment>
              )
            })}
          </section>
        )}
        {(homes.elsewhere.length > 0 || lost.length > 0 || answers.length > 0) && (
          <section aria-label="Comments on files that are gone">
            <h2>Comments on files that are no longer in this merge request</h2>
            {homes.elsewhere.map((t) => <ThreadCard key={t.id} thread={t} where={`${t.place!.newPath}${t.place!.start ? `, ${lineName(t.place!.start, t.place!.end)}` : ''}`} />)}
            {[...lost, ...answers].map((d) => (
              <div className="card card-body" key={d.id}>
                <p className="muted small">{d.path ? `${d.path}, ${lineName(d.start!, d.end!)}` : 'Answer in a thread that is gone'}</p>
                <Composer draft={d} label="Comment that is not sent" />
              </div>
            ))}
          </section>
        )}
        <section aria-label="Comments">
          <h2>Comments</h2>
          {homes.general.map((t) => <ThreadCard key={t.id} thread={t} />)}
          {general.map((d) => <div className="card card-body" key={d.id}><Composer draft={d} label="General comment" /></div>)}
          {general.every((d) => d.pending) && <button className="btn" onClick={() => begin({ kind: 'general' })}>Write a comment</button>}
        </section>
      </div>
    </div>
  )
}
