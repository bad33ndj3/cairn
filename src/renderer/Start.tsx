import { createPortal } from 'react-dom'
import { showAccount, useAccount, useCairn } from './account'
import { openSearchAnything } from './SearchAnything'
import { useEffect, useState, type FormEvent } from 'react'
import { linkOf, parseLink } from '../shared/link'
import { shortName } from '../shared/order'
import type { Login, Problem, Recent, Review } from '../shared/types'
import { tellLogin } from './facts'
import { focusFirstRow, forgetOverview, hasList, Overview, storedList } from './Overview'
import { when } from './review-context'

// The words stay when the user comes back to this screen, and when the page starts again as another account.
let typed = sessionStorage.getItem('typed') ?? ''
sessionStorage.removeItem('typed')

export function Start({ onOpen, onMissing, tools, covered }: {
  tools: HTMLDivElement | null
  covered: boolean
  onOpen(review: Review & { note?: number }): void
  /** GitLab does not give this merge request. The whole screen says so. */
  onMissing(link: string): void
}) {
  const cairn = useCairn()
  const [link, setLink] = useState(typed)
  const [recent, setRecent] = useState<Recent[]>()
  const [problem, setProblem] = useState<{ link: string; problem: Problem }>()
  const [busy, setBusy] = useState('')
  const [login, setLogin] = useState<Login>()
  const [said, setSaid] = useState('')
  const [first, setFirst] = useState<string>()
  /** The last list is here before the login is known. It is only stored while there is a login. */
  const [listed, setListed] = useState(hasList)
  const hasLogin = login ? login !== 'out' : listed
  useEffect(() => void storedList.then(() => setListed(hasList())), [])
  useEffect(() => void cairn.login().then((r) => r.ok && setLogin(r.value)), [])
  useEffect(() => void cairn.recent().then((r) => setRecent(r.ok ? r.value : [])), [])
  // The status bar says it on every screen.
  useEffect(() => void (login && tellLogin(login)), [login])

  const open = async (address: string) => {
    if (busy || !address.trim()) return
    setBusy(address)
    setProblem(undefined)
    const answer = await cairn.open(address)
    setBusy('')
    if (!answer.ok) {
      // The login can end while cairn is open.
      if (answer.problem.kind === 'sign-in') setLogin('out')
      if (answer.problem.kind === 'no-access') return onMissing(address)
      return setProblem({ link: address, problem: answer.problem })
    }
    typed = ''
    onOpen(answer.value)
  }
  const signOut = async () => {
    const answer = await cairn.signOut()
    forgetOverview()
    setLogin('out')
    setSaid(answer.ok && answer.value ? 'You are signed out.' : 'You are signed out here, but GitLab did not confirm it. Remove cairn under Applications in your GitLab profile to be sure.')
  }
  const signedIn = (now: Login) => {
    setLogin(now)
    setSaid('')
  }
  return (
    <main className={hasLogin ? 'start home' : 'start'}>
      {/* The band names the app. Signed in, the list is the first thing on the screen. Signed out, the first step of the first run.
          When a merge request asked to sign in again, its banner has the button. */}
      {login === 'out' && problem?.problem.kind !== 'sign-in' && <FirstRun said={said} onDone={signedIn} />}
      {tools && createPortal(
        <form className="home-search" inert={covered}
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            // Words that are not a link open the first merge request that fits them.
            void open(hasLogin && !parseLink(link) && first ? first : link)
          }}
        >
          <label className="band-search">
            <svg viewBox="0 0 24 24" aria-hidden><path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6" /></svg>
            <input
              id="link"
              type="search"
              aria-label="Search, or paste a GitLab link to a merge request"
              value={link}
              autoFocus
              spellCheck={false}
              placeholder="Search, or paste a GitLab link"
              onChange={(event) => setLink((typed = event.target.value))}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown' || !hasLogin) return
                event.preventDefault()
                focusFirstRow()
              }}
            />
          </label>
          {link.trim() ? (
            <button className="band-button band-line" disabled={!!busy}>{busy === link ? 'Opening' : 'Open'}</button>
          ) : (
            <button type="button" className="band-button search-key" aria-label="Search anything" onClick={() => openSearchAnything()}>
              <kbd>{navigator.platform.startsWith('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>
          )}
          {hasLogin && (
            <button type="button" className="band-button" title="Sign out" aria-label="Sign out" onClick={signOut}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M10 4H4v16h6M10 12h11m-5-5 5 5-5 5" /></svg>
            </button>
          )}
        </form>, tools)}
      {problem && <Help problem={problem.problem} again={() => open(problem.link)} onLogin={signedIn} />}
      {hasLogin && <Overview words={link} busy={busy} onOpen={open} onClear={() => setLink((typed = ''))} onFirst={setFirst} onSignedOut={() => setLogin('out')} />}
      <section aria-label="Recently opened" className="recently">
        <h2>Recently opened</h2>
        {recent?.length === 0 && <p className="muted">The merge requests you open will come back here.</p>}
        <ul className="recent">
          {recent?.map((r) => {
            const address = linkOf(r.ref)
            return (
              <li key={address}>
                {/* One line of 40 px, as the rows of the list above. */}
                <button disabled={!!busy} onClick={() => open(address)}>
                  <span className="recent-title" title={r.title}><strong>{r.title} <span className="muted">!{r.ref.iid}</span></strong></span>
                  <span className="muted">{r.ref.host}/{r.ref.project}</span>
                  <span className="muted">{r.files !== undefined && `${r.viewed} of ${r.files} viewed`}</span>
                  <span className="muted">{busy === address ? 'Opening' : `${r.path ? `Last file: ${shortName(r.path).name}. ` : ''}Opened ${when(r.opened)}`}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      {login === 'in-until-quit' && <p className="muted login-notice">This computer cannot store your login safely. So you must sign in again the next time you start cairn.</p>}
    </main>
  )
}

/**
 * The first step of the first run: what cairn does with the login, and the way to sign in. cairn signs in with its own login
 * in the browser (`src/main/oauth.ts`), not with glab. The steps after it are not drawn yet, so the start screen follows as it was.
 */
function FirstRun({ said, onDone }: { said: string; onDone(login: Login): void }) {
  return (
    <section className="first-run" aria-labelledby="first-run-title">
      <h1 id="first-run-title">Connect to GitLab</h1>
      <p>cairn shows your merge requests and sends your comments. It does that as you, with your own login.</p>
      <div className="first-run-login">
        <svg className="settings-icon" viewBox="0 0 24 24" aria-hidden><path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 8v.2M12 11v5" /></svg>
        <span>
          <strong>Sign in on gitlab.com in your browser</strong>
          <span className="muted">cairn opens GitLab's own page. You type your password there, so cairn never sees it.</span>
        </span>
      </div>
      <SignIn onDone={onDone} />
      <p role="status" className={said ? undefined : 'unseen'}>{said}</p>
      <p className="muted">Next: open your first merge request. Projects, theme and text size are in Settings.</p>
    </section>
  )
}

/** The browser asks for the password, so cairn never sees it. */
export function SignIn({ onDone }: { onDone(login: Login): void }) {
  const account = useAccount()
  const [waiting, setWaiting] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const go = async () => {
    setWaiting(true)
    setProblem(undefined)
    const answer = await window.cairn.signIn()
    if (answer.ok && answer.value.account !== account) {
      sessionStorage.setItem('typed', typed)
      return showAccount(answer.value.account)
    }
    setWaiting(false)
    if (answer.ok) onDone(answer.value.login)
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
