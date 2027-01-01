import { useRef, type ReactNode } from 'react'
import { pathOf } from '../shared/order'
import { threadsByFile } from '../shared/threads'
import type { ChangedFile, Problem } from '../shared/types'
import { hasUnseen } from '../shared/unseen'
import { lineName, ofVersion, useReview } from './review-context'
import { EditLines } from './SameEdit'
import { Composer, ThreadCard } from './Threads'
import { UnseenCard } from './UnseenCard'

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** What the user wrote on this file and did not send. */
const useOwn = (file: ChangedFile) => useReview().drafts.filter((d) => d.kind === 'thread' && d.path === pathOf(file))

/** All comments on a file that cairn does not show line by line. */
export function FileThreads({ file }: { file: ChangedFile }) {
  const { snapshot } = useReview()
  const threads = threadsByFile(snapshot.threads, snapshot.files).byFile.get(pathOf(file)) ?? []
  const own = useOwn(file)
  if (!threads.length && !own.length) return
  return (
    <section className="above" aria-label="Comments on this file">
      <h2>Comments on this file</h2>
      {threads.map((t) => <ThreadCard key={t.id} thread={t} where={t.place!.start ? capital(`${t.place!.side === 'old' ? 'old ' : ''}${lineName(t.place!.start, t.place!.end)}${ofVersion(t.place!, snapshot.refs)}`) : 'On the whole file'} />)}
      {own.map((d) => {
        const where = `${d.side === 'old' ? 'old ' : ''}${lineName(d.start ?? 0, d.end ?? 0)}${d.start ? ofVersion(d, snapshot.refs) : ''}`
        return <div className="card card-body" key={d.id}>{!!d.start && <p className="muted small">{capital(where)}</p>}<Composer draft={d} label={`Comment on ${where}`} /></div>
      })}
    </section>
  )
}

/** The change as GitLab gives it, for a file that cairn cannot read. The warning above it is the same one as above a whole file. */
function DiffOnly({ file }: { file: ChangedFile }) {
  const box = useRef<HTMLDivElement>(null)
  const lines = file.diff ? file.diff.replace(/\n$/, '').split('\n') : []
  /** The number of a line in the new version, and where it stands in the diff. */
  const unseen = new Map<number, number>()
  let now = 0
  lines.forEach((line, i) => {
    const head = /^@@ -\S+ \+(\d+)/.exec(line)
    if (head) now = Number(head[1])
    else if (line[0] === '+' || line[0] === ' ') {
      // A mark at the start of a file only says how the file was written.
      if (line[0] === '+' && hasUnseen(now === 1 ? line.slice(1).replace(/^\ufeff/, '') : line.slice(1))) unseen.set(now, i)
      now++
    }
  })
  const go = (line: number) => {
    const row = box.current?.querySelectorAll<HTMLElement>('.edit-line')[unseen.get(line)!]
    if (!row) return
    row.tabIndex = -1
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'center' })
  }
  return (
    <>
      <UnseenCard path={pathOf(file)} lines={[...unseen.keys()]} go={go} />
      {lines.length > 0 && <div ref={box}><EditLines lines={lines} /></div>}
    </>
  )
}

/** Why the text of a file is not on the page. For one that is too large, trying again does not help, so the page has what cairn does know. */
export function NotLoaded({ file, problem, reviewed, lines, onAgain }: { file: ChangedFile; problem: Problem; reviewed: boolean; lines?: ReactNode; onAgain(): void }) {
  const own = useOwn(file)
  const large = problem.kind === 'only-in-gitlab'
  return (
    <>
      <div className="doc empty" role="alert" data-not-searched={large ? 'This file is larger than cairn reads, so it is not searched.' : 'This file did not load, so its text is not searched.'}>
        <p>{problem.kind === 'offline' ? 'This file needs a connection, because it was never fetched before.' : problem.message}{large && own.length > 0 && ' Your text that is not sent is kept. It is below.'}</p>
        {!large && <button className="btn" onClick={onAgain}>Try again</button>}
      </div>
      {large && reviewed && !!file.diff && <p className="muted small">This file changed since your review. cairn shows all its changes here.</p>}
      {large && <DiffOnly file={file} />}
      {!(large && file.diff) && lines}
      {large && <FileThreads file={file} />}
    </>
  )
}
