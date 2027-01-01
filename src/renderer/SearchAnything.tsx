import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { keyOf, linkOf, notALink, parseLink } from '../shared/link'
import { shortName } from '../shared/order'
import { rank } from '../shared/rank'
import { nameOf } from '../shared/refs'
import { tabKey, type Tab } from '../shared/tabs'
import type { LineHit } from '../shared/search'
import type { MrRef, Problem, Recent, Review, TextSearch } from '../shared/types'
import { capital } from '../shared/words'
import { AccountContext, useAccount, useCairn, useNamed, useWords } from './account'
import { available, openReview } from './actions'
import { Help } from './Start'
import { useTabs } from './tabs'

const mac = navigator.platform.startsWith('Mac')

/** Two options with the same `key` and `looks` look the same. `path`: the file that it opens. */
type Option = { key: string; looks: string; /** The heading above it. */ group: string; name: string; body: ReactNode; path?: string; run(): void }
/** So many results are drawn at once. The rest follows right after, so a key never waits for hundreds of rows. */
const atOnce = 30

/** The element with the focus, also inside a diff. */
function focused() {
  let element = document.activeElement
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement
  return element instanceof HTMLElement && element !== document.body ? element : undefined
}
const looksLikeLink = (words: string) => /^\s*https?:\/\//i.test(words)
const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** A line of a file, with the words marked. Its own direction, so that it changes nothing around it. */
function Line({ hit }: { hit: LineHit }) {
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of hit.marks) {
    if (from > at) parts.push(hit.text.slice(at, from))
    parts.push(<mark key={from}>{hit.text.slice(from, to)}</mark>)
    at = to
  }
  parts.push(hit.text.slice(at))
  return <bdi className="sa-line">{hit.cutBefore && '…'}{parts}{hit.cutAfter && '…'}</bdi>
}

const Row = memo(function Row({ option, index, chosen }: { option: Option; index: number; chosen: boolean }) {
  return <div id={`sa-opt-${index}`} role="option" aria-selected={chosen} className="sa-option" data-index={index}>{option.body}</div>
}, (a, b) => a.index === b.index && a.chosen === b.chosen && a.option.key === b.option.key && a.option.looks === b.option.looks)

let opener: ((words?: string) => void) | undefined
/** Opens the window, as Cmd+K does. With words, they replace the words of last time. For the search field in the band. */
export const openSearchAnything = (words?: string) => opener?.(words)

/** Only with two or more accounts: a tab opens as its own one. */
const As = () => {
  const named = useNamed()
  return named && <> · {named}</>
}

/** Cmd+K: an action, an open tab, a merge request, a file or words in all changed files. */
export function SearchAnything({ onOpen, onTab, onMissing }: { onOpen(review: Review & { note?: number }): void; onTab(tab: Tab): void; onMissing(link: string): void }) {
  const cairn = useCairn()
  const service = useWords()
  const things = capital(`${service.thing}s`)
  const account = useAccount()
  const tabs = useTabs()
  const [open, setOpen] = useState(false)
  // The words stay for the next time.
  const [words, setWords] = useState('')
  // Who types nothing often goes to another tab. Who types an action gets that one first, as without tabs.
  const groups = [...(words.trim() ? ['Actions', 'Open tabs'] : ['Open tabs', 'Actions']), things, 'Files', 'Text']
  /** The words of last time show, but main reads files only after a key in the field. */
  const [typed, setTyped] = useState(false)
  const [recent, setRecent] = useState<Recent[]>([])
  const [text, setText] = useState<{ words: string; value?: TextSearch; problem?: Problem }>()
  const [again, setAgain] = useState(0)
  const [chosen, setChosen] = useState<{ key: string; words: string }>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState<{ link: string; problem: Problem }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const before = useRef<HTMLElement>(undefined)
  const shown = useRef(false)
  const reading = useRef(false)
  const asked = useRef<MrRef>(undefined)

  const show = () => {
    if (!shown.current) {
      before.current = focused()
      shown.current = true
      dialog.current!.showModal()
      setChosen(undefined)
      setTyped(false)
      setProblem(undefined)
      setOpen(true)
      void cairn.recent().then((r) => r.ok && shown.current && setRecent(r.value))
    }
    field.current!.focus()
    field.current!.select()
  }
  /** Back to where the user was. Also after Escape, which closes the dialog by itself. */
  const closed = () => {
    if (!shown.current) return
    shown.current = false
    if (dialog.current?.open) dialog.current.close()
    if (asked.current) cairn.stopSearch(asked.current)
    asked.current = undefined
    reading.current = false
    setOpen(false)
    setText(undefined)
    setBusy('')
    const { current } = before
    const back = current?.isConnected ? current : document.querySelector('diffs-container')?.shadowRoot?.querySelector<HTMLElement>('[data-line][tabindex="0"]')
    back?.focus({ preventScroll: true })
  }

  opener = (start) => {
    show()
    if (start === undefined) return
    setWords(start)
    setTyped(true)
  }

  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    if ((mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
    const letter = event.key.toLowerCase()
    if (letter === 'k') {
      event.preventDefault()
      event.stopPropagation()
      show()
    } else if (letter === 'f' && shown.current) closed() // The Cmd+F bar opens after this, for the page on the screen.
  }
  useEffect(() => {
    // Before the Cmd+F bar, because it is mounted first.
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen, true)
    return () => removeEventListener('keydown', listen, true)
  }, [])

  const review = open ? openReview() : undefined
  const version = review ? `${keyOf(review.ref)} ${nameOf(review.at)}` : ''
  const wanted = typed && words.trim() && !looksLikeLink(words) ? words : ''
  useEffect(() => {
    if (!review || !wanted) return setText(undefined)
    let timer: ReturnType<typeof setTimeout>
    let gone = false
    const ask = async () => {
      // A timer can fire after the window closed, before this effect ends.
      if (!shown.current) return
      asked.current = review.ref
      const answer = await cairn.searchText(review.ref, review.at, wanted)
      if (gone) return
      if (!answer.ok) return setText({ words: wanted, problem: answer.problem })
      reading.current = answer.value.reading
      setText({ words: wanted, value: answer.value })
      if (answer.value.reading) timer = setTimeout(ask, 300)
    }
    // While files are read, the next key often comes before the answer.
    timer = setTimeout(ask, reading.current ? 100 : 0)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [version, wanted, again])

  const openMr = async (link: string) => {
    if (busy) return
    setBusy(link)
    setProblem(undefined)
    const answer = await cairn.open(link)
    if (!shown.current) return
    setBusy('')
    if (!answer.ok && answer.problem.kind !== 'no-access') return setProblem({ link, problem: answer.problem })
    closed()
    // A merge request that GitLab does not give takes the whole screen, as from the start screen.
    if (!answer.ok) return onMissing(link)
    onOpen(answer.value)
  }
  const after = (run: () => void) => () => {
    closed()
    run()
  }

  // The choices of the app show once the user types.
  const actions = open ? available(service).filter((a) => a.words === undefined || words.trim()) : []
  /** An action does what the screen behind offers now, not what it offered when the result was drawn. */
  const act = (id: string) => () => available(service).find((a) => a.id === id)?.run()
  const value = text?.words === wanted ? text.value : undefined
  const message = open && looksLikeLink(words) && !parseLink(words) ? notALink : ''
  const options = useMemo(() => {
    const options: Option[] = []
    if (!open) return options
    for (const action of rank(actions, words, (a) => (a.words ? `${a.name} ${a.words}` : a.name))) {
      options.push({
        key: `action:${action.id}`,
        looks: '',
        group: 'Actions',
        name: action.name,
        body: <><span className="sa-name">{action.name}</span>{action.keys.length > 0 && <span className="sa-keys">{action.keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>}</>,
        run: after(act(action.id)),
      })
    }
    // A word in the title or the number of a merge request says more than one in its project.
    const byTitle = [(m: Pick<Recent, 'title' | 'ref'>) => `${m.title} ${service.sign}${m.ref.iid}`, (m: Pick<Recent, 'ref'>) => `${m.ref.host}/${m.ref.project}`] as const
    // A link to one comment goes to that comment, so it is not the tab.
    const link = parseLink(words)
    const found = link && !link.note ? tabs.filter((t) => tabKey(t) === tabKey({ account, ref: link })) : rank(tabs, words, ...byTitle)
    options.splice(words.trim() ? options.length : 0, 0, ...found.map((t): Option => ({
      key: `tab:${tabKey(t)}`,
      looks: t.title,
      group: 'Open tabs',
      name: `${t.title} ${service.sign}${t.ref.iid}`,
      body: <><span className="sa-name"><bdi>{t.title}</bdi> <span className="muted">{service.sign}{t.ref.iid}</span></span><span className="sa-more muted"><bdi>{t.ref.host}/{t.ref.project}</bdi><AccountContext value={t.account}><As /></AccountContext></span></>,
      run: after(() => onTab(t)),
    })))
    const inTab = new Set(tabs.map(tabKey))
    if (looksLikeLink(words)) {
      if (link && !found.length) options.push({ key: 'mr:link', looks: busy, group: things, name: `Open this ${service.thing}`, body: <span className="sa-name">{busy === words ? 'Opening' : `Open this ${service.thing}`}</span>, run: () => void openMr(words) })
    } else {
      for (const r of rank(recent.filter((r) => !inTab.has(tabKey({ account, ref: r.ref }))), words, ...byTitle)) {
        const link = linkOf(r.ref)
        options.push({
          key: `mr:${keyOf(r.ref)}`,
          looks: `${r.title} ${busy === link}`,
          group: things,
          name: `${r.title} ${service.sign}${r.ref.iid}`,
          body: <><span className="sa-name"><bdi>{r.title}</bdi> <span className="muted">{service.sign}{r.ref.iid}</span></span><span className="sa-more muted"><bdi>{busy === link ? 'Opening' : `${r.ref.host}/${r.ref.project}`}</bdi></span></>,
          run: () => void openMr(link),
        })
      }
    }
    if (review) {
      for (const file of rank(review.files, words, (f) => f.path)) {
        const { name, folder } = shortName(file.path)
        options.push({
          key: `file:${file.path}`,
          looks: `${file.deleted} ${file.viewed}`,
          path: file.path,
          group: 'Files',
          name: file.path,
          body: <><span className="sa-name"><bdi>{name}</bdi></span><span className="sa-more muted"><bdi>{folder}</bdi>{file.deleted && <> · Deleted</>}{file.viewed && <> · Viewed</>}</span></>,
          run: after(() => review.openFile(file.path)),
        })
      }
      for (const hit of value?.lines ?? []) {
        options.push({
          key: `line:${hit.path}:${hit.line}`,
          looks: `${version} ${wanted}`,
          path: hit.path,
          group: 'Text',
          name: `${hit.path} line ${hit.line}`,
          body: <><span className="sa-where muted"><bdi>{hit.path}</bdi> {hit.line}{hit.deleted && ' · Deleted'}</span><Line hit={hit} /></>,
          run: after(() => review.openLine(hit.path, hit.line, !!hit.deleted, wanted)),
        })
      }
    }
    return options
  }, [open, words, recent, tabs, busy, value, review, service, actions.map((a) => a.id).join()])
  const index = Math.max(0, options.findIndex((o) => chosen?.words === words && o.key === chosen.key))
  const now = options[index]
  // The chosen result stays chosen when more results arrive, and the first one after a key.
  useLayoutEffect(() => {
    if (now && (chosen?.key !== now.key || chosen.words !== words)) setChosen({ key: now.key, words })
  })
  useLayoutEffect(() => {
    if (open) document.getElementById(`sa-opt-${index}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, now?.key, words, index])
  // All results are there a moment later, also for a screen reader. The chosen one is always there.
  const drawn = useDeferredValue(options) === options ? options.length : Math.max(atOnce, index + atOnce)
  // Who types, and stays on a result, probably opens it.
  const aim = open && typed ? now?.path : undefined
  useEffect(() => {
    if (!aim) return
    const timer = setTimeout(() => openReview()?.aim(aim), 100)
    return () => clearTimeout(timer)
  }, [aim])

  const press = (event: ReactKeyboardEvent) => {
    // The keys of the page behind stay there.
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && options.length) setChosen({ key: options[Math.min(options.length - 1, Math.max(0, index + step))].key, words })
    else if (event.key === 'Enter' && now) now.run()
    else if (event.key === 'Escape') closed()
    else return
    event.preventDefault()
  }

  const lines = value?.lines.length ?? 0
  const progress = value && [
    value.searched < value.files ? `Searched ${value.searched} of ${plural(value.files, 'file')}` : value.total || review?.incomplete ? '' : 'No matches',
    value.total > lines ? `Showing ${lines} of ${value.total} lines` : '',
  ].filter(Boolean).join('. ')
  const said = !open ? '' : busy ? 'Opening' : `${plural(options.length, 'result')}.${now ? ` ${now.name}, ${now.group}.` : ''}`
  return (
    <dialog
      ref={dialog}
      className="search-anything"
      aria-label="Search anything"
      // The event comes later, maybe after the window opened again.
      onClose={() => !dialog.current?.open && closed()}
      onClick={(event) => event.target === dialog.current && closed()}
    >
      <div className="sa-box" onKeyDown={press}>
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-label="Search anything"
          aria-expanded={options.length > 0}
          aria-controls="sa-results"
          aria-autocomplete="list"
          aria-activedescendant={now ? `sa-opt-${index}` : undefined}
          placeholder={`Search for an action, a ${service.thing}, a file or words in all changed files`}
          spellCheck={false}
          value={words}
          onChange={(event) => {
            setWords(event.target.value)
            setTyped(true)
          }}
        />
        <p className="unseen" role="status">{said}</p>
        {message && <p className="sa-message" role="alert">{message}</p>}
        {problem && <Help problem={problem.problem} again={() => void openMr(problem.link)} />}
        <div id="sa-results" className="sa-results" role="listbox" aria-label="Results" onMouseDown={(event) => event.preventDefault()} onClick={(event) => {
          const row = (event.target as Element).closest<HTMLElement>('[role="option"]')
          if (row) options[Number(row.dataset.index)]?.run()
        }}>
          {groups.map((group) => {
            const first = options.findIndex((o) => o.group === group)
            if (first < 0 || first >= drawn) return
            return (
              <div key={group} role="group" aria-labelledby={`sa-group-${group.replace(' ', '-')}`}>
                <div role="presentation" id={`sa-group-${group.replace(' ', '-')}`} className="sa-group">{group}</div>
                {options.slice(0, drawn).map((o, i) => o.group === group && <Row key={o.key} option={o} index={i} chosen={i === index} />)}
              </div>
            )
          })}
        </div>
        {review && wanted && (text?.problem || value) && (
          <div className="sa-progress" aria-label="Text in all files">
            {text?.problem?.kind === 'sign-in' || value?.problem ? (
              <Help problem={(value?.problem ?? text!.problem)!} again={() => setAgain((n) => n + 1)} />
            ) : text?.problem ? (
              <p className="sa-message">{text.problem.message}</p>
            ) : (
              value && (
                <>
                  {progress && <p className={progress === 'No matches' ? 'sa-none' : undefined}>{progress}</p>}
                  {value.offline > 0 && <p>{plural(value.offline, 'file')} cannot be read without a connection. cairn searches {value.offline === 1 ? 'it' : 'them'} when the connection is back.</p>}
                  {value.skipped.length > 0 && (
                    <details>
                      <summary>{plural(value.skipped.length, 'file')} not searched</summary>
                      <ul>{value.skipped.map((s) => <li key={s.path}><bdi>{s.path}</bdi>: {s.reason}</li>)}</ul>
                    </details>
                  )}
                  {review.incomplete && <p>{service.name} does not list every changed file, so cairn cannot search them all.</p>}
                </>
              )
            )}
          </div>
        )}
      </div>
    </dialog>
  )
}
