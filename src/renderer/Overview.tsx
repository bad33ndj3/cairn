import { useEffect, useState } from 'react'
import { linkOf, onlyGitLabCom, parseLink } from '../shared/link'
import { fits, groupNames, type Group } from '../shared/overview'
import type { Overview as Answer, OverviewItem, Problem } from '../shared/types'
import { when } from './review-context'

const shown: Group[] = ['review', 'yours']
const every = 5 * 60_000

/** The merge requests that wait for the user. It asks only while the start screen is open. */
export function Overview({ words, busy, onOpen, onClear, onFirst, onSignedOut }: {
  /** What the user typed in the field: words to search, or a link. */
  words: string
  busy: string
  onOpen(address: string): void
  onClear(): void
  /** The first merge request that is shown, for Enter in the field. */
  onFirst(address: string | undefined): void
  onSignedOut(): void
}) {
  const [answer, setAnswer] = useState<Answer>()
  const [problem, setProblem] = useState<Problem>()
  useEffect(() => {
    let gone = false
    const ask = async () => {
      const now = await window.cairn.overview()
      if (gone) return
      if (now.ok) {
        setAnswer(now.value)
        setProblem(undefined)
      } else {
        setProblem(now.problem)
        if (now.problem.kind === 'sign-in') onSignedOut()
      }
    }
    void ask()
    const timer = setInterval(ask, every)
    window.addEventListener('focus', ask)
    return () => {
      gone = true
      clearInterval(timer)
      window.removeEventListener('focus', ask)
    }
  }, [])

  const link = parseLink(words)
  const searching = !link && !!words.trim()
  const other = link && link.host !== 'gitlab.com'
  const items = (answer?.items ?? []).filter((item) =>
    other ? false : link ? item.ref.project === link.project && item.ref.iid === link.iid : !searching || fits(item, words),
  )
  const first = shown.flatMap((group) => items.filter((item) => item.group === group))[0]
  useEffect(() => onFirst(first && !link ? linkOf(first.ref) : undefined), [first, link])

  return (
    <section aria-label="Merge requests that need you">
      {other && <p className="problem">{onlyGitLabCom}</p>}
      {link && !other && !items.length && (
        <ul className="recent">
          <li>
            <button disabled={!!busy} onClick={() => onOpen(words)}>
              <span className="recent-title"><strong>!{link.iid} in {link.project}</strong><span>{busy === words ? 'Opening' : 'Open'}</span></span>
              <span className="muted small">This merge request is not in your list.</span>
            </button>
          </li>
        </ul>
      )}
      {searching && answer && !items.length && (
        <p className="muted">Nothing matches “{words.trim()}”. <button className="btn-link" onClick={onClear}>Clear the search</button></p>
      )}
      {problem && problem.kind !== 'sign-in' && <p className="problem">The list could not be loaded. {problem.message}</p>}
      {answer && !answer.items.length && !words.trim() && <p className="muted">Nothing waits for you. Checked at {when(answer.checked)}.</p>}
      {shown.map((group) => {
        const inGroup = items.filter((item) => item.group === group)
        if (!inGroup.length) return null
        return (
          <section key={group} aria-label={groupNames[group]}>
            <h2>{groupNames[group]} <span className="muted">{inGroup.length}</span></h2>
            <ul className="recent">
              {inGroup.map((item) => <Item key={linkOf(item.ref)} item={item} busy={busy} onOpen={onOpen} />)}
            </ul>
          </section>
        )
      })}
      {!!answer?.missing.length && <p className="muted small">{answer.missing.join(', ')} did not answer. Their merge requests can be missing here.</p>}
    </section>
  )
}

function Item({ item, busy, onOpen }: { item: OverviewItem; busy: string; onOpen(address: string): void }) {
  const address = linkOf(item.ref)
  const facts = [
    item.high !== undefined && `${item.high} high`,
    item.files !== undefined && `${item.viewed} of ${item.files} viewed`,
    `Changed ${when(item.updated)}`,
  ].filter(Boolean)
  return (
    <li>
      <button disabled={!!busy} onClick={() => onOpen(address)}>
        <span className="recent-title"><strong>{item.title} <span className="muted">!{item.ref.iid}</span></strong><span>{busy === address ? 'Opening' : item.next}</span></span>
        <span className="muted small">{item.ref.project} · {item.author.name}{item.draft && ' · Draft'}</span>
        <span className="muted small">{facts.join(' · ')}</span>
      </button>
    </li>
  )
}
