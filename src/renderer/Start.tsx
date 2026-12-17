import { useEffect, useState, type FormEvent } from 'react'
import { linkOf } from '../shared/link'
import { shortName } from '../shared/order'
import type { Problem, Recent, Review } from '../shared/types'
import { when } from './review-context'

// The words stay when the user comes back to this screen.
let typed = ''

export function Start({ onOpen }: { onOpen(review: Review & { note?: number }): void }) {
  const [link, setLink] = useState(typed)
  const [recent, setRecent] = useState<Recent[]>()
  const [problem, setProblem] = useState<{ link: string; problem: Problem }>()
  const [busy, setBusy] = useState('')
  useEffect(() => void window.cairn.recent().then((r) => setRecent(r.ok ? r.value : [])), [])

  const open = async (address: string) => {
    if (busy || !address.trim()) return
    setBusy(address)
    setProblem(undefined)
    const answer = await window.cairn.open(address)
    setBusy('')
    if (!answer.ok) return setProblem({ link: address, problem: answer.problem })
    typed = ''
    onOpen(answer.value)
  }
  return (
    <main className="start">
      <h1>cairn</h1>
      <p className="muted">Read and discuss the documents of a merge request.</p>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          void open(link)
        }}
      >
        <label htmlFor="link">Link to a merge request in GitLab</label>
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
      {problem && <Help problem={problem.problem} again={() => open(problem.link)} />}
      <section aria-label="Recently opened">
        <h2>Recently opened</h2>
        {recent?.length === 0 && <p className="muted">The merge requests you open will come back here.</p>}
        <ul className="recent">
          {recent?.map((r) => {
            const address = linkOf(r.ref)
            return (
              <li key={address}>
                <button disabled={!!busy} onClick={() => open(address)}>
                  <strong>{r.title} <span className="muted">!{r.ref.iid}</span></strong>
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

/** What happened, and what the user can do about it. */
export function Help({ problem, again }: { problem: Problem; again(): void }) {
  const { kind, message, host } = problem
  return (
    <div className="banner banner-danger" role="alert">
      {kind === 'not-installed' ? (
        <div>
          <p><strong>cairn needs the program glab to talk to GitLab, and cannot find it.</strong></p>
          <p>Install it with <code>brew install glab</code>, and sign in with <code>glab auth login{host && ` --hostname ${host}`}</code>.</p>
          <p><button className="btn-link" onClick={() => window.cairn.openLink('https://docs.gitlab.com/cli/#install-the-cli')}>Other ways to install glab</button></p>
        </div>
      ) : kind === 'no-login' ? (
        <div>
          <p><strong>{message}</strong></p>
          <p>Sign in with this command in a terminal: <code>glab auth login --hostname {host}</code></p>
        </div>
      ) : (
        <p>{message}</p>
      )}
      {kind !== 'bad-link' && <button className="btn" onClick={again}>{kind === 'not-installed' || kind === 'no-login' ? 'Check again' : 'Try again'}</button>}
    </div>
  )
}
