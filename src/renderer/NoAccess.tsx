import { useEffect, useRef, useState } from 'react'
import { inPlay, type AccountKey, type WhoCanOpen } from '../shared/account'
import { parseLink } from '../shared/link'
import type { Problem, Review } from '../shared/types'
import { callsOf, useAccount, useAccounts, useNamed, useWords } from './account'
import { Help } from './Start'
import { StateCard } from './StateCard'

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' })

/**
 * A merge request that GitLab does not give: it does not exist, or the account has no access. GitLab says the same 404 for both,
 * so cairn cannot tell them apart. The whole screen says it; Back goes to where the user was.
 * With two or more accounts, cairn asks once which other one can read it. The user chooses: who opens it is also who sends.
 */
export function NoAccess({ link, onBack, onOpen }: { link: string; onBack(): void; onOpen(review: Review & { note?: number }, account: AccountKey): void }) {
  const here = useAccount()
  const named = useNamed()
  const service = useWords()
  const all = useAccounts() ?? []
  const others = inPlay(all).filter((a) => a.key !== here)
  const back = useRef<HTMLButtonElement>(null)
  const [found, setFound] = useState<WhoCanOpen>()
  const [busy, setBusy] = useState<AccountKey>()
  const [problem, setProblem] = useState<Problem>()
  /** The user went back, or chose another account. An answer that comes after that changes nothing. */
  const left = useRef(false)
  useEffect(() => {
    // After Search anything closes, the focus would go back to the screen behind this one.
    back.current?.focus()
    if (others.length) void window.cairn.whoCanOpen(here, link).then((r) => left.current || setFound(r.ok ? r.value : { can: [], cannot: [], unknown: others.map((a) => a.key) }))
    return () => void (left.current = true)
  }, [])
  const open = async (account: AccountKey) => {
    setBusy(account)
    setProblem(undefined)
    const answer = await callsOf(account).open(link)
    if (left.current) return
    setBusy(undefined)
    if (answer.ok) onOpen(answer.value, account)
    else setProblem(answer.problem)
  }
  const nameOf = (key: AccountKey) => {
    const user = all.find((a) => a.key === key)?.user
    return user ? `@${user.username}` : 'your other account'
  }
  const names = (keys: AccountKey[]) => and.format(keys.map(nameOf))
  const ref = parseLink(link)
  const what = ref ? `${service.sign}${ref.iid} in ${ref.project}` : `this ${service.thing}`
  return (
    <main className="state-screen" aria-label={`Cannot open the ${service.thing}`}>
      <div role="alert">
        <StateCard icon="fail" tone="danger" head={`${named ?? 'You'} cannot open ${what}`} actions={
          <>
            {found?.can.map((key) => <button key={key} className="btn" disabled={!!busy} onClick={() => open(key)}>{busy === key ? 'Opening' : `Open as ${nameOf(key)}`}</button>)}
            <button ref={back} className="btn" onClick={onBack}>Back</button>
          </>
        }>
          {!named ? <p>It does not exist, or your account has no access.</p> : !found ? <p>cairn asks {service.name} if another account can.</p> : (
            <>
              {found.can.length ? <p>{names(found.can)} can.</p> : <p>It does not exist, or {names([here, ...found.cannot])} {found.cannot.length ? 'have' : 'has'} no access.</p>}
              {!!found.unknown.length && <p>cairn could not look as {names(found.unknown)}.</p>}
            </>
          )}
          {problem && <p className="problem">{problem.message}</p>}
        </StateCard>
      </div>
    </main>
  )
}

/** A tab that does not open now, such as without a connection. Back goes to where the user was, and the tab stays. */
export function CannotOpen({ problem, again, onBack }: { problem: Problem; again(): void; onBack(): void }) {
  const service = useWords()
  return (
    <main className="state-screen" aria-label={`Cannot open the ${service.thing}`}>
      <Help problem={problem} again={again} />
      <button className="btn" autoFocus onClick={onBack}>Back</button>
    </main>
  )
}
