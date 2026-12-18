import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useOffer } from './actions'
import { PageSearch, setFindBar, type Found } from './page-search'

const mac = navigator.platform.startsWith('Mac')
const key = (letter: string) => (mac ? `Cmd+${letter}` : `Ctrl+${letter}`)

/** The element with the focus, also inside a diff. */
function focused() {
  let element = document.activeElement
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement
  return element instanceof HTMLElement && element !== document.body ? element : undefined
}

/** Cmd+F: finds words on the page on the screen. */
export function Find() {
  const [open, setOpen] = useState(false)
  // The words stay for the next time.
  const [words, setWords] = useState('')
  const [found, setFound] = useState<Found>({ total: 0 })
  const search = useRef<PageSearch>(undefined)
  const field = useRef<HTMLInputElement>(null)
  const before = useRef<HTMLElement>(undefined)
  /** Where the first match is: from the line with the focus, or from the top of the screen. */
  const at = useRef<'focus'>(undefined)

  const show = () => {
    if (!search.current) {
      document.querySelector<HTMLElement>(':popover-open')?.hidePopover()
      before.current = focused()
      setOpen(true)
    }
    field.current?.focus()
    field.current?.select()
  }
  const close = () => {
    setOpen(false)
    const { current } = before
    // A line of a diff can be drawn again or not at all. Then the line of the keyboard takes the focus, which is the one of the match.
    const back = current?.isConnected ? current : document.querySelector('diffs-container')?.shadowRoot?.querySelector<HTMLElement>('[data-line][tabindex="0"]')
    back?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    const own = (search.current = new PageSearch(setFound))
    field.current!.focus()
    field.current!.select()
    own.type(words, at.current)
    at.current = undefined
    return () => {
      own.stop()
      search.current = undefined
    }
  }, [open])

  const openWith = (next?: string, from?: 'focus') => {
    if (next === undefined) return show()
    setWords(next)
    if (search.current) search.current.type(next, from)
    else at.current = from
    show()
  }
  useEffect(() => {
    setFindBar({ open: (next, from) => openNow.current(next, from) })
    return () => setFindBar(undefined)
  }, [])
  const openNow = useRef(openWith)
  openNow.current = openWith
  useOffer({ actions: { find: () => openNow.current() } })

  const keys = useRef<(event: KeyboardEvent) => void>(undefined)
  keys.current = (event) => {
    if ((mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) || event.altKey) return
    const letter = event.key.toLowerCase()
    if (letter === 'f' && !event.shiftKey) show()
    else if (letter === 'g') search.current ? search.current.step(event.shiftKey ? -1 : 1) : show()
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  useEffect(() => {
    // Before everything else, because the diff library listens for these keys too.
    const listen = (event: KeyboardEvent) => keys.current?.(event)
    addEventListener('keydown', listen, true)
    return () => removeEventListener('keydown', listen, true)
  }, [])

  if (!open) return
  const press = (event: ReactKeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') close()
    else if (event.key === 'Enter' && event.target === field.current) search.current?.step(event.shiftKey ? -1 : 1)
    else return
    event.preventDefault()
  }
  const { total, number, missing } = found
  const result = !words.trim() ? '' : total ? (number ? `${number} of ${total}` : `${total} ${total === 1 ? 'match' : 'matches'}`) : missing ? '' : 'No matches'
  return (
    <div className="find" role="search" aria-label="Find on this page" onKeyDown={press}>
      <input
        ref={field}
        type="text"
        value={words}
        aria-label="Find on this page"
        placeholder="Find on this page"
        spellCheck={false}
        onChange={(event) => {
          setWords(event.target.value)
          search.current?.type(event.target.value)
        }}
      />
      <span className={`find-count${result === 'No matches' ? ' none' : ''}`} role="status">
        {result}
        {words.trim() && missing && <span className="find-missing">{missing}</span>}
      </span>
      <button className="btn-small" disabled={!total} aria-label="Previous match" title={`Previous match (Shift+Enter, Shift+${key('G')})`} onClick={() => search.current?.step(-1)}><svg viewBox="0 0 16 16" aria-hidden><path d="m4 10 4-4 4 4" /></svg></button>
      <button className="btn-small" disabled={!total} aria-label="Next match" title={`Next match (Enter, ${key('G')})`} onClick={() => search.current?.step(1)}><svg viewBox="0 0 16 16" aria-hidden><path d="m4 6 4 4 4-4" /></svg></button>
      <button className="btn-small" aria-label="Close the search" title="Close (Esc)" onClick={close}><svg viewBox="0 0 16 16" aria-hidden><path d="m4 4 8 8M12 4l-8 8" /></svg></button>
    </div>
  )
}
