import { useEffect, useState } from 'react'
import { cutMiddle } from '../shared/header'
import { ago } from '../shared/overview'
import { dayOf } from '../shared/pipelines'
import type { Commit, CommitChanges, MrRef, Problem } from '../shared/types'
import { Failed } from './Pipelines'

/** cairn asks for the changes of this many commits. A merge request with more is rare, and its first commits are the newest. */
const withChanges = 100

type Changes = CommitChanges | { problem: Problem }

/** The commits of a merge request by day, newest first, with the files each one changed. Read only. */
export function Commits({ mr, commits, problem, lines, files, numbers, onAgain, onFile, onCopy }: {
  mr: MrRef
  commits?: Commit[]
  problem?: Problem
  /** Of the whole merge request. Missing when GitLab left out a diff. */
  lines?: { added: number; removed: number }
  files: number
  /** The place of a changed file in the reading order. A path that is not there is not changed now. */
  numbers: Map<string, number>
  onAgain(): void
  onFile(path: string): void
  onCopy(sha: string): void
}) {
  const [changes, setChanges] = useState(new Map<string, Changes>())
  const key = commits?.map((c) => c.id).join()
  useEffect(() => {
    if (!commits) return
    let here = true
    for (const c of commits.slice(0, withChanges)) {
      void window.cairn.commitChanges(mr, c.id).then((a) => here && setChanges((now) => new Map(now).set(c.id, a.ok ? a.value : { problem: a.problem })))
    }
    return () => void (here = false)
  }, [key])
  if (problem && !commits) return <div className="page part-page" data-testid="commits"><Failed problem={problem} what="the commits" onAgain={onAgain} /></div>
  if (!commits) return <div className="page part-page" data-testid="commits"><p className="muted">Loading the commits…</p></div>

  const days: [string, Commit[]][] = []
  for (const c of commits) {
    const day = dayOf(c.written)
    if (days[days.length - 1]?.[0] === day) days[days.length - 1][1].push(c)
    else days.push([day, [c]])
  }
  return (
    <div className="page part-page" data-testid="commits">
      <div className="commits-head">
        <strong>{commits.length === 1 ? '1 commit' : `${commits.length} commits`}</strong>
        {lines && <span><span className="count-added">+{lines.added}</span> <span className="count-removed">−{lines.removed}</span> in {files === 1 ? '1 file' : `${files} files`}</span>}
        <span className="muted commits-note">Numbers are the place of a file in the reading order</span>
      </div>
      {!commits.length && <p className="muted part-empty">GitLab gives no commits for this merge request.</p>}
      {days.map(([day, list]) => (
        <section key={day} className="commit-day" aria-label={day}>
          <h2 className="commit-group">{day}</h2>
          <ol className="commit-list">
            {list.map((c) => <CommitRow key={c.id} mr={mr} commit={c} changes={changes.get(c.id)} numbers={numbers} onFile={onFile} onCopy={onCopy} />)}
          </ol>
        </section>
      ))}
    </div>
  )
}

function CommitRow({ mr, commit, changes, numbers, onFile, onCopy }: { mr: MrRef; commit: Commit; changes?: Changes; numbers: Map<string, number>; onFile(path: string): void; onCopy(sha: string): void }) {
  const who = commit.author || 'Someone'
  const known = changes && 'files' in changes ? changes : undefined
  // Files in the reading order first, in its order.
  const files = known?.files.slice().sort((a, b) => (numbers.get(a) ?? Infinity) - (numbers.get(b) ?? Infinity))
  return (
    <li className="commit" aria-label={commit.title}>
      <span className="face" aria-hidden="true">{who.trim().charAt(0).toUpperCase()}</span>
      <span className="commit-title">
        <strong title={commit.message.trim() || commit.title}>{commit.title}</strong>
        <span className="muted"> {who} authored <time dateTime={commit.written}>{ago(commit.written)}</time></span>
      </span>
      <span className="commit-end">
        {known?.added !== undefined && <span><span className="count-added">+{known.added}</span> <span className="count-removed">−{known.removed}</span></span>}
        <code title={commit.id}>{commit.id.slice(0, 8)}</code>
        <button className="btn-small icon-button" aria-label="Copy commit id" title="Copy commit id" onClick={() => onCopy(commit.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg>
        </button>
        <button className="btn-small" onClick={() => window.cairn.openLink(`https://${mr.host}/${mr.project}/-/commit/${commit.id}`)}>Open in GitLab</button>
      </span>
      <span className="commit-files">
        {changes && 'problem' in changes && <span className="muted">cairn could not get the files of this commit. {changes.problem.message}</span>}
        {files?.map((path) => {
          const n = numbers.get(path)
          const name = <><span className="muted">{n === undefined ? '' : `${n}.`}</span> {cutMiddle(path.split('/').pop()!, 36)}</>
          return n === undefined ? (
            <span key={path} className="file-pill" title={`${path}, not changed by the merge request now`}>{name}</span>
          ) : (
            <button key={path} className="file-pill" title={path} onClick={() => onFile(path)}>{name}</button>
          )
        })}
      </span>
    </li>
  )
}
