import { useEffect, useState, type FormEvent } from 'react'
import { linkOf, parseLink } from '../shared/link'
import { shortName } from '../shared/order'
import type { Login, Problem, Recent, Review } from '../shared/types'
import { Overview } from './Overview'
import { when } from './review-context'

// The words stay when the user comes back to this screen.
let typed = ''

export function Start({ onOpen }: { onOpen(review: Review & { note?: number }): void }) {
  const [link, setLink] = useState(typed)
  const [recent, setRecent] = useState<Recent[]>()
  const [problem, setProblem] = useState<{ link: string; problem: Problem }>()
  const [busy, setBusy] = useState('')
  const [login, setLogin] = useState<Login>()
  const [said, setSaid] = useState('')
  const [first, setFirst] = useState<string>()
  const hasLogin = !!login && login !== 'out'
  useEffect(() => void window.cairn.login().then((r) => r.ok && setLogin(r.value)), [])
  useEffect(() => void window.cairn.recent().then((r) => setRecent(r.ok ? r.value : [])), [])

  const open = async (address: string) => {
    if (busy || !address.trim()) return
    setBusy(address)
    setProblem(undefined)
    const answer = await window.cairn.open(address)
    setBusy('')
    if (!answer.ok) {
      // The login can end while cairn is open.
      if (answer.problem.kind === 'sign-in') setLogin('out')
      return setProblem({ link: address, problem: answer.problem })
    }
    typed = ''
    onOpen(answer.value)
  }
  const signOut = async () => {
    const answer = await window.cairn.signOut()
    setLogin('out')
    setSaid(answer.ok && answer.value ? 'You are signed out.' : 'You are signed out here, but GitLab did not confirm it. Remove cairn under Applications in your GitLab profile to be sure.')
  }
  const signedIn = (now: Login) => {
    setLogin(now)
    setSaid('')
  }
  return (
    <main className="start">
      <h1>cairn</h1>
      <p className="muted">Read and discuss the documents of a merge request.</p>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          // Words that are not a link open the first merge request that fits them.
          void open(hasLogin && !parseLink(link) && first ? first : link)
        }}
      >
        <label htmlFor="link">{hasLogin ? 'Search, or paste a link to a merge request' : 'Link to a merge request in GitLab'}</label>
        <div className="field">
          <input
            id="link"
            type="text"
            value={link}
            autoFocus
            spellCheck={false}
            placeholder="https://gitlab.com/group/project/-/merge_requests/1"
            onChange={(event) => setLink((typed = event.target.value))}
          />
          <button className="btn-primary" disabled={!!busy || !link.trim()}>{busy === link && busy ? 'Opening' : 'Open'}</button>
        </div>
      </form>
      {problem && <Help problem={problem.problem} again={() => open(problem.link)} onLogin={signedIn} />}
      {hasLogin && <Overview words={link} busy={busy} onOpen={open} onClear={() => setLink((typed = ''))} onFirst={setFirst} onSignedOut={() => setLogin('out')} />}
      {login && !(login === 'out' && problem?.problem.kind === 'sign-in') && (
        <section className="login" aria-label="Your login on gitlab.com">
          {login !== 'out' ? (
            <p>
              Signed in to gitlab.com. <button className="btn-link" onClick={signOut}>Sign out</button>
            </p>
          ) : (
            <>
              <p>Sign in to read and comment on gitlab.com. Your browser opens for it.</p>
              <SignIn onDone={signedIn} />
            </>
          )}
          {login === 'in-until-quit' && <p className="muted">This computer cannot store your login safely. So you must sign in again the next time you start cairn.</p>}
          <p role="status">{said}</p>
        </section>
      )}
      <section aria-label="Recently opened">
        <h2>Recently opened</h2>
        {recent?.length === 0 && <p className="muted">The merge requests you open will come back here.</p>}
        <ul className="recent">
          {recent?.map((r) => {
            const address = linkOf(r.ref)
            return (
              <li key={address}>
                <button disabled={!!busy} onClick={() => open(address)}>
                  <span className="recent-title"><strong>{r.title} <span className="muted">!{r.ref.iid}</span></strong>{r.files !== undefined && <span className="muted">{r.viewed} of {r.files} viewed</span>}</span>
                  <span className="muted small">{r.ref.host}/{r.ref.project}</span>
                  <span className="muted small">{busy === address ? 'Opening' : `${r.path ? `Last file: ${shortName(r.path).name}. ` : ''}Opened ${when(r.opened)}`}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}

/** The browser asks for the password, so cairn never sees it. */
function SignIn({ onDone }: { onDone(login: Login): void }) {
  const [waiting, setWaiting] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const go = async () => {
    setWaiting(true)
    setProblem(undefined)
    const answer = await window.cairn.signIn()
    setWaiting(false)
    if (answer.ok) onDone(answer.value)
    else if (answer.problem.kind !== 'cancelled') setProblem(answer.problem)
  }
  return (
    <div className="sign-in">
      {waiting ? (
        <p role="status">Waiting for your browser. <button className="btn-link" onClick={() => window.cairn.stopSignIn()}>Stop</button></p>
      ) : (
        <button className="btn" onClick={go}>Sign in with GitLab</button>
      )}
      {problem && <p className="problem" role="alert">{problem.message}</p>}
    </div>
  )
}

/** What happened, and what the user can do about it. */
export function Help({ problem, again, onLogin }: { problem: Problem; again(): void; onLogin?(login: Login): void }) {
  const { kind, message } = problem
  return (
    <div className="banner banner-danger" role="alert">
      {kind === 'sign-in' ? (
        <div>
          <p><strong>{message}</strong></p>
          <SignIn
            onDone={(login) => {
              onLogin?.(login)
              again()
            }}
          />
        </div>
      ) : (
        <p>{message}</p>
      )}
      {/* Trying again changes nothing for a wrong link or another server. */}
      {!['bad-link', 'other-server', 'sign-in'].includes(kind) && <button className="btn" onClick={again}>Try again</button>}
    </div>
  )
}
