import { createPortal } from 'react-dom'
import { isIn } from '../shared/account'
import { chosenAccount, useAccount, useCairn, useMe, useWords } from './account'
import { openSearchAnything } from './SearchAnything'
import { useEffect, useState, type FormEvent } from 'react'
import { linkOf, parseLink } from '../shared/link'
import { shortName } from '../shared/order'
import type { Problem, Recent, Review } from '../shared/types'
import { focusFirstRow, listOf, Overview } from './Overview'
import { when } from './review-context'
import { SignIn } from './SignIn'
import { addTab, staysHere, useTabsOn } from './tabs'

// The words stay when the user comes back to this screen, also as another account.
let typed = ''

export function Start({ onOpen, onMissing, asks, tools, covered }: {
  tools: HTMLDivElement | null
  covered: boolean
  /** The user asks for a merge request. It gives a question for after the answer: is this still what the user asked for last? */
  asks(): () => boolean
  onOpen(review: Review & { note?: number }): void
  /** GitLab does not give this merge request. The whole screen says so. */
  onMissing(link: string): void
}) {
  const account = useAccount()
  const cairn = useCairn()
  const me = useMe()
  const service = useWords()
  /** With tabs the band has no room for the field, so it stands above the list. */
  const withTabs = useTabsOn()
  const [above, setAbove] = useState<HTMLDivElement | null>(null)
  const place = withTabs ? above : tools
  const [link, setLink] = useState(typed)
  const [recent, setRecent] = useState<Recent[]>()
  const [problem, setProblem] = useState<{ link: string; problem: Problem }>()
  const [busy, setBusy] = useState('')
  const [first, setFirst] = useState<string>()
  /** The last list is here before the login is known. It is only stored while there is a login. */
  const list = listOf(account)
  const [ready, setReady] = useState(list.ready)
  const hasLogin = me ? isIn(me) : ready && !!list.last
  useEffect(() => void list.asked.then(() => setReady(true)), [])
  useEffect(() => void cairn.recent().then((r) => setRecent(r.ok ? r.value : [])), [])

  const open = async (address: string) => {
    if (busy || !address.trim()) return
    setBusy(address)
    setProblem(undefined)
    const still = asks()
    const answer = await cairn.open(address)
    // The user chose another account in the meantime. The link is still in the field.
    if (chosenAccount() !== account) return
    setBusy('')
    if (!still()) return answer.ok ? addTab({ account, ref: answer.value.snapshot.ref, title: answer.value.snapshot.title }) : undefined
    if (!answer.ok) {
      if (answer.problem.kind === 'no-access') return onMissing(address)
      return setProblem({ link: address, problem: answer.problem })
    }
    typed = ''
    onOpen(answer.value)
  }
  return (
    <main className={hasLogin ? 'start home' : 'start'}>
      {/* The band names the app. Signed in, the list is the first thing on the screen. Signed out, the first step of the first run.
          When a merge request asked to sign in again, its banner has the button. */}
      {me && !isIn(me) && problem?.problem.kind !== 'sign-in' && <FirstRun said={!me.user ? '' : me.state === 'out' ? 'You are signed out.' : `Your login on ${me.host} has ended.`} />}
      {withTabs && <div className="list-search" ref={setAbove} />}
      {place && createPortal(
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
              aria-label={`Search, or paste a link to a ${service.thing}`}
              value={link}
              autoFocus
              spellCheck={false}
              placeholder="Search, or paste a link"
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
        </form>, place)}
      {problem && <Help problem={problem.problem} again={() => open(problem.link)} />}
      {hasLogin && ready && <Overview words={link} busy={busy} onOpen={open} onClear={() => setLink((typed = ''))} onFirst={setFirst} />}
      <section aria-label="Recently opened" className="recently">
        <h2>Recently opened</h2>
        {recent?.length === 0 && <p className="muted">The {service.thing}s you open will come back here.</p>}
        <ul className="recent">
          {recent?.map((r) => {
            const address = linkOf(r.ref)
            const tab = () => addTab({ account, ref: r.ref, title: r.title })
            return (
              <li key={address}>
                {/* One line of 40 px, as the rows of the list above. */}
                <button disabled={!!busy} onClick={(event) => (staysHere(event) ? tab() : void open(address))} onAuxClick={(event) => staysHere(event) && tab()}>
                  <span className="recent-title" title={r.title}><strong>{r.title} <span className="muted">{service.sign}{r.ref.iid}</span></strong></span>
                  <span className="muted">{r.ref.host}/{r.ref.project}</span>
                  <span className="muted">{r.files !== undefined && `${r.viewed} of ${r.files} viewed`}</span>
                  <span className="muted">{busy === address ? 'Opening' : `${r.path ? `Last file: ${shortName(r.path).name}. ` : ''}Opened ${when(r.opened)}`}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      {me?.state === 'in-until-quit' && <p className="muted login-notice">This computer cannot store your login safely. So you must sign in again the next time you start cairn.</p>}
    </main>
  )
}

/**
 * The first step of the first run: what cairn does with the login, and the way to sign in. cairn signs in with its own login
 * in the browser (`src/main/oauth.ts`), not with glab. The steps after it are not drawn yet, so the start screen follows as it was.
 */
function FirstRun({ said }: { said: string }) {
  const service = useWords()
  return (
    <section className="first-run" aria-labelledby="first-run-title">
      <h1 id="first-run-title">Connect to {service.name}</h1>
      <p>cairn shows your {service.thing}s and sends your comments. It does that as you, with your own login.</p>
      <div className="first-run-login">
        <svg className="settings-icon" viewBox="0 0 24 24" aria-hidden><path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 8v.2M12 11v5" /></svg>
        <span>
          <strong>Sign in on gitlab.com in your browser</strong>
          <span className="muted">cairn opens {service.name}'s own page. You type your password there, so cairn never sees it.</span>
        </span>
      </div>
      <SignIn />
      <p role="status" className={said ? undefined : 'unseen'}>{said}</p>
      <p className="muted">Next: open your first {service.thing}. Projects, theme and text size are in Settings.</p>
    </section>
  )
}

/** What happened, and what the user can do about it. */
export function Help({ problem, again }: { problem: Problem; again(): void }) {
  const { kind, message } = problem
  return (
    <div className="banner banner-danger" role="alert">
      {kind === 'sign-in' ? (
        <div>
          <p><strong>{message}</strong></p>
          <SignIn onDone={again} />
        </div>
      ) : (
        <p>{message}</p>
      )}
      {/* Trying again changes nothing for a wrong link or another server. */}
      {!['bad-link', 'other-server', 'sign-in'].includes(kind) && <button className="btn" onClick={again}>Try again</button>}
    </div>
  )
}
