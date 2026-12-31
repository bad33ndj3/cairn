import { useState } from 'react'
import { inPlay, type Account } from '../shared/account'
import type { Problem } from '../shared/types'
import { askAccounts, useAccount, useAccounts, useMe, useWords } from './account'

/** One sign-in in the browser. The browser decides who it is, so the one who comes can be someone else. */
function useSignIn(onCame: (came: Account, already: boolean) => void) {
  const [waiting, setWaiting] = useState<'browser' | 'copied'>()
  const [problem, setProblem] = useState<Problem>()
  const go = async (copy: boolean) => {
    // While cairn waits, "Copy the address" is about the sign-in that already began.
    const more = !!waiting
    setWaiting(copy ? 'copied' : 'browser')
    setProblem(undefined)
    const answer = await window.cairn.signIn(copy)
    if (more) return
    const all = await askAccounts()
    setWaiting(undefined)
    if (!answer.ok) return answer.problem.kind === 'cancelled' ? undefined : setProblem(answer.problem)
    const came = all.find((a) => a.key === answer.value.account)
    if (came) onCame(came, answer.value.already)
  }
  return { waiting, problem, go }
}

/** `copy`: the user can need another browser window, because this one can be signed in as someone else. */
function Waiting({ on, copy, go }: { on: 'browser' | 'copied'; copy: boolean; go(copy: boolean): void }) {
  return (
    <p role="status">
      {on === 'copied' ? 'The address is on the clipboard. Open it in a private window, and sign in there. cairn waits for it.' : 'Waiting for your browser.'}
      {' '}
      {copy && <><button className="btn-link" onClick={() => go(true)}>Copy the address</button>{' '}</>}
      <button className="btn-link" onClick={() => window.cairn.stopSignIn()}>Stop</button>
    </p>
  )
}

/**
 * Signs in, or signs in again, as the account of this part of the page. The browser asks for the password, so cairn never sees it.
 * `inRow`: the row of an account in Settings, which is always about that account.
 */
export function SignIn({ onDone, inRow = false }: { onDone?(): void; inRow?: boolean }) {
  const account = useAccount()
  const me = useMe()
  const service = useWords()
  const name = me?.user && `@${me.user.username}`
  /** There is another account to mix it up with. */
  const more = inPlay(useAccounts() ?? []).some((a) => a.key !== account)
  const as = more || inRow ? name : undefined
  const [other, setOther] = useState<string>()
  const { waiting, problem, go } = useSignIn((came) => {
    if (came.key === account) return onDone?.()
    // Nobody was signed in, so anyone is welcome. The list is already the one of this person.
    if (me?.state === 'out' && !as) return
    // It went to the folder of its own person. This part of the page stays with the account that it is about.
    setOther(came.user && `This is @${came.user.username}.${name ? ` ${name} must still sign in.` : ''}`)
  })
  return (
    <div className="sign-in">
      {waiting ? <Waiting on={waiting} copy={more || !!other} go={go} /> : (
        <div className="actions">
          <button className="btn" onClick={() => (setOther(undefined), go(false))}>{as ? `Sign in again as ${as}` : `Sign in with ${service.name}`}</button>
          {other && <button className="btn" onClick={() => go(true)}>Copy the address</button>}
        </div>
      )}
      {other && <p className="problem" role="alert">{other} Your browser is signed in as someone else. Copy the address and open it in a private window.</p>}
      {problem && <p className="problem" role="alert">{problem.message}</p>}
    </div>
  )
}

/** The help and its answers come below a button that can be the last thing on the screen. What comes inside the help pushes its buttons down, so then all of the help comes into view. */
const intoView = (part: HTMLElement | null) => (part?.closest('.add-account') ?? part)?.scrollIntoView({ block: 'nearest' })

/** The browser gives the account that it is signed in with. GitLab has no way to choose another one, so cairn says it before the browser opens. */
export function AddAccount() {
  const [open, setOpen] = useState(false)
  const [came, setCame] = useState<{ name: string; already: boolean }>()
  const mine = inPlay(useAccounts() ?? [])
  const service = useWords()
  const here = useAccount()
  const browser = (mine.find((a) => a.key === here) ?? mine[0])?.user
  const { waiting, problem, go } = useSignIn(({ user }, already) => {
    if (user) setCame({ name: `@${user.username}`, already })
    setOpen(already)
  })
  const start = (copy: boolean) => (setCame(undefined), void go(copy))
  return (
    <>
      <button className="btn" aria-expanded={open || !!waiting} disabled={!!waiting} onClick={() => (setOpen(!open), setCame(undefined))}>Add another account</button>
      {(open || waiting) && (
        <div ref={intoView} className="settings-box add-account" role="group" aria-label="Add another account">
          <p>{browser && <>Your browser may still be signed in as <strong>@{browser.username}</strong>. </>}{service.name} shows the name before you allow cairn.</p>
          <p>For another account, copy the address and open it in a private window.</p>
          {came?.already && <p ref={intoView} className="problem" role="alert">This is {came.name}, who is already in cairn. Nothing changed. Copy the address and open it in a private window to sign in as someone else.</p>}
          {waiting ? <Waiting on={waiting} copy go={start} /> : (
            <div className="actions">
              <button className="btn" onClick={() => start(true)}>Copy the address</button>
              <button className="btn" onClick={() => start(false)}>Open in the browser</button>
            </div>
          )}
          {problem && <p ref={intoView} className="problem" role="alert">{problem.message}</p>}
        </div>
      )}
      <p aria-live="polite" className={came && !came.already ? undefined : 'unseen'}>{came && !came.already && <span ref={intoView}>{came.name} is signed in. {mine.length > 1 && 'Your name at the top right says whose list you see. Click it to choose another account.'}</span>}</p>
    </>
  )
}
