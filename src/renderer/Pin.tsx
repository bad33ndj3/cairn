// The text of a document that stays above the code, so the user can check one against the other.
import { useEffect, useRef, useState } from 'react'
import { shortName, pathOf } from '../shared/order'
import { findPin, lineNear } from '../shared/pin'
import type { Pin, Snapshot } from '../shared/types'
import type { Words } from '../shared/words'
import { useCairn, useWords } from './account'
import { parse } from './parse'
import { StateIcon } from './StateCard'

/** `unknown`: this computer does not have the text of the file in this version, and cairn does not ask GitLab for it. */
type State = 'same' | 'looking' | 'changed' | 'gone' | 'unknown'
export type Pinned = {
  pin?: Pin
  state: State
  /** The line to go to in the version on the screen. Undefined when the file is gone. */
  line?: number
  set(pin: Pin | undefined): void
  /** A page has the text of this file. */
  read(path: string, head: string, text: string): void
}

export function usePin(snapshot: Snapshot, first: Pin | undefined, save: (pin: Pin | undefined) => void): Pinned {
  const cairn = useCairn()
  const [pin, setPin] = useState(first)
  const [look, setLook] = useState<{ pin: Pin; head: string; state: State; line?: number }>()
  const { ref, files, filesMissing, refs: { head, base } } = snapshot
  const now = useRef(pin)
  const set = (next: Pin | undefined) => {
    setPin((now.current = next))
    save(next)
  }
  const compare = async (pin: Pin, text: string) => {
    const { blocks } = await parse(text, 'p')
    const found = findPin(pin, blocks)
    if (!found) return setLook({ pin, head, state: 'changed', line: lineNear(pin, blocks) })
    const { unchanged: _, under: __, ...rest } = pin
    // The user can have pinned something else in the meantime.
    if (now.current === pin) set({ ...rest, ...found, head, ...(!files.some((f) => pathOf(f) === pin.path) && { unchanged: base }) })
  }
  useEffect(() => {
    if (!pin || pin.head === head) return
    let here = true
    const say = (state: State, line?: number) => here && setLook({ pin, head, state, line })
    const file = files.find((f) => pathOf(f) === pin.path)
    if (!file && pin.unchanged && !filesMissing) pin.unchanged === base ? set({ ...pin, head }) : say('unknown', pin.start)
    else if (!file) say(filesMissing ? 'unknown' : 'gone', filesMissing ? pin.start : undefined)
    else if (file.kind === 'deleted') say('gone')
    else void cairn.knownText(ref, snapshot.refs, pin.path).then((a) => here && (a.ok && a.value !== null ? compare(pin, a.value) : say('unknown', pin.start)))
    return () => void (here = false)
  }, [pin, head])
  const state = !pin || pin.head === head ? 'same' : look?.pin === pin && look.head === head ? look.state : 'looking'
  const read = (path: string, at: string, text: string) => {
    if (pin?.path === path && at === head && pin.head !== head) void compare(pin, text)
  }
  return { pin, state, line: state === 'same' ? pin?.start : look?.line, set, read }
}

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 16 16" aria-hidden><path d={d} /></svg>
export const PinIcon = () => <Icon d="M5.5 2.5h5M6.5 2.5v4L4 9.5h8L9.5 6.5v-4M8 9.5v4" />

const messages: Record<Exclude<State, 'same'>, (name: string, service: Words) => string> = {
  looking: (name) => `cairn compares the pinned text with this version of ${name}.`,
  changed: (name) => `The pinned text or its heading changed in ${name}.`,
  gone: (name, { thing }) => `${name} is not in this ${thing} anymore. You pinned a text from it.`,
  unknown: (name) => `cairn does not know if the pinned text is the same in this version of ${name}. Open it to see.`,
}

/** Between the name of the file and its code. It has its own room, so it never covers a line. */
export function PinStrip({ pinned: { pin, state, line, set }, onGo }: { pinned: Pinned; onGo(): void }) {
  const [oldShown, setOldShown] = useState(false)
  const service = useWords()
  // After a push the old words only come when the user asks, and then with their version.
  useEffect(() => setOldShown(false), [pin, state])
  const forget = () => {
    // The button goes away. The next one in the bar takes the focus.
    const next = document.querySelector<HTMLElement>('.sheet-head .keys-button') ?? document.querySelector<HTMLElement>('.sheet-head button')
    next?.focus()
    set(undefined)
  }
  if (!pin) return
  const name = shortName(pin.path).name
  const same = state === 'same'
  const open = same ? !pin.folded : oldShown
  const words = pin.kind === 'sentences' ? [pin.parts.join(' ')] : pin.parts
  const text = (
    <div className={`pin-text${open ? '' : ' cut'}`}>
      {!same && <p className="muted small">Old text, from version <code>{pin.head.slice(0, 8)}</code></p>}
      {open ? words.map((part, i) => (pin.kind === 'section' && i === 0 ? <p key={i}><strong>{part}</strong></p> : <p key={i}>{part}</p>)) : words.join(' ')}
    </div>
  )
  return (
    <section className={`pin${same ? '' : ' old'}`} aria-label={same ? 'Pinned text' : 'Pinned text, not from this version'}>
      {same ? <PinIcon /> : <StateIcon icon={state === 'looking' ? 'wait' : 'warn'} tone={state === 'looking' ? 'muted' : 'attention'} />}
      <div className="pin-words">
        {!same && <p>{messages[state](name, service)}</p>}
        {(same || oldShown) && text}
      </div>
      <div className="pin-tools">
        {line !== undefined && <button className="btn-link" title={`Go to its place in ${pin.path} (p)`} aria-keyshortcuts="p" onClick={onGo}>{same ? name : state === 'changed' ? 'See the text now' : `Open ${name}`}</button>}
        {same && <span className="muted">version <code>{pin.head.slice(0, 8)}</code></span>}
        {same ? (
          <button className="pin-fold" aria-expanded={open} aria-label="Show all of the pinned text" title={open ? 'Fold to one line' : 'Show all of it'} onClick={() => set({ ...pin, folded: !pin.folded })}><Icon d={open ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} /></button>
        ) : (
          <button className="btn-link" aria-expanded={oldShown} onClick={() => setOldShown(!oldShown)}>{oldShown ? 'Hide' : 'Show'} the old text</button>
        )}
        <button className="btn-link" onClick={forget}>Unpin</button>
      </div>
    </section>
  )
}
