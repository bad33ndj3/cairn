import { useEffect, useRef, useState, type ReactNode } from 'react'
import skill from '../../skills/reading-order/SKILL.md?raw'
import { textSizes, themes, type ProjectChoice } from '../shared/settings'
import { inPlay, isIn, type Account } from '../shared/account'
import type { Person, Problem } from '../shared/types'
import { versionText, type Build } from '../shared/version'
import { capital, type Words } from '../shared/words'
import { AccountContext, accountsNow, askAccounts, chosenAccount, useAccount, useAccounts, useCairn, useNamed, useWords } from './account'
import { CopyButton } from './CopyButton'
import { chooseTextSize, chooseTheme, useLook, useStored } from './look'
import { forgetOverview } from './Overview'
import { AddAccount, SignIn } from './SignIn'
import { useTabsOn } from './tabs'

const check = 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7'
const dash = 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8'

/** The build fills this in. */
declare const __BUILD__: Build
const build = versionText(__BUILD__)

/** Every choice on one page. Each change works at once. */
export function Settings({ spot, onBack, onTabs, onLeft }: { spot: { part?: string }; onBack?(): void; onTabs(on: boolean): void; onLeft: OnLeft }) {
  const account = useAccount()
  const service = useWords()
  const named = useNamed()
  const { theme, textSize } = useLook()
  const [fileList, setFileList] = useStored('fileList', ['order', 'tree'])
  const [layout, setLayout] = useStored('layout', ['split', 'unified'])
  const withTabs = useTabsOn()
  const heading = useRef<HTMLHeadingElement>(null)
  // A screen reader hears where it is: the page, or the part that Search anything asked for.
  useEffect(() => (spot.part ? document.querySelector<HTMLElement>(`.settings-part[aria-label="${spot.part}"]`) : heading.current)?.focus(), [spot])
  return (
    <main className="settings">
      {onBack && <div><button className="btn" onClick={onBack}>Back to the review</button></div>}
      <h1 ref={heading} tabIndex={-1}>Settings</h1>
      <Part title="Theme" note="Changes colours only. The layout stays the same.">
        <div className="theme-cards" role="group" aria-label="Theme">
          {[themes[2], themes[0], themes[1]].map((t) => (
            <button key={t.id} className="theme-card" aria-pressed={theme === t.id} onClick={() => chooseTheme(t.id)}>
              {/* The tokens of that theme, on this element only. */}
              <span className="theme-preview" data-theme={t.id} aria-hidden>
                <span className="theme-band">worker.go</span>
                <span>42  if !ok {'{'}</span>
                <span className="theme-removed">43 − log.Error("dropped")</span>
                <span className="theme-added">43 + q.MarkDead(ctx, d)</span>
              </span>
              <strong>{t.name}</strong>
              <span className="muted">{t.note}</span>
            </button>
          ))}
        </div>
      </Part>
      <Part title="Text size" note="For all text, also code and comments.">
        <div className="seg" role="group" aria-label="Text size">
          {textSizes.map((s) => <button key={s.id} aria-pressed={textSize === s.id} onClick={() => chooseTextSize(s.id)}>{s.name}</button>)}
        </div>
        <p className="settings-box text-example">The system SHALL attempt to deliver a webhook at most 8 times.</p>
      </Part>
      <Part title="Open files in" note="You can switch at any time while reviewing.">
        <div className="seg" role="group" aria-label="Open files in">
          <button aria-pressed={fileList === 'order'} onClick={() => setFileList('order')}>Reading order</button>
          <button aria-pressed={fileList === 'tree'} onClick={() => setFileList('tree')}>File tree</button>
        </div>
      </Part>
      <Part title="Code changes" note="Old and new next to each other, or below each other.">
        <div className="seg" role="group" aria-label="Code changes">
          <button aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>Side by side</button>
          <button aria-pressed={layout === 'unified'} onClick={() => setLayout('unified')}>Inline</button>
        </div>
      </Part>
      <Part title="Accounts" note={`The code of your last ${service.thing}s stays on this computer after you sign out.`}><Accounts onLeft={onLeft} /></Part>
      <Part title="Projects" note={named ? `${capital(service.thing)}s from these projects show up in the list of ${named}.` : `${capital(service.thing)}s from these projects show up in your list.`}><Projects key={account} /></Part>
      <Part title="Reading order from your agent"><Skill /></Part>
      <Part title="Experimental" note="Ideas that we try out. They can change or go away.">
        <label className="experiment">
          <input type="checkbox" checked={withTabs} onChange={(event) => onTabs(event.target.checked)} />
          <span><strong>Tabs for {service.thing}s</strong><span className="muted">Every {service.thing} that you open gets a tab at the top, until you close it.</span></span>
        </label>
      </Part>
      <Part title="Version">
        <div><strong>{build.name}</strong><p className="muted">{build.note}</p></div>
        <button className="btn" onClick={() => window.cairn.checkForUpdates()}>Check for updates</button>
      </Part>
    </main>
  )
}

function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="settings-part" aria-label={title} tabIndex={-1}>
      <div>
        <h2>{title}</h2>
        {note && <p className="muted">{note}</p>}
      </div>
      <div className="settings-choice">{children}</div>
    </section>
  )
}

const Icon = ({ d, className }: { d: string; className?: string }) => (
  <svg className={`settings-icon${className ? ' ' + className : ''}`} viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>
)

/** Every account of this computer, also one that the user signed out. This is the only place to sign out. */
/** An account was signed out or removed. */
type OnLeft = (account: Account['key']) => void

function Accounts({ onLeft }: { onLeft: OnLeft }) {
  const all = useAccounts()
  const [gone, setGone] = useState<Gone>()
  if (!all) return null
  const known = all.filter((a) => a.user || isIn(a))
  return (
    <>
      {gone && !known.some((a) => a.user?.id === gone.user.id) && <p key={gone.words} role="status" tabIndex={-1} ref={takeFocus}>{gone.words}</p>}
      {(known.length ? known : all).map((account) => <AccountContext key={account.key} value={account.key}><AccountRow account={account} onGone={setGone} onLeft={onLeft} /></AccountContext>)}
      {!!known.length && <AddAccount />}
    </>
  )
}

/** The words about a removal also stand outside the row, for when the row is gone: the account is removed, or a full disk keeps cairn from reading it. */
type Gone = { user: Person; words: string }
const takeFocus = (element: HTMLElement | null) => element?.focus()
/** Signing out or removing the account of the list gives the list to another one. */
const listMoved = (before: string, key: string) => {
  const next = accountsNow().find((a) => a.key === chosenAccount())
  return before === key && next?.user && next.key !== key ? ` The list is now of @${next.user.username}.` : ''
}
/** cairn could not read the login that it had to end, or GitLab did not answer. */
const notTold = ({ name }: Words) => `${name} was not told, or did not confirm it. Remove cairn under Applications in your ${name} profile to be sure.`

const leftHere = (n: number) => `${n === 1 ? '1 text that you did not send stays' : `${n} texts that you did not send stay`} on this computer until you sign in again.`

/** cairn signs in with its own login in the browser. It never shows the token. */
function AccountRow({ account, onGone, onLeft }: { account: Account; onGone(gone: Gone): void; onLeft: OnLeft }) {
  const cairn = useCairn()
  const { key, host, user, state, unsent } = account
  const service = useWords()
  const [checking, setChecking] = useState(false)
  const [answer, setAnswer] = useState<{ person?: Person; problem?: Problem }>()
  const [said, setSaid] = useState('')
  const [leaving, setLeaving] = useState(false)
  const checkNow = async () => {
    setChecking(true)
    setAnswer(undefined)
    const r = await cairn.checkConnection()
    setChecking(false)
    setAnswer(r.ok ? { person: r.value } : { problem: r.problem })
  }
  const signOut = async () => {
    const before = chosenAccount()
    setLeaving(true)
    setAnswer(undefined)
    const r = await cairn.signOut()
    forgetOverview(key)
    await askAccounts()
    setLeaving(false)
    // Then nobody knows whether the login is gone. The list says it, and both kinds of row show what went wrong.
    if (!r.ok) return setAnswer({ problem: r.problem })
    onLeft(key)
    const who = inPlay(accountsNow()).length ? `@${user?.username} is` : 'You are'
    const list = listMoved(before, key)
    setSaid(r.value ? `${who} signed out.${list}` : `${who} signed out here. ${notTold(service)}${list}`)
  }
  const name = user ? `@${user.username}` : service.name
  if (!isIn(account)) {
    return (
      <div className="settings-box account" role="group" aria-label={name}>
        <Icon d={dash} />
        <div className="account-words">
          <strong>{name}</strong>
          <span className="muted">{host}, {state === 'ended' ? 'the login has ended' : 'not signed in'}. Your browser opens to sign in; cairn never sees your password.</span>
          {/* A check of the connection can find that the login ended. Then this row is the place of its answer. */}
          <p role="status">{said || answer?.problem?.message}</p>
          <SignIn inRow onDone={() => (setSaid(''), setAnswer(undefined))} />
          {unsent > 0 && <span className="muted">{leftHere(unsent)}</span>}
          {user && <RemoveAccount key={user.id} account={account} user={user} onGone={onGone} onLeft={onLeft} />}
        </div>
      </div>
    )
  }
  return (
    <div className="settings-box account" role="group" aria-label={name}>
      <Icon d={check} className="ok" />
      <div className="account-words">
        <strong>{name}</strong>
        <span className="muted">{host}, signed in{state === 'in-until-quit' && ' until cairn stops'}. Uses cairn's own login in your browser.</span>
        <p role="status" className={answer?.problem ? 'problem' : undefined}>
          {answer?.person && `The connection works. Signed in as ${answer.person.name}${answer.person.username ? ` (@${answer.person.username})` : ''}.`}
          {answer?.problem?.message}
        </p>
        <div className="sign-out">
          <button className="btn-small" disabled={leaving} onClick={signOut}>{leaving ? 'Signing out…' : 'Sign out'}</button>
          {unsent > 0 && <span className="muted">{leftHere(unsent)}</span>}
        </div>
        {user && <RemoveAccount key={user.id} account={account} user={user} onGone={onGone} onLeft={onLeft} />}
      </div>
      <button className="btn" disabled={checking} onClick={checkNow}>{checking ? 'Checking…' : 'Check connection'}</button>
    </div>
  )
}

/** Removes what cairn stored of one account, after a question. The question always has the number of texts of now, and main refuses when there are more. */
function RemoveAccount({ account: { key, unsent, damaged }, user, onGone, onLeft }: { account: Account; user: Person; onGone(gone: Gone): void; onLeft: OnLeft }) {
  const [asking, setAsking] = useState(false)
  const service = useWords()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const opener = useRef<HTMLButtonElement>(null)
  const name = `@${user.username}`
  const ask = async () => {
    setProblem(undefined)
    await askAccounts()
    setAsking(true)
  }
  const remove = async () => {
    const before = chosenAccount()
    setBusy(true)
    setProblem(undefined)
    const r = await window.cairn.removeAccount(key, unsent)
    if (r.ok) {
      forgetOverview(key)
      onLeft(key)
    }
    await askAccounts()
    setBusy(false)
    if (!r.ok) {
      onGone({ user, words: r.problem.message })
      return setProblem(r.problem)
    }
    const { told, gone } = r.value
    const words = [
      gone ? `Everything of ${name} is removed from this computer${damaged ? ', except what is in the damaged files' : ''}.` : `${name} is gone from cairn, but some of its files are still on the disk. cairn removes them at the next start.`,
      ...(told ? [] : [notTold(service)]),
    ].join(' ')
    onGone({ user, words: words + listMoved(before, key) })
  }
  return (
    <>
      <button ref={opener} className="btn-small remove-account" aria-expanded={asking} disabled={busy} onClick={ask}>Remove everything of this account</button>
      {asking && (
        <div className="remove-question" role="group" aria-label={`Remove everything of ${name}`}>
          <p><strong>Remove everything of {name} from this computer?</strong></p>
          <p>cairn signs out, and removes the code, the pictures and what you viewed.{unsent > 0 && ` ${unsent === 1 ? '1 text that you did not send goes' : `${unsent} texts that you did not send go`} too.`}</p>
          {damaged && <><p>These damaged files stay. cairn cannot read them, so texts of another account can be in them. Texts and code of {name} can be in them too.</p><ul className="paths">{damaged.map((path) => <li key={path}><code>{path}</code></li>)}</ul></>}
          <p className="muted">This cannot be undone. What you sent stays in {service.name}.</p>
          {problem && <p className="problem" role="alert">{problem.message}</p>}
          <div className="actions">
            <button className="btn" disabled={busy} onClick={remove}>{busy ? 'Removing…' : 'Remove everything'}</button>
            <button className="btn" autoFocus disabled={busy} onClick={() => (setAsking(false), opener.current?.focus())}>Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}

/** The projects of the last list. One that is off leaves the list at the next check. */
function Projects() {
  const cairn = useCairn()
  const [projects, setProjects] = useState<ProjectChoice[]>()
  const service = useWords()
  const [problem, setProblem] = useState<Problem>()
  useEffect(() => void cairn.projects().then((r) => (r.ok ? setProjects(r.value) : setProblem(r.problem))), [])
  const turn = async (name: string, on: boolean) => {
    setProjects((all) => all?.map((p) => (p.name === name ? { ...p, on } : p)))
    const r = await cairn.chooseProject(name, on)
    if (r.ok) setProjects(r.value)
    else setProblem(r.problem)
  }
  if (problem) return <p className="problem" role="alert">{problem.message}</p>
  if (!projects) return null
  if (!projects.length) return <p className="muted">Your projects show up here after the first check of your {service.thing}s.</p>
  return (
    <ul className="settings-box projects">
      {projects.map((p) => (
        <li key={p.name}>
          <label>
            <input type="checkbox" checked={p.on} onChange={(event) => void turn(p.name, event.target.checked)} />
            <span className="project-name">{p.name}</span>
            <span className="muted count">{p.open} open</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

/** The skill is text for the agent of the author. cairn only reads what it writes. */
function Skill() {
  const service = useWords()
  const [said, setSaid] = useState('')
  const copy = async (text: string, words: string) => {
    setSaid('')
    const { ok } = await window.cairn.copy(text)
    setSaid(ok ? words : 'cairn could not copy it.')
    return ok
  }
  return (
    <>
      <p className="settings-read">cairn does not use AI itself. This skill teaches your coding agent to add a reading order to the {service.thing} description. Reviewers then see where to start and what is risky.</p>
      <CopyButton className="btn" name="Copy skill" label="Copy skill" text={skill} said="The skill is on the clipboard." copy={copy} />
      <p className="muted">An optional local checker is available in <code>skills/reading-order</code> of the cairn repository.</p>
      <p className="unseen" role="status">{said}</p>
    </>
  )
}
