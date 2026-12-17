import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { readMarker } from '../shared/body'
import { plainText, parseTree } from '../shared/blocks'
import type { Draft, Note, Person, Problem, Thread } from '../shared/types'
import { Text } from './render'
import { useReview, when } from './review-context'

const colors = ['purple', 'green', 'blue', 'pink', 'brown', 'grey']
export const Avatar = ({ person }: { person: Person }) => (
  <span className="avatar" style={{ background: `var(--avatar-${colors[person.id % colors.length]})` }} aria-hidden>
    {[...person.name][0]?.toUpperCase()}
  </span>
)

/** The words of a comment, without the hidden line of cairn. */
const words = (note: Note) => readMarker(note.body)?.rest ?? note.body

/** The first own words, for a thread that is only one line. */
function firstWords(note: Note) {
  const tree = parseTree(words(note))
  const own = tree.children!.filter((n) => n.type !== 'blockquote')
  return plainText({ type: 'root', children: own.length ? own : tree.children }).replace(/\s+/g, ' ').slice(0, 120)
}

export function ThreadCard({ thread, where, onPoint }: { thread: Thread; where?: string; onPoint?(thread: Thread, on: boolean): void }) {
  const { drafts, begin, resolve, text, snapshot } = useReview()
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  const reply = drafts.find((d) => d.threadId === thread.id)
  const first = thread.notes[0]
  const shown = open || !thread.resolved || !!reply
  const change = async (resolved: boolean) => {
    setBusy(true)
    const problem = await resolve(thread, resolved)
    setBusy(false)
    setProblem(problem)
    if (!problem && resolved) setOpen(false)
  }
  const point = onPoint && { onPointerEnter: () => onPoint(thread, true), onPointerLeave: () => onPoint(thread, false), onFocus: () => onPoint(thread, true), onBlur: () => onPoint(thread, false) }
  return (
    <section className="card thread" data-thread={thread.id} tabIndex={-1} aria-label={`${thread.resolved ? 'Resolved thread' : 'Thread'} of ${first.author.name}${where ? `, ${where}` : ''}`} {...point}>
      {thread.resolved && (
        <button className="one-line" aria-expanded={shown} onClick={() => setOpen(!open)}>
          <Avatar person={first.author} />
          <span className="cut">{firstWords(first)}</span>
          <span className="muted">Resolved · {thread.notes.length}</span>
        </button>
      )}
      {shown && (
        <div className="card-body">
          {where && <p className="muted small">{where}</p>}
          {thread.notes.map((note) => (
            <article key={note.id} className="comment" aria-label={`Comment of ${note.author.name}`}>
              <header>
                <Avatar person={note.author} />
                <strong>{note.author.id === snapshot.me.id ? 'You' : note.author.name}</strong>
                <time className="muted small" dateTime={note.created}>{when(note.created)}</time>
              </header>
              <Text text={words(note)} c={text} />
            </article>
          ))}
          {thread.resolved && thread.resolvedBy && <p className="muted small">Resolved by {thread.resolvedBy}</p>}
          {reply ? (
            <Composer draft={reply} label={`Answer to ${first.author.name}`} />
          ) : (
            <div className="actions">
              <button className="btn-small" onClick={() => begin({ kind: 'reply', threadId: thread.id })}>Answer</button>
              {thread.resolvable && (
                <button className="btn-small" disabled={busy} onClick={() => change(!thread.resolved)}>{thread.resolved ? 'Reopen' : 'Resolve'}</button>
              )}
            </div>
          )}
          {problem && <p className="problem" role="alert">{problem.message}</p>}
        </div>
      )}
    </section>
  )
}

/** A field for a comment that is not sent yet. Every key is stored, so the words are never lost. */
export function Composer({ draft, label, notice, warning, quoteForFile }: {
  draft: Draft
  label: string
  /** What GitLab will do with this comment. The user must know that before sending. */
  notice?: string
  warning?: string
  /** GitLab has no lines here. The comment goes on the whole file, with these words as quote. */
  quoteForFile?: string
}) {
  const { words, write, remove, send, takesFocus } = useReview()
  const [text, setText] = useState(() => words(draft.id))
  const [folded, setFolded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [problem, setProblem] = useState<Problem | undefined>(
    draft.state === 'sending' ? { kind: 'unknown-result', message: 'GitLab did not answer when you sent this. It may have arrived, so cairn looks first before it sends again.' } : undefined,
  )
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const mounted = useRef(true)
  const note = useId()
  useEffect(() => {
    mounted.current = true
    return () => void (mounted.current = false)
  }, [])

  useLayoutEffect(() => {
    if (!takesFocus(draft.id)) return
    setFolded(false)
    // The field can open far from the reader. Then the page goes there, on purpose.
    field.current?.focus({ preventScroll: true })
    box.current?.scrollIntoView({ block: 'nearest' })
  })
  // The field grows with the words.
  useLayoutEffect(() => {
    const f = field.current
    if (!f) return
    f.style.height = 'auto'
    f.style.height = `${f.scrollHeight + 2}px`
  }, [text, folded])

  const type = (value: string) => {
    setText(value)
    setSure(false)
    if (problem?.kind !== 'refused-line') setProblem(undefined)
    void write(draft.id, value).then((p) => p && mounted.current && setProblem({ ...p, message: `This text is not stored on this computer yet. ${p.message}` }))
  }
  const go = async (asFile: boolean) => {
    if (busy || !text.trim()) return
    setBusy(true)
    // On the whole file, the quote is what connects the comment to the text. It is always there.
    const p = (asFile && !draft.quote?.trim() ? await write(draft.id, text, { quote: quoteForFile }) : undefined) ?? (await send(draft.id, asFile))
    if (!mounted.current) return
    setBusy(false)
    setProblem(p)
  }
  const fold = () => {
    const back = box.current?.closest<HTMLElement>('[data-index], [data-thread]')
    if (text.trim()) setFolded(true)
    else remove(draft.id)
    back?.focus({ preventScroll: true })
  }
  const noLines = notice !== undefined
  const refused = problem?.kind === 'refused-line' && !noLines

  if (folded)
    return (
      <div className="composer" ref={box} data-draft={draft.id}>
        <button className="one-line" onClick={() => (setFolded(false), setTimeout(() => field.current?.focus()))}>
          <span className="cut">{text}</span>
          <span className="muted">Not sent</span>
        </button>
      </div>
    )
  return (
    <div className="composer" ref={box} data-draft={draft.id}>
      {draft.quote && <blockquote className="quote">{draft.quote.replace(/\s+/g, ' ').slice(0, 300)}</blockquote>}
      {warning && <p className="warning">{warning}</p>}
      <textarea
        ref={field}
        value={text}
        rows={3}
        readOnly={busy}
        aria-label={label}
        aria-describedby={note}
        placeholder="Write a comment"
        onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            fold()
          } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void go(noLines)
        }}
      />
      <div id={note}>
        {notice && <p className="notice">{notice}</p>}
        {problem && (
          <p className="problem" role="alert">
            {refused ? 'GitLab cannot place a comment on these lines. Your text is safe. You can send it to the whole file. It will then name these lines, and cairn still shows it here.' : problem.message}
          </p>
        )}
      </div>
      <div className="actions">
        <button className="btn-primary" disabled={busy || !text.trim()} onClick={() => go(noLines || refused)}>
          {busy ? 'Sending' : refused ? 'Send to the whole file' : 'Send'}
        </button>
        <button className="btn-small" disabled={busy} onClick={() => (text.trim() && !sure ? setSure(true) : remove(draft.id))}>
          {!text.trim() ? 'Cancel' : sure ? 'Yes, delete this text' : 'Delete text'}
        </button>
      </div>
    </div>
  )
}
