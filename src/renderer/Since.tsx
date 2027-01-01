import { shortName } from '../shared/order'
import type { Excerpt, Happened as What, Problem, Since } from '../shared/types'
import { lineName, useReview } from './review-context'

export type View = 'all' | 'since'

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
const short = (commit: string) => commit.slice(0, 8)

/** Is there something that the user did not see in the last review? */
export const anythingNew = (since: Since | null | undefined): since is Since => !!since && !since.missing && since.commits.length + since.files.length + since.gone.length > 0

/** Above every page: what is new since the last review, and the threads that wait for the user. */
export function SinceBar({ since, problem, view, threads, first, changed, onView, onChanged, onAgain, onThread, onFirst }: {
  since?: Since | null
  problem?: Problem
  view: View
  /** How many threads wait for the user. Undefined when there never were any. */
  threads?: number
  /** After the last thread: the first file to read. */
  first?: string
  /** The open file has no news. This one has, and the user did not read it yet. */
  changed?: string
  onView(view: View): void
  onChanged(path: string): void
  onAgain(): void
  onThread(): void
  onFirst(): void
}) {
  const news = anythingNew(since) ? since : undefined
  if (!news && !since?.missing && !problem && threads === undefined) return
  const [commit] = news?.commits ?? []
  return (
    <section className="since" aria-label="Since your review">
      {problem && (
        <>
          <p role="alert">cairn cannot tell what is new since your review. {problem.message}</p>
          <button className="btn-small" onClick={onAgain}>Try again</button>
        </>
      )}
      {since?.missing && <p role="status">{since.missing}</p>}
      {news && (
        <>
          <p role="status" title={news.commits.map((c) => `${short(c.id)} ${c.title}`).join('\n')}>
            <strong>{news.commits.length ? `${count(news.commits.length, 'new commit')} since your review` : 'The author changed earlier commits since your review'}</strong>
            {news.commits.length === 1 && <> <span className="muted">·</span> <code>{short(commit.id)}</code> {commit.title}</>}
            <span className="muted"> · {news.files.length ? count(news.files.length, 'file') : 'no file'} changed</span>
          </p>
          <div className="choice" role="group" aria-label="Changes to show">
            <button className="btn-small" aria-pressed={view === 'since'} onClick={() => onView('since')}>Since your review</button>
            <button className="btn-small" aria-pressed={view === 'all'} onClick={() => onView('all')}>All changes</button>
          </div>
          {changed && !(threads === 0 && first) && <button className="btn-small" title={changed} onClick={() => onChanged(changed)}>Next changed file: {shortName(changed).name}</button>}
        </>
      )}
      {threads !== undefined && (
        <div className="your-threads">
          <p role="status">{threads ? `${threads} of your threads ${threads === 1 ? 'has' : 'have'} an answer or changed lines` : 'All your threads are handled.'}</p>
          {threads > 0 ? (
            <button className="btn-small" title="Next thread (t)" aria-keyshortcuts="t" onClick={onThread}>Next thread</button>
          ) : (
            first && <button className="btn-small" title={first} onClick={onFirst}>Next file: {shortName(first).name}</button>
          )}
        </div>
      )}
    </section>
  )
}

/** The open file has no changes since the review. */
export function NotNew({ next, onNext, onAll }: { next?: string; onNext(): void; onAll(): void }) {
  return (
    <div className="doc empty">
      <p role="status">Nothing changed in this file since your review.</p>
      <div className="actions">
        {next ? <button className="btn-primary" title={`${next} (v)`} aria-keyshortcuts="v" onClick={onNext}>Next changed file: {shortName(next).name}</button> : <p className="muted">No other file changed either.</p>}
        <button className="btn" onClick={onAll}>All changes in this file</button>
      </div>
    </div>
  )
}

const lines = (side: 'old' | 'new', { start, end }: Excerpt) => `${side === 'old' ? 'old ' : ''}${lineName(start, end)}`
const Lines = ({ at, kind }: { at: Excerpt; kind?: 'old' | 'new' }) => (
  <pre className={kind}><code>{at.text || ' '}{!!at.more && <span className="muted">{`\nand ${count(at.more, 'more line')}`}</span>}</code></pre>
)

/** On the card of a thread: the lines as they were, as they are now, and who changed them. cairn does not judge the answer. */
export function Happened({ what, path }: { what: What; path: string }) {
  const { goToLine, snapshot } = useReview()
  const { kind, side, before, now, by } = what
  if (kind === 'same') return
  const link = (name: string) => now && <button className="btn-link" onClick={() => goToLine(path, now.start)}>{name}</button>
  return (
    <div className="happened" role="group" aria-label="What happened to these lines">
      <p className="small muted">Then, {lines(side, before)}</p>
      <Lines at={before} kind="old" />
      {kind === 'gone' ? undefined : kind === 'removed' ? (
        <p className="small">These lines were removed. {link('Go to the place')}</p>
      ) : (
        <>
          <p className="small muted">{kind === 'back' ? 'This line is in the file again: ' : 'Now, '}{link(lines('new', now!))}</p>
          {kind === 'changed' && <Lines at={now!} kind="new" />}
        </>
      )}
      {by && <p className="small muted by">{kind === 'removed' ? 'Removed' : 'Changed'} {by === 'target' ? <>on <code>{snapshot.targetBranch}</code>, not by the author</> : <>in <code>{short(by.id)}</code> {by.title}</>}</p>}
    </div>
  )
}
