import { memo, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { noteLinkOf } from '../shared/link'
import { patchLines, threadDiff } from '../shared/thread-diff'
import { readMarker } from '../shared/body'
import { plainText, parseTree } from '../shared/blocks'
import { nameOf as nameOfVersion, onOtherOldText } from '../shared/refs'
import { hasRange } from '../shared/threads'
import type { ChangedFile, Draft, Happened as What, Note, Person, Problem, Thread } from '../shared/types'
import { useCairn, useNamed, useWords } from './account'
import { useFace } from './faces'
import { commentWords, holds } from './page-search'
import { NearContext } from './near'
import { Text } from './render'
import { CopyButton } from './CopyButton'
import { lineName, NoteContext, useLive, useLivePart, useReview, when } from './review-context'
import { Happened } from './Since'
import { inTurn } from './turns'

const colors = ['purple', 'green', 'blue', 'pink', 'brown', 'grey']
/** The picture of a person, or a letter while there is none. The name stands beside it. */
export function Avatar({ person }: { person: Person }) {
  const picture = useFace(person.id)
  if (picture) return <span className="avatar" aria-hidden><img src={picture} alt="" decoding="sync" draggable={false} /></span>
  return (
    <span className="avatar" style={{ background: `var(--avatar-${colors[person.id % colors.length]})` }} aria-hidden>
      {[...person.name][0]?.toUpperCase()}
    </span>
  )
}

/** The words of a comment, without the hidden line of cairn. */
const ownWords = (body: string) => readMarker(body)?.rest ?? body

const wordsOf = new WeakMap<Thread, string>()
/** All words of a thread, for the search. */
export function threadWords(thread: Thread, me: number) {
  const known = wordsOf.get(thread) ?? thread.notes.map((n) => commentWords(n.author.id === me ? 'You' : n.author.name, ownWords(n.body))).join('\n')
  wordsOf.set(thread, known)
  return known
}
/** The words of a pending comment, or of a field. */
export const draftWords = (draft: Draft, words: string) => (draft.pending ? plainText(parseTree(ownWords(words))) : words)

/** The words of a comment as they were written, which costs no time. Only for one with a script it leaves that out, as on the card. */
const rawWords = (body: string) => (/<\/script/i.test(body) ? plainText(parseTree(body)) : body)

/** The first own words, for a thread that is only one line. */
function firstWords(note: Note) {
  const tree = parseTree(ownWords(note.body))
  const own = tree.children!.filter((n) => n.type !== 'blockquote')
  return plainText({ type: 'root', children: own.length ? own : tree.children }).replace(/\s+/g, ' ').slice(0, 120)
}

const patches = new WeakMap<ChangedFile, ReturnType<typeof patchLines>>()
const patchOf = (file: ChangedFile) => {
  const known = patches.get(file) ?? patchLines(file.diff)
  patches.set(file, known)
  return known
}

type CardProps = {
  thread: Thread
  where?: string
  onPoint?(thread: Thread, on: boolean): void
  /** The card shows the lines of this file that it is about, and a field to answer. */
  lines?: ChangedFile
}
const nameOf = (thread: Thread, where?: string) => `${thread.resolved ? 'Resolved thread' : 'Thread'} of ${thread.notes[0].author.name}${where ? `, ${where}` : ''}`

/** A thread. In a long list it is drawn when it comes near the screen. It draws again only when its own thread, its own answers or the version changed. */
export const ThreadCard = memo((props: CardProps) => {
  const near = useContext(NearContext)
  const { thread } = props
  const own = useLivePart((r) => r.answersIn(thread.id).length > 0)
  const [drawn, setDrawn] = useState(() => near?.does !== 'draw' || near.first(thread.id))
  const focused = useRef(false)
  useLayoutEffect(() => {
    // The card took the place of an element with the focus.
    if (drawn && focused.current) document.querySelector<HTMLElement>(`[data-thread="${CSS.escape(thread.id)}"]`)?.focus({ preventScroll: true })
    focused.current = false
  }, [drawn])
  if (drawn || own) return <Card {...props} />
  return <Later {...props} onDraw={(focus) => (focused.current = focus, setDrawn(true))} />
})

/** The place of a card that is not drawn yet. A screen reader finds its name and words, and a link and the search find the card. */
function Later({ thread, where, onDraw }: CardProps & { onDraw(focused: boolean): void }) {
  const near = useContext(NearContext)!
  const box = useRef<HTMLElement>(null)
  const draw = useRef(onDraw)
  draw.current = onDraw
  useEffect(() => {
    const element = box.current!
    const go = () => draw.current(document.activeElement === element)
    element.addEventListener('cairn-draw', go)
    element.addEventListener('focus', go)
    const stop = near.watch(element, go)
    return () => {
      stop()
      element.removeEventListener('cairn-draw', go)
      element.removeEventListener('focus', go)
    }
  }, [near])
  return (
    <section ref={box} className={`card thread later${thread.resolved ? ' folded' : ''}`} data-thread={thread.id} data-later tabIndex={-1} aria-label={nameOf(thread, where)}>
      {thread.notes.map((note) => <p key={note.id}>{note.author.name}: {rawWords(ownWords(note.body))}</p>)}
    </section>
  )
}

function Card({ thread, where, onPoint, lines }: CardProps) {
  const cairn = useCairn()
  const live = useLive()
  const answers = useLivePart((r) => r.answersIn(thread.id))
  const text = useLivePart((r) => r.text)
  const head = useLivePart((r) => r.snapshot.refs.head)
  const base = useLivePart((r) => r.snapshot.refs.base)
  const me = useLivePart((r) => r.snapshot.me)
  const ref = useLivePart((r) => r.snapshot.ref)
  const { place } = thread
  const begin = () => live.now().begin({ kind: 'reply', threadId: thread.id })
  const wanted = useContext(NoteContext)
  const [open, setOpen] = useState(() => thread.notes.some((n) => n.id === wanted))
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  // Somebody else can resolve it while the user reads it. Then it does not close by itself.
  const [was, setWas] = useState(thread.resolved)
  if (was !== thread.resolved) {
    setWas(thread.resolved)
    if (thread.resolved && thread.resolvedBy !== me.name) setOpen(true)
  }
  const first = thread.notes[0]
  const shown = open || !thread.resolved || answers.length > 0
  // GitLab moves a thread along while its line is the same. Of more lines it only looks at the last one.
  const ask = place?.type === 'text' && (place.head !== head || onOtherOldText(place, { head, base }) || hasRange(place))
  const version = `${nameOfVersion({ head, base })} ${place?.head} ${place?.base}`
  const [answer, setAnswer] = useState<{ version: string; what: What | null }>()
  // After another target branch this card stays, and an answer about the version before can name another line.
  const what = answer?.version === version ? answer.what : undefined
  const moved = what?.old
  const excerpt = useMemo(() => lines && place && threadDiff(patchOf(lines), moved ? { ...place, ...moved, base } : place, { head, base }), [lines, place, head, base, moved])
  const at = lines && moved ? lineName(moved.start, moved.end) : where
  // In a page with many threads, only the ones near the screen ask.
  const near = useContext(NearContext)
  const box = useRef<HTMLElement>(null)
  const [close, setClose] = useState(near?.does !== 'ask')
  useEffect(() => (close || !near ? undefined : near.watch(box.current!, () => setClose(true))), [near, close])
  useEffect(() => {
    let here = true
    const leave = ask && shown && close
      ? inTurn(() => cairn.happened(live.now().snapshot.ref, live.now().snapshot.refs, thread.id, open).then((a) => here && setAnswer({ version, what: a.ok ? a.value : null })), open)
      : undefined
    return () => {
      here = false
      leave?.()
    }
  }, [thread.id, version, ask && shown && close])
  const same = place?.type === 'text' && !thread.resolved && (!ask || what?.kind === 'same')
  const change = async (resolved: boolean) => {
    setBusy(true)
    const problem = await live.now().resolve(thread, resolved)
    setBusy(false)
    setProblem(problem)
    if (!problem && resolved) setOpen(false)
  }
  const point = onPoint && { onPointerEnter: () => onPoint(thread, true), onPointerLeave: () => onPoint(thread, false), onFocus: () => onPoint(thread, true), onBlur: () => onPoint(thread, false) }
  return (
    <section ref={box} className="card thread" data-thread={thread.id} tabIndex={-1} aria-label={nameOf(thread, at)} {...point}>
      {thread.resolved && (
        <button className="one-line" aria-expanded={shown} ref={shown ? undefined : holds(() => threadWords(thread, me.id))} onClick={() => setOpen(!open)}>
          <Avatar person={first.author} />
          <span className="cut">{firstWords(first)}</span>
          <span className="muted">Resolved · {thread.notes.length}</span>
        </button>
      )}
      {shown && (
        <div className="card-body">
          {at && <p className="muted small">{at}</p>}
          {!!excerpt?.length && (
            <pre className="thread-patch" aria-label="Lines in this change">{excerpt.map((line, i) => (
              <span key={i} className={!line.old ? 'addition' : !line.new ? 'deletion' : undefined}>
                <span>{line.old}</span><span>{line.new}</span><code>{line.text}</code>
              </span>
            ))}</pre>
          )}
          {ask && what && <Happened what={what} path={place.newPath} />}
          {same && thread.notes.some((n) => n.author.id !== first.author.id) && <p className="muted small">The lines did not change.</p>}
          {thread.notes.map((note) => (
            <article key={note.id} data-note={note.id} className="comment" aria-label={`Comment of ${note.author.name}`}>
              <header>
                <Avatar person={note.author} />
                <strong>{note.author.id === me.id ? 'You' : note.author.name}</strong>
                <time className="muted small" dateTime={note.created}>{when(note.created)}</time>
                <CopyLink link={noteLinkOf(ref, note.id)} />
              </header>
              <Text text={ownWords(note.body)} c={text} />
            </article>
          ))}
          {thread.resolved && thread.resolvedBy && <p className="muted small">Resolved by {thread.resolvedBy}</p>}
          {answers.map((d) => <Composer key={d.id} draft={d} label={`Answer to ${first.author.name}`} />)}
          {answers.every((d) => d.pending) && (
            <div className="actions">
              {lines && !thread.resolved && (
                <textarea rows={1} className="reply-start" aria-label={`Reply to ${first.author.name}`} placeholder="Write a reply…" onFocus={begin} />
              )}
              <button className="btn-small" onClick={begin}>Answer</button>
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

/** Only for a comment that is in GitLab. A pending one has no link. */
const CopyLink = ({ link }: { link?: string }) => link && <CopyButton name="Copy link to this comment" text={link} said="The link to this comment is copied." />

type ComposerProps = {
  draft: Draft
  label: string
  /** What GitLab will do with this comment. The user must know that before sending. */
  notice?: string
  warning?: string
  /** GitLab has no lines here. The comment goes on the whole file, with these words as quote. */
  quoteForFile?: string
  /** In the list of the review: where the comment belongs, as a link. */
  inList?: ReactNode
}

/** Above the own words. With two or more accounts it says as whom they go out. */
function You() {
  const { snapshot } = useReview()
  const named = useNamed()
  return <><Avatar person={snapshot.me} /><strong title={named}>You{named && `, as ${named}`}</strong></>
}

/** A comment that is not sent yet: a field to write in, or a card when it waits for the rest of the review. */
export function Composer(props: ComposerProps) {
  const { editing } = useReview()
  const { draft, inList } = props
  const card = draft.pending && !(editing?.id === draft.id && editing.inList === !!inList)
  return card ? <PendingCard {...props} /> : <Field {...props} />
}

function PendingCard({ draft, label, warning, quoteForFile, inList }: ComposerProps) {
  const { words, write, add, edit, remove, takesFocus, text } = useReview()
  const service = useWords()
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const own = words(draft.id)
  const card = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    // The field that was here had the focus. After Escape on a page, the line has it.
    if (takesFocus(`${inList ? 'list' : 'page'} card ${draft.id}`) && document.activeElement === document.body) card.current?.focus({ preventScroll: true })
  })
  const toFile = async () => {
    setBusy(true)
    const p = (draft.quote?.trim() ? undefined : await write(draft.id, own, { quote: quoteForFile })) ?? (await add(draft.id, true))
    setBusy(false)
    setProblem(p)
  }
  return (
    <article className="comment pending" ref={card} data-draft={inList ? undefined : draft.id} tabIndex={-1} aria-label={`Pending: ${label}`}>
      <header>
        {inList ?? <You />}
        <span className="label" title="Only you can see this">Pending</span>
      </header>
      {draft.quote && <blockquote className="quote">{draft.quote.replace(/\s+/g, ' ').slice(0, 300)}</blockquote>}
      {warning && <p className="warning">{warning}</p>}
      {own.trim() ? <Text text={ownWords(own)} c={text} /> : <p className="muted">There is no text.</p>}
      {draft.here && !draft.refused && <p className="notice">Only on this computer. {service.name} gets it when you click Refresh, or with your next comment.</p>}
      {draft.refused && <p className="problem">Not sent. {draft.refused}</p>}
      {problem && <p className="problem" role="alert">{problem.message}</p>}
      <div className="actions">
        {draft.refused && quoteForFile !== undefined && draft.kind === 'thread' && !draft.asFile && <button className="btn-small" disabled={busy} onClick={toFile}>Put it on the whole file</button>}
        {draft.refused && inList && <button className="btn-small" onClick={() => void window.cairn.copy(ownWords(own))}>Copy text</button>}
        <button className="btn-small" disabled={busy} onClick={() => edit({ id: draft.id, inList: !!inList })}>Edit</button>
        <button className="btn-small" disabled={busy} onClick={() => (sure ? remove(draft.id) : setSure(true))}>{sure ? 'Yes, delete this comment' : 'Delete'}</button>
      </div>
    </article>
  )
}

/** A field for a comment that is not sent yet. Every key is stored, so the words are never lost. */
function Field({ draft, label, notice, warning, quoteForFile, inList }: ComposerProps) {
  const { words, write, remove, send, add, takesFocus } = useReview()
  const service = useWords()
  const named = useNamed()
  const [text, setText] = useState(() => words(draft.id))
  const [folded, setFolded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [problem, setProblem] = useState<Problem | undefined>(
    draft.state === 'sending' ? { kind: 'unknown-result', message: `${service.name} did not answer when you sent this. It may have arrived, so cairn looks first before it sends again.` } : undefined,
  )
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const mounted = useRef(true)
  const note = useId()
  const { pending } = draft
  useEffect(() => {
    mounted.current = true
    return () => void (mounted.current = false)
  }, [])

  useLayoutEffect(() => {
    if (!takesFocus(inList ? `list ${draft.id}` : draft.id)) return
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
  const go = async (act: typeof send) => {
    if (busy || !text.trim()) return
    setBusy(true)
    const asFile = pending ? draft.asFile === true : noLines || refused
    // On the whole file, the quote is what connects the comment to the text. It is always there.
    const p = (asFile && !pending && !draft.quote?.trim() ? await write(draft.id, text, { quote: quoteForFile }) : undefined) ?? (await act(draft.id, asFile))
    if (!mounted.current) return
    setBusy(false)
    setProblem(p)
  }
  const fold = () => {
    const back = box.current?.closest<HTMLElement>('[data-index], [data-thread]')
    if (pending) return void go(add)
    if (text.trim()) setFolded(true)
    else remove(draft.id)
    back?.focus({ preventScroll: true })
  }
  const noLines = notice !== undefined
  const refused = problem?.kind === 'refused-line' && !noLines

  if (folded)
    return (
      <div className="composer" ref={box} data-draft={draft.id}>
        {/* The search also opens this field, and then the focus stays in the search. */}
        <button className="one-line" ref={holds(() => text)} onClick={(event) => (setFolded(false), event.isTrusted && setTimeout(() => field.current?.focus()))}>
          <span className="cut">{text}</span>
          <span className="muted">Not sent</span>
        </button>
      </div>
    )
  return (
    <div className="composer" ref={box} data-draft={inList ? undefined : draft.id}>
      {(inList || named) && <header>{inList ?? <You />}</header>}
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
            // In the list, Escape closes this field and not the whole list.
            event.preventDefault()
            event.stopPropagation()
            fold()
          } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void go(event.shiftKey && !pending ? send : add)
        }}
      />
      <div id={note}>
        {notice && <p className="notice">{notice}</p>}
        {problem && (
          <p className="problem" role="alert">
            {refused ? `${service.name} cannot place a comment on these lines. Your text is safe. It can go on the whole file. It will then name these lines, and cairn still shows it here.` : problem.message}
          </p>
        )}
      </div>
      <div className="actions">
        <button className="btn-primary" disabled={busy || !text.trim()} onClick={() => go(add)}>{pending ? 'Save' : 'Add to review'}</button>
        {!pending && <button className="btn-small" disabled={busy || !text.trim()} onClick={() => go(send)}>{refused ? 'Send to the whole file' : 'Send now'}</button>}
        <button className="btn-small" disabled={busy} onClick={() => (text.trim() && !sure ? setSure(true) : remove(draft.id))}>
          {!text.trim() ? 'Cancel' : sure ? 'Yes, delete this text' : 'Delete text'}
        </button>
      </div>
    </div>
  )
}
