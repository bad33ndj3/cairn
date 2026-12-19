import { useEffect, useState } from 'react'
import { linkOf } from '../shared/link'
import { groupNames, type Group } from '../shared/overview'
import type { Overview as Answer, OverviewItem, Problem } from '../shared/types'
import { when } from './review-context'

const shown: Group[] = ['review', 'yours']
const every = 5 * 60_000

/** The merge requests that wait for the user. It asks only while the start screen is open. */
export function Overview({ busy, onOpen, onSignedOut }: { busy: string; onOpen(address: string): void; onSignedOut(): void }) {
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

  return (
    <section aria-label="Merge requests that need you">
      {problem && problem.kind !== 'sign-in' && <p className="problem">The list could not be loaded. {problem.message}</p>}
      {answer && !answer.items.length && <p className="muted">Nothing waits for you. Checked at {when(answer.checked)}.</p>}
      {shown.map((group) => {
        const items = answer?.items.filter((item) => item.group === group) ?? []
        if (!items.length) return null
        return (
          <section key={group} aria-label={groupNames[group]}>
            <h2>{groupNames[group]} <span className="muted">{items.length}</span></h2>
            <ul className="recent">
              {items.map((item) => <Item key={linkOf(item.ref)} item={item} busy={busy} onOpen={onOpen} />)}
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
